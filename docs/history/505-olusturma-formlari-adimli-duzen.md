# 505 — İstek · Ayar paketi · Workflow · Beceri oluşturma formları Creator Studio adımlı düzeninde

`446-*` yalnız Prompt formunu tam adımlı düzene (bölüm listesi · adım kartları · canlı önizleme · "Paylaşmadan önce") taşımıştı; İstek ve Ayar paketi yarım
(yeni görsel dil, adımsız), Workflow ve Skill hiç taşınmamıştı. Kullanıcı Artifact mockup'ını ("Creator Studio Formları") onayladı ve dördünün de
**tam** taşınmasını istedi. Veritabanı/RPC/doğrulama kuralı değişmedi; yalnız yerleşim. Migration yok.

## Ortak kabuk (`features/content/compose-steps.tsx`)
- `ComposePreview` genişledi: `leading` (Kart'tan ÖNCE gelen, ilk açılan görünümler — Workflow "Akış") ve `extra` (Detay'dan sonra — Ayar paketi "Dene",
  Skill "Paket"); görünüm = `ComposePreviewView { key, label, node, interactive? }`. `interactive` görünümde içerik pasif değildir (Dene'deki prompt seçici).
  Sekme çizimi tek yerde (`ComposePreviewBody` + `previewViews`); telefondaki "Önizle" penceresi aynı gövdeyi kullanır.

## Formlar
- **İstek** (`create-request-form.tsx`): `ask` Ne arıyorsun? (başlık · tür · açıklama) → `direction` Sonuç yönü (vurgulu "Nasıl bir sonuç istiyorsun?" kartı, çipler yeni satır ekler)
  → `references` (≤6) → `preferences` (Araç · Kategori · Etiketler) → `publish`. Önizleme Kart · Detay (yön + "Yanıtla"). `previewButton={false}` kalktı: telefonda Önizle var.
- **Ayar paketi** (`preset-editor.tsx`): `basics` → `parameters` (sayaç + builder; 0 parametre = eksik) → `details` → `publish`. Eski sağ sütundaki "Bir promptla dene" paneli artık önizleme
  sekmesi **Dene** (`PresetTryPanel`, `interactive`); `aside`/`ComposeAudienceRow` kullanımı kalktı (kabuk "Kim görsün?" satırını kendisi çizer).
- **Workflow** (`workflow-editor.tsx`): `wide` tek sütun, adım listesi + sekmeli editör ve alt sayfa (bottom sheet) KALKTI. `basics` → `steps` → `details` (+ Space satırı) → `publish`.
  "Adımlar" adımında yatay **adım rayı** (`step-rail.tsx` `StepRail`: 1 → 2 → 3 + "Yeni adım ekle", sürükle-bırak ya da kartın Yukarı/Aşağı düğmeleri) ve altında seçili adımın tek editörü
  (Genel · İçerik · Girdi/Çıktı alt alta, eski sekmeler yok; `StepActions` kartın başlığında). Sağ panelde ilk sekme **Akış** (`StepFlowSummary`: adımlar + aralarında taşınan çıktı adları, eksik adım kırmızı).
  `use-layout-mode.ts`, `step-list.tsx`, `SettingsPane`, `StepPreview` silindi (kullanılmıyordu). Doğrulama (`validateWorkflow`) aynı; eksik adım `StepRail`'de kırmızı halka.
- **Skill** (`skill-editor.tsx`): `basics` → `instructions` (Talimat) → `files` → `links` (Birlikte kullanılan beceriler + Bağlı içerik) → `details` → `publish`. SKILL.md gövdesi tek ortak düzenleyicidir
  (`skill-instructions-pane.tsx` `SkillInstructionsPane`): hem Talimat adımı (`#skill-instructions`) hem dosya gezgininin SKILL.md satırı (`#skill-instructions-file`) onu çizer ve AYNI `instructions` durumunu okur.
  Sağda **Kart · Detay · Paket** (Paket = yayınlanacak dosya ağacı + betik rozeti + boyutlar).
- **Dosya gezgini çerçevesi** (`skill-file-frame.tsx`) ekrana değil KENDİ genişliğine bakar (container query): ≥ 32rem ağaç + dosya, ≥ 56rem yan önizleme; daha darda önizleme "Düzenle | Önizleme" anahtarıyla
  dosya alanının yerini alır (editörde çerçeve 760 px'lik adım sütunundadır, yan yana üç bölme sığmaz). Detay sayfası aynı çerçeveyi kullanır.

## Dikkat
- `focus()` yerine eksik alana gitmek için `revealComposeField(id)` (kapalı adımı açar): Skill'de `skill-title/-summary/-category/-instructions/-slug`, Workflow'da `wf-title`/`workflow-steps`.
- Yalnız AÇIK adımın gövdesi görünür; başka adımdaki alana dokunan test önce o adımı açar.
- Çeviri: `cs.request.*`, `cs.preset.*`, `cs.workflow.*`, `cs.skill.*` (`translations-compose-studio.ts`) + `skill.pkg.viewToggle`; hepsi TR+EN, `node scripts/build-i18n.mjs` çalıştırıldı.

## Testler
- Yeni `tests/messaging-ui/run-create-steps.mjs` (9/9; CI `ui` işine eklendi). Uyarlananlar: `run-create-destination` (16/16; eski `[data-compose-type]` seçicisi ve adım açma), `run-community-posts` (36/36),
  `run-skills-package` (33; adım gövdeleri `@layer base` ile görünür yapılır, SKILL.md `#skill-instructions-file`, önizleme anahtarı), `run-workflow-space` (editör senaryoları adımları açar).
- Önceden kırık olup bu işle ilgisiz kalanlar (değişmemiş ana dalda da kırmızı): `run-workflow-space` 1 ve 10b (sayfa), `run-preset-try` 3c ve 5, `run-skills-social` 13b.
- Birim: `npm test` 1676/1676. Gerçek Supabase'e ve fiziksel cihaza karşı DENENMEDİ (ağ taklitli Chromium).

İngilizce karşılıklar eklendi (yukarıdaki anahtarlar).
