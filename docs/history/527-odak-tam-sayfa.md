# 527 — Odak telefonda tam sayfa

**İstek:** Odak'ta (yalnız telefon) şeride dokununca açılan yüzen yarım/büyük kart (436/437) yerine, akışı kaydırıyormuş gibi aşağıdan
gelen TAM SAYFA; gönderi başlığı, avatar ve ad şeridin içinde olsun ki medya hiçbir yazıyla örtülmesin. Önce mockup
(`docs/mockups/odak-tam-sayfa/`, "Odak: prompt kartı tam sayfa olarak açılır"), onaylanınca birebir uygulama.

## Ne değişti

- **Şerit = sayfanın başlığı** (`focus-phone-page.tsx`): kapalıyken sahnenin hemen altında tek blok — tutamak, avatar · ad · `@kullanıcı · zaman`
  (başkasının gönderisinde küçük "Takip Et"), başlık, "Prompt · N değişken ⌃" + tek satır prompt + türün büyük eylemi (Kopyala / Yanıtla / …).
  Medyanın üstünde artık yazı yok; sahne şeridin üstünde biter.
- **Açılış:** tek ilerleme sayısı `p` (0 kapalı … 1 açık) etkin slaytta `--focus-p`'ye yazılır; slaytın "track"i (sahne + sayfa)
  `translateY` ile yukarı kayar (akış kaydırılıyormuş gibi), şerit en üstte başlık olur (köşeler düzleşir, ⌄ belirir, sekmeler Prompt ·
  Yorumlar · Sonuçlar [· Sürümler] kısa satırın yerine geçer), sahne kararır, ray solar. Üst çubuk sahneyle birlikte yukarı gider
  (`--focus-bar-p` Stage'de) ve açıkken `inert` olur; sütun kaydırılmaz.
- **Hareket:** şeridi/başlığı sürükle (parmağı izler, 6 px eşik), bırakınca hız (≥ 0,45 px/ms) yönü, yavaşsa yarıdan ötesi karar verir;
  ease-out cubic tween (380 ms, mesafeye göre kısalır), hareketi azalt = 0 ms. Kapatma: ⌄, Esc, başlığı aşağı çek, gövde en üstteyken
  gövdeyi aşağı çek (dokunmatik), `P`. Boş yere dokunmak şeridi açar (düğmeler/bağlantılar kendi işini yapar).
- **Saf kurallar** `lib/focus-sheet.ts`: `focusPageDrag/Release/Velocity/Ease` + `FOCUS_PAGE_FLICK/MS` (birim testli); eski
  `focusSheetStep/Gesture/Release/Drag`, yarım/büyük durak ve karartı kalktı.
- **Bağlama:** `FocusSheetContext` (açık gönderi + sekme + `request`), `FocusPanelApi.desktop`; `focus-feed.tsx` `FocusPostSheet`'i çizmez,
  Esc önce sayfayı kapatır (sonra Odak), sayfa açıkken ↑ ↓ gönderi değiştirmez; değişken seçici (`fill`) şeridin yerinde kalır.
- **Masaüstü (`md`+) DEĞİŞMEDİ:** 440 px kalıcı yan panel; telefon sayfası orada hiç kurulmaz.
- Gövde (`FocusPageContent`) ve sekmeler (`FocusPageTabs`) `focus-post-card.tsx`'te yan panelle ortak.

## Sınanan / sınanmayan

- tsc, lint, `npm test` (1687 birim testi), `npm run build` temiz. UI: `tests/messaging-ui/run-focus-feed.mjs` 38/38, `run-skills-social.mjs` 42/42
  (Odak senaryoları yeni davranışa göre yeniden yazıldı: 18 tam sayfa, 19 hareket/sürükleme).
- Ağ taklitli Playwright + Chromium (390×844 ve masaüstü). **Gerçek cihazda (özellikle iOS Safari: ekran klavyesi `visualViewport`, dokunmatik
  sürükleme/`touch-action`) DENENMEDİ**; gerçek Supabase'e karşı denenmedi.
- Mouse sürüklemesinde tarayıcının yerel sürükle-bırak'ı (`dragstart`) işaretçiyi iptal ediyordu → sürükleme sırasında engelleniyor.

## i18n

Yeni görünen metin YOK (mevcut `focusFeed.*`, `common.close`, `focusSheet.*` anahtarları kullanılıyor); İngilizce karşılık gerekmedi,
`build-i18n` çıktısı değişmedi.
