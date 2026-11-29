# 500 — Mobil alt menüde Mesajlar'ın hareketli ikonu

Mobil alt menüde Ana Sayfa, Odak, Bildirimler ve Keşfet hareketli ikon kullanıyordu (`335-*`); Mesajlar yuvası ise düz `MessagesSquare` ikonunda kalmıştı.

- `MessagesIcon` (`components/ui/motion-icons.tsx`): Phosphor `chats` ile aynı yerleşimde iki konuşma balonu (çizgi, 24 birimlik `viewBox` içinde `Ph line`). Sekme AKTİF olunca bir kez oynar: ön balon `mi-ma`, arkadaki `mi-mb` (90 ms gecikmeli) yay eğrisiyle yerine oturur; sayfa açılışında oynamaz, hareketi azalt açıkken süre ≈ 0 (son kare = dinlenme karesi).
- `mobile-nav.tsx` `MOTION_ICONS` tablosuna `MESSAGES_HREF` eklendi; kural aynı: yeni bir alt menü hedefi hareketli ikon alacaksa o tabloya girer.
- Test: `tests/messaging-ui/run-motion.mjs` senaryo 2b (açılışta oynamaz, Mesajlar'a geçince iki balon da animasyon alır).
- Masaüstü/tablet ray ve kenar çubuğu ikonları değişmedi (orada hareketli ikon yok). Yeni metin yok → i18n etkisi yok.
