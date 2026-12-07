# 531 — Profili düzenle'de kullanıcı adı + bildirim kategori sayaçları

## 1. Kullanıcı adı artık Profili düzenle'den de değişir
- `/profile/edit` içindeki kilitli "@kullanıcı" alanı düzenlenebilir oldu (Ayarlar → Hesap'taki kart aynen durur).
- Yeni kural/mantık yok: `updateOwnUsername` (biçim + benzersizlik hatası çevirisi) ve ilk giriş kurulumunun yardımcıları
  (`lib/first-run-setup.ts` `usernameStatus` / `usernameSuggestions` / `normalizeUsername`, `isUsernameTaken`) yeniden kullanıldı.
  Alan altında canlı durum (kısa / geçersiz / kontrol ediliyor / alınmış + öneri / müsait); kişinin kendi adı sorgulanmaz.
- Alınmış/geçersiz adla "Kaydet" pasif. Kayıtta kullanıcı adı ÖNCE yazılır (çakışırsa avatar yüklenmeden hata görünür),
  sonra profil alanları; ad değişmediyse PATCH'e `username` girmez. Başarıda yeni profil adresine gidilir (eski bağlantı çalışmaz — ipucu metni söyler).
- Çeviri: `profile.usernameChangeHint` (TR+EN) eklendi, kullanılmayan `profile.usernameInSettings` kaldırıldı; durum metinleri `firstRun.username*` anahtarlarıdır.

## 2. "Tümünü okundu" sonrası menüde kalan kategori sayaçları
Kök neden: `markAllRead` iyimser olarak `unread`'i 0 yapıyor, kategori sayıları ise `unreadCount` değişince HEMEN yeniden okunuyordu — sunucudaki
`UPDATE is_read=true` henüz bitmediği için eski sayılar geliyor, sonra tetikleyen bir şey olmadığından yenilemeye kadar kalıyordu.
- Sağlayıcıya `countsEpoch` eklendi: sunucu yazımı BİTTİKTEN sonra (`markRead`/`markUnread`/`markAllRead`/`clearAll`) ve her `refreshCounters` sonunda artar
  (Realtime yankısı da bunu tetikler); `useNotificationViewMenu` kategori sayılarını buna bağlı yeniden okur.
- `readAll`/`clear` olayında menü sayıları sunucu yanıtı beklemeden anında sıfırlanır.
- Test: `run-notifications.mjs` 16b (PATCH 700 ms geciktirilir; düzeltme olmadan kırmızı, "Mesajlar1" kalıyordu). Profil akışı: `run-first-run.mjs` 16–18.
- Bilinen, bu işle ilgisiz: `run-notifications.mjs` 17 (telefonda üst çubuk zil bağlantısı artık gizli, 462-*) kırmızı; 18 arada flaky.

İngilizce karşılıklar eklendi. Yeni SQL/migration yok.
