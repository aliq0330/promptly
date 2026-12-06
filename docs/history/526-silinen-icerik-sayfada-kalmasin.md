# 526 — Silinen içerik sayfada kalmasın

**Sorun:** Prompt detay sayfasında ⋮ → Sil sonrası içerik veritabanından gidiyor ama sayfa aynen duruyordu (yenileyene kadar); ⋮ menüsü yeniden açılınca yalnız "Sil" kilitli, "Düzenle" vb. çalışıyordu. Sebep: `PromptDetailView` `PostMenu`'ye `onDeleted` vermiyordu (istek/workflow/ayar paketi/sonuç detaylarında vardı).

**Yapılan:**
- `PromptDetailView`: silme başarılı olunca `removeFromCache` + `router.replace("/")` (Geri tuşu silinmiş sayfaya dönmez). `RealPromptsProvider`'a `removeFromCache` eklendi (diğer sağlayıcılarla aynı).
- `PostMenu`: silme başarılı olunca menü kendini kaldırır (`deleted`), silinmiş içeriğe başka işlem sunulmaz; kimlik `lib/deleted-content.ts`'e yazılır.
- `useFeedPages` / `useForYouPages`: Geri tuşu belleğinden ya da cihazdaki son kopyadan çizilen liste `withoutDeleted` ile süzülür (silinmiş gönderi geri gelmez).
- `FeaturedPostCard` (Sana özel "Öne çıkan"): `onDeleted` ile büyük kart listeden kalkar.

**Denetlenen, sorunsuz çıkanlar:** yorum silme (yerinde kalkar/yer tutucu), istek · workflow · ayar paketi · sonuç detayı, Skill detayı, alıntı sayfası, topluluk gönderisi sayfası, topluluk/Space/koleksiyon/hikâye silme akışları (hepsi çıkış ya da yönlendirme yapıyor).

Yeni bir silme yüzeyi `PostMenu`'ye `onDeleted` vermeli (detay sayfasında yönlendirme, kartta listeden çıkarma).
