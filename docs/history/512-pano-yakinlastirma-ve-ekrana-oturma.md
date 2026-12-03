# 512 — Pano: yakınlaştırma ve ekrana oturma

**İstek (511'in telefondaki sorunu):** Pano telefonda kırpılıyordu (sabit 720 px genişlik), yazılar küçük, ok etiketi adımın üstüne biniyordu, yakınlaştırma yoktu.
Pano ilk açılışta içeriği net ve okunur göstermeli, cihazdan cihaza ekrana oturmalı, + / − ile yakınlaşıp uzaklaşılabilmeli.

**Yapılan:**
- Sabit `MIN_BOARD_WIDTH` + `ScrollRow` kalktı. Kapsayıcının GERÇEK genişliği ölçülür (`ResizeObserver`); saf `lib/workflow-board-fit.ts` `pickBoardFit`
  yazı ölçeği ≥ 0,8 kalacak en çok sütunu seçer (telefon 1, tablet 2–3, masaüstü 3–4) ve ilk ölçeği tüm içerik sığacak biçimde verir (en çok 1,2×;
  alt sınır 0,3×). Ekran dönünce/yeniden boyutlanınca kendiliğinden yeniden hesaplanır.
- Kontroller: **−**, yüzde, **+**, **Sığdır** (`spaces.board.zoomIn/zoomOut/fit` çevirileri yeniden kullanıldı), iki parmakla yakınlaştırma (pointer olayları,
  `touch-action: pan-x pan-y`), Ctrl/⌘ + tekerlek ve fareyle yatay sürükleme. Yakınlaşırken görünür alanın yatay ortası yerinde kalır; ölçek 0,3–2,5.
  Dikey kaydırmayı sayfa yapar (iç içe kaydırma yok), yatay kaydırma yalnız yakınlaşınca/sığmayınca vardır.
- Netlik: diyagram `fit={{mode:"fixed", scale}}` ile kendi boyutunu `yerleşim × ölçek` alır; tarayıcı her ölçekte yeniden çizer (bulanık bitmap yok).
- Ok etiketi: yerleşime `gapX` seçeneği (varsayılan değişmez) ve ok başına `labelMax` eklendi; Pano adımlar arası boşluğu 120 yapar, etiket boşluğa sığar.
  Space panosundaki çerçeve varsayılan değerlerle AYNI çizer.

**Kurallar:** Yeni bir salt okunur diyagram yüzeyi sabit genişlik yazmaz; `pickBoardFit` + `fixed` kipini kullanır. Pano hâlâ salt okunurdur, kayıtlı düzen yok.

**Test:** `src/lib/workflow-board-fit.test.ts` (7 + 1 birim); `run-workflow-space.mjs` 8c (390 px: tek sütun, ölçek ≥ 0,8, hiçbir adım kırpılmaz,
yatay kaydırma yok), 8d (+/−/Sığdır, sınırda düğme kapanır), 8e (1440 px). 1 pano ve 10b önceki iş gibi bu değişiklikten bağımsız kırmızı/aralıklı.
Gerçek mobil cihazda iki parmakla yakınlaştırma DENENMEDİ (taklit Chromium); dokunmatik pinch yolu yalnız kod olarak yazıldı.

**i18n:** yeni anahtar yok; `workflow.board.hint` metni (TR+EN) yakınlaştırmayı anlatacak biçimde güncellendi, `build-i18n` çalıştırıldı.
