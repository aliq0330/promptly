# 532 — Promptly'nin kendi iki tonlu ikonları (Topluluk, Ekip, Space ve içerik türleri)

**Kullanıcı isteği:** Topluluk, Ekip, Space gibi Promptly'ye özgü kavramlar için hazır ikon yerine kendi çizdiğimiz, bazıları sitenin
renkleriyle renkli ikonlar. Tasarım önce tuvalde gösterildi (Topluluk · Odak · Alıntı bir tur yeniden çizildi), sonra uygulandı.

## Ne yapıldı

- **12 yeni ikon** (`src/components/icons/*-glyph.tsx`, bileşen adı `…Glyph`): `CommunityGlyph` (Topluluk), `TeamGlyph` (Ekip),
  `SpaceGlyph`, `PromptGlyph`, `RequestGlyph` (İstek), `WorkflowGlyph`, `PresetGlyph` (Ayar paketi), `SkillGlyph` (Beceri),
  `StoryGlyph` (Hikâye), `QuoteGlyph` (Alıntı), `FocusGlyph` (Odak), `StudioGlyph`.
- **Tasarım dili:** 24 birim ızgara, 2.25 çizgi, yuvarlak uç/köşe (Phosphor Bold ile aynı ağırlık — eski ikonların yanında kalın/ince
  durmaz). Gövde `currentColor`; her ikonda **tek imza ögesi** (dolu nokta/işaret) `var(--icon-accent, currentColor)` ile boyanır.
- **Üretim:** `scripts/build-icons.mjs` içindeki `CUSTOM_ICONS` tablosundan üretilir (`linear` ikon olarak; `icon.tsx` fabrikası
  değişmedi). Elle düzenlenmez; yeni ikon = tabloya satır + `node scripts/build-icons.mjs`. `icons.test.ts` güncelliği denetler.
- **Renk (`globals.css`):** `svg.icon, svg.mi { --icon-accent: var(--icon-accent-override, var(--p-primary)) }` — imza sitenin turuncusu
  (koyu modda `#ff7a38`; değer ikonun kendi alt ağacında hesaplanır, `.dark` alt ağaçlarda da doğru). Gövdeyle aynı renge düşen
  yerler `--icon-accent-override: currentColor` alır: `.bg-primary`/`.bg-primary-hover`/`.bg-heart`, `text-on-art*`, `bg-art-chip*`,
  `[disabled]`, `[aria-disabled="true"]` ve elle `data-icon-mono`. Yeni bir koyu/dolu zemin tek tonlu ikon istiyorsa bu özniteliği kullanır.
- **Nerelerde değişti (kod dönüşümü TypeScript AST ile, yalnız gerçek tanımlayıcılar):** `SquareTerminal→PromptGlyph`,
  `Sparkles→RequestGlyph`, `SlidersHorizontal→PresetGlyph`, `Workflow→WorkflowGlyph`, `Shapes→SpaceGlyph`, `GraduationCap→SkillGlyph`,
  `CircleFadingPlus→StoryGlyph`, `Quote→QuoteGlyph`, `Focus→FocusGlyph`; kimlik yüzeylerinde `Users→CommunityGlyph`
  (nav, «Sen» karoları, arama/keşfet/mesaj/bildirim topluluk girişleri, yayın paneli), `Briefcase→TeamGlyph` (nav, karolar, ekip
  sayfaları, bildirim/mesaj ekip girişleri), `WandSparkles→StudioGlyph` (nav, karolar, "Studio'da aç").
- **Bilerek DEĞİŞMEYENLER:** genel anlamdaki kullanımlar — yapay zekâ/"sihir" olarak `Sparkles` (prompt karşılaştırma AI paneli,
  geliştirici ayarı, DNA "atmosfer", karşılama turu), "ayarlar" olarak `SlidersHorizontal` (pano araç çubuğu, hesap menüsü paneli),
  üye/kişi anlamında `Users`/`UsersRound` (üye sayıları, kişi listeleri, koleksiyon ortakları), taksonomi/oda/hesap menüsü
  ikon sözlükleri (`taxonomy-icons.ts`, `menu-icons.ts`, `room-icon.tsx`: anahtar → ikon kütüphaneleri).
- **Hareketli Odak ikonu** (`motion-icons.tsx` `FocusIcon`, telefon alt menüsü): `FocusGlyph` ile aynı çizim — vizör köşeleri dışarıdan
  içeri oturur, turuncu nokta yaylanarak belirir (`.mi-ftop`/`.mi-fmid`; eski `.mi-fbot` kalktı).

## Kural değişikliği

`CLAUDE.md` Bölüm 4'teki "tek kalınlık, tek ton" kuralına istisna eklendi: yalnız `…Glyph` ikonları iki tonludur (gövde + tek imza);
Phosphor ikonları tek tonlu kalır.

## Doğrulama

`npx tsc --noEmit`, `npm run lint` (0 hata; uyarı sayısı 24 → 24), `npm test` (1701 test geçti), `npm run build` temiz.
Açık/koyu modda masaüstü kenar çubuğu ve telefon alt menüsü Playwright ile görsel olarak denendi (ağ taklitli; gerçek Supabase'e
karşı denenmedi). Yeni metin/çeviri eklenmedi, bu yüzden İngilizce karşılık gerekmedi (ikonların `aria-label`'ı yok; etiketleri
çevresindeki metindir).
