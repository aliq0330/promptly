// İstek · Ayar paketi · Workflow · Beceri oluşturma formları Creator Studio adımlı düzeninde (docs/history/505-*; Prompt formu 446-*).
// Her form: adım listesi/sırası, ilk adımın açık olması, canlı önizleme sekmeleri, "Paylaşmadan önce" listesi, eksik akışı, telefonda alt eylem çubuğu.
// Ağ taklitli; gerçek Supabase'e KARŞI DENENMEDİ.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { serve } from "./server.mjs";
import { createDb, installMock } from "./mock.mjs";

const PORT = Number(process.env.PORT ?? 4350);
const BASE = `http://localhost:${PORT}/promptly`;
const server = await serve(PORT);
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined, args: ["--no-sandbox"] });
const results = [];
const ONLY = process.env.ONLY ?? "";

async function scenario(name, fn, { viewport = { width: 1280, height: 900 }, lang = "tr" } = {}) {
  if (ONLY && !name.startsWith(ONLY)) return;
  const db = createDb();
  const context = await browser.newContext({ viewport });
  await installMock(context, db, {});
  await context.addInitScript((l) => { try { localStorage.setItem("promptly-language", l); localStorage.setItem("promptly-tour-seen", "1"); } catch {} }, lang);
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  try {
    await fn({ page, db });
    assert.deepEqual(errors, [], "no uncaught page errors");
    results.push(["PASS", name]);
  } catch (e) {
    results.push(["FAIL", `${name}\n      ${String(e.message).split("\n").slice(0, 8).join("\n      ")}`]);
    try { await page.screenshot({ path: `${process.env.TMPDIR ?? "/tmp"}/stepsfail-${results.length}.png` }); } catch {}
  } finally {
    await context.close();
  }
}

const open = async (page, url) => {
  await page.goto(`${BASE}${url}`);
  await page.locator("[data-compose-layout=steps]").waitFor();
  await page.waitForTimeout(300);
};
const stepIds = (page) => page.locator("[data-compose-step]").evaluateAll((els) => els.map((el) => el.getAttribute("data-compose-step")));
const activeStep = (page) => page.locator("[data-compose-step][data-step-active]").first().getAttribute("data-compose-step");
const openStep = async (page, id) => {
  if ((await activeStep(page)) === id) return;
  await page.locator(`[data-compose-step-summary="${id}"]`).click();
  await page.locator(`[data-compose-step="${id}"][data-step-active]`).waitFor();
};
/** Sağ paneldeki önizleme sekmeleri (form gövdesindeki sekmeler değil). */
const previewTabs = (page) => page.locator("[data-compose-aside] [role=tab]").evaluateAll((els) => els.map((el) => el.textContent.trim()));
const aside = (page) => page.locator("[data-compose-aside]");
const checks = (page) => page.locator("[data-compose-checklist] [data-check]").evaluateAll((els) => els.map((el) => [el.getAttribute("data-check"), el.getAttribute("data-check-state")]));
const overflowFree = (page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1);

await scenario("1. İstek: beş adım (Ne arıyorsun? · Sonuç yönü · Referanslar · Tercihler · Kim görsün?), ilk adım açık; önizleme Kart · Detay; eksik zorunlu alan kırmızı", async ({ page }) => {
  await open(page, "/requests/new");
  assert.deepEqual(await stepIds(page), ["ask", "direction", "references", "preferences", "publish"]);
  assert.equal(await activeStep(page), "ask");
  assert.deepEqual(await previewTabs(page), ["Kart", "Detay"]);
  assert.equal(await page.locator("[data-compose-step=ask]").getAttribute("data-step-state"), "missing");
  assert.deepEqual((await checks(page)).slice(0, 2), [["title", "missing"], ["description", "missing"]]);
  await page.locator("#request-title").fill("Yağmurlu İstanbul sokağında neon tabelalı kafe");
  await page.locator("#request-description").fill("Akşam saati, ıslak kaldırımda yansımalar ve içeriden sıcak bir ışık istiyorum.");
  assert.equal(await page.locator("[data-compose-step=ask]").getAttribute("data-step-state"), "done");
  assert.deepEqual((await checks(page)).slice(0, 2), [["title", "ok"], ["description", "ok"]]);
  await openStep(page, "direction");
  await page.locator("[data-direction-chip='cs.request.chipStyle']").click();
  assert.match(await page.locator("#request-direction").inputValue(), /^Stil: /, "çip yöne yeni satır ekler");
  await page.waitForFunction(() => document.querySelector("[data-compose-step=direction]")?.getAttribute("data-step-state") === "done");
  await aside(page).getByRole("tab", { name: "Detay" }).click();
  await aside(page).getByRole("button", { name: "Yanıtla" }).or(aside(page).getByText("Yanıtla")).first().waitFor();
  assert.equal(await overflowFree(page), true);
});

await scenario("2. Ayar paketi: dört adım (Temel bilgiler · Parametreler · Ayrıntılar · Kim görsün?); önizleme Kart · Detay · Dene; parametre yokken adım eksik", async ({ page }) => {
  await open(page, "/presets/create");
  assert.deepEqual(await stepIds(page), ["basics", "parameters", "details", "publish"]);
  assert.equal(await activeStep(page), "basics");
  assert.deepEqual(await previewTabs(page), ["Kart", "Detay", "Dene"]);
  assert.equal(await page.locator("[data-compose-step=parameters]").getAttribute("data-step-state"), "missing");
  assert.deepEqual((await checks(page)).map((c) => c[0]), ["title", "params", "description"]);
  await aside(page).getByRole("tab", { name: "Dene" }).click();
  await aside(page).getByText(/Bir promptla dene/).first().waitFor();
  await openStep(page, "parameters");
  await page.locator("#preset-parameters").waitFor();
  assert.equal(await overflowFree(page), true);
});

await scenario("3. Workflow: dört adım, geniş tek sütun yok; Adımlar adımında yatay adım rayı + 'Adım ekle'; önizleme Akış · Kart · Detay (Akış ilk)", async ({ page }) => {
  await open(page, "/workflows/create");
  assert.deepEqual(await stepIds(page), ["basics", "steps", "details", "publish"]);
  assert.equal(await activeStep(page), "basics");
  assert.deepEqual(await previewTabs(page), ["Akış", "Kart", "Detay"]);
  assert.equal(await aside(page).locator("[data-flow-empty]").count(), 1, "adım yokken akış boş durumu");
  assert.equal(await page.locator("[data-compose-step=steps]").getAttribute("data-step-state"), "missing");
  await page.locator("#wf-title").fill("Ürün fotoğrafından reklam metni");
  assert.equal(await page.locator("[data-compose-step=basics]").getAttribute("data-step-state"), "done");
  await openStep(page, "steps");
  assert.equal(await page.locator("[data-step-rail]").count(), 1);
  await page.locator("[data-step-add]").click();
  await page.getByRole("dialog").waitFor();
  assert.equal(await overflowFree(page), true);
});

await scenario("4. Beceri: altı adım (Temel bilgiler · Talimat · Dosyalar · Bağlantılar · Ayrıntılar · Kim görsün?); önizleme Kart · Detay · Paket; Talimat dosya gezgininin SKILL.md'siyle aynı metni düzenler", async ({ page }) => {
  await open(page, "/skills/create");
  assert.deepEqual(await stepIds(page), ["basics", "instructions", "files", "links", "details", "publish"]);
  assert.equal(await activeStep(page), "basics");
  assert.deepEqual(await previewTabs(page), ["Kart", "Detay", "Paket"]);
  assert.equal(await page.locator("[data-compose-step=instructions]").getAttribute("data-step-state"), "missing");
  await openStep(page, "instructions");
  await page.locator("#skill-instructions").fill("# Rol\n\nSen titiz bir kod gözden geçiricisisin. Her değişikliği oku.");
  assert.equal(await page.locator("[data-compose-step=instructions]").getAttribute("data-step-state"), "done");
  await openStep(page, "files");
  assert.match(await page.locator("#skill-instructions-file").inputValue(), /titiz bir kod/, "gezgindeki SKILL.md aynı metni gösterir");
  await page.locator("#skill-instructions-file").fill("# Rol\n\nGüncel talimat metni yeterince uzun olsun.");
  await openStep(page, "instructions");
  assert.match(await page.locator("#skill-instructions").inputValue(), /Güncel talimat/, "iki düzenleyici tek durumu paylaşır");
  await aside(page).getByRole("tab", { name: "Paket" }).click();
  await aside(page).locator("[data-skill-package-preview]").getByText("SKILL.md").waitFor();
  assert.equal(await overflowFree(page), true);
});

for (const [name, url, ids] of [
  ["5a. İstek", "/requests/new", ["ask", "direction", "references", "preferences", "publish"]],
  ["5b. Ayar paketi", "/presets/create", ["basics", "parameters", "details", "publish"]],
  ["5c. Workflow", "/workflows/create", ["basics", "steps", "details", "publish"]],
  ["5d. Beceri", "/skills/create", ["basics", "instructions", "files", "links", "details", "publish"]],
]) {
  await scenario(`${name} telefon (390px): alt çubukta Önizle · Taslak · Paylaş, ilk eksik alana götüren ipucu; adımlar akordeon; üstte 'n / N hazır'; yatay taşma yok`, async ({ page }) => {
    await open(page, url);
    assert.deepEqual(await stepIds(page), ids);
    const bar = page.locator("[data-compose-actions]");
    assert.equal(await bar.evaluate((el) => getComputedStyle(el).position), "fixed", "eylemler alt çubukta");
    assert.equal(await bar.getAttribute("data-keyboard-hide"), "");
    await page.locator("[data-compose-preview]").waitFor();
    await page.locator("[data-compose-draft]").waitFor();
    await page.locator("[data-compose-publish]").waitFor();
    await page.locator("[data-compose-bar-hint]").waitFor();
    assert.match(await page.locator("[data-compose-ready]").innerText(), /\d+ \/ \d+ hazır/);
    await page.locator("[data-compose-preview]").click();
    await page.locator("[data-compose-preview-dialog]").waitFor();
    await page.locator("[data-compose-preview-dialog]").getByRole("button", { name: "Düzenlemeye dön" }).click();
    assert.equal(await overflowFree(page), true);
  }, { viewport: { width: 390, height: 844 } });
}

await scenario("6. İngilizce: adım başlıkları ve önizleme sekmeleri çevrilmiş (İstek, Ayar paketi, Workflow, Skill)", async ({ page }) => {
  await open(page, "/requests/new");
  assert.deepEqual(await previewTabs(page), ["Card", "Detail"]);
  await page.locator("[data-compose-nav-item=direction]").getByText("Result direction").waitFor();
  await open(page, "/presets/create");
  assert.deepEqual(await previewTabs(page), ["Card", "Detail", "Try"]);
  await open(page, "/workflows/create");
  assert.deepEqual(await previewTabs(page), ["Flow", "Card", "Detail"]);
  await open(page, "/skills/create");
  assert.deepEqual(await previewTabs(page), ["Card", "Detail", "Package"]);
  await page.locator("[data-compose-nav-item=instructions]").getByText("Instructions").waitFor();
}, { lang: "en" });

/** İstek oluşturma POST'unu geciktirir ya da başarısız yapar (sonraki kayıtlı yol önceliklidir; `fallback` taklide düşer). */
const slowRequestsPost = (page, { delay = 1800, fail = false } = {}) =>
  page.context().route("**/rest/v1/prompt_requests*", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    await new Promise((resolve) => setTimeout(resolve, delay));
    if (fail) return route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ message: "boom" }) });
    return route.fallback();
  });
const fillRequest = async (page) => {
  await page.locator("#request-title").fill("Yağmurlu İstanbul sokağında neon tabelalı kafe");
  await page.locator("#request-description").fill("Akşam saati, ıslak kaldırımda yansımalar ve içeriden sıcak bir ışık istiyorum.");
};

await scenario("7. Paylaş beklerken (docs/history/539-*): halkalı düğme + aşamalı kart (kaydediliyor → sayfa açılıyor), hızlı işlemde kart yok", async ({ page }) => {
  await slowRequestsPost(page);
  await open(page, "/requests/new");
  await fillRequest(page);
  assert.equal(await page.locator("[data-compose-busy]").count(), 0, "bekleme yokken kart yok");
  await page.locator("[data-compose-publish]").click();
  const card = page.locator("[data-compose-busy]");
  await card.waitFor();
  const states = () => card.locator("[data-compose-busy-steps] li").evaluateAll((els) => els.map((el) => el.getAttribute("data-step-state")));
  assert.deepEqual(await states(), ["now", "todo"], "ilk adım dönüyor, sayfa açılıyor bekliyor");
  assert.match(await card.innerText(), /Paylaşılıyor…/);
  assert.match(await card.innerText(), /İstek kaydediliyor/);
  const publish = page.locator("[data-compose-publish]");
  assert.equal(await publish.getAttribute("aria-busy"), "true");
  assert.equal(await publish.isDisabled(), true);
  assert.match(await publish.innerText(), /Paylaşılıyor…/);
  await page.waitForFunction(() => document.querySelector("[data-compose-busy]")?.querySelector("[data-step-state=done]"), null, { timeout: 6000 });
  assert.deepEqual(await states(), ["done", "now"], "kayıt bitince sayfa açılıyor adımına geçer");
  await page.waitForURL(/requests\/local/);
});

await scenario("7b. Paylaş hata verirse kart kapanır, form yeniden açılır (yazılanlar kaybolmaz)", async ({ page }) => {
  await slowRequestsPost(page, { delay: 900, fail: true });
  await open(page, "/requests/new");
  await fillRequest(page);
  await page.locator("[data-compose-publish]").click();
  await page.locator("[data-compose-busy]").waitFor();
  await page.locator("[data-compose-busy]").waitFor({ state: "detached", timeout: 6000 });
  assert.equal(await page.locator("[data-compose-publish]").isDisabled(), false, "düğme yeniden basılabilir");
  assert.equal(await page.locator("[data-compose-publish]").getAttribute("aria-busy"), null);
  assert.equal(await page.locator("#request-title").inputValue(), "Yağmurlu İstanbul sokağında neon tabelalı kafe", "yazılanlar durur");
});

await scenario("7c. İngilizce ve telefon: 'Sharing…' kartı taşmaz, alt çubuktaki düğme halkalı", async ({ page }) => {
  await slowRequestsPost(page);
  await open(page, "/requests/new");
  await fillRequest(page);
  await page.locator("[data-compose-publish]").click();
  const card = page.locator("[data-compose-busy]");
  await card.waitFor();
  assert.match(await card.innerText(), /Sharing…/);
  assert.match(await card.innerText(), /Saving the request/);
  assert.match(await page.locator("[data-compose-publish]").innerText(), /Sharing…/);
  assert.equal(await overflowFree(page), true);
  const box = await card.locator("> div").boundingBox();
  assert.ok(box && box.x >= 0 && box.x + box.width <= 390, "kart ekrana sığar");
}, { lang: "en", viewport: { width: 390, height: 844 } });

await browser.close();
server.close();
for (const [s, n] of results) console.log(`${s === "PASS" ? "✓" : "✗"} ${n}`);
console.log(`${results.filter((r) => r[0] === "PASS").length}/${results.length} passed`);
process.exit(results.some((r) => r[0] === "FAIL") ? 1 : 0);
