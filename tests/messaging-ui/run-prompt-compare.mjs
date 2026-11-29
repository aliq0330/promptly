// Prompt Compare (docs/history/491-*): /prompts/compare. Ağ taklitli; gerçek Supabase'e ve gerçek AI sağlayıcısına KARŞI DENENMEDİ — RLS/erişim koruması
// `supabase/tests/prompt-comparisons.sql`'dedir, diff/metrik/yapı/DNA/AI ayrıştırma kuralları `src/lib/prompt-compare/compare.test.ts`'tedir. Burada yalnız istemci davranışı
// sınanır: deep-link, iki prompt + fark, üç diff görünümü, alt analiz sekmeleri, erişim hatası, sürüm sekmesi, AI değerlendirme (anahtar/önbellek/hata), Smart Merge
// (kaynak prompta yazılmaz), çıktı sekmesi, oturum kaydı, "Karşılaştırmaya ekle", üç genişlik (taşma yok), iki dil.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { serve } from "./server.mjs";
import { createDb, installMock, U, ME } from "./mock.mjs";
import { PAGES, ID, installDetailData, svg } from "./detail-fixtures.mjs";

const PORT = 4208;
const BASE = `http://localhost:${PORT}/promptly`;
const server = await serve(PORT);
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined, args: ["--no-sandbox"] });
const results = [];
const ONLY = process.env.ONLY ?? "";

const A_ID = "a1000000-0000-4000-8000-000000000001"; // carol, herkese açık, 3 sürüm
const B_ID = "a1000000-0000-4000-8000-000000000002"; // ME'nin kendi ÖZEL promptu
const C_ID = "a1000000-0000-4000-8000-000000000003"; // bob'un ÖZEL promptu (RLS: ME okuyamaz)
const A_TEXT = "Create a cinematic portrait of a woman wearing a black dress, soft studio lighting, shallow depth of field, 85mm lens, {palette} color palette, high detail.";
const B_TEXT = "Create a cinematic portrait of a woman wearing a red dress, standing in rain on a neon-lit {location}, soft rim lighting, shallow depth of field, 85mm lens, {palette} color palette, high detail.\nNegative prompt: blurry, extra fingers, watermark.";

const author = (u) => ({ id: u.id, username: u.username, display_name: u.display_name, avatar_url: null, cover_url: null, bio: "", website: null, follower_count: 0, following_count: 0, created_at: "2026-01-01T00:00:00Z", interests: [] });
const promptRow = (id, title, text, u, extra = {}) => ({
  id, title, description: "d", prompt_text: text, tool: "midjourney", tools: ["midjourney"], content_type: "image", category: null, subcategory: null, status: "published", origin_type: "original", request_id: null,
  like_count: 0, save_count: 0, comment_count: 0, copy_count: 0, created_at: "2026-11-01T10:00:00Z", show_on_profile: true, requires_reference_image: false, requires_reference_video: false, requires_reference_audio: false,
  visibility: "public", deleted_at: null, community_id: null, team_file_id: null, profiles: author(u), prompt_media: [], prompt_tags: [], ...extra,
});
const ROWS = {
  [A_ID]: promptRow(A_ID, "Sinematik portre", A_TEXT, U.carol, { prompt_media: [{ id: "m1", url: svg("#6d5bd0", "#d9d2c3", 800, 1000), width: 800, height: 1000, alt: "Portre", position: 0 }] }),
  [B_ID]: promptRow(B_ID, "Yağmurda neon portre", B_TEXT, { id: ME, username: "me", display_name: "Ben" }, { visibility: "private" }),
};
const version = (n, text, extra = {}) => ({ id: `v${n}`, prompt_id: A_ID, version_number: n, title: "Sinematik portre", description: "d", prompt_text: text, tool: "midjourney", source: n === 1 ? "initial" : "owner_edit", suggestion_id: null, created_by: U.carol.id, created_at: `2026-11-0${n}T10:00:00Z`, ...extra });
const VERSIONS = [version(1, "Create a portrait of a woman"), version(2, "Create a cinematic portrait of a woman wearing a black dress"), version(3, A_TEXT)];

const AI_EVAL = (a, b) => JSON.stringify({
  scores: Object.fromEntries(["clarity", "specificity", "structure", "consistency", "technicalControl", "instructionQuality", "variableDesign", "outputControl"].map((k) => [k, { a, b, note: `${k} gerekçesi` }])),
  strongerA: ["Sade"], strongerB: ["Negatif prompt var"], whyWinner: ["Ortam daha açık"], weaknessesA: ["Ortam yok"], weaknessesB: ["Kompozisyon yok"], improvements: ["Kadraj ekle"], overall: "B daha güçlü.",
});
const AI_MERGE = JSON.stringify({ prompt: "Create a cinematic portrait of a woman wearing a red dress, standing in rain on a neon-lit {location}, {palette} color palette.", notes: ["A'dan palet değişkeni", "B'den ortam"] });

/** Ağ taklidi: prompts / prompt_versions / DNA / değişkenler / sonuçlar / karşılaştırma tabloları + AI sağlayıcısı. `calls` her yazma isteğini ve AI çağrısını kaydeder. */
function install(context, { ai = "ok", extraRows = {} } = {}) {
  const state = { writes: [], aiCalls: [], comparisons: [], items: [], failAi: ai };
  const json = (route, body, headers = {}) => route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*", "access-control-expose-headers": "content-range", ...headers }, body: JSON.stringify(body) });
  const rows = { ...ROWS, ...extraRows };
  context.route("https://example.supabase.co/rest/v1/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const table = url.pathname.split("/").pop();
    const method = req.method();
    const single = (req.headers().accept ?? "").includes("vnd.pgrst.object");
    if (method !== "GET" && method !== "HEAD" && method !== "OPTIONS" && table.startsWith("prompt")) state.writes.push({ method, table, body: req.postData() });
    if (table === "prompts" && method === "GET") {
      const id = url.searchParams.get("id") ?? "";
      if (id.startsWith("eq.")) {
        const row = rows[id.slice(3)];
        // Bu dosyanın bilmediği kimlik (ör. detay fixture'ı) sonraki taklide bırakılır; C_ID bilerek "RLS gizledi" demektir.
        if (!row && id.slice(3) !== C_ID) return route.fallback();
        if (!row) return single ? route.fulfill({ status: 406, contentType: "application/json", body: JSON.stringify({ code: "PGRST116", message: "no rows" }) }) : json(route, []);
        return json(route, single ? row : [row]);
      }
      if (id.startsWith("in.")) return json(route, id.slice(4, -1).split(",").map((x) => rows[x]).filter(Boolean));
      if (url.searchParams.get("author_id") === `eq.${ME}`) return json(route, [rows[B_ID]], { "content-range": "0-0/1" });
      return json(route, Object.values(rows));
    }
    if (table === "prompt_versions" && method === "GET") return json(route, url.searchParams.get("prompt_id") === `eq.${A_ID}` ? [...VERSIONS].reverse() : []);
    if ((table === "prompt_dna_sections" || table === "prompt_variables") && method === "GET") return json(route, []);
    if (table === "prompt_results" && method === "GET") return json(route, [], { "content-range": "*/0" });
    if (table === "prompt_comparisons") {
      if (method === "POST") { const body = JSON.parse(req.postData()); state.comparisons.push({ ...body, updated_at: "2026-11-28T10:00:00Z", created_at: "2026-11-28T10:00:00Z", prompt_comparison_items: [] }); return route.fulfill({ status: 201, headers: { "access-control-allow-origin": "*" }, body: "" }); }
      if (method === "GET") return json(route, state.comparisons.map((c) => ({ ...c, prompt_comparison_items: state.items.filter((i) => i.comparison_id === c.id).map((i) => ({ position: i.position, prompt_id: i.prompt_id, version_number: i.version_number })) })));
      if (method === "DELETE") { state.comparisons = []; state.items = []; return route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*" }, body: "" }); }
    }
    if (table === "prompt_comparison_items") {
      if (method === "POST") { state.items.push(...[].concat(JSON.parse(req.postData()))); return route.fulfill({ status: 201, headers: { "access-control-allow-origin": "*" }, body: "" }); }
      if (method === "DELETE") { state.items = []; return route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*" }, body: "" }); }
    }
    return route.fallback();
  });
  // AI sağlayıcısı (Gemini): model listesi + generateContent. İstek gövdesi `aiCalls`a yazılır.
  context.route("https://generativelanguage.googleapis.com/**", async (route) => {
    const req = route.request();
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers, body: "" });
    if (req.url().includes(":generateContent")) {
      const body = JSON.parse(req.postData() ?? "{}");
      const text = body.contents?.[0]?.parts?.[0]?.text ?? "";
      state.aiCalls.push({ text, key: req.headers()["x-goog-api-key"] });
      if (state.failAi === "quota") return route.fulfill({ status: 429, contentType: "application/json", headers, body: JSON.stringify({ error: { message: "quota" } }) });
      const merge = text.includes('"prompt":"the merged prompt text"');
      const reply = state.failAi === "garbage" ? "Üzgünüm, JSON veremem." : merge ? AI_MERGE : AI_EVAL(70, 90);
      return route.fulfill({ status: 200, contentType: "application/json", headers, body: JSON.stringify({ candidates: [{ content: { parts: [{ text: reply }] } }] }) });
    }
    return route.fulfill({ status: 200, contentType: "application/json", headers, body: JSON.stringify({ models: [{ name: "models/gemini-2.5-flash", supportedGenerationMethods: ["generateContent"] }] }) });
  });
  return state;
}

async function scenario(name, fn, { viewport = { width: 1280, height: 900 }, lang = "tr", guest = false, ai = "ok", detail = false } = {}) {
  if (ONLY && !name.startsWith(ONLY)) return;
  const db = createDb();
  const context = await browser.newContext({ viewport });
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: `http://localhost:${PORT}` }).catch(() => {});
  await installMock(context, db, { guest });
  if (detail) await installDetailData(context);
  const state = install(context, { ai });
  await context.addInitScript((l) => { try { localStorage.setItem("promptly-language", l); localStorage.setItem("promptly-tour-seen", "1"); } catch {} }, lang);
  const page = await context.newPage();
  page.setDefaultTimeout(9000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  try {
    await fn({ page, state, context });
    assert.deepEqual(errors, [], "no uncaught page errors");
    results.push(["PASS", name]);
  } catch (e) {
    results.push(["FAIL", name + "\n      " + String(e.message).split("\n").slice(0, 8).join("\n      ")]);
    try { await page.screenshot({ path: `${process.env.TMPDIR ?? "/tmp"}/cmp-fail-${results.length}.png`, fullPage: true }); } catch {}
  } finally {
    await context.close();
  }
}

const OPEN = (extra = "") => `${BASE}/prompts/compare?a=${A_ID}&b=${B_ID}${extra}`;
const slot = (page, name) => page.locator(`[data-compare-slot="${name}"]`);
const slotReady = (page, name) => page.locator(`[data-compare-slot="${name}"][data-slot-state="ready"]`);
const overflowFree = (page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);
async function openBoth(page, extra = "") {
  await page.goto(OPEN(extra));
  await slotReady(page, "a").waitFor();
  await slotReady(page, "b").waitFor();
}

await scenario("1. Boş durum: başlık, açıklama, 'Prompt ekle' seçici pencereyi açar; sekmeler adreste", async ({ page }) => {
  await page.goto(`${BASE}/prompts/compare`);
  await page.getByRole("heading", { level: 1, name: "Prompt karşılaştırma" }).waitFor();
  await page.getByText("Henüz karşılaştırılacak prompt seçmedin.").waitFor();
  for (const label of ["Karşılaştır", "Sürüm Kıyasla", "Çıktı Karşılaştır", "DNA Analizi"]) await page.getByRole("tab", { name: label, exact: true }).waitFor();
  await page.getByRole("button", { name: "Prompt ekle" }).click();
  await page.locator("[data-compare-selector]").waitFor();
  await page.getByRole("tab", { name: "Herkese açık" }).waitFor();
  await page.getByRole("tab", { name: "Son kullanılan" }).click();
  await page.getByText("Henüz karşılaştırma yapmadın").waitFor();
  await page.keyboard.press("Escape");
  await page.locator("[data-compare-selector]").waitFor({ state: "detached" });
  await page.getByRole("tab", { name: "Çıktı Karşılaştır" }).click();
  await page.waitForURL(/tab=outputs/);
});

await scenario("2. Deep link: iki prompt kartı (başlık, yazar, sürüm, değişken çipi), kaynak metin ve fark sayıları", async ({ page }) => {
  await openBoth(page);
  await slot(page, "a").getByText("Sinematik portre").waitFor();
  await slot(page, "b").getByText("Yağmurda neon portre").waitFor();
  await slot(page, "a").getByText("@carol").waitFor();
  await slot(page, "b").getByText("Sadece ben").waitFor();
  await slot(page, "b").getByText("{location}").first().waitFor();
  // 2 değişen (black→red, studio→rim) + 2 eklenen blok = 4 fark; sayılar saf çekirdekle aynı.
  await page.locator('[data-diff-count="blocks"]').getByText("4 fark").waitFor();
  const changed = await page.locator('[data-diff-side="b"] [data-diff="changed"]').allTextContents();
  assert.deepEqual(changed.map((x) => x.replace(/[~\s]+/g, " ").trim().replace(/^değişti: /, "")), ["red", "rim"]);
  const added = await page.locator('[data-diff-side="b"] [data-diff="added"]').count();
  assert.equal(added, 2);
  assert.ok((await page.locator('[data-diff-side="a"]').innerText()).includes("black"));
  await page.getByText("Hesaplanan").first().waitFor();
});

await scenario("3. Üç diff görünümü: Yan yana → Birleşik (− / + satırları) → Satır içi; metin tekrarında kayıp yok", async ({ page }) => {
  await openBoth(page);
  await page.locator('[data-diff-view="side"]').waitFor();
  await page.locator('[data-diff-mode="unified"]').click();
  await page.waitForURL(/mode=unified/);
  await page.locator('[data-diff-view="unified"]').waitFor();
  assert.ok(await page.locator('[data-unified-line="removed"]').count() >= 1);
  assert.ok(await page.locator('[data-unified-line="added"]').count() >= 1);
  await page.locator('[data-diff-mode="inline"]').click();
  await page.locator('[data-diff-view="inline"]').waitFor();
  const removed = await page.locator('[data-diff-view="inline"] [data-diff="removed"]').allTextContents();
  assert.equal(removed.length, 2);
  await page.locator('[data-diff-mode="side"]').click();
  await page.locator('[data-diff-view="side"]').waitFor();
});

await scenario("4. Alt analiz: Farklar (bulgular) → Yapısal (Negatif prompt yalnız B'de) → DNA (radar + kapsam) → Metrikler (25→38 kelime, 1→2 değişken)", async ({ page }) => {
  await openBoth(page);
  await page.locator('[data-analysis-panel="findings"]').waitFor();
  await page.locator('[data-finding="variable:+location"]').waitFor();
  await page.locator('[data-analysis-tab="structure"]').click();
  const negative = page.locator('[data-structure-row="negative"]');
  await negative.waitFor();
  assert.equal(await negative.getAttribute("data-structure-status"), "onlyB");
  await page.locator('[data-structure-row="variables"]').getByText("{palette}").first().waitFor();
  await page.locator('[data-analysis-tab="dna"]').click();
  await page.locator("[data-dna-radar]").waitFor();
  await page.locator("[data-dna-total]").waitFor();
  await page.getByText("kalite puanı değil").waitFor();
  await page.locator('[data-analysis-tab="metrics"]').click();
  const words = page.locator('[data-metric="words"]');
  assert.equal(await words.locator("[data-metric-a]").innerText(), "25");
  assert.equal(await words.locator("[data-metric-b]").innerText(), "38");
  assert.equal(await page.locator('[data-metric="variables"] [data-metric-b]').innerText(), "2");
  await page.locator('[data-metric="common"]').getByText("23 kelime").waitFor();
});

await scenario("5. Erişim: başkasının özel promptu → 'Bu promptu karşılaştırma iznin yok.'; AI/Merge açılmaz, diğer prompt görünür kalır", async ({ page }) => {
  await page.goto(`${BASE}/prompts/compare?a=${A_ID}&b=${C_ID}`);
  await slotReady(page, "a").waitFor();
  const denied = slot(page, "b");
  await denied.getByText("Bu promptu karşılaştırma iznin yok.").waitFor();
  assert.equal(await denied.getAttribute("data-error-kind"), "denied");
  assert.equal(await page.locator('[data-compare-section="ai"]').count(), 0);
  await denied.getByRole("button", { name: "Değiştir" }).click();
  await page.locator("[data-compare-selector]").waitFor();
});

await scenario("6. Sürüm Kıyasla: zaman çizelgesi, varsayılan A = önceki sürüm / B = güncel, 'A yap' adresi ve farkı günceller", async ({ page }) => {
  await page.goto(`${BASE}/prompts/compare?tab=versions&prompt=${A_ID}`);
  await page.locator('[data-compare-section="timeline"]').waitFor();
  await page.locator('[data-version-option="current"], [data-version-option="3"]').first().waitFor();
  // v3 güncel metinle aynı → ayrı "güncel" girişi yok; v2 varsayılan A olur (adres av=2).
  await page.waitForURL(/av=2/);
  await page.locator('[data-version-set-a="1"]').click();
  await page.waitForURL(/av=1/);
  await page.locator('[data-diff-count="blocks"]').waitFor();
  assert.ok((await page.locator('[data-version-option="1"]').innerText()).includes("İlk kayıt"));
  assert.ok((await page.locator('[data-version-option="2"]').innerText()).includes("kelime"));
  assert.equal(await page.locator('[data-version-set-a="1"]').getAttribute("aria-pressed"), "true");
});

await scenario("7. AI değerlendirme: anahtar yokken çalıştırılamaz; anahtarla puanlar + gerekçeler; aynı metin için tekrar çağrılmaz (önbellek)", async ({ page, state }) => {
  await openBoth(page);
  const run = page.locator("[data-ai-run]");
  await run.waitFor();
  assert.equal(await run.isDisabled(), true);
  await page.getByText("Analiz için bir sağlayıcı ve API anahtarı gerekir.").first().waitFor();
  await page.locator("[data-ai-key]").first().fill("AIzaSyFAKE_KEY_FOR_TEST_1234567890");
  await page.waitForFunction(() => !document.querySelector("[data-ai-run]").disabled);
  await run.click();
  await page.locator("[data-ai-result]").waitFor();
  assert.equal(await page.locator('[data-ai-total="a"]').innerText().then((x) => x.replace(/\s+/g, " ")), "Prompt A 70 /100");
  assert.ok((await page.locator('[data-ai-total="b"]').innerText()).includes("90"));
  assert.equal(await page.locator("[data-ai-winner]").getAttribute("data-ai-winner"), "b");
  await page.locator('[data-ai-criterion="outputControl"]').waitFor();
  await page.getByText("Ortam daha açık").waitFor();
  await page.getByText("Hesaplanan").first().waitFor();
  await page.locator("[data-ai-badge]").waitFor();
  assert.equal(state.aiCalls.length, 1);
  assert.ok(state.aiCalls[0].text.includes("<prompt_a") && state.aiCalls[0].text.includes("Turkish"));
  assert.equal(state.aiCalls[0].key, "AIzaSyFAKE_KEY_FOR_TEST_1234567890");
  // Yenileyince anahtar bellekte yoktur ama sonuç önbellekten gelir; sağlayıcıya ikinci çağrı gitmez.
  await page.reload();
  await page.locator("[data-ai-result]").waitFor();
  await page.getByText("daha önce yapılmış analiz").waitFor();
  assert.equal(state.aiCalls.length, 1);
});

await scenario("8. AI hataları: kota → 'Analiz tamamlanamadı' + Tekrar dene; JSON olmayan yanıt → biçim hatası; skor gösterilmez", async ({ page }) => {
  await openBoth(page);
  await page.locator("[data-ai-key]").first().fill("AIzaSyFAKE_KEY_FOR_TEST_1234567890");
  await page.waitForFunction(() => !document.querySelector("[data-ai-run]").disabled);
  await page.locator("[data-ai-run]").click();
  await page.locator("[data-ai-error]").waitFor();
  await page.getByText("Analiz tamamlanamadı.").waitFor();
  await page.getByText("Kota ya da hız sınırına takıldı").waitFor();
  assert.equal(await page.locator("[data-ai-result]").count(), 0);
  await page.locator("[data-ai-error]").getByRole("button", { name: "Tekrar dene" }).waitFor();
}, { ai: "quota" });

await scenario("9. AI: model JSON vermezse biçim hatası, uydurma skor yok", async ({ page }) => {
  await openBoth(page);
  await page.locator("[data-ai-key]").first().fill("AIzaSyFAKE_KEY_FOR_TEST_1234567890");
  await page.waitForFunction(() => !document.querySelector("[data-ai-run]").disabled);
  await page.locator("[data-ai-run]").click();
  await page.getByText("Model beklenen biçimde yanıt vermedi.").waitFor();
  assert.equal(await page.locator("[data-ai-result]").count(), 0);
}, { ai: "garbage" });

await scenario("10. Smart Merge: seçenekler isteğe yansır, önizleme gelir, kaynak prompta HİÇ yazılmaz, 'Düzenleyicide aç' oluşturma ekranına taşır", async ({ page, state }) => {
  await openBoth(page);
  const merge = page.locator('[data-compare-section="merge"]');
  await merge.waitFor();
  await merge.getByRole("radio", { name: "B'yi tercih et" }).click();
  await merge.locator('[data-merge-keep="keepStyle"]').check();
  await merge.locator("[data-ai-key]").fill("AIzaSyFAKE_KEY_FOR_TEST_1234567890");
  await page.waitForFunction(() => !document.querySelector("[data-merge-run]").disabled);
  await merge.locator("[data-merge-run]").click();
  await merge.locator("[data-merge-result]").waitFor();
  await merge.getByText("A'dan palet değişkeni").waitFor();
  const call = state.aiCalls.find((c) => c.text.includes("merged prompt text"));
  assert.ok(call.text.includes("Prefer PROMPT B") && call.text.includes("Keep the stylistic wording"));
  assert.deepEqual(state.writes.filter((w) => w.table === "prompts"), [], "kaynak promptlara yazılmadı");
  await merge.locator("[data-merge-open-editor]").click();
  await page.waitForURL(/\/create\/?\?mode=prompt&fromGenerate=1/);
  assert.deepEqual(state.writes.filter((w) => w.table === "prompts"), [], "oluşturma ekranına geçerken de yazılmadı");
});

await scenario("11. Smart Merge: AI hatası → 'Birleştirme tamamlanamadı' + Tekrar dene, sonuç yok", async ({ page }) => {
  await openBoth(page);
  const merge = page.locator('[data-compare-section="merge"]');
  await merge.locator("[data-ai-key]").fill("AIzaSyFAKE_KEY_FOR_TEST_1234567890");
  await page.waitForFunction(() => !document.querySelector("[data-merge-run]").disabled);
  await merge.locator("[data-merge-run]").click();
  await merge.locator("[data-merge-error]").waitFor();
  await merge.getByText("Birleştirme tamamlanamadı.").waitFor();
  assert.equal(await merge.locator("[data-merge-result]").count(), 0);
}, { ai: "quota" });

await scenario("12. Çıktı Karşılaştır: iki sütun; A'nın görseli büyütülür, B'nin sonucu yok → Studio'da üret", async ({ page }) => {
  await page.goto(`${BASE}/prompts/compare?tab=outputs&a=${A_ID}&b=${B_ID}`);
  await page.locator('[data-compare-output="A"]').waitFor();
  await page.locator('[data-compare-output="B"]').waitFor();
  await page.locator('[data-compare-output="A"] [data-output-zoom]').click();
  await page.getByRole("button", { name: /Kapat|Close/ }).first().waitFor().catch(() => {});
  await page.keyboard.press("Escape");
  await page.locator('[data-compare-output="B"] [data-output-studio]').waitFor();
  await page.getByText("Aynı model, seed ya da ayar karşılaştırması yapılmaz").waitFor();
});

await scenario("13. DNA Analizi sekmesi: radar + eksen kapsamı + bölüm değerleri", async ({ page }) => {
  await page.goto(`${BASE}/prompts/compare?tab=dna&a=${A_ID}&b=${B_ID}`);
  await page.locator("[data-dna-radar]").waitFor();
  await page.locator('[data-dna-axis="control"]').waitFor();
  await page.locator('[data-structure-row="negative"]').getByText("blurry").waitFor();
});

await scenario("14. Oturum kaydı: Kaydet → ad penceresi → prompt_comparisons + 2 öğe (yalnız kimlik/sürüm, metin yok); 'Karşılaştırmalarım'da listelenir", async ({ page, state }) => {
  await openBoth(page);
  await page.locator("[data-compare-save]").click();
  await page.locator("#compare-save-name").fill("Portre denemesi");
  await page.locator("[data-compare-save-confirm]").click();
  await page.getByText("Karşılaştırma kaydedildi.").waitFor();
  assert.equal(state.comparisons.length, 1);
  assert.equal(state.comparisons[0].title, "Portre denemesi");
  assert.equal(state.comparisons[0].kind, "difference");
  assert.deepEqual(state.items.map((i) => [i.position, i.prompt_id, i.version_number]), [[0, A_ID, null], [1, B_ID, null]]);
  assert.ok(!JSON.stringify(state.items).includes("Create a cinematic"), "prompt metni kopyalanmadı");
  await page.waitForURL(/[?&]c=/);
  await page.locator("[data-compare-sessions-open]").click();
  await page.locator('[data-saved-comparison]').getByText("Portre denemesi").waitFor();
  await page.locator("[data-saved-open]").click();
  await slot(page, "a").waitFor();
});

await scenario("15. Misafir: karşılaştırabilir, Kaydet giriş penceresini açar (kayıt yazılmaz)", async ({ page, state }) => {
  await page.goto(`${BASE}/prompts/compare?a=${A_ID}`);
  await slotReady(page, "a").waitFor();
  await page.locator("[data-compare-save]").click();
  await page.locator('[role="dialog"]').first().waitFor();
  assert.equal(state.comparisons.length, 0);
}, { guest: true });

await scenario("16. Prompt sayfası ⋮ → 'Karşılaştırmaya ekle': ilk prompt bekler (bildirim), karşılaştırma sayfası onu A olarak açar", async ({ page }) => {
  await page.goto(BASE + PAGES.prompt);
  await page.getByRole("heading", { level: 1 }).waitFor();
  await page.locator('[data-post-menu-trigger="detail"]').click();
  const item = page.locator('[data-post-menu-item="compare"]');
  await item.waitFor();
  await item.click();
  await page.getByText("Prompt A olarak eklendi.").waitFor();
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("promptly-compare-tray") ?? "null"));
  assert.deepEqual(stored.ids, [ID.prompt]);
  await page.goto(`${BASE}/prompts/compare`);
  await slot(page, "a").getByText("Markalı mekanik klavye tuşları").waitFor();
  assert.equal(await page.evaluate(() => localStorage.getItem("promptly-compare-tray")), null, "kutu bir kez tüketilir");
}, { detail: true });

await scenario("17. Gezinme: kenar çubuğunda 'Prompt karşılaştırma' yanar, Keşfet yanmaz", async ({ page }) => {
  await page.goto(`${BASE}/prompts/compare`);
  const link = page.locator('a[href*="/prompts/compare"][aria-current="page"]').first();
  await link.waitFor();
  assert.equal(await page.locator('a[href*="/discover"][aria-current="page"]').count(), 0, "Keşfet yanmaz");
});

for (const [label, viewport] of [["masaüstü 1280", { width: 1280, height: 900 }], ["tablet 834", { width: 834, height: 1100 }], ["telefon 390", { width: 390, height: 844 }]]) {
  await scenario(`18. ${label}: iki prompt + tüm sekmeler yatay taşma yapmaz; telefonda A üstte B altta`, async ({ page }) => {
    await openBoth(page);
    assert.equal(await overflowFree(page), true, "ana sekme");
    for (const tab of ["structure", "dna", "metrics"]) {
      await page.locator(`[data-analysis-tab="${tab}"]`).click();
      assert.equal(await overflowFree(page), true, `analiz ${tab}`);
    }
    await page.locator('[data-diff-mode="unified"]').click();
    assert.equal(await overflowFree(page), true, "birleşik diff");
    for (const tab of ["versions", "outputs", "dna"]) {
      await page.goto(`${BASE}/prompts/compare?tab=${tab}&a=${A_ID}&b=${B_ID}`);
      await page.locator('[data-slot-state="ready"]').first().waitFor();
      assert.equal(await overflowFree(page), true, `sekme ${tab}`);
    }
    if (viewport.width < 768) {
      await openBoth(page);
      const a = await slot(page, "a").boundingBox();
      const b = await slot(page, "b").boundingBox();
      assert.ok(b.y > a.y + a.height - 2, "telefonda B, A'nın altında");
    }
  }, { viewport });
}

await scenario("19. İngilizce: başlık, sekmeler, bulgular ve hata mesajı çevrilmiş", async ({ page }) => {
  await page.goto(`${BASE}/prompts/compare?a=${A_ID}&b=${C_ID}`);
  await page.getByRole("tab", { name: "Compare versions" }).waitFor();
  await page.getByRole("tab", { name: "Compare outputs" }).waitFor();
  await page.getByText("You don't have permission to compare this prompt.").waitFor();
  await page.goto(OPEN());
  await page.locator('[data-slot-state="ready"]').first().waitFor();
  await page.getByText("Most important changes").waitFor();
  await page.getByText("Text difference").waitFor();
}, { lang: "en" });

await scenario("20. Koyu tema: iki prompt ve diff çizilir, taşma yok", async ({ page }) => {
  await page.addInitScript(() => { try { localStorage.setItem("promptly-theme", "dark"); } catch {} });
  await openBoth(page);
  assert.equal(await overflowFree(page), true);
});

await server.close();
for (const [status, name] of results) console.log(`${status}  ${name}`);
const failed = results.filter(([status]) => status === "FAIL").length;
console.log(`${results.length - failed}/${results.length} passed`);
await browser.close();
process.exit(failed ? 1 : 0);
