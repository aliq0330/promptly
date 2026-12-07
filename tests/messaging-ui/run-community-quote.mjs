// Topluluğu akışta paylaşma + kişilere gönderme (docs/history/537-*): topluluk sayfasının ⋮ menüsü (Akışta gönderi olarak paylaş · Kişilere gönder · Bağlantıyı kopyala),
// paylaşım penceresi (önizleme, not ≤ 500, create_quote('community')), akışta topluluk alıntı kartı (Katıl / İstek gönder), alıntı sayfası, sohbette topluluk kartı.
// Ağ taklitli; gerçek Supabase'e KARŞI DENENMEDİ (kurallar: supabase/tests/community-quotes.sql).
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { serve } from "./server.mjs";
import { createDb, installMock, U } from "./mock.mjs";
import { setupCommunities } from "./mock-communities.mjs";

const PORT = 4345;
const BASE = `http://localhost:${PORT}/promptly`;
const server = await serve(PORT);
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined, args: ["--no-sandbox"] });
const results = [];
const ONLY = process.env.ONLY ?? "";
const C_PUB = "e0000000-0000-4000-8000-0000000000b1"; // herkese açık, ben üye değilim
const C_RES = "e0000000-0000-4000-8000-0000000000b2"; // kapalı, ben üye değilim
const Q_PUB = "a0000000-0000-4000-8000-0000000000c1";
const Q_RES = "a0000000-0000-4000-8000-0000000000c2";
const CONV = "c0000000-0000-4000-8000-0000000000c1";
const calls = (db, table, method) => db.calls.filter((c) => c.table === table && (!method || c.method === method));

const quoteRow = (id, communityId, note) => ({
  id, author_id: U.bob.id, author_username: U.bob.username, author_display_name: U.bob.display_name, author_avatar_url: null,
  content_type: "community", target_id: communityId, note, like_count: 1, comment_count: 0, created_at: "2026-09-21T09:00:00Z", is_liked: false,
});

async function scenario(name, fn, { viewport = { width: 1280, height: 900 }, lang = "tr" } = {}) {
  if (ONLY && !name.startsWith(ONLY)) return;
  const db = createDb();
  setupCommunities(db);
  db.addCommunity(C_PUB, { name: "Tasarım Atölyesi", visibility: "public", myRole: "none", description: "Arayüz promptları üzerine konuşuruz." });
  db.addCommunity(C_RES, { name: "Kapalı Atölye", visibility: "restricted", myRole: "none", description: "Yalnız üyeler." });
  const state = { created: [], quotes: [quoteRow(Q_PUB, C_PUB, "Bakmanı öneririm"), quoteRow(Q_RES, C_RES, "Kapalı ama güzel")] };
  db.rpc.feed_page = (body) => {
    const kinds = body.p_kinds;
    const out = !kinds || kinds.includes("quote") ? state.quotes.map((q) => ({ kind: "quote", id: q.id, created_at: q.created_at, sort_rank: 1 })) : [];
    return { body: out };
  };
  db.rpc.quote_feed_cards = (body) => ({ body: state.quotes.filter((q) => body.p_ids.includes(q.id)) });
  db.rpc.create_quote = (body) => {
    db.calls.push({ method: "RPC", table: "create_quote", body });
    state.created.push(body);
    if (state.created.length > 1) return { status: 400, body: { code: "P0001", message: "already_quoted", details: "", hint: "" } };
    return { body: "a0000000-0000-4000-8000-0000000000c3" };
  };
  const context = await browser.newContext({ viewport, permissions: ["clipboard-read", "clipboard-write"] });
  await installMock(context, db, {});
  await context.addInitScript((l) => { try { localStorage.setItem("promptly-language", l); localStorage.setItem("promptly-tour-seen", "1"); } catch {} }, lang);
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
    try { await page.screenshot({ path: `${process.env.TMPDIR ?? "/tmp"}/cq-fail-${results.length}.png` }); } catch {}
  } finally {
    await context.close();
  }
}

const openCommunity = async (page, id) => { await page.goto(`${BASE}/communities/local?id=${id}`); await page.locator("h1").first().waitFor(); await page.waitForTimeout(250); };
const openMenu = async (page) => { await page.locator("[data-community-menu] button").first().click(); };

await scenario("1. ⋮ menüsü: Akışta gönderi olarak paylaş (vurgulu) · Kişilere gönder · Bağlantıyı kopyala; 'alıntıla' sözcüğü yok", async ({ page }) => {
  await openCommunity(page, C_PUB);
  await openMenu(page);
  const feed = page.locator("[data-menu-item='community-share-feed']");
  await feed.waitFor();
  assert.match(await feed.innerText(), /Akışta gönderi olarak paylaş/);
  await page.locator("[data-menu-item='community-share-people']").getByText("Kişilere gönder").waitFor();
  await page.getByRole("menuitem", { name: /Bağlantıyı kopyala|Link kopyala|Copy link/i }).first().waitFor();
  const text = await page.getByRole("menu").innerText();
  assert.doesNotMatch(text, /alıntıla/i);
});

await scenario("2. Akışta paylaş penceresi: önizleme (kapak + ad + 'Herkese açık · N üye'), not ≤ 500, Paylaş → create_quote('community', id, not) ve 'Gönderiyi aç'", async ({ page, db }) => {
  await openCommunity(page, C_PUB);
  await openMenu(page);
  await page.locator("[data-menu-item='community-share-feed']").click();
  const dialog = page.locator("[data-community-quote]");
  await dialog.waitFor();
  const preview = dialog.locator("[data-community-quote-preview]");
  await preview.getByText("Tasarım Atölyesi").waitFor();
  assert.match(await preview.innerText(), /Herkese açık · \d+ üye|Herkese açık · 1 üye/);
  const note = dialog.locator("[data-community-quote-note]");
  assert.equal(await note.getAttribute("maxlength"), "500");
  await note.fill("Bakmanı öneririm");
  await dialog.locator("[data-community-quote-submit]").click();
  await dialog.locator("[data-community-quote-done]").waitFor();
  const made = calls(db, "create_quote", "RPC");
  assert.equal(made.length, 1);
  assert.deepEqual(made[0].body, { p_content_type: "community", p_content_id: C_PUB, p_note: "Bakmanı öneririm" });
  await dialog.getByRole("link", { name: "Gönderiyi aç" }).waitFor();
});

await scenario("3. Aynı topluluk ikinci kez: sunucunun 'already_quoted' hatası çevrilmiş görünür, pencere açık kalır", async ({ page }) => {
  await openCommunity(page, C_PUB);
  for (let i = 0; i < 2; i += 1) {
    await openMenu(page);
    await page.locator("[data-menu-item='community-share-feed']").click();
    const dialog = page.locator("[data-community-quote]");
    await dialog.waitFor();
    await dialog.locator("[data-community-quote-submit]").click();
    if (i === 0) { await dialog.locator("[data-community-quote-done]").waitFor(); await dialog.getByRole("button", { name: "Kapat" }).click(); await dialog.waitFor({ state: "detached" }); }
    else await dialog.getByText("Bu içeriği son 24 saatte zaten alıntıladın.").waitFor();
  }
});

await scenario("4. Kişilere gönder: Paylaş penceresi yalnız kişi ızgarası + bağlantı (hikâye/Space/koleksiyon yok)", async ({ page, db }) => {
  db.addConv(CONV, U.bob, { texts: [] });
  await openCommunity(page, C_PUB);
  await openMenu(page);
  await page.locator("[data-menu-item='community-share-people']").click();
  const modal = page.locator("[data-share-modal='community']");
  await modal.waitFor();
  await modal.locator("[data-share-preview]").getByText("Tasarım Atölyesi").waitFor();
  assert.equal(await modal.locator("[data-share-to-story]").count(), 0);
  assert.equal(await modal.locator("[data-share-add-to-space]").count(), 0);
  assert.equal(await modal.locator("[data-share-save]").count(), 0);
  assert.equal(await modal.locator("[data-share-export]").count(), 0);
  await modal.locator("[data-share-copy]").waitFor();
});

await scenario("5. Akışta topluluk alıntı kartı: 'Topluluk' etiketi, not, 'Herkese açık · N üye', Katıl → join_community; kapalıda 'İstek gönder' → request_join_community", async ({ page, db }) => {
  await page.goto(`${BASE}/discover`);
  const pub = page.locator("main article").filter({ hasText: "Bakmanı öneririm" }).first();
  await pub.waitFor();
  await pub.locator("[data-quote-note]").waitFor();
  assert.match(await pub.innerText(), /Topluluk/);
  assert.match(await pub.locator("[data-quote-community-facts]").innerText(), /Herkese açık · \d+ üye|Herkese açık · 1 üye/);
  await pub.getByRole("button", { name: /topluluğuna katıl$/ }).click();
  await pub.getByRole("button", { name: /Katıldın/ }).waitFor();
  assert.equal(calls(db, "join_community", "RPC").length, 1);
  // "Katıldın ▾" menüsü kartın altbilgisinin ÜSTÜNDE açılır (beğeni/yorum simgeleri menü satırını örtmez) ve düğme sola yaslıdır.
  const joined = pub.getByRole("button", { name: /Katıldın/ });
  const jb = await joined.boundingBox();
  const cb = await pub.boundingBox();
  assert.ok(jb.x - cb.x < 40, "üyelik düğmesi sola yaslı");
  await joined.click();
  const leave = page.getByRole("menuitem").first();
  await leave.waitFor();
  const onTop = await leave.evaluate((el) => { const r = el.getBoundingClientRect(); const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!hit && el.contains(hit); });
  assert.equal(onTop, true, "menü satırı altbilginin üstünde");
  await page.keyboard.press("Escape");
  const res = page.locator("main article").filter({ hasText: "Kapalı ama güzel" }).first();
  await res.waitFor();
  assert.match(await res.locator("[data-quote-community-facts]").innerText(), /^Kapalı · /);
  await res.getByRole("button", { name: /katılma isteği gönder$/ }).click();
  await res.getByRole("button", { name: /İstek gönderildi/ }).waitFor();
  assert.equal(calls(db, "request_join_community", "RPC").length, 1);
  assert.equal(calls(db, "join_community", "RPC").length, 1, "kapalı topluluğa doğrudan katılım denenmez");
});

await scenario("6. Alıntı sayfası: topluluk kartı + 'Topluluğu aç' bağlantısı; sayfa başlığı topluluk adı", async ({ page }) => {
  await page.goto(`${BASE}/quotes/local?id=${Q_PUB}`);
  await page.locator(`[data-quote-page="${Q_PUB}"]`).waitFor();
  const card = page.locator(`[data-quoted-community="${C_PUB}"]`);
  await card.waitFor();
  assert.match((await card.locator("[data-open-original]").getAttribute("href")) ?? "", /\/communities\/local\/?\?id=e0000000/);
  await card.getByRole("button", { name: /topluluğuna katıl$/ }).waitFor();
  assert.equal(await page.locator("[data-detail-band]").count(), 0);
});

await scenario("7. Sohbette topluluk kartı: paylaşım bloğu karta çevrilir (ham bağlantı yok), Katıl çalışır; erişilemeyen topluluk 'gizli/kaldırılmış'", async ({ page, db }) => {
  db.addConv(CONV, U.bob, { texts: [] });
  const url = (id) => `https://aliq0330.github.io/promptly/communities/local?id=${id}`;
  db.addMessage(CONV, U.bob.id, `Tam aradığın gibi\n\nTasarım Atölyesi\n${url(C_PUB)}`);
  db.addMessage(CONV, U.bob.id, `Gizli Kulüp\n${url("99999999-9999-4999-8999-999999999999")}`);
  await page.goto(`${BASE}/messages/local?id=${CONV}`);
  const card = page.locator("[data-shared-card='ready']").first();
  await card.waitFor();
  await card.getByText("Tasarım Atölyesi").waitFor();
  await page.getByText("Tam aradığın gibi").waitFor();
  assert.equal(await page.locator("[data-chat-scroll]").getByText("communities/local?id=").count(), 0, "ham bağlantı satırı sohbette gösterilmez");
  await card.getByRole("button", { name: /topluluğuna katıl$/ }).click();
  await card.getByRole("button", { name: /Katıldın/ }).waitFor();
  assert.equal(calls(db, "join_community", "RPC").length, 1);
  await page.locator("[data-shared-card='hidden']").first().waitFor();
});

await scenario("8. İngilizce + telefon: menü, pencere ve kart çevrilmiş, yatay taşma yok", async ({ page }) => {
  await openCommunity(page, C_PUB);
  await openMenu(page);
  await page.getByText("Share to the feed as a post").waitFor();
  await page.getByText("Send to people").waitFor();
  await page.locator("[data-menu-item='community-share-feed']").click();
  await page.getByText("Share to your feed").waitFor();
  await page.getByRole("button", { name: "Share", exact: true }).waitFor();
  // Kısa telefonda da (alt kart %75 yükseklikle sınırlı) Paylaş düğmesi ve not alanı kartın İÇİNDE, görünür alanda kalır.
  await page.setViewportSize({ width: 390, height: 640 });
  await page.waitForTimeout(600);
  const fits = await page.evaluate(() => {
    const card = document.querySelector("[data-community-quote]").getBoundingClientRect();
    const inside = (el) => { const r = el.getBoundingClientRect(); return r.top >= card.top - 1 && r.bottom <= card.bottom + 1 && r.bottom <= window.innerHeight; };
    const b = document.querySelector("[data-community-quote-submit]").getBoundingClientRect();
    return { card: [card.top, card.bottom], btn: [b.top, b.bottom], vh: window.innerHeight, submit: inside(document.querySelector("[data-community-quote-submit]")), cardFits: card.bottom <= window.innerHeight };
  });
  assert.equal(fits.submit, true, "Paylaş düğmesi kartın içinde ve görünür " + JSON.stringify(fits));
  assert.equal(fits.cardFits, true);
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), true);
  await page.goto(`${BASE}/discover`);
  const card = page.locator("main article").filter({ hasText: "Bakmanı öneririm" }).first();
  await card.waitFor();
  assert.match(await card.innerText(), /Community/);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), true);
}, { lang: "en", viewport: { width: 390, height: 844 } });

await browser.close();
server.close();
for (const [s, n] of results) console.log(`${s === "PASS" ? "✓" : "✗"} ${n}`);
console.log(`${results.filter((r) => r[0] === "PASS").length}/${results.length} passed`);
process.exit(results.some((r) => r[0] === "FAIL") ? 1 : 0);
