# 538 — Kart ikonları büyüdü; topluluk alıntısı düzeltmeleri

- **Gönderi kartı altbilgi ikonları 16 → 20 px**: `LikeButton`, `ReactionButton`, `SaveButton`, `CommentCountLink`, `QuoteLike`/`QuoteCommentLink`, `PostLike`/`PostCommentLink` varsayılan `size` değeri 20 (⋮ zaten 20'ydi). Dokunma hedefi (36 px) ve düzen değişmedi; detay sayfaları kendi `size`'ını verdiği için etkilenmedi.
- **"Katıldın ▾" menüsü altbilginin altında kalıyordu**: akıştaki topluluk alıntı kartında üyelik sarmalayıcısı `z-10` idi, altbilgi de `z-10` ve DOM'da sonra geldiği için beğeni/yorum simgeleri menü metnini örtüyordu. Sarmalayıcı `z-20 focus-within:z-30` (⋮ menüsüyle aynı kalıp). Üyelik düğmesi sola yaslandı (`CommunityJoinButton` kökü `items-end` idi).
- **"Akışta paylaş" penceresi telefonda taşıyordu**: alt kart %75 yükseklikle sınırlı olduğu hâlde içerik tek parça `space-y-4` idi; not alanı ve Vazgeç/Paylaş kartın altından taşıyordu. Başlık sabit, gövde kayar, alt satır (`border-t`) sabit; önizleme kapağı `compact` (3:1).
- Testler: `run-community-quote` senaryo 5 (menü altbilginin üstünde, düğme sola yaslı) ve 8 (640 px yükseklikte Paylaş düğmesi kartın içinde). Yeni çeviri anahtarı yok.
