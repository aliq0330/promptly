// Ayarlar ana listesi + alt sayfaları (docs/history/318-*): /settings = kategori satırları; /settings/{account,privacy,preferences,developer,legal,danger} = ayrıntı.
// Ağ taklitli; gerçek Supabase'e / claude.ai'a KARŞI DENENMEDİ. Sınananlar: ana liste, her satırın doğru alt sayfaya gitmesi, "← Ayarlar" dönüşü, hesap formlarının istemci doğrulaması,
// gizlilik seçimi, tercih (dil), yasal bağlantılar, hesap silme düğmesinin kilidi, Geliştirici sayfasının güncel rehberi (adres, "Oturum açma yok", Bearer uyarısı), iki dil, taşma.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { serve } from "./server.mjs";
import { createDb, installMock } from "./mock.mjs";

const PORT = 4208;
const BASE = `http://localhost:${PORT}/promptly`;
const server = await serve(PORT);
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined, args: ["--no-sandbox"] });
const results = [];
const ONLY = process.env.ONLY ?? "";
const MCP_ME = "https://example.supabase.co/functions/v1/mcp/me";

async function scenario(name, fn, { viewport = { width: 1280, height: 900 }, lang = "tr", path = "/settings/" } = {}) {
  if (ONLY && !name.startsWith(ONLY)) return;
  const db = createDb();
  db.rpc.list_my_api_tokens = () => ({ body: [] });
  db.rpc.list_my_oauth_grants = () => ({ body: [] });
  const context = await browser.newContext({ viewport });
  await installMock(context, db, {});
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: `http://localhost:${PORT}` }).catch(() => {});
  await context.addInitScript((l) => { try { localStorage.setItem("promptly-language", l); localStorage.setItem("promptly-tour-seen", "1"); localStorage.setItem("promptly-terms-notice", "2026-11-01"); } catch {} }, lang);
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  try {
    await page.goto(BASE + path);
    await fn({ page, db });
    assert.deepEqual(errors, [], "no uncaught page errors");
    results.push(["PASS", name]);
  } catch (e) {
    results.push(["FAIL", name + "\n      " + String(e.message).split("\n").slice(0, 8).join("\n      ")]);
    try { await page.screenshot({ path: `${process.env.TMPDIR ?? "/tmp"}/settings-fail-${results.length}.png` }); } catch {}
  } finally { await context.close(); }
}

const hub = (page) => page.getByRole("navigation", { name: "Ayar bölümleri" });
const overflowFree = (page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);
const shot = async (page, name) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true }); };

await scenario("1 the hub is a short list: six categories with a one-line description each, no forms; sign-out below", async ({ page }) => {
  await page.locator("h1", { hasText: "Ayarlar" }).first().waitFor({ state: "attached" });
  const rows = [
    ["Hesap", "/settings/account", /Kullanıcı adı, e-posta ve şifre/],
    ["Gizlilik", "/settings/privacy", /kimin mesaj atabileceği/],
    ["Tercihler", "/settings/preferences", /Görünüm, dil/],
    ["Geliştirici", "/settings/developer", /Claude, ChatGPT/],
    ["Yasal", "/settings/legal", /Kullanım Koşulları ve Gizlilik/],
    ["Tehlikeli bölge", "/settings/danger", /Geri alınamayan/],
  ];
  for (const [title, href, hint] of rows) {
    const link = hub(page).getByRole("link", { name: new RegExp(`^${title}`) });
    assert.match(await link.getAttribute("href"), new RegExp(`${href}/?$`), title);
    assert.match(await link.innerText(), hint, title);
  }
  assert.equal(await page.locator("form").count(), 0, "the hub itself has no forms");
  await page.getByRole("button", { name: "Çıkış yap" }).waitFor();
  await shot(page, "settings-hub");
});

await scenario("2 every row opens its own sub-page with a title and a back link that returns to the hub", async ({ page }) => {
  for (const [row, title] of [["Hesap", "Hesap"], ["Gizlilik", "Gizlilik"], ["Tercihler", "Tercihler"], ["Geliştirici", "Geliştirici"], ["Yasal", "Yasal"], ["Tehlikeli bölge", "Tehlikeli bölge"]]) {
    await hub(page).getByRole("link", { name: new RegExp(`^${row}`) }).click();
    await page.getByRole("heading", { name: title, level: 1 }).waitFor();
    await page.locator("[data-settings-back]").click();
    await page.waitForURL(/\/settings\/?$/);
    await page.locator("h1", { hasText: "Ayarlar" }).first().waitFor({ state: "attached" });
  }
});

await scenario("3 account: username, email and password cards; a mismatching password is refused in the browser", async ({ page }) => {
  await page.getByRole("heading", { name: "Kullanıcı adı", level: 3 }).waitFor();
  await page.getByRole("heading", { name: "E-posta değiştir", level: 3 }).waitFor();
  await page.getByRole("heading", { name: "Şifre değiştir", level: 3 }).waitFor();
  await page.getByLabel("Yeni şifre", { exact: true }).fill("abcdef1");
  await page.getByLabel(/Yeni şifre \(tekrar\)|Yeni şifreyi doğrula|Yeni şifre tekrar/).fill("abcdef2");
  await page.getByRole("button", { name: "Şifreyi güncelle" }).click();
  await page.getByText(/eşleşmiyor/).waitFor();
}, { path: "/settings/account/" });

await scenario("4 privacy: message permission + blocked users; the blocked page goes back to Privacy", async ({ page }) => {
  await page.getByRole("radiogroup", { name: "Mesaj gizliliği" }).waitFor();
  const blocked = page.getByRole("link", { name: /Engellenen/ }).first();
  assert.match(await blocked.getAttribute("href"), /\/settings\/blocked\/?$/);
  await blocked.click();
  await page.waitForURL(/\/settings\/blocked\/?$/);
  const back = page.getByRole("link", { name: "Ayarlara dön" });
  assert.match(await back.getAttribute("href"), /\/settings\/privacy\/?$/);
}, { path: "/settings/privacy/" });

await scenario("5 preferences: appearance, language (switching to English relabels the page), tour", async ({ page }) => {
  await page.getByRole("heading", { name: "Tercihler", level: 1 }).waitFor();
  // One palette (docs/history/342-*): only the mode is a choice — no palette swatches, no palette attribute.
  assert.equal(await page.getByText("Renk teması").count(), 0, "the palette picker is gone");
  assert.equal(await page.evaluate(() => document.documentElement.hasAttribute("data-palette")), false);
  await page.getByRole("radio", { name: "Koyu" }).click();
  assert.equal(await page.evaluate(() => document.documentElement.classList.contains("dark")), true, "dark mode applies");
  await page.getByRole("radio", { name: "Açık" }).click();
  assert.equal(await page.evaluate(() => document.documentElement.classList.contains("dark")), false);
  await page.getByRole("radio", { name: "English" }).click();
  await page.getByRole("heading", { name: "Preferences", level: 1 }).waitFor();
}, { path: "/settings/preferences/" });

await scenario("6 legal: both rows lead to the public pages", async ({ page }) => {
  const rows = page.locator("section[aria-labelledby=settings-legal]");
  assert.match(await rows.getByRole("link", { name: /Kullanım Koşulları/ }).getAttribute("href"), /\/terms\/?$/);
  assert.match(await rows.getByRole("link", { name: /Gizlilik Politikası/ }).getAttribute("href"), /\/privacy\/?$/);
}, { path: "/settings/legal/" });

await scenario("7 danger: deleting the account stays locked until the username is typed", async ({ page }) => {
  const button = page.getByRole("button", { name: "Hesabımı kalıcı olarak sil" });
  await button.waitFor();
  assert.equal(await button.isDisabled(), true);
}, { path: "/settings/danger/" });

await scenario("8 developer: the guide is a wizard — pick a route, one step at a time; OAuth route shows the address + the form sketch; keys + connected apps + docs link below", async ({ page, db }) => {
  const guide = page.locator("[data-dev-connect]");
  await guide.waitFor();
  const oauthTile = guide.getByRole("radio", { name: /İzin vererek bağlan/ });
  assert.equal(await oauthTile.getAttribute("aria-checked"), "true", "the grant-access route is selected first");
  await guide.getByText("Deneysel", { exact: true }).waitFor();
  await guide.getByText("Adım 1 / 5").waitFor();
  assert.equal(await guide.getByRole("button", { name: "Geri" }).isDisabled(), true, "no Back on the first step");
  await guide.getByRole("button", { name: /Sonraki adım/ }).click();
  await guide.getByRole("button", { name: /Sonraki adım/ }).click();
  await guide.getByText("Adım 3 / 5").waitFor();
  await guide.locator("pre", { hasText: new RegExp(`^${MCP_ME.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}$`) }).waitFor();
  await guide.locator("[data-guide-sketch]").waitFor();
  await guide.getByText(/Client ID.*Secret.*boş/).first().waitFor();
  assert.match(await page.getByRole("link", { name: /Geliştirici belgeleri/ }).first().getAttribute("href"), /\/developers\/?$/);
  assert.equal(await page.getByText(/henüz yayında değil/).count(), 0, "no stale preview note");
  assert.ok(!(await page.locator("body").innerText()).match(/pmt_[A-Za-z0-9_-]{43}/), "no real-looking key on the page");
  void db;
  await shot(page, "settings-developer");
}, { path: "/settings/developer/ai/" });

await scenario("8a developer hub: four ways to connect as tiles, one access list, a docs row; each tile opens its own sub-page with a way back", async ({ page }) => {
  await page.getByRole("heading", { name: "Geliştirici", level: 1 }).waitFor();
  const tiles = page.locator("[data-developer-tile]");
  const order = (await tiles.evaluateAll((els) => els.map((e) => e.getAttribute("data-developer-tile")))).filter((id) => id !== "telegram");
  assert.deepEqual(order, ["ai", "extension", "api"], "the Telegram tile only shows when the bot is configured at build time");
  await page.locator("[data-access-list]").getByRole("heading", { name: "Erişimlerim" }).waitFor();
  await page.locator("[data-permission-legend]").getByText("Okuma", { exact: true }).waitFor();
  const hubText = await page.locator("main").innerText();
  assert.ok(!/\{\{?\w+\}\}?/.test(hubText), "no unfilled {placeholder} on the hub");
  assert.ok(!/devSettings\./.test(hubText), "no raw translation keys on the hub");
  assert.equal(await page.locator("[data-dev-connect]").count(), 0, "the wizard is not on the hub any more");
  assert.equal(await page.locator("[data-api-keys]").count(), 0, "the key form is not on the hub any more");
  assert.match(await page.getByRole("link", { name: /Geliştirici belgeleri/ }).first().getAttribute("href"), /\/developers\/?$/);
  for (const [tile, marker] of [["ai", "[data-dev-connect]"], ["extension", "[data-extension-card]"], ["api", "[data-api-keys]"]]) {
    await page.locator(`[data-developer-tile='${tile}']`).click();
    await page.locator(marker).waitFor();
    await page.locator("[data-settings-back]").click();
    await page.locator("[data-access-list]").waitFor();
  }
}, { path: "/settings/developer/" });

await scenario("8b developer: the key route walks to 'Oturum açma yok', the header name, the Bearer value + warning, and ends with a done note", async ({ page }) => {
  const guide = page.locator("[data-dev-connect]");
  await guide.getByRole("radio", { name: /Anahtarla bağlan/ }).click();
  await guide.getByText("Adım 1 / 8").waitFor();
  await guide.getByRole("link", { name: "Anahtarlarım'a git" }).waitFor();
  const overview = guide.locator("[data-guide-overview]");
  assert.equal(await overview.count(), 8);
  await overview.nth(4).click();
  await guide.getByRole("heading", { name: /«Oturum açma yok» seç/ }).waitFor();
  await overview.nth(5).click();
  await guide.locator("pre", { hasText: /^Authorization$/ }).waitFor();
  await overview.nth(6).click();
  await guide.locator("pre", { hasText: /^Bearer pmt_/ }).waitFor();
  await guide.getByText(/«Bearer» kelimesini ve ardındaki boşluğu unutma/).waitFor();
  assert.equal(await overview.nth(0).getAttribute("data-guide-overview"), "done");
  assert.equal(await overview.nth(6).getAttribute("data-guide-overview"), "current");
  assert.equal(await overview.nth(7).getAttribute("data-guide-overview"), "todo");
  await guide.getByRole("button", { name: /Sonraki adım/ }).click();
  await guide.getByText("Adım 8 / 8").waitFor();
  await guide.getByRole("status").getByText(/Bitti\. Anahtarı kimseyle paylaşma/).waitFor();
  await guide.getByRole("button", { name: "Baştan göster" }).click();
  await guide.getByText("Adım 1 / 8").waitFor();
  await guide.getByRole("radio", { name: /İzin vererek bağlan/ }).click();
  await guide.getByText("Adım 1 / 5").waitFor();
}, { path: "/settings/developer/ai/" });

await scenario("9 developer: the address copy button copies the personal MCP address", async ({ page }) => {
  const guide = page.locator("[data-dev-connect]");
  await guide.getByRole("button", { name: /Sonraki adım/ }).click();
  await guide.getByRole("button", { name: /Sonraki adım/ }).click();
  await guide.getByRole("button", { name: /Kopyala: Kişisel bağlayıcı adresi/ }).click();
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), MCP_ME);
}, { path: "/settings/developer/ai/" });

await scenario("10 English: hub and developer guide use English labels", async ({ page }) => {
  await page.getByRole("heading", { name: "Settings", level: 1 }).waitFor();
  await page.getByRole("navigation", { name: "Settings sections" }).getByRole("link", { name: /^Developer/ }).click();
  await page.getByRole("heading", { name: "Developer", level: 1 }).waitFor();
  await page.locator("[data-access-list]").getByRole("heading", { name: "My access" }).waitFor();
  await page.locator("[data-developer-tile='ai']").click();
  const guide = page.locator("[data-dev-connect]");
  await guide.getByText("Connect by granting access").waitFor();
  await guide.getByText("Experimental", { exact: true }).waitFor();
  await guide.getByText("Step 1 / 5").waitFor();
  await guide.getByRole("radio", { name: /Connect with a key/ }).click();
  await guide.locator("[data-guide-overview]").nth(6).click();
  await guide.getByText(/Don't forget the word “Bearer”/).waitFor();
}, { lang: "en" });

await scenario("11 phone: the hub and the developer page do not overflow sideways", async ({ page }) => {
  await page.locator("h1", { hasText: "Ayarlar" }).first().waitFor({ state: "attached" });
  assert.ok(await overflowFree(page));
  await page.goto(BASE + "/settings/developer/");
  await page.locator("[data-access-list]").waitFor();
  assert.ok(await overflowFree(page));
  await shot(page, "settings-developer-phone");
  await page.goto(BASE + "/settings/developer/ai/");
  await page.locator("[data-dev-connect]").waitFor();
  assert.ok(await overflowFree(page), "the wizard page does not overflow either");
}, { viewport: { width: 390, height: 844 } });

await scenario("12 an old #settings-developer link still opens the hub (no crash)", async ({ page }) => {
  await page.locator("h1", { hasText: "Ayarlar" }).first().waitFor({ state: "attached" });
}, { path: "/settings/#settings-developer" });

// Alt alta gelen kartlar birbirine YAPIŞMAZ (Gizlilik → Engellenenler ve Geliştirici → belgeler etiketsiz `SettingsLinkCard` olduğu için üstteki karta değiyordu).
await scenario("13 stacked cards never touch: Privacy, Developer and the other settings pages keep a gap between consecutive cards", async ({ page, db }) => {
  const key = (n) => ({ id: "k" + n, name: "Anahtar " + n, prefix: "pmt_Zz9y", scopes: ["read"], kind: "user", created_at: new Date(Date.now() - 864e5).toISOString(), expires_at: null, last_used_at: null, revoked_at: null });
  for (const withRows of [false, true]) {
    db.rpc.list_my_api_tokens = () => ({ body: withRows ? [key(1), key(2)] : [] });
    for (const path of ["/settings/", "/settings/privacy/", "/settings/developer/", "/settings/preferences/", "/settings/calls/", "/settings/legal/", "/settings/danger/", "/settings/notifications/"]) {
      await page.goto(BASE + path);
      await page.locator("h1").first().waitFor({ state: "attached" });
      await page.waitForTimeout(900);
      const touching = await page.evaluate(() => {
        const cards = Array.from(document.querySelectorAll(".sx-set-card, [data-access-list] ul")).filter((el) => el.getBoundingClientRect().height > 0);
        const bad = [];
        for (let i = 0; i < cards.length; i += 1) for (let j = 0; j < cards.length; j += 1) {
          const a = cards[i], b = cards[j];
          if (i === j || a.contains(b) || b.contains(a)) continue;
          const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
          const gap = rb.top - ra.bottom;
          const overlap = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
          if (gap >= -1.5 && gap < 8 && overlap > 0.6 * Math.min(ra.width, rb.width)) bad.push(`${(a.textContent ?? "").trim().slice(0, 24)} | ${(b.textContent ?? "").trim().slice(0, 24)} gap=${Math.round(gap)}`);
        }
        return bad;
      });
      assert.deepEqual(touching, [], `${path}: cards touch`);
    }
  }
}, { viewport: { width: 390, height: 844 } });

// Bölüm başlığı (`.sx-set-label`) kendinden önceki bloğa YAPIŞMAZ: "Erişimlerim" (margin: 0 + üst boşluksuz bölüm) tile'lara, "Telegram botu" sayfa başlık çubuğuna değiyordu.
await scenario("14 section labels keep a gap from the block above (Developer: Erişimlerim; Telegram page), with real data", async ({ page, db }) => {
  const ago = (d) => new Date(Date.now() - d * 864e5).toISOString();
  db.rpc.list_my_api_tokens = () => ({ body: [{ id: "k1", name: "Otomasyon", prefix: "pmt_5acl", scopes: ["read", "write"], kind: "user", created_at: ago(6), expires_at: null, last_used_at: ago(0), revoked_at: null }] });
  db.rpc.list_my_oauth_grants = () => ({ body: [{ id: "g1", client_name: "Claude", redirect_host: "claude.ai", scopes: ["read"], created_at: ago(5), last_used_at: ago(1) }] });
  db.rpc.list_my_telegram_links = () => ({ body: [{ id: "t1", telegram_username: "aliq03", telegram_name: "Ali", scopes: ["read"], notify_weekly: false, notify_activity: false, created_at: ago(6), last_used_at: ago(0) }] });
  for (const path of ["/settings/developer/", "/settings/developer/telegram/", "/settings/developer/api/", "/settings/developer/extension/", "/settings/privacy/", "/settings/notifications/"]) {
    await page.goto(BASE + path);
    await page.locator("h1").first().waitFor({ state: "attached" });
    await page.waitForTimeout(900);
    const tight = await page.evaluate(() => {
      const visible = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden"; };
      const bad = [];
      for (const label of document.querySelectorAll(".sx-set-label")) {
        if (!visible(label)) continue;
        let el = label, prev = null;
        for (let d = 0; d < 6 && el && el !== document.body; d += 1) {
          let p = el.previousElementSibling;
          while (p && (!visible(p) || ["absolute", "fixed"].includes(getComputedStyle(p).position))) p = p.previousElementSibling;
          if (p) { prev = p; break; }
          el = el.parentElement;
        }
        if (!prev) continue;
        const gap = label.getBoundingClientRect().top - prev.getBoundingClientRect().bottom;
        if (gap < 12) bad.push(`${(label.textContent ?? "").trim()} gap=${Math.round(gap)}`);
      }
      return bad;
    });
    assert.deepEqual(tight, [], `${path}: section label hugs the block above`);
  }
}, { viewport: { width: 390, height: 844 } });

await server.close();
await browser.close();
const failed = results.filter(([s]) => s === "FAIL");
for (const [s, n] of results) console.log(s, n);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
