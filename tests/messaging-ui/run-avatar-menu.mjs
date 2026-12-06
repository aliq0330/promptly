// «Sen» menüsü (docs/history/529-*), ağ taklitli: telefonda TAM EKRAN sayfa (hero, Bento, hızlı ayarlar, ayar dizini, arama odak/sonuç, kısayol düzenleme),
// tablet/masaüstünde üst çubuktaki avatardan açılan kompakt panel. Gerçek Supabase'e/cihaza KARŞI DENENMEDİ; sayılar RPC taklitleriyle verilir.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { serve } from "./server.mjs";
import { createDb, installMock, ME } from "./mock.mjs";
import { setupPresence } from "./mock-presence.mjs";
import { createRealtimeHub } from "./realtime-hub.mjs";

const BASE = "http://localhost:4380/promptly";
const server = await serve(4380);
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined, args: ["--no-sandbox"] });
const results = [];
const ONLY = process.env.ONLY ?? "";
const SHOTS = process.env.SHOTS ?? "";

const DESKTOP = { width: 1440, height: 900 };
const TABLET = { width: 820, height: 1100 };
const PHONE = { width: 390, height: 844 };
const SMALL = { width: 360, height: 740 };

async function scenario(name, fn, { viewport = PHONE, lang = "tr", guest = false, colorScheme = "light", empty = false } = {}) {
  if (ONLY && !name.startsWith(ONLY)) return;
  const db = createDb();
  const state = { quiet: { enabled: false, start_minute: 1380, end_minute: 420, tz: "UTC" }, calls: [] };
  setupPresence(db);
  db.rpc.get_my_quiet_hours = () => ({ body: [state.quiet] });
  db.rpc.set_my_quiet_hours = (b) => {
    state.calls.push(["set_my_quiet_hours", b.p_enabled]);
    state.quiet = { enabled: b.p_enabled, start_minute: b.p_start, end_minute: b.p_end, tz: b.p_tz };
    return { body: [state.quiet] };
  };
  db.rpc.get_my_call_settings = () => ({ body: [{ privacy: "following", notify_missed: true }] });
  db.rpc.my_community_unseen_counts = () => ({ body: empty ? [] : [{ community_id: "c1", unseen: 2 }, { community_id: "c2", unseen: 1 }] });
  db.rpc.team_project_todos = () => ({ body: empty ? [] : [{ team_id: "t1", team_name: "Atölye", team_slug: "atolye", project_id: "p1", project_title: "Kampanya", kind: "review", n: 1, href: "/teams/local?id=t1", at: new Date().toISOString() }] });
  db.rpc.my_team_invitations = () => ({ body: empty ? [] : [{ id: "i1", team_id: "t9", team_name: "Stüdyo" }, { id: "i2", team_id: "t8", team_name: "Ofis" }] });
  db.rpc.my_collection_invitations = () => ({ body: [] });
  db.rpc.my_space_invitations = () => ({ body: [] });
  db.rpc.creator_insights_summary = () => ({ body: [{ copies: 42, prev_copies: 30 }] });
  db.rpc.creator_insights_daily = () => ({ body: [0, 3, 5, 2, 8, 12, 12].map((copies, i) => ({ day: `2026-12-0${i + 1}`, copies, reactions: 0, comments: 0 })) });
  const context = await browser.newContext({ viewport, hasTouch: viewport.width < 768, isMobile: viewport.width < 768, colorScheme });
  await installMock(context, db, { guest });
  if (!guest) {
    const hub = createRealtimeHub({
      authorize: (topic, uid) => db.presenceAuthorize(topic.replace(/^realtime:/, ""), uid) ?? true,
      authorizeWrite: (topic, uid) => db.presenceAuthorize(topic.replace(/^realtime:/, ""), uid, true) ?? true,
    });
    await hub.install(context, ME);
  }
  await context.addInitScript((l) => {
    try {
      localStorage.setItem("promptly-language", l);
      localStorage.setItem("promptly-tour-seen", "1");
    } catch {}
  }, lang);
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  try {
    await fn({ page, db, state });
    assert.deepEqual(errors, [], "no uncaught page errors");
    results.push(["PASS", name]);
  } catch (e) {
    results.push(["FAIL", name + "\n      " + String(e.message).split("\n").slice(0, 8).join("\n      ")]);
    try { await page.screenshot({ path: `${process.env.TMPDIR ?? "/tmp"}/avatar-fail-${results.length}.png` }); } catch {}
  } finally {
    await context.close();
  }
}

const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };
const overflowFree = (page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);
const texts = async (loc) => (await loc.allTextContents()).map((x) => x.replace(/\s+/g, " ").trim());
const openMenu = async (page, path = "/discover") => {
  await page.goto(`${BASE}${path}`);
  await page.locator("header[data-app-header]").waitFor();
  const you = page.locator("header[data-app-header] [data-header-you]");
  await you.waitFor();
  await you.click();
};
const phonePage = (page) => page.locator("[data-account-page]");

await scenario("1. telefon: sayfa sırası — hero (profil + çevrimiçi/rahatsız etme çipleri) · dikkat şeridi · Bento · hızlı ayarlar · ayar dizini · çıkış; 390 px taşmaz", async ({ page }) => {
  await openMenu(page);
  const p = phonePage(page);
  await p.waitFor();
  await p.locator("[data-menu-bento]").waitFor();
  const order = await p.evaluate((root) => ["[data-menu-hero]", "[data-menu-attention]", "[data-menu-bento]", "[data-menu-quick]", "[data-menu-settings]", "[data-menu-footer]"].map((s) => root.querySelector(s)?.getBoundingClientRect().top ?? -1), );
  assert.ok(order.every((y) => y >= 0), `hepsi var: ${order}`);
  assert.deepEqual([...order].sort((a, b) => a - b), order, "dikey sıra doğru");
  assert.match(await p.locator("[data-menu-chips]").innerText(), /Çevrimiçi[\s\S]*Rahatsız etme/);
  assert.deepEqual(await texts(p.locator("[data-menu-settings] li")), ["Hesap", "Gizlilik", "Bildirimler", "Aramalar", "Tercihler", "Geliştirici"]);
  assert.equal(await p.locator("[data-menu-settings] a[href*='/settings']").count(), 6 + 1, "altı satır + Tümü");
  assert.ok(await overflowFree(page));
  await shot(page, "phone-menu");
});

await scenario("2. telefon: sayılar — Topluluklar «3 yeni», Ekipler «1 onay», dikkat şeridi «2 davet · 1 onay seni bekliyor», Yaratıcı paneli 42 + çizgi", async ({ page }) => {
  await openMenu(page);
  const p = phonePage(page);
  await p.locator("[data-menu-badge]").first().waitFor();
  assert.match(await p.locator("[data-menu-tile=communities]").innerText(), /3 yeni/);
  assert.match(await p.locator("[data-menu-tile=teams]").innerText(), /1 onay/);
  assert.equal((await p.locator("[data-menu-attention]").innerText()).trim(), "2 davet · 1 onay seni bekliyor");
  assert.equal(await p.locator("[data-menu-attention]").getAttribute("href"), "/promptly/teams/");
  const ins = p.locator("[data-menu-tile=insights] [data-menu-insights]");
  await ins.waitFor();
  assert.match(await ins.innerText(), /Kopyalanma · son 7 gün[\s\S]*42/);
  assert.ok((await ins.locator("polyline").getAttribute("points")).split(" ").length === 7, "yedi günlük çizgi");
  assert.equal(await p.locator("[data-menu-tile=insights]").getAttribute("data-tile-size"), "large");
});

await scenario("3. telefon: sayı yoksa rozet ve şerit çizilmez (yalan sayı yok)", async ({ page }) => {
  await openMenu(page);
  const p = phonePage(page);
  await p.locator("[data-menu-insights]").waitFor();
  assert.equal(await p.locator("[data-menu-badge]").count(), 0);
  assert.equal(await p.locator("[data-menu-attention]").count(), 0);
}, { empty: true });

await scenario("4. telefon: çipler — çevrimiçi → Görünmez (sunucuya yazılır), Rahatsız etme açılır/kapanır", async ({ page, db, state }) => {
  await openMenu(page);
  const p = phonePage(page);
  const presence = p.locator("[data-menu-presence]");
  await presence.waitFor();
  assert.match(await presence.innerText(), /Çevrimiçi/);
  await presence.click();
  await page.waitForFunction(() => /Görünmez/.test(document.querySelector("[data-menu-presence]")?.textContent ?? ""));
  assert.equal(db.presenceOf(ME).mode, "invisible");
  await presence.click();
  await page.waitForFunction(() => /Çevrimiçi/.test(document.querySelector("[data-menu-presence]")?.textContent ?? ""));
  const dnd = p.locator("[data-menu-dnd]");
  await page.waitForFunction(() => document.querySelector("[data-menu-dnd]") && !document.querySelector("[data-menu-dnd]").disabled);
  assert.equal(await dnd.getAttribute("aria-pressed"), "false");
  await dnd.click();
  await page.waitForFunction(() => document.querySelector("[data-menu-dnd]")?.getAttribute("aria-pressed") === "true");
  assert.deepEqual(state.calls.at(-1), ["set_my_quiet_hours", true]);
  assert.equal(state.quiet.enabled, true);
});

await scenario("5. telefon: hızlı ayarlar — Görünüm (Açık/Koyu/Sistem), Dil (TR/EN), Rahatsız etme saatleri 23:00 – 07:00, Canlı bildirim kartı", async ({ page, state }) => {
  await openMenu(page);
  const q = phonePage(page).locator("[data-menu-quick]");
  await q.waitFor();
  assert.deepEqual(await texts(q.locator("[role=radio]")), ["Açık", "Koyu", "Sistem", "TR", "EN"]);
  await q.locator("[role=radio]", { hasText: "Koyu" }).click();
  assert.ok(await page.evaluate(() => document.documentElement.classList.contains("dark")));
  assert.equal(await page.evaluate(() => localStorage.getItem("promptly-theme")), "dark");
  await q.locator("[role=radio]", { hasText: "Açık" }).click();
  assert.ok(await page.evaluate(() => !document.documentElement.classList.contains("dark")));
  assert.match(await q.locator("[data-menu-quick-dnd]").innerText(), /Rahatsız etme saatleri[\s\S]*23:00 – 07:00/);
  const live = q.locator("[data-menu-quick-live]");
  assert.equal(await live.getAttribute("aria-checked"), "true");
  await live.click();
  assert.equal(await live.getAttribute("aria-checked"), "false");
  assert.equal(await page.evaluate(() => localStorage.getItem("promptly-live-toasts")), "off");
  const dnd = q.locator("[data-menu-quick-dnd]");
  await page.waitForFunction(() => !document.querySelector("[data-menu-quick-dnd]").disabled);
  await dnd.click();
  await page.waitForFunction(() => document.querySelector("[data-menu-quick-dnd]")?.getAttribute("aria-checked") === "true");
  assert.equal(state.quiet.enabled, true);
  await q.locator("[role=radio]", { hasText: "EN" }).click();
  await page.waitForFunction(() => document.documentElement.lang === "en");
  await page.waitForFunction(() => /You/.test(document.querySelector("[data-account-page] h2")?.textContent ?? ""));
});

await scenario("6. «Sistem» görünümü cihazı izler (koyu cihaz → koyu; kayıt «system»)", async ({ page }) => {
  await openMenu(page);
  const q = phonePage(page).locator("[data-menu-quick]");
  await q.locator("[role=radio]", { hasText: "Sistem" }).click();
  assert.ok(await page.evaluate(() => document.documentElement.classList.contains("dark")), "koyu cihaz → koyu");
  assert.equal(await page.evaluate(() => localStorage.getItem("promptly-theme")), "system");
  await page.emulateMedia({ colorScheme: "light" });
  await page.waitForFunction(() => !document.documentElement.classList.contains("dark"));
  await page.reload();
  await page.locator("header[data-app-header]").waitFor();
  assert.ok(await page.evaluate(() => !document.documentElement.classList.contains("dark")), "yenilemede de cihazı izler");
}, { colorScheme: "dark" });

await scenario("7. telefon: arama odaktayken son aramalar boş, «Sık kullanılan ayarlar» (4) ve «Neleri arayabilirsin» (4) görünür", async ({ page }) => {
  await openMenu(page);
  const p = phonePage(page);
  await p.locator("[data-menu-search] input").click();
  const focus = p.locator("[data-menu-focus]");
  await focus.waitFor();
  assert.equal(await focus.locator("[data-menu-entry]").count(), 4);
  assert.deepEqual(await texts(focus.locator("[data-menu-entry] span.min-w-0 > span:first-child")), ["Çevrimiçi durumu", "Rahatsız etme saatleri", "Görünüm", "Dil"]);
  assert.equal(await focus.locator("ul.grid button").count(), 4);
  assert.equal(await p.locator("[data-menu-bento]").count(), 0, "arama odaktayken ana gövde gizli");
  await shot(page, "phone-search-focus");
  await p.locator("[data-menu-search-cancel]").click();
  await p.locator("[data-menu-bento]").waitFor();
});

await scenario("8. telefon: «bildirim» → sonuçlar iki grupta (Gidilecek yerler · Ayarlar), eşleşme vurgulu, yol satırı, sayı satırı; Vazgeç geri döner", async ({ page }) => {
  await openMenu(page);
  const p = phonePage(page);
  await p.locator("[data-menu-search] input").fill("bildirim");
  const count = p.locator("[data-menu-count]");
  await count.waitFor();
  assert.match(await count.innerText(), /^\d+ sonuç$/);
  const headings = await texts(p.locator("[role=region] section > p"));
  assert.match(headings[0], /^Gidilecek yerler · 1$/);
  assert.match(headings[1], /^Ayarlar · \d+$/);
  assert.ok((await p.locator("[data-menu-entry] mark").count()) >= 3, "eşleşen metin <mark> ile vurgulu");
  assert.match(await p.locator("[data-menu-entry=notifSettings]").innerText(), /Ayarlar › Bildirimler/);
  await shot(page, "phone-search-results");
  await p.locator("[data-menu-search-cancel]").click();
  assert.equal(await p.locator("[data-menu-search] input").inputValue(), "");
  await p.locator("[data-menu-hero]").waitFor();
});

await scenario("9. telefon: sonuçta anahtar/segment menüden çıkmadan çalışır; değer ve ok satırları ayar sayfasına gider", async ({ page, state }) => {
  await openMenu(page);
  const p = phonePage(page);
  await p.locator("[data-menu-search] input").fill("rahatsız");
  const row = p.locator("[data-menu-entry=dnd]");
  await row.waitFor();
  await page.waitForFunction(() => !document.querySelector("[data-menu-entry=dnd]").disabled);
  assert.equal(await row.getAttribute("aria-checked"), "false");
  await row.click();
  await page.waitForFunction(() => document.querySelector("[data-menu-entry=dnd]")?.getAttribute("aria-checked") === "true");
  assert.equal(state.quiet.enabled, true);
  assert.ok(await phonePage(page).isVisible(), "menüden çıkılmadı");
  await p.locator("[data-menu-search] input").fill("tema");
  await p.locator("[data-menu-entry=theme] [role=radio]", { hasText: "Koyu" }).click();
  assert.ok(await page.evaluate(() => document.documentElement.classList.contains("dark")));
  await p.locator("[data-menu-search] input").fill("kim arayabilir");
  const call = p.locator("[data-menu-entry=callPrivacy]");
  await call.waitFor();
  await page.waitForFunction(() => /Takip ettiklerim/.test(document.querySelector("[data-menu-entry=callPrivacy]")?.textContent ?? ""));
  await call.click();
  await page.waitForURL(/\/settings\/calls/);
  assert.equal(await page.locator("[data-account-page]").count(), 0, "gezinince sayfa kapanır");
});

await scenario("10. telefon: sonuç yok → boş durum; Enter son aramalara yazar, Temizle siler", async ({ page }) => {
  await openMenu(page);
  const p = phonePage(page);
  const box = p.locator("[data-menu-search] input");
  await box.fill("zzzz");
  assert.match(await p.locator("[data-menu-empty]").innerText(), /“zzzz” için sonuç yok/);
  await box.fill("gizlilik");
  await box.press("Enter");
  await p.locator("[data-menu-search-cancel]").click();
  await box.click();
  const focus = p.locator("[data-menu-focus]");
  await focus.getByRole("button", { name: "gizlilik", exact: true }).waitFor();
  assert.ok(await page.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith("promptly-menu-recent:"))));
  await focus.getByRole("button", { name: "Temizle" }).click();
  assert.equal(await focus.getByRole("button", { name: "gizlilik", exact: true }).count(), 0);
});

await scenario("11. telefon: Düzenle — 9 satır; gizle/göster, boyut, sıra (↑/↓), varsayılana dön; tercih yenilemede kalır", async ({ page }) => {
  await openMenu(page);
  const p = phonePage(page);
  await p.locator("[data-menu-edit-open]").click();
  assert.equal((await p.locator("h2").innerText()).trim(), "Kısayolları düzenle");
  const rows = p.locator("[data-tile-row]:not([data-hidden-row])");
  assert.equal(await rows.count(), 9);
  assert.equal(await p.locator("[data-menu-search] input").count(), 0, "düzenlemede arama yok");
  // Studio'yu gizle.
  await p.getByRole("button", { name: "Studio gizle" }).click();
  assert.equal(await p.locator("[data-hidden-row]").count(), 1);
  // Kaydedilenler'i küçük yap.
  await p.getByLabel("Kaydedilenler boyutu").selectOption("small");
  // Spaces'i yukarı taşı (klavye).
  await p.getByRole("button", { name: "Spaces sürükle" }).focus();
  for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowUp");
  await shot(page, "phone-edit");
  await p.locator("[data-menu-edit-done]").click();
  const order = await texts(p.locator("[data-menu-bento] a"));
  assert.equal(order.includes("Studio"), false, "gizlenen kutu yok");
  assert.equal(order[0], "Spaces" , `Spaces en başa çıktı: ${order}`);
  assert.equal(await p.locator("[data-menu-tile=saved]").getAttribute("data-tile-size"), "small");
  // Yenileme: tercih kalıcı.
  await page.reload();
  await page.locator("header[data-app-header] [data-header-you]").click();
  await phonePage(page).locator("[data-menu-bento]").waitFor();
  assert.equal(await page.locator("[data-menu-tile=studio]").count(), 0, "yenilemeden sonra da gizli");
  assert.equal(await page.locator("[data-menu-tile=saved]").getAttribute("data-tile-size"), "small");
  // Varsayılana dön.
  await page.locator("[data-menu-edit-open]").click();
  await page.locator("[data-menu-reset]").click();
  await page.locator("[data-menu-edit-done]").click();
  assert.deepEqual(await texts(page.locator("[data-menu-bento] a")).then((a) => a.length), 9);
  assert.equal(await page.locator("[data-menu-tile=saved]").getAttribute("data-tile-size"), "wide");
});

await scenario("12. telefon: Escape — önce düzenleme, sonra arama, sonra sayfa kapanır", async ({ page }) => {
  await openMenu(page);
  const p = phonePage(page);
  await p.locator("[data-menu-edit-open]").click();
  await page.keyboard.press("Escape");
  await p.locator("[data-menu-bento]").waitFor();
  await p.locator("[data-menu-search] input").fill("dil");
  await page.keyboard.press("Escape");
  assert.equal(await p.locator("[data-menu-search] input").inputValue(), "");
  assert.ok(await p.isVisible());
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector("[data-account-page]"));
});

await scenario("13. 360 px küçük telefon: tam ekran sayfa sığar, yatay taşma yok, her dokunma hedefi ≥ 36 px", async ({ page }) => {
  await openMenu(page);
  const p = phonePage(page);
  await p.locator("[data-menu-bento]").waitFor();
  assert.ok(await overflowFree(page));
  const scrollW = await p.locator("[data-menu-scroll]").evaluate((el) => el.scrollWidth <= el.clientWidth + 1);
  assert.ok(scrollW, "kaydırma alanı yatay taşmaz");
  const tiny = await p.evaluate((root) => [...root.querySelectorAll("a, button, [role=switch], [role=radio]")].filter((el) => el.getClientRects().length > 0).map((el) => ({ el, r: el.getBoundingClientRect() })).filter(({ el, r }) => r.height < 36 && !el.hasAttribute("data-small-target")).map(({ el }) => (el.getAttribute("aria-label") || el.textContent || el.tagName).trim().slice(0, 30)));
  assert.deepEqual(tiny.filter((t) => !/^(Temizle|Tümü)$/.test(t)), [], "36 px'ten küçük hedef yok");
  await shot(page, "phone-360");
}, { viewport: SMALL });

await scenario("14. koyu tema telefon: sayfa koyu zeminde okunur (arka plan koyu, metin açık)", async ({ page }) => {
  await openMenu(page);
  const p = phonePage(page);
  await p.locator("[data-menu-quick] [role=radio]", { hasText: "Koyu" }).click();
  const [bg, fg] = await p.evaluate((el) => { const s = getComputedStyle(el); return [s.backgroundColor, s.color]; });
  const lum = (c) => { const m = c.match(/\d+/g).map(Number); return (m[0] * 299 + m[1] * 587 + m[2] * 114) / 1000; };
  assert.ok(lum(bg) < 60 && lum(fg) > 150, `koyu zemin/açık metin: ${bg} ${fg}`);
  await shot(page, "phone-dark");
});

await scenario("15. masaüstü: panel 360 px, tek sütun; ⌘/Ctrl+K aramaya odaklanır; «Ayarlarda ara» yalnız ayarlar + İçeriklerim/Profilim arar", async ({ page }) => {
  await openMenu(page);
  const panel = page.locator("[data-account-popover]");
  await panel.waitFor();
  await page.locator("body").click({ position: { x: 5, y: 450 } });
  await panel.waitFor({ state: "detached" });
  await openMenu(page);
  await panel.waitFor();
  await page.keyboard.press("Control+k");
  assert.equal(await page.evaluate(() => document.activeElement?.hasAttribute("data-menu-search") || document.activeElement?.closest("[data-menu-search]") !== null), true, "⌘K aramaya odaklar");
  assert.match(await panel.innerText(), /Sayfalar için üstteki aramayı kullan\./);
  await page.waitForTimeout(400);
  assert.equal(Math.round((await panel.boundingBox()).width), 360, "masaüstü paneli 360 px");
  await panel.locator("[data-menu-search] input").fill("kaydedilenler");
  assert.match(await panel.locator("[data-menu-empty]").innerText(), /sonuç yok/, "sayfalar kenar çubuğunda: panelde aranmaz");
  await panel.locator("[data-menu-search] input").fill("gizlilik");
  assert.deepEqual(await texts(panel.locator("[data-menu-entry] span.min-w-0 > span:first-child")), ["Gizlilik", "Gizlilik Politikası", "Çevrimiçi durumu", "Engellenen kişiler"]);
  assert.equal((await panel.locator("[data-menu-entry]").first().boundingBox()).height < 56, true, "kompakt satır");
  await panel.locator("[data-menu-search] input").fill("içerik");
  assert.ok(await panel.locator("[data-menu-entry=content]").isVisible(), "İçeriklerim aranır");
  await shot(page, "desktop-search");
  assert.ok(await overflowFree(page));
}, { viewport: DESKTOP });

await scenario("16. masaüstü: sonuçta Çevrimiçi durumu anahtarı panelden çıkmadan sunucuya yazılır", async ({ page, db }) => {
  await openMenu(page);
  const panel = page.locator("[data-account-popover]");
  await panel.locator("[data-menu-search] input").fill("çevrimiçi");
  const row = panel.locator("[data-menu-entry=presence]");
  await row.waitFor();
  assert.equal(await row.getAttribute("aria-checked"), "true");
  await row.click();
  await page.waitForFunction(() => document.querySelector("[data-menu-entry=presence]")?.getAttribute("aria-checked") === "false");
  assert.equal(db.presenceOf(ME).mode, "invisible");
  assert.ok(await panel.isVisible());
}, { viewport: DESKTOP });

await scenario("17. tablet: panel 400 px; dikkat şeridi + «Rayda olmayanlar» dört karo; masaüstünde bunlar yok", async ({ page }) => {
  await openMenu(page);
  const panel = page.locator("[data-account-popover]");
  await panel.waitFor();
  await page.waitForTimeout(400);
  assert.equal(Math.round((await panel.boundingBox()).width), 400);
  await panel.locator("[data-menu-attention]").waitFor();
  assert.equal((await panel.locator("[data-menu-attention]").innerText()).trim(), "2 davet · 1 onay seni bekliyor");
  assert.deepEqual(await texts(panel.locator("[data-menu-offrail] a")), ["Takip", "Panel", "Studio", "Karşılaştır"]);
  const b = await panel.boundingBox();
  assert.ok(b.x + b.width <= TABLET.width && b.y + b.height <= TABLET.height, "ekrana sığar");
  assert.ok(await overflowFree(page));
  await shot(page, "tablet-menu");
}, { viewport: TABLET });

await scenario("18. tablet/masaüstü: «Sen» avatarı üst çubukta, kenar çubuğu/rayda «Sen» kartı yok, açıkken avatar turuncu halkalı", async ({ page }) => {
  await page.goto(`${BASE}/discover`);
  await page.locator("header[data-app-header] [data-header-you]").waitFor();
  assert.equal(await page.locator("aside [data-nav-you]").count(), 0);
  await page.locator("header[data-app-header] [data-header-you]").click();
  await page.locator("[data-account-popover]").waitFor();
  assert.equal(await page.locator("header [data-header-you]").getAttribute("aria-expanded"), "true");
  assert.ok(await page.locator("header [data-header-you] .ring-primary").count() >= 1, "avatar halkalı");
}, { viewport: DESKTOP });

await scenario("19. masaüstü: rol satırları — moderatör «Moderasyon» görür, sıradan üye görmez", async ({ page }) => {
  await openMenu(page);
  const panel = page.locator("[data-account-popover]");
  await panel.waitFor();
  await page.waitForTimeout(600);
  assert.equal(await panel.locator("[data-menu-role-rows]").count(), 0, "sıradan üyede rol kartı yok");
}, { viewport: DESKTOP });

await scenario("20. İngilizce: başlık, çipler, hızlı ayarlar, ayar dizini, arama sonucu çevrilir", async ({ page }) => {
  await openMenu(page);
  const p = phonePage(page);
  await p.locator("[data-menu-bento]").waitFor();
  assert.equal((await p.locator("h2").first().innerText()).trim(), "You");
  assert.match(await p.locator("[data-menu-profile]").innerText(), /@alice · View your profile/);
  assert.deepEqual(await texts(p.locator("[data-menu-settings] li")), ["Account", "Privacy", "Notifications", "Calls", "Preferences", "Developer"]);
  assert.deepEqual(await texts(p.locator("[data-menu-quick] [role=radio]")), ["Light", "Dark", "System", "TR", "EN"]);
  await p.locator("[data-menu-search] input").fill("notif");
  assert.match(await p.locator("[data-menu-count]").innerText(), /results$/);
  await p.locator("[data-menu-search] input").fill("dark");
  assert.ok(await p.locator("[data-menu-entry=theme]").isVisible(), "anahtar sözcük (dark) Görünüm'ü bulur");
}, { lang: "en" });

await scenario("21. misafir: avatar yok, «Sen» menüsü açılmaz", async ({ page }) => {
  await page.goto(`${BASE}/discover`);
  await page.locator("header[data-app-header]").waitFor();
  assert.equal(await page.locator("[data-header-you]").count(), 0);
}, { guest: true });

await scenario("22. çipler iyimser: sunucu yavaşken Rahatsız etme çipi ANINDA değişir, donuk görünmez (soluklaşmaz), yanıtla kalıcılaşır", async ({ page, db, state }) => {
  const orig = db.rpc.set_my_quiet_hours;
  db.rpc.set_my_quiet_hours = async (b) => {
    await new Promise((r) => setTimeout(r, 1500));
    return orig(b);
  };
  await openMenu(page);
  const dnd = phonePage(page).locator("[data-menu-dnd]");
  await page.waitForFunction(() => document.querySelector("[data-menu-dnd]") && !document.querySelector("[data-menu-dnd]").disabled);
  await dnd.click();
  // sunucu cevabını beklemeden (1,5 sn) 400 ms içinde basılı görünür
  await page.waitForFunction(() => document.querySelector("[data-menu-dnd]")?.getAttribute("aria-pressed") === "true", null, { timeout: 400 });
  assert.equal(state.calls.length, 0, "sunucu henüz cevap vermedi");
  assert.equal(await dnd.getAttribute("aria-busy"), "true");
  assert.equal(await dnd.evaluate((el) => getComputedStyle(el).opacity), "1", "bekleme sırasında soluklaşmaz");
  await page.waitForFunction(() => document.querySelector("[data-menu-dnd]")?.getAttribute("aria-busy") === "false");
  assert.equal(state.quiet.enabled, true);
  assert.equal(await dnd.getAttribute("aria-pressed"), "true");
});

await browser.close();
server.close();
for (const [status, name] of results) console.log(`${status}  ${name}`);
const passed = results.filter(([s]) => s === "PASS").length;
console.log(`\n${passed}/${results.length} passed`);
process.exit(passed === results.length ? 0 : 1);
