# 531 — Yatay şeritte dikey kaydırma takılması

**Sorun:** Telefonda Keşfet'te (ve çip/sekme satırı olan her sayfada) parmak bir yatay şeride değdiğinde sayfa dikey kaymıyordu. Şeritler `touch-pan-x` taşıyordu = `touch-action: pan-x`: tarayıcı o parmak için yalnız yatay kaydırmaya izin verir, dikey hareket sayfaya hiç ulaşmaz. Keşfet kartları ekranın neredeyse tamamını kapladığı için parmak hep şeritte başlıyordu. Aynı hata Odak sonuç satırında `528-*` ile düzelmişti; bu kalıp diğer şeritlerde kalmıştı.

**Çözüm A** (kullanıcı onayıyla): şeritler `touch-pan-x touch-pan-y` (= `pan-x pan-y`) olur; tarayıcı ilk hareketin yönüne bakar, yataysa şerit, dikeyse sayfa kayar. `overscroll-x-contain` kalır (kenarda sayfaya zincirlenmez).

**Tarama sonucu** (`src/` içinde `touch-pan`/`touch-action`/`touchAction` tamamı): `touch-pan-x` tek başına yalnız dört yerdeydi — `components/ui/scroll-row.tsx` (Keşfet şeritleri, `Tabs`, `ChipRow scroll`, arama çipleri, hikâye/profil/topluluk şeritleri…), `components/ui/chip.tsx` (`ChipRow` sarmayan hâl), `features/content/section-nav.tsx` (`SectionNav` karoları), `features/categories/category-view.tsx` (alt kategori satırı). Dördü düzeltildi. Dokunulmayanlar bilinçli: `touch-none` (tuval, Space panosu, hikâye/arama/çağrı sürüklemesi, ilişki grafiği, minimap, scrub çubuğu), `coverflow` (`pan-y`), Odak sonuç satırı ve workflow panosu (zaten iki eksen). JS tarafında şerit dokunuşunu engelleyen bir şey yok (`use-horizontal-scroll` yalnız fare; `Modal`/Odak `touchmove`'ları kendi yüzeylerinde).

**Koruma:** `src/lib/touch-pan-guard.test.ts` — yorum olmayan hiçbir satırda `touch-pan-x` yanında `touch-pan-y` olmadan (ya da `touch-action: pan-x` tek başına) yazılamaz; dört paylaşılan şeridin iki ekseni açık kaldığı ayrıca denetlenir. Yeni yatay şerit `ScrollRow` kullanır.

**Denenmedi:** gerçek iPhone/Safari'de dokunmatik doğrulama yok (bu ortamda cihaz yok); iOS'un yatay şeritte eksen kilidi uyguladığı varsayımına dayanır. Yeni metin yok (İngilizce karşılık gerekmedi).
