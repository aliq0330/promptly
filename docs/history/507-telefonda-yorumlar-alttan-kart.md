# 507 — Telefonda yorumlar: 3 yorumun altında "Tümünü gör", tam liste alttan kartta

"Tümünü gör" yorumları aynı sayfada uzatıyordu; ayrı sayfa yerine **sayfanın üstüne açılan katman** (mockup: Artifact olarak paylaşıldı, `docs/mockups/` altına eklenmedi) seçildi.

- **Telefon (`< sm`, `features/prompts/comment-section.tsx`)**: sayfada yalnız ilk 3 üst düzey yorum; hemen altında tam genişlik «Tümünü gör (N)» düğmesi (`data-comment-view-all`).
  Başlıktaki eski «Tümünü gör / Daha az göster» bağlantısı telefonda çizilmez. Düğme ortak `Modal` kartını açar (`data-comment-sheet`): başlık + ✕, sıralama çipleri, kayan yorum listesi
  (+ `LoadMore`: sonraki sayfa kendiliğinden), altta sabit yazma kutusu. Aynı `useCommentThread` örneği kullanılır → kartta yazılan yorum sayfadaki özette de görünür; ikinci veri akışı yok.
  Kart %75 açılır, yukarı sürüklenince %90 olur, aşağı sürükleyince kapanır (ortak `Modal`/`useSheetDismiss`).
- **Masaüstü/tablet (`sm`+)**: değişmedi — başlıktaki «Tümünü gör» yerinde açar, «Daha az göster» toplar.
- **Bildirimden belirli yoruma gelmek (`?hl=comment:`)**: telefonda kart baştan açılır (yorum görünsün diye); sayfadaki özet o sırada düğüm başvurularını kartınkine bırakır
  (aynı kimlik iki kez kayıt olup kaydırma/vurgu bozulmasın).
- **Yorum yazınca**: kart açıksa orada kalır; satır içi kutudan yazılıp sıra «En yeni» değilse yazılan yorum özetin dışında kalabileceği için kart açılır.
- Dil: `comments.viewAllCount` (TR «Tümünü gör ({{count}})» · EN «View all ({{count}})») eklendi; `node scripts/build-i18n.mjs` çalıştırıldı.
- Testler (`tests/messaging-ui/run-detail-pages.mjs`): 3a (3 yorum + düğme hemen altında + kart + kapatma), 3a-2 (kartta yazılan yorum sayfada görünür), 3a-3 (masaüstünde kart yok);
  3b taklit saatini tohum yorumlardan sonraya alır (yeni yorum "en yeni" olsun). `run-detail-pages` 52/52, `run-comment-order` 9/9, `run-scale` 6/6, `run-comment-extras` 20/20 (GIPHY anahtarıyla derlenmiş).
- Denenmedi: gerçek Supabase, fiziksel telefon (iOS klavye ile kart davranışı ortak `Modal` kuralıdır, bu özellik için ayrıca denenmedi).
