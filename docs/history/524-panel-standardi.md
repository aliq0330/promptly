# 524 — Panel standardı: kaç panel görüneceğini yalnız genişlik belirler

**Sorun.** Aynı tablette bazı ekranlar sol menü + içerik (2 panel), bazıları sol menü + içerik + sağ yan sütun (3 panel) gösteriyordu; tarayıcı yakınlaştırmasını %100 → %90 yapınca (css genişliği ≈ +%11) başka ekranlar 3 panele geçiyordu. Neden: sol menü `lg`'de (1024) 248 px kenar çubuğuna dönüşüyor, sağ yan sütunların çoğu `xl`'de (1280) açılıyordu; ama Takım projeleri, Space genel bakışı, İlişki haritası, Bildirimler (bölünmüş gelen kutusu), Onay kutusu ve Studio yan sütunu/ikinci bölmesini `lg`'de açıyordu. 1024–1279 aralığındaki bir cihazda bu ekranlar sol menü + içerik + 300–360 px yan sütun = yaklaşık 400–450 px içerik bırakıyordu.

**Standart** (`src/lib/page-columns.ts`):

| Genişlik | Panel | İçerik |
|---|---|---|
| < md (768) | 1 | içerik (alt çubuk) |
| md–lg (768–1023) | 2 | 84 px ray + içerik |
| lg–xl (1024–1279) | 2 | 248 px kenar çubuğu + içerik |
| xl+ (≥1280) | 3 | kenar çubuğu + içerik + sağ yan sütun (`--aside-w`) |

Yan sütun, liste + ayrıntı bölmesi ya da "içeriğin yanındaki ikinci bölme" `xl`'de açılır, `lg`'de ASLA; `xl` altında düşer (altına yığılır, sheet'e döner ya da gizlenir). `page-columns.ts`: `ASIDE_GRID_CLASS`, `ASIDE_COLUMN_CLASS`, `SECOND_PANE_MIN_WIDTH/QUERY` (JS tarafı).

**Değişen ekranlar** (lg → xl): `team-projects-section` (üye + etkinlik yan sütunu), Space `overview-tab` (yan sütun, boş durum dahil), `relation-map-view` (inceleme paneli; `isDesktop` sorgusu da 1280), `notification-inbox` (bölünmüş gelen kutusu, `useMinWidth` 1280), `team-review-inbox` (liste + ayrıntı), `studio-view` (kaynak + sonuç iki sütunu).

**Koruma.** `scripts/design-metrics.mjs` → `lgSecondPane` sayacı (`npm test`'te `design-metrics.test.mjs`): `lg:grid-cols-[…px|rem|--aside-w…]` yazan yeni ekran testi kırar. UI testleri: `run-spaces.mjs` 33 (1280 ✓ yan sütun, 1180 ✗), `run-notifications.mjs` 11b (1180 liste → 1280 bölünmüş).

**Bilinçli istisnalar** (`allow` listesi): uygulama çubuğunu gizleyen tam ekran çalışma yüzeyleri — oluşturma formu (`compose.tsx`/`compose-steps.tsx`: kendi adım listesi + önizleme düzeni, 446-*), hikâye oluşturucu, Smart Merge paneli, Spaces ilk boş durum görseli — ve Mesajlar çalışma alanı. Ekip Onaylar ekranı (`team-approvals-section`: `md` 300 px liste + ayrıntı, 475-*) tablette liste + ayrıntı bölmesini bilerek gösterir; standarda çekmek ayrı bir ürün kararıdır (açık).

**Dil:** metin değişmedi; İngilizce karşılık gerekmedi.
