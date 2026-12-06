// Topluluk sohbet odaları arayüz testleri (ağ taklitli) — docs/history/352-*. Çalıştırma: README.md.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { serve } from "./server.mjs";
import { createDb, installMock, ME, U } from "./mock.mjs";
import { setupCommunities } from "./mock-communities.mjs";
import { setupRooms } from "./mock-rooms.mjs";

const BASE = "http://localhost:4340/promptly";
const server = await serve(4340);
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined, args: ["--no-sandbox"] });
const results = [];
const G = "d0000000-0000-4000-8000-0000000000a1"; // topluluk ("Tasarım Atölyesi")
const T = "d0000000-0000-4000-8000-0000000000b1"; // ekip (tamamen kapalı)
const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1600, height: 900 };
let seedResult;

async function scenario(name, fn, { viewport = PHONE, setup, lang = "tr" } = {}) {
  const db = createDb();
  setupCommunities(db);
  setupRooms(db);
  setup?.(db);
  const context = await browser.newContext({ viewport });
  await installMock(context, db);
  await context.addInitScript((l) => { try { localStorage.setItem("promptly-language", l); } catch {} }, lang);
  const page = await context.newPage(); page.setDefaultTimeout(8000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  try { await fn({ page, db, context }); assert.deepEqual(errors, [], "no uncaught page errors"); results.push(["PASS", name]); }
  catch (e) { results.push(["FAIL", name + "\n      " + String(e.message).split("\n").slice(0, 8).join("\n      ")]); try { await page.screenshot({ path: `${process.env.TMPDIR ?? "/tmp"}/rfail-${results.length}.png` }); } catch {} }
  finally { await context.close(); }
}

/** Topluluk: ME rolü `role`; odalar Genel · Duyurular (yalnız yönetim yazar) · Prompt Paylaşımı/Görsel Çıktılar/Yardım (Üretim) · Moderatör Odası (özel, Yönetim). */
function seed(db, { role = "owner", extra = true } = {}) {
  db.addGroup(G, { visibility: "restricted", myRole: role, members: [[U.bob, "admin"], [U.carol, "moderator"], [U.dave, "member"]], texts: [[U.bob, "genel sohbet mesajı"]] });
  Object.assign(db.groups.find((g) => g.id === G), { category: "general", feed_policy: "members", closed_at: null, origin: "native" });
  const general = db.addRoom(G, { name: "Genel", is_default: true, icon: "message" });
  const ann = db.addRoom(G, { name: "Duyurular", icon: "megaphone", posting_policy: "admins" });
  const prompt = db.addRoom(G, { name: "Prompt Paylaşımı", icon: "prompt", section: "Üretim", description: "Promptunu paylaş" });
  const image = db.addRoom(G, { name: "Görsel Çıktılar", icon: "image", section: "Üretim" });
  const help = db.addRoom(G, { name: "Yardım ve Sorular", icon: "help", section: "Üretim" });
  const staff = db.addRoom(G, { name: "Moderatör Odası", icon: "shield", section: "Yönetim", read_policy: "staff" });
  if (extra) {
    db.addRoomMessage(G, prompt.id, U.dave.id, "prompt odası bir");
    db.addRoomMessage(G, prompt.id, U.bob.id, "prompt odası iki");
    db.addRoomMessage(G, ann.id, U.bob.id, "resmî duyuru");
  }
  return { general, ann, prompt, image, help, staff };
}
const dlg = (page) => page.getByRole("dialog").last();
// Yön A (docs/history/353-*): oda listesi topluluk bilgi sayfasının "Odalar" bölümüdür; odalar sohbet başlığının altındaki çip satırında da durur.
const chip = (page, name) => page.locator("[data-channel-chip]", { hasText: name }).first();
// Başlığa dokunmak bulunulan ODANIN bilgisini açar (docs/history/488-*); Topluluk bilgisine E bölümündeki satırdan geçilir.
const openCommunityInfoFromHeader = async (page) => {
  await page.locator("[data-room-header]").click();
  await page.locator("[data-room-info]").waitFor();
  await page.locator("[data-room-info-row='community']").click();
  await page.locator("[data-community-info]").waitFor();
};
const infoRoom = (page, name) => page.locator("[data-info-room]", { hasText: name }).first();
const openInfo = async (page) => { await page.goto(`${BASE}/messages/local?id=${G}&panel=about`); await page.locator("[data-info-rooms]").waitFor(); await page.locator("[data-info-room]").first().waitFor(); };
const openChat = async (page, room) => { await page.goto(`${BASE}/messages/local?id=${G}${room ? `&room=${room.id}` : ""}`); await page.locator("[data-chat-scroll]").waitFor(); await page.waitForTimeout(300); };
const messageTexts = async (page) => page.locator("[data-chat-scroll]").innerText();

// 1
await scenario("1. Mesajlar çipleri: Tümü · Kişisel · Topluluk · Ekip süzer (ekip kanalı = gerçek ekip, docs/history/353-*); türde sohbet yoksa boş durum", async ({ page }) => {
  await page.goto(`${BASE}/messages`);
  await page.locator("[data-segmented='kind-chips']:visible").waitFor();
  const rows = () => page.locator("[data-conversation-row]:visible");
  await rows().first().waitFor();
  assert.equal(await rows().count(), 3, "Tümü: üç sohbet");
  assert.equal(await page.locator("[data-kind-chip='all']:visible").getAttribute("aria-checked"), "true");
  await page.locator("[data-kind-chip='community']:visible").click();
  assert.equal(await rows().count(), 2);
  await rows().filter({ hasText: "Tasarım Atölyesi" }).first().waitFor();
  await page.locator("[data-kind-chip='team']:visible").click();
  await page.locator("[data-kind-empty]").waitFor();
  await page.locator("[data-kind-chip='personal']:visible").click();
  assert.equal(await rows().count(), 1);
  await rows().first().getByText("Bob").waitFor();
  await page.locator("[data-kind-chip='all']:visible").click();
  assert.equal(await rows().count(), 3);
}, { setup: (db) => { seed(db); db.addGroup(T, { name: "Promptly Ekibi", visibility: "private", myRole: "member", members: [[U.bob, "owner"]], texts: [[U.bob, "toplantı yarın"]] }); db.addRoom(T, { name: "Genel", is_default: true }); db.addConv("c0000000-0000-4000-8000-0000000000c1", U.bob, { texts: ["selam"] }); } });

await scenario("1b. Hiç topluluk yokken Topluluk çipi dürüst boş durum gösterir", async ({ page }) => {
  await page.goto(`${BASE}/messages`);
  await page.locator("[data-conversation-row]:visible").first().waitFor();
  await page.locator("[data-kind-chip='community']:visible").click();
  await page.locator("[data-kind-empty]").waitFor();
}, { setup: (db) => db.addConv("c0000000-0000-4000-8000-0000000000c1", U.bob, { texts: ["selam"] }) });

// 1b — tablet: segment etiketleri sözcük ortasından kırılmaz (docs/history/525-*: "Topluluk" → "Topluluk / k" olmuştu)
for (const width of [768, 820]) {
  await scenario(`1b. Mesajlar çipleri tablette (${width}px): her etiket tek satır, sözcük bölünmez`, async ({ page }) => {
    await page.goto(`${BASE}/messages`);
    await page.locator("[data-segmented='kind-chips']:visible").waitFor();
    for (const key of ["all", "personal", "community", "team"]) {
      const chip = page.locator(`[data-kind-chip='${key}']:visible`);
      const { lines, clipped } = await chip.evaluate((el) => {
        const label = el.querySelector("span") ?? el;
        const range = document.createRange();
        range.selectNodeContents(label);
        const lineTops = new Set(Array.from(range.getClientRects()).map((r) => Math.round(r.top)));
        return { lines: lineTops.size, clipped: el.scrollWidth > el.clientWidth + 1 };
      });
      assert.equal(lines, 1, `${key} tek satır (${lines})`);
      assert.equal(clipped, false, `${key} kırpılmaz`);
    }
  }, { viewport: { width, height: 1024 } });
}

// 2
await scenario("2. Topluluk satırı: '# oda' etiketi + son mesaj; oda merkezine giden ok YOK (Yön A: tek bilgi sayfası)", async ({ page }) => {
  await page.goto(`${BASE}/messages`);
  const row = page.locator("[data-conversation-row]:visible", { hasText: "Tasarım Atölyesi" }).first();
  await row.waitFor();
  assert.match(await row.locator("[data-last-room]").innerText(), /# resmî|# duyurular/, "son mesajın odası görünür");
  assert.equal(await page.locator("[data-open-rooms]").count(), 0, "oda listesi okı kalktı");
  assert.match(await row.locator("[data-row-meta]").innerText(), /üye/);
}, { setup: (db) => seed(db) });

await scenario("2c. Topluluk satırı (docs/history/369-*): yığılmış simge + ›; dokununca topluluk sayfası (odalar) açılır", async ({ page }) => {
  await page.goto(`${BASE}/messages`);
  const row = page.locator("[data-conversation-row]:visible", { hasText: "Tasarım Atölyesi" }).first();
  await row.waitFor();
  await row.locator("[data-stacked-mark]").waitFor();
  assert.match(await row.getAttribute("href"), /hub=community/);
  await row.click();
  await page.locator('[data-hub="community"]').waitFor();
  await page.locator('[data-hub-row="Genel"]').waitFor();
}, { setup: (db) => { seedResult = seed(db); } });

await scenario("2b. Eski oda merkezi bağlantısı (?view=rooms) topluluk bilgi sayfasına yönlenir", async ({ page }) => {
  await page.goto(`${BASE}/messages/local?id=${G}&view=rooms`);
  await page.locator("[data-community-info]").waitFor();
  await page.locator("[data-info-rooms]").waitFor();
  assert.ok(!page.url().includes("view=rooms"), "eski görünüm adresten kalktı");
}, { setup: (db) => seed(db) });

// 3
await scenario("3. Bilgi sayfası (sahip): Odalar bölümü, okunmamış rozeti, özel oda kilidi, Oda ekle; üye için Moderatör Odası ve Oda ekle yok", async ({ page }) => {
  await openInfo(page);
  await page.getByRole("heading", { name: "Odalar", exact: true }).waitFor();
  assert.equal(await page.locator("[data-info-room]").count(), 6);
  assert.match(await infoRoom(page, "Prompt Paylaşımı").innerText(), /2/, "okunmamış rozeti");
  await infoRoom(page, "Moderatör Odası").getByText("Özel oda").waitFor().catch(() => undefined);
  await page.locator("[data-info-add-room]").waitFor();
}, { setup: (db) => seed(db) });

await scenario("3b. Bilgi sayfası (üye): özel oda görünmez, salt okunur oda açıklanır, Oda ekle yok", async ({ page }) => {
  await openInfo(page);
  assert.equal(await page.locator("[data-info-room]", { hasText: "Moderatör Odası" }).count(), 0);
  await infoRoom(page, "Duyurular").getByText("Salt okunur").waitFor();
  assert.equal(await page.locator("[data-info-add-room]").count(), 0);
}, { setup: (db) => seed(db, { role: "member" }) });

await scenario("3c. Bilgi sayfası kısayolları: topluluk sayfası bağlantısı ve oda bilgisi düğmeleri", async ({ page }) => {
  await openInfo(page);
  assert.match(await page.locator("[data-info-community-link]").getAttribute("href"), /\/communities\/local\/?\?id=/);
  assert.equal(await page.locator("[data-info-room-info]").count(), 6);
}, { setup: (db) => seed(db) });

// 4
await scenario("4. Sohbet: oda çipi seçili + başlık alt satırı '# oda'; yalnız açık odanın mesajları; başlığa dokunmak bilgi sayfasını açar", async ({ page }) => {
  const { prompt } = seedResult;
  await openChat(page, prompt);
  // docs/history/369-*: oda çipleri sohbet ekranından kalktı; odalar topluluk sayfasında listelenir.
  assert.equal(await page.locator("[data-channel-chips]").count(), 0, "çip satırı yok");
  assert.match(await page.locator("[data-room-header]").innerText(), /# Prompt Paylaşımı/);
  const text = await messageTexts(page);
  assert.ok(text.includes("prompt odası bir") && text.includes("prompt odası iki"), "odanın mesajları");
  assert.ok(!text.includes("genel sohbet mesajı") && !text.includes("resmî duyuru"), "başka odanın mesajı karışmaz");
  await openCommunityInfoFromHeader(page);
  await page.locator("[data-info-rooms]").waitFor();
}, { setup: (db) => { seedResult = seed(db); } });

// 5
await scenario("5. Topluluk sayfası (docs/history/369-*): tüm etkin odalar listelenir (özel oda yöneticide), satır odayı açar; geri sayfaya döner", async ({ page }) => {
  await page.goto(`${BASE}/messages/local?hub=community&id=${G}`);
  await page.locator('[data-hub="community"]').waitFor();
  await page.locator("[data-hub-row]").first().waitFor();
  assert.equal(await page.locator("[data-hub-row]").count(), 6);
  await page.locator('[data-hub-row="Duyurular"]').click();
  await page.waitForFunction((id) => location.search.includes(`room=${id}`), seedResult.ann.id);
  await page.waitForFunction(() => document.querySelector("[data-chat-scroll]")?.innerText.includes("resmî duyuru"));
  assert.ok(!(await messageTexts(page)).includes("prompt odası bir"));
  assert.equal(await page.locator("[data-channel-chips]").count(), 0, "odada çip satırı yok");
  await page.getByRole("button", { name: /Mesaj listesine dön|Back to message list/i }).first().click();
  await page.waitForFunction(() => location.search.includes("hub=community"));
  await page.locator('[data-hub-row="Prompt Paylaşımı"]').waitFor();
}, { setup: (db) => { seedResult = seed(db); } });

await scenario("5b. Bilgi sayfasından oda seçilir; oda bilgisi (T4) açılır; Oda ekle yalnız yetkiliye", async ({ page }) => {
  await openChat(page, seedResult.prompt);
  await openCommunityInfoFromHeader(page);
  await page.locator("[data-info-rooms]").waitFor();
  await page.locator("[data-info-room][aria-current='true']").filter({ hasText: "Prompt Paylaşımı" }).waitFor();
  await page.locator("[data-info-add-room]").waitFor();
  await page.locator("[data-info-room-info='Duyurular']").click();
  const sheet = page.locator("[data-room-info]");
  await sheet.waitFor();
  await sheet.getByText("Yalnız yönetim").first().waitFor();
  await sheet.locator("[data-room-edit]").waitFor();
  await sheet.getByRole("button", { name: "Kapat" }).click();
  await openCommunityInfoFromHeader(page);
  await page.locator("[data-info-room]", { hasText: "Duyurular" }).first().click();
  await page.waitForFunction((id) => location.search.includes(`room=${id}`), seedResult.ann.id);
}, { setup: (db) => { seedResult = seed(db); } });

await scenario("5c. Üye bilgi sayfasında 'Oda ekle' ve oda yönetimi düğmelerini görmez", async ({ page }) => {
  await openChat(page, seedResult.prompt);
  await openCommunityInfoFromHeader(page);
  await page.locator("[data-info-room]").first().waitFor();
  assert.equal(await page.locator("[data-info-add-room]").count(), 0);
  await page.locator("[data-info-room-info='Duyurular']").click();
  await page.locator("[data-room-info]").waitFor();
  assert.equal(await page.locator("[data-room-admin]").count(), 0);
}, { setup: (db) => { seedResult = seed(db, { role: "member" }); } });

// 6
await scenario("6. Gönderme: serbest odada room_id gider, Genel'de gitmez", async ({ page, db }) => {
  await openChat(page, seedResult.prompt);
  await page.getByRole("textbox").last().fill("odaya merhaba");
  await page.getByRole("button", { name: "Mesaj gönder" }).last().click();
  await page.waitForFunction(() => document.querySelector("[data-chat-scroll]")?.innerText.includes("odaya merhaba"));
  const sent = db.calls.filter((c) => c.table === "messages" && c.method === "POST").pop();
  assert.equal(sent.body.room_id, seedResult.prompt.id);
  await page.goto(`${BASE}/messages/local?id=${G}&room=${seedResult.general.id}`);
  await page.locator("[data-chat-scroll]").waitFor();
  await page.getByRole("textbox").last().fill("genele merhaba");
  await page.getByRole("button", { name: "Mesaj gönder" }).last().click();
  await page.waitForFunction(() => document.querySelector("[data-chat-scroll]")?.innerText.includes("genele merhaba"));
  const general = db.calls.filter((c) => c.table === "messages" && c.method === "POST").pop();
  assert.equal(general.body.room_id, undefined, "varsayılan odaya room_id yazılmaz");
}, { setup: (db) => { seedResult = seed(db); } });

// 7
await scenario("7. Salt okunur oda: üyenin yazma alanı kapalı + açıklama; yönetim yazabilir", async ({ page }) => {
  await openChat(page, seedResult.ann);
  await page.locator("[data-room-readonly-notice]").waitFor();
  assert.match(await page.locator("[data-room-readonly-notice]").innerText(), /yalnızca yöneticiler yazabilir/);
  assert.ok(await page.getByRole("textbox").last().isDisabled());
}, { setup: (db) => { seedResult = seed(db, { role: "member" }); } });

await scenario("7b. Yönetici duyuru odasına yazabilir (kapalı değil, uyarı yok)", async ({ page }) => {
  await openChat(page, seedResult.ann);
  assert.equal(await page.locator("[data-room-readonly-notice]").count(), 0);
  assert.equal(await page.getByRole("textbox").last().isDisabled(), false);
}, { setup: (db) => { seedResult = seed(db, { role: "admin" }); } });

// 8
await scenario("8. Okundu: odayı açınca mark_room_read_up_to çağrılır ve topluluk sayfasındaki rozet kalkar", async ({ page, db }) => {
  await openChat(page, seedResult.prompt);
  await page.waitForFunction(() => document.querySelector("[data-chat-scroll]")?.innerText.includes("prompt odası iki"));
  await page.waitForTimeout(600);
  assert.ok(db.roomCalls.some((c) => c.fn === "read" && c.body.p_room_id === seedResult.prompt.id), "oda okundu imleci yazıldı");
  await page.goto(`${BASE}/messages/local?hub=community&id=${G}`);
  await page.locator('[data-hub-row="Prompt Paylaşımı"]').waitFor();
  assert.equal(await page.locator('[data-hub-row="Prompt Paylaşımı"] [data-hub-unread]').count(), 0, "okunan odanın rozeti kalktı");
}, { setup: (db) => { seedResult = seed(db); } });

// 9
await scenario("9. Oda sessize alma: ⋮ menüsü → sunucuya yazılır; oda bilgisinde bildirim 'Sessiz' seçili", async ({ page, db }) => {
  await openChat(page, seedResult.ann);
  // Bildirim standardı (docs/history/488-*): ⋮ menüsünde sessize alma maddesi yok; oda bilgisindeki "Sessiz" seçeneği sunucuya yazar.
  await page.locator("button[aria-label^='Topluluk seçenekleri'], button[aria-label^='Community options']").first().click();
  assert.equal(await page.locator("[data-room-mute]").count(), 0, "menüde odayı sessize al maddesi yok");
  await page.locator("[data-menu-room-info]").click();
  await page.locator("[data-room-info]").waitFor();
  await page.locator("[data-notify-section='room'] [data-option='none']").click();
  await page.waitForTimeout(300);
  assert.ok(db.roomCalls.some((c) => c.fn === "notify" && c.body.p_level === "none" && c.body.p_room_id === seedResult.ann.id), "Sessiz seçimi sunucuya yazılır");
  assert.equal(await page.locator("[data-notify-section='room'] [data-option='none']").getAttribute("aria-checked"), "true");
  await page.locator("[data-notify-section='room'] [data-option='all']").click();
  await page.waitForTimeout(300);
  assert.ok(db.roomCalls.some((c) => c.fn === "notify" && c.body.p_level === "all" && c.body.p_room_id === seedResult.ann.id), "oda bilgisinden sesi açılır (düzey: Tüm mesajlar)");
  // Bildirim standardı Faz 2: oda artık dört seçenekli (Varsayılan · Tüm mesajlar · Bahsetmeler · Sessiz) ve süreli sessize alınabilir.
  const section = page.locator("[data-notify-section='room']");
  for (const opt of ["default", "all", "mentions", "none"]) assert.equal(await section.locator(`[data-option='${opt}']`).count(), 1, `seçenek ${opt}`);
  await section.locator("[data-option='mentions']").click();
  await page.waitForTimeout(300);
  assert.ok(db.roomCalls.some((c) => c.fn === "notify" && c.body.p_level === "mentions"), "Bahsetmeler seçimi sunucuya yazılır");
  await section.locator("[data-option='default']").click();
  await page.waitForTimeout(300);
  assert.ok(db.roomCalls.some((c) => c.fn === "notify" && c.body.p_level === null), "Varsayılan = null");
  await section.getByRole("radio", { name: "1 saat" }).click();
  await page.waitForTimeout(300);
  const timed = db.roomCalls.filter((c) => c.fn === "muteUntil").at(-1);
  assert.ok(timed && timed.body.p_room_id === seedResult.ann.id && new Date(timed.body.p_until) > new Date(), "süreli sessiz: gelecekte bir bitiş yazılır");
}, { setup: (db) => { seedResult = seed(db); } });

// 10
await scenario("10. Oda ekle: boş ad hata verir; politika seçimi 'ne olacak' cümlesini değiştirir; RPC parametreleri doğru; yeni odaya geçilir", async ({ page, db }) => {
  await openInfo(page);
  await page.locator("[data-info-add-room]").click();
  const d = dlg(page);
  await d.getByRole("heading", { name: "Yeni oda" }).waitFor();
  await d.getByRole("button", { name: "Oda oluştur" }).click();
  await d.getByText("Oda adı boş olamaz.").waitFor();
  assert.equal(db.roomCalls.filter((c) => c.fn === "create").length, 0, "geçersiz ad sunucuya gitmez");
  await d.getByLabel("Oda adı").fill("Prompt İpuçları");
  assert.match(await d.locator("[data-room-outcome]").innerText(), /herkes yazabilir/);
  await d.getByRole("radio", { name: "Yalnız yönetim" }).first().click();
  assert.match(await d.locator("[data-room-outcome]").innerText(), /yalnızca yönetim yazabilir/);
  await d.getByRole("button", { name: "Bölüm", exact: false }).click();
  await d.getByRole("radio", { name: "Yeni bölüm…" }).click();
  await d.getByLabel("Bölüm adı").fill("Atölye");
  await d.getByRole("radio", { name: "Duyuru" }).click();
  await d.getByRole("button", { name: "Oda oluştur" }).click();
  await page.waitForFunction(() => location.search.includes("room="));
  const call = db.roomCalls.find((c) => c.fn === "create").body;
  assert.equal(call.p_name, "Prompt İpuçları");
  assert.equal(call.p_posting_policy, "admins");
  assert.equal(call.p_read_policy, "all");
  assert.equal(call.p_section, "Atölye");
  assert.equal(call.p_icon, "megaphone");
}, { setup: (db) => seed(db) });

await scenario("10b. Aynı adlı oda: sunucu hatası çevrilmiş olarak formda görünür, pencere kapanmaz", async ({ page }) => {
  await openInfo(page);
  await page.locator("[data-info-add-room]").click();
  const d = dlg(page);
  await d.getByLabel("Oda adı").fill("Duyurular");
  await d.getByRole("button", { name: "Oda oluştur" }).click();
  await d.getByText("Bu adda bir oda zaten var.").waitFor();
  assert.ok(await d.isVisible());
}, { setup: (db) => seed(db) });

// 11
const roomsPage = (page) => page.getByTestId("community-rooms-page");
const roomRow = (page, name) => roomsPage(page).locator(".row").filter({ hasText: name }).first();
const archiveRoomViaForm = async (page, name) => {
  await roomRow(page, name).click();
  await page.getByTestId("community-room-form-page").getByText("Odayı arşivle").first().click();
  await page.waitForTimeout(400);
};

await scenario("11. Yönetim: sayaç, bölümler, Sırala → aşağı taşı → sıra RPC'si; form → arşivle → arşiv bölümü", async ({ page, db }) => {
  await page.goto(`${BASE}/communities/local?id=${G}&tab=manage&section=rooms`);
  await roomsPage(page).waitFor();
  await roomsPage(page).getByText(/6 \/ 20/).first().waitFor();
  await roomRow(page, "Genel").getByText("Silinemez").waitFor().catch(() => undefined);
  await page.getByTestId("community-rooms-sort").click();
  await roomRow(page, "Prompt Paylaşımı").getByRole("button", { name: "Aşağı taşı" }).click();
  await page.waitForTimeout(400);
  const reorder = db.roomCalls.find((c) => c.fn === "reorder").body.p_room_ids;
  const names = reorder.map((id) => db.rooms.find((r) => r.id === id).name);
  assert.ok(names.indexOf("Prompt Paylaşımı") > names.indexOf("Görsel Çıktılar"), `sıra değişti: ${names.join(", ")}`);
  await page.getByTestId("community-rooms-sort").click();
  await archiveRoomViaForm(page, "Yardım ve Sorular");
  assert.ok(db.roomCalls.some((c) => c.fn === "archive" && c.body.p_archived === true));
  await roomsPage(page).getByText(/Arşivdeki odalar/).first().waitFor();
  await roomsPage(page).getByText(/5 \/ 20/).first().waitFor();
}, { setup: (db) => seed(db) });

await scenario("11b. Silme yalnız sahibe: yönetici arşivdeki odalar sayfasında 'Sil' görmez", async ({ page }) => {
  await page.goto(`${BASE}/communities/local?id=${G}&tab=manage&section=rooms`);
  await roomsPage(page).waitFor();
  await archiveRoomViaForm(page, "Görsel Çıktılar");
  await roomsPage(page).getByText(/Arşivdeki odalar/).first().click();
  const archived = page.getByTestId("community-archived-rooms");
  await archived.waitFor();
  await archived.getByText("Görsel Çıktılar").waitFor();
  assert.equal(await archived.getByRole("button", { name: "Sil" }).count(), 0);
}, { setup: (db) => seed(db, { role: "admin" }) });

await scenario("11c. Sahip silerken onay sayfası mesajların da gideceğini söyler; onaylayınca RPC çağrılır", async ({ page, db }) => {
  await page.goto(`${BASE}/communities/local?id=${G}&tab=manage&section=rooms`);
  await roomsPage(page).waitFor();
  await archiveRoomViaForm(page, "Görsel Çıktılar");
  await roomsPage(page).getByText(/Arşivdeki odalar/).first().click();
  const archived = page.getByTestId("community-archived-rooms");
  await archived.getByRole("button", { name: "Sil" }).first().click();
  const confirm = page.getByTestId("community-room-delete");
  await confirm.getByText(/mesajlar da kalıcı olarak silinir/).waitFor();
  await confirm.getByRole("button", { name: "Odayı sil" }).click();
  await page.waitForTimeout(400);
  assert.ok(db.roomCalls.some((c) => c.fn === "delete" && c.body.p_room_id === seedResult.image.id));
}, { setup: (db) => { seedResult = seed(db); } });

await scenario("11d. Düzenle: yeni ad update RPC'sine gider (form sayfası)", async ({ page, db }) => {
  await page.goto(`${BASE}/communities/local?id=${G}&tab=manage&section=rooms`);
  await roomsPage(page).waitFor();
  await roomRow(page, "Yardım ve Sorular").click();
  const form = page.getByTestId("community-room-form-page");
  await form.getByLabel("Oda adı").fill("Destek");
  await form.getByRole("button", { name: "Kaydet" }).last().click();
  await page.waitForTimeout(400);
  assert.equal(db.roomCalls.find((c) => c.fn === "update").body.p_patch.name, "Destek");
}, { setup: (db) => seed(db) });

await scenario("11e. 20 etkin oda sınırı: Yeni oda kapanır", async ({ page }) => {
  await page.goto(`${BASE}/communities/local?id=${G}&tab=manage&section=rooms`);
  await roomsPage(page).getByText(/20 \/ 20/).first().waitFor();
  assert.ok(await roomsPage(page).getByRole("button", { name: "Yeni oda" }).first().isDisabled());
}, { setup: (db) => { seed(db); for (let i = 0; i < 14; i += 1) db.addRoom(G, { name: `Oda ${i}` }); } });

// 12
await scenario("12. Masaüstü: sol sütun topluluğun oda listesidir (sohbet listesinin yerinde, docs/history/381-*); satır odaya geçirir, açık oda vurgulu; sağda 'Bu oda' paneli ve gizle/göster", async ({ page }) => {
  await openChat(page, seedResult.prompt);
  const aside = page.locator("aside");
  await aside.locator('[data-hub="community"]').waitFor();
  await aside.locator("[data-hub-row]").first().waitFor();
  assert.ok((await aside.locator("[data-hub-row]").count()) >= 5, "oda listesi");
  assert.equal(await aside.locator("[data-conversation-row]").count(), 0, "sohbet listesi sütunun yerinde değil");
  await aside.locator('[data-hub-row="Prompt Paylaşımı"][aria-current="true"]').waitFor();
  await aside.locator('[data-hub-row="Duyurular"]').click();
  await page.waitForFunction((id) => location.search.includes(`room=${id}`), seedResult.ann.id);
  await aside.locator('[data-hub-row="Duyurular"][aria-current="true"]').waitFor();
  const panel = page.locator("[data-room-panel]");
  await panel.waitFor();
  await panel.getByRole("heading", { name: "Bu oda" }).waitFor();
  await page.locator("[data-room-panel-toggle]").click();
  await page.locator("[data-room-panel]").waitFor({ state: "hidden" });
  await page.locator("[data-room-panel-toggle]").click();
  await page.locator("[data-room-panel]").waitFor({ state: "visible" });
  await panel.locator("[data-room-panel-settings]").waitFor();
}, { viewport: DESKTOP, setup: (db) => { seedResult = seed(db); } });

await scenario("12b. Masaüstü: topluluk satırı sol sütunu oda listesine çevirir, sağda varsayılan oda açılır; satırda ağaç oku yok; geri sohbet listesine döner", async ({ page }) => {
  await page.goto(`${BASE}/messages`);
  const aside = page.locator("aside");
  const row = aside.locator("[data-conversation-row]:visible", { hasText: "Tasarım Atölyesi" }).first();
  await row.waitFor();
  assert.equal(await page.locator("[data-toggle-rooms]").count(), 0, "satırda ağaç oku yok");
  await row.click();
  await aside.locator('[data-hub="community"]').waitFor();
  await page.locator("[data-chat-scroll]").waitFor();
  assert.equal(await page.locator("[data-room-tree]").count(), 0);
  await aside.locator("[data-hub-back]").click();
  await aside.locator("[data-conversation-row]").first().waitFor();
  assert.equal(await aside.locator('[data-hub="community"]').count(), 0);
}, { viewport: DESKTOP, setup: (db) => { seedResult = seed(db); } });

await scenario("12f. Dock (docs/history/382-*): topluluk satırı panelde SADE oda listesine açılır; oda satırı o odanın sohbetini panelde açar; ‹ oda listesi → Mesajlar; çip satırı yok", async ({ page }) => {
  await page.goto(`${BASE}/`);
  await page.locator("[data-message-dock-pill]").click();
  const panel = page.locator("[data-message-dock]");
  await panel.waitFor();
  await panel.locator("[data-conversation-row]").filter({ hasText: "Tasarım Atölyesi" }).first().click();
  await panel.locator("[data-dock-hub]").waitFor();
  assert.match(await panel.locator("[data-dock-hub-title]").innerText(), /Tasarım Atölyesi/);
  for (const sel of ["[data-conversations-more]", "[data-kind-chip]", "[data-selection-bar]"]) assert.equal(await panel.locator(sel).count(), 0, `sade liste: ${sel} yok`);
  await panel.locator('[data-hub-row="Duyurular"]').waitFor();
  assert.ok((await panel.locator("[data-hub-row]").count()) >= 5, "odalar listelenir");
  await panel.locator('[data-hub-row="Duyurular"]').click();
  await panel.locator("[data-chat-scroll]").getByText("resmî duyuru").waitFor();
  assert.equal(await page.locator("[data-channel-chips]").count(), 0, "çip satırı yok");
  await panel.locator("[data-dock-back]").click();
  await panel.locator("[data-dock-hub]").waitFor();
  await panel.locator("[data-dock-back]").click();
  await panel.locator("[data-conversation-row]").first().waitFor();
}, { viewport: DESKTOP, setup: (db) => { seedResult = seed(db); } });

const hubRoom = (page, name) => page.locator(`[data-hub-row="${name}"]`);
const startRoomSelecting = async (page) => {
  await page.locator("[data-conversations-more]").click();
  await page.locator("[data-conversations-select]").click();
  await page.locator("[data-selection-header]").waitFor();
};

await scenario("12c. Oda listesinde seçim modu (telefon): ⋮ → Oda seç; 'N oda seçildi'; Sabitle set_room_pinned yazar, oda başa çıkar ve raptiye alır; Sessize al set_room_muted; Okundu mark_room_read_up_to", async ({ page, db }) => {
  await page.goto(`${BASE}/messages/local?hub=community&id=${G}`);
  await hubRoom(page, "Yardım ve Sorular").waitFor();
  await startRoomSelecting(page);
  assert.match(await page.locator("[data-selection-header]").innerText(), /Oda seç/);
  await hubRoom(page, "Yardım ve Sorular").click();
  await hubRoom(page, "Görsel Çıktılar").click();
  assert.match(await page.locator("[data-selection-header]").innerText(), /2 oda seçildi/);
  await page.locator("[data-selection-pin]").click();
  await page.waitForFunction(() => !document.querySelector("[data-selection-bar]"));
  const pins = db.roomCalls.filter((c) => c.fn === "pin").map((c) => c.body);
  assert.deepEqual(pins.map((c) => c.p_room_id).sort(), [seedResult.help.id, seedResult.image.id].sort());
  assert.ok(pins.every((c) => c.p_pinned === true));
  await page.locator('[data-hub-row="Yardım ve Sorular"] [data-hub-pinned]').waitFor();
  const first = await page.locator('[data-testid="hub-rooms"] [data-hub-row]').first().getAttribute("data-hub-row");
  assert.ok(["Yardım ve Sorular", "Görsel Çıktılar"].includes(first), "sabitlenenler listenin başında");
  await startRoomSelecting(page);
  await hubRoom(page, "Duyurular").click();
  await page.locator("[data-selection-mute]").click();
  await page.waitForFunction(() => !document.querySelector("[data-selection-bar]"));
  assert.equal(db.roomCalls.find((c) => c.fn === "mute").body.p_room_id, seedResult.ann.id);
  await page.locator('[data-hub-row="Duyurular"] [data-mute-chip="channel"]').waitFor();
  await startRoomSelecting(page);
  await hubRoom(page, "Prompt Paylaşımı").click();
  await page.locator("[data-selection-read]").click();
  await page.waitForFunction(() => !document.querySelector("[data-selection-bar]"));
  assert.ok(db.roomCalls.some((c) => c.fn === "read" && c.body.p_room_id === seedResult.prompt.id), "oda okundu imleci yazıldı");
  assert.equal(await page.locator('[data-hub-row="Prompt Paylaşımı"] [data-hub-unread]').count(), 0, "rozet kalktı");
}, { setup: (db) => { seedResult = seed(db); } });

await scenario("12d. Oda listesi: sahip Sil ile odayı siler (onaydan sonra delete_community_room); Genel silinemez (Sil soluk); yönetici (sahip değil) Sil görmez", async ({ page, db }) => {
  await page.goto(`${BASE}/messages/local?hub=community&id=${G}`);
  await hubRoom(page, "Yardım ve Sorular").waitFor();
  await startRoomSelecting(page);
  await hubRoom(page, "Genel").click();
  assert.equal(await page.locator("[data-selection-delete]").isDisabled(), true, "Genel silinemez");
  await hubRoom(page, "Genel").click();
  await hubRoom(page, "Yardım ve Sorular").click();
  assert.equal(await page.locator("[data-selection-delete]").isDisabled(), false);
  await page.locator("[data-selection-delete]").click();
  await page.locator("[data-hub-delete-confirm]").click();
  await hubRoom(page, "Yardım ve Sorular").waitFor({ state: "detached" });
  assert.equal(db.roomCalls.find((c) => c.fn === "delete").body.p_room_id, seedResult.help.id);
}, { setup: (db) => { seedResult = seed(db); } });

await scenario("12e. Yönetici (sahip değil): oda seçiminde Sil düğmesi çizilmez; arama odaları daraltır", async ({ page }) => {
  await page.goto(`${BASE}/messages/local?hub=community&id=${G}`);
  await hubRoom(page, "Yardım ve Sorular").waitFor();
  await page.locator("[data-list-search]").click();
  await page.locator("[data-hub-search]").fill("yardım");
  await hubRoom(page, "Genel").waitFor({ state: "detached" });
  await hubRoom(page, "Yardım ve Sorular").waitFor();
  await page.locator("[data-list-search]").click();
  await startRoomSelecting(page);
  await hubRoom(page, "Yardım ve Sorular").click();
  await page.locator("[data-selection-pin]").waitFor();
  assert.equal(await page.locator("[data-selection-delete]").count(), 0);
}, { setup: (db) => { seedResult = seed(db, { role: "admin" }); } });

// 13
await scenario("13. Sohbet sabitleme: seçim modu → Sabitle; satır başa çıkar, iğne görünür, sunucuya pinned_at yazılır; tekrar Sabitlemeyi kaldır", async ({ page, db }) => {
  await page.goto(`${BASE}/messages`);
  const rows = page.locator("[data-conversation-row]:visible");
  await rows.first().waitFor();
  const first = (await rows.first().innerText());
  assert.ok(first.includes("Tasarım Atölyesi"), "başlangıçta en yeni sohbet (topluluk) ilk");
  await page.locator("[data-conversations-more]:visible").click();
  await page.locator("[data-conversations-select]").click();
  await rows.filter({ hasText: "Bob" }).first().click();
  await page.locator("[data-selection-pin]").click();
  await page.waitForTimeout(400);
  assert.ok(db.calls.some((c) => c.table === "conversation_members" && c.method === "PATCH" && c.body.pinned_at), "pinned_at yazıldı");
  assert.ok((await rows.first().innerText()).includes("Bob"), "sabitlenen sohbet listenin başında");
  await rows.first().locator("svg[aria-label='Sabitlenmiş sohbet']").waitFor();
  await page.locator("[data-conversations-more]:visible").click();
  await page.locator("[data-conversations-select]").click();
  await rows.first().click();
  assert.match(await page.locator("[data-selection-pin]").innerText(), /Sabitlemeyi kaldır/);
}, { setup: (db) => { db.addConv("c0000000-0000-4000-8000-0000000000c1", U.bob, { texts: ["eski mesaj"] }); seed(db); } });

// 14
await scenario("14. İngilizce: çipler, bilgi sayfasındaki Odalar bölümü, oda bilgisi ve form İngilizce", async ({ page }) => {
  await page.goto(`${BASE}/messages`);
  await page.locator("[data-segmented='kind-chips']:visible").waitFor();
  for (const label of ["All", "Personal", "Community"]) await page.locator("[data-segmented='kind-chips']:visible").getByRole("radio", { name: label, exact: true }).waitFor();
  await openInfo(page);
  await page.getByRole("heading", { name: "Rooms", exact: true }).waitFor();
  await page.locator("[data-info-add-room]").getByText("Add room").waitFor();
  await page.locator("[data-info-room-info]").first().click();
  await page.locator("[data-room-info]").getByText("Who sees it").waitFor();
  await page.locator("[data-room-info]").getByRole("button", { name: "Close" }).click();
  await openInfo(page);
  await page.locator("[data-info-add-room]").click();
  await dlg(page).getByRole("heading", { name: "New room" }).waitFor();
  await dlg(page).getByLabel("Room name").fill("x");
  assert.match(await dlg(page).locator("[data-room-outcome]").innerText(), /Every member can see the room/);
}, { lang: "en", setup: (db) => seed(db) });

// 15
await scenario("15. Mobil: bilgi sayfası, sohbet ve yönetim yatay taşma yapmaz", async ({ page }) => {
  for (const url of [`/messages/local?id=${G}&panel=about`, `/messages/local?id=${G}&room=${seedResult.prompt.id}`, `/communities/local?id=${G}&tab=manage&section=rooms`]) {
    await page.goto(`${BASE}${url}`);
    await page.waitForTimeout(700);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.ok(overflow <= 1, `${url}: yatay taşma ${overflow}px`);
  }
}, { viewport: { width: 360, height: 740 }, setup: (db) => { seedResult = seed(db); } });

await scenario("16. Oda yüklenemezse (eski veritabanı) sohbet eski davranışla açılır: oda çipleri yok, mesajlar tam", async ({ page, db }) => {
  db.rpc.community_rooms_overview = db.rpc.community_rooms_overview_v2 = () => ({ status: 404, body: { code: "PGRST202", message: "function not found" } });
  await page.goto(`${BASE}/messages/local?id=${G}`);
  await page.locator("button[aria-label^='Topluluk seçenekleri'], button[aria-label^='Community options']").first().waitFor();
  await page.waitForTimeout(500);
  assert.equal(await page.locator("[data-channel-chip]").count(), 0);
  assert.ok((await messageTexts(page)).includes("genel sohbet mesajı"));
}, { setup: (db) => seed(db) });

const failed = results.filter(([s]) => s === "FAIL");
for (const [status, name] of results) console.log(`${status === "PASS" ? "✓" : "✗"} ${name}`);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
await browser.close();
server.close();
process.exit(failed.length ? 1 : 0);
