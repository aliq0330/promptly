# 513 — Topluluk başvuru sayfası alıntı sayfasının düzenine çevrildi

`/communities/post/local?id=` artık başvurulan içeriğin tam detay sayfasını (bant, prompt metni, sonuçlar, yan sütun) gömmez; `/quotes/local` (465) ile AYNI düzendedir:

1. **Başvuru şeridi:** başvuran, "Alıntı" rozeti, zaman, ⋮ menüsü, not.
2. **Eylem satırı notun hemen altında** (`DetailActionBar`): beğeni/tepki · yorum · Kaydet · … Paylaş + "N kişi tepki verdi". Hepsi GÖNDERİNİN kendisine bağlıdır (`community_post_id`); orijinalin sayaçları karışmaz. Kaydet gönderide korunur (istek başvurusunda ve yerel gönderide yine yok).
3. **Başvurulan içeriğin kartı** (`QuotedContentCard`, alıntı sayfasıyla aynı bileşen): alt satırda "Orijinal içeriği aç". İçerik gittiyse "Bu içerik artık görüntülenemiyor" yüzeyi.
4. **Gönderinin yorumları** (`DetailComments` + `CommentSection communityPostId`; üye olmayan/kapatılmış toplulukta yazma kapalı + nedeni).

**İstatistik** alıntı sayfasındaki gibi eylem çubuğundan ⋮ menüsüne taşındı (`CommunityPostMenu`, `post-page-menu.tsx`: İstatistik · notu düzenle · şikâyet · yönetici olarak kaldır · sil · başkasının gönderisinde Sessize al/Engelle).

Kod: `QuotedArt/QuotedKicker/QuotedContentCard` artık `Quote`'a değil `QuotedSource` (`id`, `content`, `skill?`) biçimine bağlıdır; hem `Quote` hem `CommunityPost` uyar. `goneLabel` ile kayıp içerik metni sayfaya göre verilir.

- `PostScopeProvider` artık sayfa tarafından kullanılmıyor (`post-scope.tsx` ve `Engage*` içindeki `usePostScope` dalları ölü; ayrı temizlikte kaldırılabilir).
- Kalkan çeviri anahtarları: `communities.post.page.scopeHelp`, `communities.post.page.commentsTitle`, `communities.post.page.commentsHelp`. Yeni anahtar yok (İngilizce karşılık gerekmedi).
- Testler: `run-community-posts.mjs` 3d, 16, 16b, 16d güncellendi (36/36); `run-quotes.mjs` 18/18. Ağ taklitli; gerçek Supabase'e karşı denenmedi. `run-skills-social.mjs`'in 12 senaryosu main'de de kırmızıydı (465 notu), dokunulmadı.
