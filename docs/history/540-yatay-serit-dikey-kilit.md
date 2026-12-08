# 540 — Yatay şeritte dikey kilit

**Sorun:** Telefonda topluluk sayfasındaki sekme şeridini (Akış · Etkinlikler · Üyeler · …) dikey sürünce sekmeler kendi kutusunda yukarı kayıyor, yazıların üstü kırpılıyordu; sitedeki öteki yatay şeritlerde de aynıydı. Neden: CSS'te `overflow-x: auto` verilince `overflow-y` de `auto` olur; şeridin içeriği kutusundan birkaç piksel uzunsa şerit kendi içinde dikey kaydırılabilir olur. 533 şeritlere `touch-pan-y` verdiği için bu kaydırma parmakla da tetikleniyordu. (Taşmayı yaratan tam öğe cihazda doğrulanmadı; kural gereği o koşuldaki her şerit etkilenirdi.)

**Çözüm C** (kullanıcı `docs/mockups/yatay-serit-kilidi/` içinden seçti):
- Her `overflow-x-auto` şerit `overflow-y-hidden` taşır (şeridin içeriği dikeyde hiç kaymaz). `ScrollRow` bunu kendisi verir; elle yazılan şeritlere (öneri şeridi, lightbox küçük resimleri, emoji kategori şeridi, seçili fotoğraflar, pano araç çubukları) eklendi. İstisna (iki yöne kayması istenen kutular): kod bloğu, Markdown `pre`, site istatistik tabloları, API anahtarı `pre`, workflow panosu.
- `ScrollRow` yeni `axis` özelliği alır: varsayılan `both` = `touch-pan-x touch-pan-y` (kart/hikâye/Keşfet şeritleri; ekranı kapladıkları için parmak hep şeritte başlar ve sayfa kaymaya devam etmeli, 533), `x` = `touch-pan-x` (ince çubuk; parmak çubukta başlarsa hiçbir şey dikey kaymaz). `axis="x"` kullananlar: `Tabs`, `ChipRow` (kaydırmalı ve sarmayan), `SectionNav` (iki yerde), alt kategori satırı, `ListToolbar` çip/sekme satırları, arama çip şeridi, üye çipleri, topluluk kategori çipleri, Takip kaynak/kişi çipleri, tepki sayfası sekmeleri, GIF konuları, ekleme seçici süzgeçleri, Odak yorum emoji satırı.

**Koruma:** `src/lib/touch-pan-guard.test.ts` — `touch-pan-x` yanında `touch-pan-y` yoksa aynı satırda `overflow-y-hidden` şart; her `.tsx`'te `overflow-x-auto` yanında `overflow-y-hidden` şart (liste dışı); `ScrollRow` iki ekseni ve `axis="x"`'i, ince çubuk bileşenleri `axis="x"`'i taşır.

**Bilinçli dokunulmadı:** profil şeridi, hikâye şeridi, Keşfet kart şeritleri, workflow adım rayı (iki eksen açık kalır); `touch-none` yüzeyler (tuval vb.).

**Denenmedi:** gerçek iPhone/Safari'de dokunmatik doğrulama yok (bu ortamda cihaz yok); davranış tarayıcının `touch-action` + `overflow` kurallarına dayanır. Yeni metin yok (İngilizce karşılık gerekmedi).
