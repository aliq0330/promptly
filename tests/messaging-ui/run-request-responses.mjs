// İstek yanıtları (docs/history/497-*): Üste çıkar oyu, sıralama, "Karşılaştırmaya ekle" + alt çubuk, istek sahibinin seçim ekranı (onay penceresi + not),
// seçilen yanıt kartı. Ağ taklitli; gerçek Supabase'e KARŞI DENENMEDİ — hak sınırı, kimin oy verebileceği ve seçim kuralları SUNUCU kuralıdır
// (supabase/tests/request-response-boosts.sql). Burada yalnız istemci davranışı sınanır: RPC gövdeleri, iyimser güncelleme + geri alma, sıralamanın
// oy verince KAYMAMASI, sunucu hata kodunun çevrilmiş mesajı, karşılaştırma adresi, iki dil, telefonda taşma.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { serve } from "./server.mjs";
import { createDb, installMock, U } from "./mock.mjs";
import { setupCommunities } from "./mock-communities.mjs";
import { PAGES, ID, svg, installDetailData } from "./detail-fixtures.mjs";

const PORT = Number(process.env.PORT ?? 4343);
const BASE = `http://localhost:${PORT}/promptly`;
const server = await serve(PORT);
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined, args: ["--no-sandbox"] });
const results = [];
const ONLY = process.env.ONLY ?? "";
const SHOTS = process.env.SHOTS ?? "";

const A = [1, 2, 3, 4].map((n) => `c0000000-0000-4000-8000-00000000000${n}`);
const AUTHORS = [U.bob, U.dave, U.amy, U.zed];
const TITLES = ["Sisin içindeki fener", "Sıcak ışık, soğuk deniz", "Gece nöbeti", "Mono sis"];
const author = (u) => ({ id: u.id, username: u.username, display_name: u.display_name, avatar_url: null, cover_url: null, bio: "", website: null, follower_count: 3, following_count: 2, created_at: "2026-01-01T00:00:00Z", interests: [] });
const COPIES = [10, 3, 40, 1];

const answerRow = (i) => ({
  id: A[i], title: TITLES[i], description: "d", prompt_text: `lighthouse prompt number ${i + 1}, foggy shore at dusk`, tool: null, tools: [], content_type: "image", category: "image-3d", subcategory: null,
  status: "published", origin_type: "request_response", request_id: ID.request, like_count: i, save_count: 0, comment_count: 0, created_at: `2026-09-2${i + 1}T10:00:00Z`, copy_count: COPIES[i],
  show_on_profile: false, requires_reference_image: false, requires_reference_video: false, requires_reference_audio: false, visibility: "public", deleted_at: null, community_id: null,
  profiles: author(AUTHORS[i]), prompt_media: [{ id: `m${i}`, url: svg(["#34506b", "#6b4a3a", "#1f2a44", "#9aa1a6"][i], "#d9d2c3", 1200, 900), width: 1200, height: 900, alt: TITLES[i], position: 0 }], prompt_tags: [],
});

const requestRow = (owner, state) => ({
  id: ID.request, title: "Sisli sahilde terk edilmiş deniz feneri", description: "Sinematik, sisli bir akşam.", creative_direction: "", preferred_tool: null, tools: [], content_type: "image", category: "image-3d", subcategory: null,
  reference_image_url: null, reference_image_width: null, reference_image_height: null, status: state.selected ? "answered" : "open", selected_response_prompt_id: state.selected, selection_note: state.note,
  response_count: 4, like_count: 0, comment_count: 0, created_at: "2026-09-20T10:00:00Z", deleted_at: null, is_draft: false, visibility: "public", community_id: null, team_file_id: null,
  profiles: author(owner), prompt_request_tags: [], prompt_request_media: [],
});

/** Sunucu taklidi: oylar (kişi başına 3 hak), seçim + not; RPC çağrıları `calls`'a yazılır. */
function server_(initialCounts = [5, 9, 2, 0], { owner = U.carol } = {}) {
  const s = { counts: [...initialCounts], mine: new Set(), failNextBoost: null, boostCalls: [], selectCalls: [], stateCalls: 0, selected: null, note: null, owner, boostState: true };
  return {
    s,
    install(db) {
      db.rpc.request_response_boost_state = () => {
        s.stateCalls += 1;
        if (!s.boostState) return { status: 404, body: { message: "function not found" } };
        return { body: A.map((id, i) => ({ prompt_id: id, boost_count: s.counts[i], my_boost: s.mine.has(id) })) };
      };
      db.rpc.set_response_boost = (body) => {
        s.boostCalls.push(body);
        if (s.failNextBoost) { const message = s.failNextBoost; s.failNextBoost = null; return { status: 400, body: { message } }; }
        const i = A.indexOf(body.p_prompt_id);
        if (body.p_on && !s.mine.has(body.p_prompt_id)) {
          if (s.mine.size >= 3) return { status: 400, body: { message: "boost_limit" } };
          s.mine.add(body.p_prompt_id); s.counts[i] += 1;
        } else if (!body.p_on && s.mine.has(body.p_prompt_id)) { s.mine.delete(body.p_prompt_id); s.counts[i] -= 1; }
        return { body: [{ boost_count: s.counts[i], my_boost: s.mine.has(body.p_prompt_id), rights_left: 3 - s.mine.size }] };
      };
      db.rpc.select_request_response = (body) => {
        s.selectCalls.push(body);
        s.selected = body.p_response_prompt_id; s.note = body.p_response_prompt_id ? (body.p_note ?? null) : null;
        return { body: requestRow(s.owner, s) };
      };
    },
  };
}

async function scenario(name, fn, { viewport = { width: 1280, height: 900 }, lang = "tr", guest = false, owner = false, counts, boosts = true } = {}) {
  if (ONLY && !name.startsWith(ONLY)) return;
  const db = createDb();
  setupCommunities(db);
  const srv = server_(counts, { owner: owner ? U.alice : U.carol });
  srv.s.boostState = boosts;
  srv.install(db);
  const context = await browser.newContext({ viewport });
  await installMock(context, db, { guest });
  await installDetailData(context);
  // Sonradan kaydedilen yol önce çalışır: istek satırı ve yanıt listesi bu senaryonun durumundan gelir.
  await context.route("https://example.supabase.co/rest/v1/**", async (route) => {
    const url = new URL(route.request().url());
    const table = url.pathname.split("/").pop();
    if (route.request().method() !== "GET") return route.fallback();
    if (table === "prompts" && url.searchParams.get("request_id") === `eq.${ID.request}`) {
      return route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify([3, 2, 1, 0].map(answerRow)) });
    }
    if (table === "prompt_requests" && url.searchParams.get("id") === `eq.${ID.request}`) {
      const single = (route.request().headers().accept ?? "").includes("vnd.pgrst.object");
      const row = requestRow(srv.s.owner, srv.s);
      return route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(single ? row : [row]) });
    }
    return route.fallback();
  });
  await context.addInitScript((l) => { try { localStorage.setItem("promptly-language", l); localStorage.setItem("promptly-tour-seen", "1"); } catch {} }, lang);
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  if (process.env.DEBUG) page.on("console", (m) => console.log("console:", m.text().slice(0, 300)));
  try {
    await page.goto(BASE + PAGES.request);
    await page.locator("[data-response-list]").waitFor();
    await fn({ page, s: srv.s, db });
    assert.deepEqual(errors, [], "no uncaught page errors");
    results.push(["PASS", name]);
  } catch (e) {
    results.push(["FAIL", name + "\n      " + String(e.message).split("\n").slice(0, 8).join("\n      ")]);
    try { await page.screenshot({ path: `${process.env.TMPDIR ?? "/tmp"}/pw-fail-${results.length}.png` }); } catch {}
  } finally { await context.close(); }
}

const row = (page, i) => page.locator(`[data-response-row="${A[i]}"]`);
const rowIds = (page) => page.locator("[data-response-row]").evaluateAll((els) => els.map((el) => el.getAttribute("data-response-row")));
const boostBtn = (page, i) => row(page, i).locator("[data-boost-btn]:visible");
const overflowFree = (page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);

await scenario("1. Varsayılan sıra 'Topluluk sırası': oya göre (9, 5, 2, 0); sayılar görünür, hak satırı '0 / 3'", async ({ page }) => {
  await row(page, 0).waitFor();
  assert.deepEqual(await rowIds(page), [A[1], A[0], A[2], A[3]]);
  assert.equal((await boostBtn(page, 1).innerText()).trim(), "9");
  await page.locator("[data-boost-rights]").getByText("0 / 3").waitFor();
  assert.equal(await page.getByRole("radio", { name: "Topluluk sırası" }).getAttribute("aria-checked"), "true");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/responses-desktop.png`, fullPage: true });
});

await scenario("2. Oy ver: RPC p_on=true, sayı +1, düğme basılı, hak '1 / 3'; SATIR YERİNDE KALIR (sıra yalnız sıralama değişince oturur)", async ({ page, s }) => {
  const before = await rowIds(page);
  await boostBtn(page, 2).click(); // 2 oylu yanıt → 3
  await page.waitForFunction(() => document.querySelector("[data-boost-on='true']") !== null);
  assert.deepEqual(s.boostCalls, [{ p_prompt_id: A[2], p_on: true }]);
  assert.equal((await boostBtn(page, 2).innerText()).trim(), "3");
  assert.equal(await boostBtn(page, 2).getAttribute("aria-pressed"), "true");
  await page.locator("[data-boost-rights]").getByText("1 / 3").waitFor();
  assert.deepEqual(await rowIds(page), before, "satır parmağın altından kaymadı");
  await page.getByRole("radio", { name: "En yeni" }).click();
  await page.getByRole("radio", { name: "Topluluk sırası" }).click();
  assert.deepEqual(await rowIds(page), [A[1], A[0], A[2], A[3]], "sıra yeniden oturdu (9, 5, 3, 0)");
});

await scenario("3. Oyu geri al: p_on=false, hak geri gelir", async ({ page, s }) => {
  await boostBtn(page, 0).click();
  await page.waitForFunction(() => document.querySelector("[data-boost-on='true']") !== null);
  await boostBtn(page, 0).click();
  await page.waitForFunction(() => document.querySelector("[data-boost-on='true']") === null);
  assert.deepEqual(s.boostCalls.map((c) => c.p_on), [true, false]);
  await page.locator("[data-boost-rights]").getByText("0 / 3").waitFor();
  assert.equal((await boostBtn(page, 0).innerText()).trim(), "5");
});

await scenario("4. Üç hak bitince diğer yanıtların düğmesi pasif; biri geri alınınca açılır", async ({ page }) => {
  for (const i of [0, 1, 2]) {
    await boostBtn(page, i).click();
    await page.locator("[data-boost-btn][data-boost-on='true']:visible").nth([0, 1, 2].indexOf(i)).waitFor();
  }
  assert.equal(await boostBtn(page, 3).isDisabled(), true);
  assert.equal(await boostBtn(page, 3).getAttribute("title"), "Üste çıkarma hakkın bitti. Önce bir oyunu geri çek.");
  await boostBtn(page, 0).click();
  await page.waitForFunction(() => [...document.querySelectorAll("[data-boost-btn][data-boost-on='true']")].filter((el) => el.offsetParent !== null).length === 2);
  assert.equal(await boostBtn(page, 3).isDisabled(), false);
});

await scenario("5. Sunucu reddederse (boost_limit): çevrilmiş satır içi hata, sayı eski haline döner", async ({ page, s }) => {
  s.failNextBoost = "boost_limit";
  await boostBtn(page, 3).click();
  await page.locator("[data-boost-error]").getByText("Bu istekte üste çıkarma hakkın bitti.").waitFor();
  assert.equal((await boostBtn(page, 3).innerText()).trim(), "0");
  assert.equal(await boostBtn(page, 3).getAttribute("aria-pressed"), "false");
});

await scenario("6. 'Karşılaştırmaya ekle': iki yanıt → alt çubuk; üçüncüsü reddedilir; Karşılaştır adresi a/b + req + tab=outputs", async ({ page }) => {
  await row(page, 0).locator("[data-compare-toggle]").first().click();
  await page.locator("[data-compare-tray]").waitFor();
  await page.locator("[data-compare-tray]").getByText("1 yanıt karşılaştırmada").waitFor();
  assert.equal(await page.locator("[data-compare-open]").isDisabled(), true, "tek yanıtla karşılaştırılamaz");
  await row(page, 2).locator("[data-compare-toggle]").first().click();
  await page.locator("[data-compare-tray]").getByText("2 yanıt karşılaştırmada").waitFor();
  assert.equal(await row(page, 2).locator("[data-compare-toggle]").first().getAttribute("aria-pressed"), "true");
  await row(page, 1).locator("[data-compare-toggle]").first().click();
  await page.getByText("En çok 2 yanıt karşılaştırılabilir").waitFor();
  assert.equal(await row(page, 1).locator("[data-compare-toggle]").first().getAttribute("aria-pressed"), "false");
  await page.locator("[data-compare-open]").click();
  await page.waitForURL(/\/prompts\/compare\/?\?/);
  const params = new URL(page.url()).searchParams;
  assert.equal(params.get("a"), A[0]);
  assert.equal(params.get("b"), A[2]);
  assert.equal(params.get("req"), ID.request);
  assert.equal(params.get("tab"), "outputs");
  await page.locator("[data-compare-request-context]").getByText(/İsteğe dön/).waitFor();
});

await scenario("7. Karşılaştırma seçimi sayfa yenilenince korunur (yalnız kimlikler, sessionStorage)", async ({ page }) => {
  await row(page, 1).locator("[data-compare-toggle]").first().click();
  await page.locator("[data-compare-tray]").waitFor();
  await page.reload();
  await page.locator("[data-compare-tray]").getByText("1 yanıt karşılaştırmada").waitFor();
  const stored = await page.evaluate((id) => sessionStorage.getItem(`promptly-response-compare:${id}`), ID.request);
  assert.deepEqual(JSON.parse(stored), [A[1]]);
});

await scenario("8. Ziyaretçi: oy verince giriş penceresi açılır, RPC çağrılmaz; karşılaştırma yine çalışır", async ({ page, s }) => {
  await boostBtn(page, 0).click();
  await page.getByRole("dialog").waitFor();
  assert.deepEqual(s.boostCalls, []);
  await page.keyboard.press("Escape");
  await row(page, 0).locator("[data-compare-toggle]").first().click();
  await page.locator("[data-compare-tray]").waitFor();
}, { guest: true });

await scenario("9. Okuma başarısızsa (eski veritabanı): Üste çıkar hiç görünmez, sıralama 'En yeni' ile açılır, sayfa çalışır", async ({ page, s }) => {
  assert.equal(await page.locator("[data-boost-btn]").count(), 0);
  assert.equal(await page.getByRole("radio", { name: "Topluluk sırası" }).count(), 0);
  assert.deepEqual(await rowIds(page), [A[3], A[2], A[1], A[0]]);
  assert.ok(s.stateCalls >= 1);
}, { boosts: false });

await scenario("10. İstek sahibi: oy düğmesi yok (yalnız sayı), 'Sana en uygun yanıtı seç' bandı; 'Bunu seç' onay penceresi → not + RPC → seçilen kart", async ({ page, s }) => {
  assert.equal(await page.locator("[data-boost-btn]").count(), 0);
  await page.locator("[data-pick-banner='none']").getByText("Sana en uygun yanıtı seç").waitFor();
  await row(page, 1).locator("[data-pick-btn]").click();
  const dialog = page.locator("[data-response-picker]");
  await dialog.waitFor();
  await dialog.getByText("Yanıt, istek sayfasında en üste çıkar.").waitFor();
  await dialog.locator("[data-selection-note]").fill("  Harika kontrast  ");
  await dialog.locator("[data-pick-confirm]").click();
  await page.locator(`[data-selected-response="${A[1]}"]`).waitFor();
  assert.deepEqual(s.selectCalls, [{ p_request_id: ID.request, p_response_prompt_id: A[1], p_note: "Harika kontrast" }]);
  const card = page.locator(`[data-selected-response="${A[1]}"]`);
  await card.getByText("Harika kontrast").waitFor();
  await card.getByText("Senin seçimin").waitFor();
  await page.locator("[data-pick-banner='done']").getByText("Yanıtını seçtin").waitFor();
  await row(page, 0).locator("[data-pick-btn]").getByText("Bununla değiştir").waitFor();
  assert.equal(await page.locator(`[data-response-row="${A[1]}"]`).count(), 0, "seçilen yanıt kartta, satırlarda yok");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/responses-owner-selected.png`, fullPage: true });
}, { owner: true });

await scenario("11. İstek sahibi: not 300 karakteri aşınca Seç pasif + sayaç; 'Notu düzenle' aynı yanıtı yeni notla gönderir; 'Seçimi kaldır' onayla null gider", async ({ page, s }) => {
  await row(page, 0).locator("[data-pick-btn]").click();
  const dialog = page.locator("[data-response-picker]");
  await dialog.locator("[data-selection-note]").fill("a".repeat(301));
  assert.equal(await dialog.locator("[data-pick-confirm]").isDisabled(), true);
  await dialog.getByText("301 / 300").waitFor();
  await dialog.locator("[data-selection-note]").fill("");
  await dialog.locator("[data-pick-confirm]").click();
  await page.locator(`[data-selected-response="${A[0]}"]`).waitFor();
  assert.deepEqual(s.selectCalls[0], { p_request_id: ID.request, p_response_prompt_id: A[0], p_note: null });
  // Notu düzenle: kartın ⋮ menüsü.
  await page.getByRole("button", { name: "Seçim menüsü" }).click();
  await page.getByRole("menuitem", { name: "Notu düzenle" }).click();
  await page.locator("[data-response-picker] [data-selection-note]").fill("Sonradan yazdım");
  await page.locator("[data-response-picker] [data-pick-confirm]").click();
  await page.locator("[data-selection-note-text]").getByText("Sonradan yazdım").waitFor();
  assert.deepEqual(s.selectCalls[1], { p_request_id: ID.request, p_response_prompt_id: A[0], p_note: "Sonradan yazdım" });
  // Seçimi kaldır.
  await page.locator("[data-pick-remove]").click();
  await page.getByRole("dialog").getByRole("button", { name: "Seçimi kaldır" }).click();
  await page.locator("[data-pick-banner='none']").waitFor();
  assert.deepEqual(s.selectCalls[2], { p_request_id: ID.request, p_response_prompt_id: null, p_note: null });
  assert.equal(await page.locator("[data-selected-response]").count(), 0);
}, { owner: true });

await scenario("12. İngilizce: sıralama, Üste çıkar ve karşılaştırma etiketleri", async ({ page }) => {
  await page.getByRole("radio", { name: "Community order" }).waitFor();
  await page.getByRole("radio", { name: "Most copied" }).waitFor();
  await row(page, 0).getByRole("button", { name: "Add to compare" }).first().waitFor();
  await page.locator("[data-boost-rights]").getByText("Boosts used: 0 / 3").waitFor();
}, { lang: "en" });

await scenario("13. Telefon: her satırda satır altı Üste çıkar + Karşılaştır, taşma yok, dokunma hedefleri ≥ 36 px", async ({ page }) => {
  await page.locator("[data-boost-btn]:visible").first().waitFor();
  assert.equal(await page.locator("[data-boost-btn]:visible").count(), 4);
  assert.equal(await overflowFree(page), true);
  const heights = await page.locator("[data-boost-btn]:visible, [data-compare-toggle]:visible").evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height));
  assert.ok(heights.every((h) => h >= 35.9), `heights ${heights}`);
  await row(page, 0).locator("[data-compare-toggle]").first().click();
  await page.locator("[data-compare-tray]").waitFor();
  assert.equal(await overflowFree(page), true);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/responses-mobile.png`, fullPage: true });
}, { viewport: { width: 390, height: 844 } });

await scenario("14. Telefon, istek sahibi: seçim penceresi alttan açılır, taşma yok", async ({ page }) => {
  await row(page, 0).locator("[data-pick-btn]").click();
  await page.locator("[data-response-picker]").waitFor();
  assert.equal(await overflowFree(page), true);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/responses-owner-mobile.png` });
}, { viewport: { width: 390, height: 844 }, owner: true });

await browser.close();
server.close();
let failed = 0;
for (const [status, name] of results) {
  if (status === "FAIL") failed += 1;
  console.log(`${status === "PASS" ? "✓" : "✗"} ${name}`);
}
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
