# 536 — Topluluğu akışta gönderi olarak paylaşma + kişilere gönderme

## Ne yapıldı
- **Topluluk, `content_quotes`'un altıncı hedefidir** (Prompt · İstek · Workflow · Ayar paketi · Skill · Topluluk). Akışta gönderide yalnız isteğe bağlı not (≤ 500) + topluluk kartı görünür (kapak, ad, "Herkese açık · N üye" / "Kapalı · N üye", açıklama, tek üyelik düğmesi: Katıl · İstek gönder · İstek gönderildi · Katıldın). Alıntı kendi beğeni/yorum/istatistik/bildirimine sahiptir; topluluğun hiçbir sayacına karışmaz (`chat_groups`'a sayaç EKLENMEDİ).
- **Kim paylaşabilir:** herkes (üye olmak gerekmez). `public` ve `restricted` ("Kapalı") topluluk paylaşılır (Kapalı'nın KARTI zaten herkese okunur, içeriği/üye listesi hâlâ üyeye özel). Eski `private` ve silinmiş topluluk `content_not_found` verir (varlığı sızmaz); topluluk sonradan `private` olursa alıntı okuma politikasında gizlenir, geri açılınca döner; topluluk silinirse alıntı CASCADE ile gider. Aynı topluluk 24 saatte bir, günde ≤ 30, engel kuralları `create_quote`'tan gelir (tek yazma yolu).
- **Bildirim:** topluluğun sahibi + yöneticileri (`owner`/`admin`) `"<ad>" topluluğunu akışında paylaştı.` alır (`_community_notify`, sınıf `important`; `system` türü, `cquote:` dedupe; yazan kendisi yöneticiyse kendine gitmez). İçerik alıntısındaki `quote` türü bildirim DEĞİŞMEDİ. Cümle kalıbı `notification-message.ts` `COMMUNITY_TEMPLATES` + `notifMsg.communityQuoted`.
- **Giriş yeri YALNIZ topluluk sayfasının ⋮ menüsüdür** (Oluştur'da, genel Paylaş penceresinde ve "Topluluklarda alıntıla" akışında YOK): **Akışta gönderi olarak paylaş** (vurgulu) · **Kişilere gönder** · Bağlantıyı kopyala. Arayüz metninde "alıntıla" geçmez. `Akışta paylaş` penceresi (`CommunityQuoteDialog`): önizleme gönderide görüneceğin aynısı, not ≤ 500, Vazgeç/Paylaş, başarıda "Gönderiyi aç".
- **Kişilere gönder:** mevcut Paylaş penceresinin kişi ızgarası (`ShareModal` hedefi `community`: yalnız kişiler + bağlantı; hikâye/Space/koleksiyon/dışa aktarma yok). Sohbete düz metin bloğu olarak gider (`community-share-format.ts`; mesaj şeması değişmedi), baloncukta `SharedCommunityCard` (kapak, ad, "Herkese açık · N üye", **Katıl** + "Topluluğu aç"); erişilemeyen topluluk "Sayfa gizli veya kaldırılmış". `?shareCommunityId=` bekleyen paylaşım bağlantısı da çalışır.
- **Başka topluluğa paylaşma eklenmedi** (kullanıcı kararı; ileride "önerilen topluluklar" olarak düşünülebilir): `QuoteSection` topluluk türünü kabul etmez.

## Dosyalar
- SQL: `supabase/migrations/20270111100000_community_quotes.sql` (`-- ci:allow-destructive`: `target_id` üretilmiş sütunu yeni hedefi kapsayacak biçimde yeniden kurulur, veri silinmez), test `supabase/tests/community-quotes.sql`.
- İstemci: `lib/supabase/quotes.ts` (`Quote.community`), `features/quotes/quoted-community.tsx` (kapak/etiket/üyelik düğmesi/`QuotedCommunityCard`), `quote-card.tsx`, `quoted-content-card.tsx`, `features/communities/community-quote-dialog.tsx`, `community-page.tsx`, `features/messages/{community-share-format,share-message,use-pending-share,shared-content-card,message-bubble,reply-quote}`, `share-modal.tsx`, `lib/supabase/communities.ts` (`fetchMyJoinStatus`).
- Testler: `community-share-format.test.ts`, `notification-message.test.ts`, `tests/messaging-ui/run-community-quote.mjs` (CI `ui` işine eklendi).

## İngilizce
Eklendi: `quotes.community.*`, `quotes.page.openCommunity`, `notifMsg.communityQuoted` (+ `node scripts/build-i18n.mjs`).

## Dürüst durum
Gerçek Supabase'e/fiziksel cihaza karşı DENENMEDİ; SQL yerel PostgreSQL'de, arayüz ağ taklitli Playwright'ta sınandı. Migration canlıya `main`'e birleşince `deploy.yml` ile uygulanır (elle uygulanmadı).
