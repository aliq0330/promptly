# 499 — Ana Sayfa üst alanı: tek satır hikâye + segment sekmeler

Kullanıcı Ana Sayfa'nın hikâye boş durumunu ve sekme satırını beğenmedi (cümle halkanın altında tek başına bir satır, iki yatay çizgi,
boşluk). Tuvalde beş seçenek çizildi (mevcut, A–D, E); **E** seçildi: hikâye kısmı A, sekme kısmı D.

## Ne değişti
- **Hikâye şeridi** (`features/stories/story-tray.tsx`): Ana Sayfa'da takip edilenlerin/toplulukların hikâyesi YOKKEN şerit tek satır
  (`data-story-empty-row`) — solda kendi halkan (+ rozeti), sağda "Hikâyeni paylaş" (`stories.tray.shareTitle`, kendi hikâyen varsa
  "Hikâyen") + "Takip ettiklerinin ve topluluklarının hikâyeleri burada görünür." Başkasının hikâyesi varsa şerit ESKİSİ gibi (halkalar +
  "Hikâyen" etiketi). Topluluk sayfası şeridi değişmedi. Çevrimdışı/yükleme hatası satırı boş durum cümlesinin yerini alır (eskisi gibi).
  Kendi halka bloğu tek `ownCell(label)` işlevinden çizilir.
- **Sekme satırı** (`features/content/section-nav.tsx`): yeni `variant="segment"` — tam genişlik segment kontrol (`Tabs segmented fill`) +
  yanında 40 px kenarlıklı kare Filtre düğmesi (etkin süzgeçte sayı rozeti, `iconButtonClassName`). Üst/alt çizgi ve beyaz şerit yok.
  `Tabs`'a isteğe bağlı `fill` eklendi (yalnız `segmented`): segmentler genişliği paylaşır, seçili = `primary-soft` + `text-primary-text`.
  Ana Sayfa (`feed-tabs.tsx`, `layout="home"`) `variant="segment"` kullanır; Keşfet zaten `menu` varyantında. `variant="tabs"` (altı çizgili) duruyor.
- Veri/SQL/rota değişikliği YOK. Çeviri: `stories.tray.shareTitle` TR+EN.

## Not
Yeni segment, sekmelerin rol/ad/sıra düzenini değiştirmez (`role="tab"`, "Akış görünümü" tablist); testler bunlara bakar.
