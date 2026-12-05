// Görünüm denetimi (ekran boyutuna göre): sayfaları telefon/tablet/masaüstü boyutlarında açar, ölçülebilir görünüm hatalarını
// bulur ve ekran görüntüsü alır. Ajanlar (.claude/agents/ui-*-reviewer.md) bunu çalıştırıp raporu + görüntüleri okur.
// Ağ taklitli (tests/messaging-ui/mock.mjs); gerçek Supabase'e/fiziksel cihaza KARŞI DENENMEDİ.
//   NEXT_PUBLIC_SUPABASE_URL=https://example.supabase.co NEXT_PUBLIC_SUPABASE_ANON_KEY=dummy npm run build   (out/ yoksa)
//   VP=phone|tablet|desktop [THEMES=light,dark] [SHOTS=/tmp/ui-audit] [ONLY=discover,prompt] node tests/design/viewport-audit.mjs
// CANLI MOD (gerçek siteye, gerçek hesapla; yalnız OKUR — hiçbir şey göndermez/silmez/tıklamaz, yalnız oturum açar ve sayfaları gezer):
//   LIVE=1 PROMPTLY_USER=<kullanıcı adı> PROMPTLY_PASS=<şifre> VP=phone node tests/design/viewport-audit.mjs   [LIVE_URL=https://aliq0330.github.io/promptly]
//   Şifre YALNIZ ortam değişkeninden okunur; dosyaya/rapora/konsola yazılmaz. Gerçek veri geldiği için taklit ve sabit sayfa kimlikleri kullanılmaz:
//   detay sayfaları Keşfet'ten bulunan ilk gerçek prompt/istek/workflow/ayar paketi bağlantılarıdır.
// Çıktı: SHOTS/<vp>/<sayfa>-<boyut>-<tema>-<dilim>.png (kaydırma dilimleri) + SHOTS/<vp>/report.json (+ konsola özet).
import { chromium } from "playwright";
import fs from "node:fs";
import { serve } from "../messaging-ui/server.mjs";
import { createDb, installMock } from "../messaging-ui/mock.mjs";
import { setupCommunities } from "../messaging-ui/mock-communities.mjs";
import { PAGES, installDetailData, seedComments } from "../messaging-ui/detail-fixtures.mjs";

const VP = process.env.VP ?? "phone";
const PORT = Number(process.env.PORT ?? 4297);
const LIVE = process.env.LIVE === "1";
const BASE = LIVE ? (process.env.LIVE_URL ?? "https://aliq0330.github.io/promptly").replace(/\/$/, "") : `http://localhost:${PORT}/promptly`;
const BASE_PATH = LIVE ? new URL(BASE).pathname.replace(/\/$/, "") : "/promptly";
const OUT = `${process.env.SHOTS ?? "/tmp/ui-audit"}/${VP}`;
const THEMES = (process.env.THEMES ?? "light").split(",");
fs.mkdirSync(OUT, { recursive: true });

// Boyutlar CLAUDE.md "Panel standardı" eşiklerine göre seçildi: <768 telefon · 768–1023 tablet (ray) · 1024–1279 (kenar çubuğu) · ≥1280 (+ yan sütun).
const SIZES = {
  phone: [["390x844", 390, 844], ["360x740", 360, 740], ["430x932", 430, 932]],
  tablet: [["768x1024", 768, 1024], ["820x1180", 820, 1180], ["1023x768", 1023, 768], ["1024x768", 1024, 768]],
  desktop: [["1280x800", 1280, 800], ["1440x900", 1440, 900], ["1920x1080", 1920, 1080]],
}[VP];
if (!SIZES) throw new Error("VP phone | tablet | desktop olmalı");

const ALL_PAGES = [
  ["home", "/"], ["discover", "/discover"], ["prompt", PAGES.prompt], ["request", PAGES.request], ["workflow", PAGES.workflow],
  ["preset", PAGES.preset], ["communities", "/communities"], ["spaces", "/spaces"], ["teams", "/teams"], ["saved", "/saved"],
  ["settings", "/settings"], ["settings-preferences", "/settings/preferences"], ["notifications", "/notifications"],
];
const LIVE_PAGES = [
  ["home", "/"], ["discover", "/discover"], ["communities", "/communities"], ["spaces", "/spaces"], ["teams", "/teams"], ["saved", "/saved"],
  ["settings", "/settings"], ["settings-preferences", "/settings/preferences"], ["notifications", "/notifications"], ["messages", "/messages"],
  ["my-content", "/my-content"], ["insights", "/insights"], ["profile", `/profile/real?username=${encodeURIComponent(process.env.PROMPTLY_USER ?? "")}`],
];
const only = process.env.ONLY?.split(",");
let PAGES_TO_SHOOT = only ? (LIVE ? LIVE_PAGES : ALL_PAGES).filter(([n]) => only.includes(n)) : (LIVE ? LIVE_PAGES : ALL_PAGES);

// Sayfanın içinde çalışır: ölçülebilir sorunları döner (yorum yok, yalnız ölçüm).
function measure({ minTarget, checkTargets }) {
  const vw = window.innerWidth;
  const out = { hOverflow: null, offscreen: [], clipped: [], smallTargets: [], brokenImages: [], gaps: [], emptyMain: false };
  const sel = (el) => {
    let s = el.tagName.toLowerCase();
    if (el.id) s += `#${el.id}`;
    const cls = typeof el.className === "string" ? el.className.trim().split(/\s+/).slice(0, 3).join(".") : "";
    if (cls) s += `.${cls}`;
    const label = (el.getAttribute("aria-label") || el.textContent || "").trim().replace(/\s+/g, " ").slice(0, 40);
    return label ? `${s} "${label}"` : s;
  };
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return false;
    const cs = getComputedStyle(el);
    return cs.visibility !== "hidden" && cs.display !== "none" && Number(cs.opacity) > 0;
  };
  const clippedByAncestor = (el) => {
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const ox = getComputedStyle(p).overflowX;
      if (ox !== "visible") return true;
    }
    return false;
  };
  const de = document.documentElement;
  if (de.scrollWidth > vw + 1) out.hOverflow = { scrollWidth: de.scrollWidth, viewport: vw };

  const all = Array.from(document.body.querySelectorAll("*"));
  for (const el of all) {
    if (!visible(el)) continue;
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    if (cs.position !== "fixed" && (r.right > vw + 1 || r.left < -1) && !clippedByAncestor(el) && !el.closest("[aria-hidden='true'], [inert]") && out.offscreen.length < 12)
      out.offscreen.push({ el: sel(el), left: Math.round(r.left), right: Math.round(r.right) });
    const hasOwnText = Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent.trim());
    if (hasOwnText && (cs.overflowX === "hidden" || cs.overflow === "hidden") && el.scrollWidth > el.clientWidth + 1 && cs.textOverflow !== "ellipsis" && !cs.webkitLineClamp && out.clipped.length < 12)
      out.clipped.push({ el: sel(el), scrollWidth: el.scrollWidth, clientWidth: el.clientWidth });
    if (el.tagName === "IMG" && el.complete && el.naturalWidth === 0 && out.brokenImages.length < 8) out.brokenImages.push(sel(el));
    if (checkTargets && out.smallTargets.length < 25) {
      const interactive = el.matches("button, [role='button'], [role='tab'], a[href], input:not([type='hidden']), select, textarea, [role='switch']");
      const srOnly = el.matches(".sr-only, [class*='sr-only']") || r.width <= 2 || r.height <= 2; // atlama bağlantısı vb. — görünmez
      if (interactive && !srOnly && !el.closest("[data-small-target]") && !el.hasAttribute("data-small-target")) {
        const inlineLink = el.tagName === "A" && cs.display === "inline";
        if (!inlineLink && (r.width < minTarget || r.height < minTarget)) out.smallTargets.push({ el: sel(el), w: Math.round(r.width), h: Math.round(r.height) });
      }
    }
  }
  // Büyük boş dikey aralık: ana içerikte ardışık görünür kardeşler arasında > 160 px boşluk (aday; görüntüyle doğrulanmalı).
  const main = document.querySelector("main") ?? document.body;
  const kids = Array.from(main.children).filter(visible).filter((k) => getComputedStyle(k).position !== "fixed");
  for (let i = 1; i < kids.length; i++) {
    const gap = kids[i].getBoundingClientRect().top - kids[i - 1].getBoundingClientRect().bottom;
    if (gap > 160 && out.gaps.length < 6) out.gaps.push({ between: [sel(kids[i - 1]), sel(kids[i])], px: Math.round(gap) });
  }
  out.emptyMain = (main.innerText ?? "").trim().length < 20;
  return out;
}

const server = LIVE ? null : await serve(PORT);
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined, args: ["--no-sandbox"] });
let storageState;
if (LIVE) {
  const { PROMPTLY_USER: user, PROMPTLY_PASS: pass } = process.env;
  if (!user || !pass) throw new Error("LIVE=1 için PROMPTLY_USER ve PROMPTLY_PASS ortam değişkenleri gerekir");
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addInitScript(() => { try { localStorage.setItem("promptly-language", "tr"); localStorage.setItem("promptly-tour-seen", "1"); } catch {} });
  const lp = await ctx.newPage();
  lp.setDefaultTimeout(20000);
  await lp.goto(`${BASE}/login`, { waitUntil: "load" });
  await lp.fill("#login-email", user);
  await lp.fill("#login-password", pass);
  await lp.click("button[type=submit]");
  // Giriş bitti mi: oturum belirteci yazılana kadar bekle (statik sitede adres "/login/" olabilir — adrese bakmak güvenilmez).
  try { await lp.waitForFunction(() => Object.keys(localStorage).some((k) => k.includes("auth-token")), null, { timeout: 30000 }); }
  catch { throw new Error("Giriş başarısız (oturum belirteci oluşmadı) — kullanıcı adı/şifre ya da ağ erişimi kontrol edilmeli"); }
  await lp.waitForTimeout(3000);
  // Keşfet'ten ilk gerçek detay bağlantıları (her tür için bir tane).
  await lp.goto(`${BASE}/discover`, { waitUntil: "load" });
  await lp.waitForTimeout(3500);
  const found = await lp.evaluate(() => Array.from(document.querySelectorAll("a[href]")).map((a) => a.getAttribute("href")));
  for (const [label, frag] of [["prompt", "/prompts/local"], ["request", "/requests/local"], ["workflow", "/workflows/local"], ["preset", "/presets/local"]]) {
    const href = found.find((h) => h && h.includes(frag));
    if (href && (!only || only.includes(label))) PAGES_TO_SHOOT.push([label, href.startsWith(BASE_PATH) ? href.slice(BASE_PATH.length) : href]);
  }
  // Topluluk / ekip / Space ve ekip proje-dosya-pano sayfaları: listeden ilk gerçek kaydı bul (hesapta yoksa o sayfa atlanır).
  const grab = async (listPath, frag, label) => {
    await lp.goto(`${BASE}${listPath}`, { waitUntil: "load" });
    await lp.waitForFunction(() => !document.querySelector(".skeleton-shimmer"), null, { timeout: 9000 }).catch(() => {});
    await lp.waitForTimeout(800);
    const hrefs = await lp.evaluate(() => Array.from(document.querySelectorAll("a[href]")).map((a) => a.getAttribute("href")));
    const href = hrefs.find((h) => h && h.includes(frag));
    if (href && (!only || only.includes(label))) PAGES_TO_SHOOT.push([label, href.startsWith(BASE_PATH) ? href.slice(BASE_PATH.length) : href]);
    return href ? (href.startsWith(BASE_PATH) ? href.slice(BASE_PATH.length) : href) : null;
  };
  await grab("/communities", "/communities/local", "community");
  await grab("/communities?tab=posts", "/communities/post/local", "community-post");
  await grab("/spaces", "/spaces/local", "space");
  const teamHref = await grab("/teams", "/teams/local", "team");
  if (teamHref) {
    const projHref = await grab(teamHref, "project=", "team-project");
    if (projHref) {
      const fileHref = await grab(projHref, "file=", "team-file");
      if (fileHref) await grab(fileHref, "board=", "team-board");
    }
  }
  storageState = await ctx.storageState();
  await ctx.close();
  console.log(`canlı giriş tamam; ${PAGES_TO_SHOOT.length} sayfa taranacak`);
}
const report = [];
for (const [name, path] of PAGES_TO_SHOOT) {
  for (const [sizeName, width, height] of SIZES) {
    for (const theme of THEMES) {
      const db = LIVE ? null : createDb();
      if (!LIVE) { setupCommunities(db); seedComments(db, "prompt"); }
      const touch = width < 1024;
      const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: width < 768, deviceScaleFactor: 1, ...(LIVE ? { storageState } : {}) });
      if (!LIVE) { await installMock(context, db, {}); await installDetailData(context); }
      await context.addInitScript((th) => {
        try { localStorage.setItem("promptly-language", "tr"); localStorage.setItem("promptly-tour-seen", "1"); localStorage.setItem("promptly-theme", th); } catch {}
      }, theme);
      const page = await context.newPage();
      page.setDefaultTimeout(6000);
      const consoleErrors = [];
      page.on("console", (m) => { if (m.type() === "error") consoleErrors.push(m.text().slice(0, 200)); });
      page.on("pageerror", (e) => consoleErrors.push(`pageerror: ${String(e.message).slice(0, 200)}`));
      const entry = { page: name, size: sizeName, theme, path };
      try {
        await page.goto(BASE + path, { waitUntil: "load" });
        await page.waitForTimeout(LIVE ? 2000 : 1000);
        // İskelet (yükleniyor) bitene kadar bekle (en çok 9 sn); aksi hâlde "boş ana alan" yanlış alarmı çıkar.
        await page.waitForFunction(() => !document.querySelector(".skeleton-shimmer"), null, { timeout: 9000 }).catch(() => { entry.stillLoading = true; });
        await page.waitForTimeout(400);
        entry.measured = await page.evaluate(measure, { minTarget: 36, checkTargets: touch });
        entry.consoleErrors = consoleErrors.filter((t) => !/Failed to load resource|net::ERR|favicon|WebSocket connection|realtime\/v1/i.test(t)).slice(0, 8);
        // Görüntü = gerçek kaydırma konumlarında görünür-alan DİLİMLERİ (-1, -2, …). Tam sayfa (fullPage) görüntü GÜVENİLMEZ:
        // sabit öğeler (alt menü, Mesajlar hapı) sayfanın ortasında çıkar ve tembel/yüksekliğe bağlı bölümler boş çizilebilir
        // (prompt sayfasında doğrulandı: tam sayfada boş görünen bölüm gerçek kaydırmada dolu). Yalnız FULL=1 ile ayrıca alınır.
        const total = await page.evaluate(() => document.documentElement.scrollHeight);
        const slices = Math.min(Number(process.env.MAX_SLICES ?? 6), Math.max(1, Math.ceil(total / height)));
        entry.shots = [];
        for (let i = 0; i < slices; i++) {
          await page.evaluate((y) => window.scrollTo(0, y), i * (height - 60));
          await page.waitForTimeout(450);
          const f = `${OUT}/${name}-${sizeName}-${theme}-${i + 1}.png`;
          await page.screenshot({ path: f, fullPage: false });
          entry.shots.push(f);
        }
        entry.pageHeight = total;
        if (process.env.FULL === "1") await page.screenshot({ path: `${OUT}/${name}-${sizeName}-${theme}-full.png`, fullPage: true });
      } catch (error) {
        entry.error = String(error.message).split("\n")[0];
      }
      report.push(entry);
      await context.close();
    }
  }
}
await browser.close();
server?.close();
fs.writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 2));

// Konsol özeti: yalnız sorunlu satırlar.
let issues = 0;
for (const e of report) {
  const m = e.measured;
  const flags = [];
  if (e.error) flags.push(`HATA ${e.error}`);
  if (m?.hOverflow) flags.push(`yana-taşma ${m.hOverflow.scrollWidth}>${m.hOverflow.viewport}`);
  if (m?.offscreen.length) flags.push(`ekran-dışı×${m.offscreen.length}`);
  if (m?.clipped.length) flags.push(`kırpılan-metin×${m.clipped.length}`);
  if (m?.smallTargets.length) flags.push(`küçük-hedef×${m.smallTargets.length}`);
  if (m?.brokenImages.length) flags.push(`bozuk-görsel×${m.brokenImages.length}`);
  if (m?.gaps.length) flags.push(`boş-aralık×${m.gaps.length}`);
  if (m?.emptyMain) flags.push("boş-içerik");
  if (e.stillLoading) flags.push("hâlâ-yükleniyor(9sn)");
  if (e.consoleErrors?.length) flags.push(`konsol-hata×${e.consoleErrors.length}`);
  if (flags.length) { issues += 1; console.log(`${e.page} @ ${e.size} ${e.theme}: ${flags.join(", ")}`); }
}
console.log(`${report.length} ekran, ${issues} sorunlu → ${OUT}/report.json`);
