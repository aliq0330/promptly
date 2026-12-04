# 523 — Ekip proje ana sayfası: satır liste, arama/sıralama, Arşivle, Gezgin

Kaynak: canvas panosu "Proje sayfası · şu an ve öneri" (`ProjectPage.dc.html`). 522'de yalnız dosya ekranı yenilenmişti; proje ana sayfası (Dosyalar listesi) önerinin dışında kalmıştı. Kullanıcı kararı: "öneriyi birebir uygula".

## Ne değişti (`features/teams/project/`)
- **Başlık:** telefonda `DrillHeader` alt satırı "Lider · N dosya · M öğe" + kişi yüzleri (`trailing` yuvası); `md`+ bantta aynı özet + "Kişiler ve roller" düğmesi (bilgi penceresi), "Proje sohbeti", "Yeni dosya". Yan sütundaki kişi kartı kalktı (kişiler bilgi penceresinde).
- **Bekleyen şeridi** (lider): sıcak zeminli tek satır "N öğe seni bekliyor → Kuyruğu aç".
- **Açıklama:** doluysa en çok 2 satır; boşsa liderde tek satır "Açıklama ekle… · yalnız lider" (proje ayarlarını açar), diğerlerinde hiçbir şey.
- **Dosya listesi** (`project-files-list.tsx`): kart yerine satır — küçük kolaj, ad + durum çipi, "öğe · pano · son güncelleme", onay açıkken onaylı/bekleyen çubuğu (yalnız lider: bekleyen sayısını yalnız lider bilir). `xl`+ aynı satırlar TABLO olur (Ad · Öğe · Pano · Onay · Güncelleme · ⋮). Satırın tamamı bağlantıdır (uzayan bağlantı), ⋮ üstte kalır.
- **Arama + sıralama:** "Dosyalar · N" başlığı; arama başlıkta aksan/harf duyarsız (telefonda simgeyle açılır), sıralama Son güncellenen (varsayılan) / Ada göre. Saf kurallar `lib/team-project-files.ts` (birim testli). "Son güncelleme" sunucudan gelen alan `updated_at`'lerinin en yenisidir (`detail.areas`, yeni SQL gerekmedi).
- **⋮ menüsü (lider):** Yeniden adlandır, **Arşivle**. Onay bekleyen öğesi olan dosya arşivlenmez (sunucu `file_has_pending`, arayüz çağrı yapmadan açıklar). **Arşivlenenler** bölümü (lider, kapalı gelir; açılınca okunur) satır başına "Geri al".
- **Gezgin:** dosya sayfasındakiyle AYNI bileşen — `xl`+ sol bölme, tablette "Dosyalar" çekmecesi; telefonda yok. Telefonda "Yeni dosya" altta sabit tam genişlik (klavye açılınca gizlenir); eski yüzen düğme ve `md+` kesikli "Yeni dosya" kartı kalktı.

## Veritabanı (expand, `20270110100000_team_file_archive.sql`)
`team_archive_file(dosya, arşivli)` (lider; idempotent; geri alırken 30 dosya sınırı; denetim günlüğü `file_archived`/`file_restored`) ve `team_project_archived_files(proje)` (lider). `team_files.archived_at` sütunu zaten vardı ve `team_project_get` onu süzüyordu. Ziyaretçiye KAPALI (`smoke-test.mjs`). Test: `supabase/tests/team-file-archive.sql` (normal + `PROMPTLY_CONTRACT=1`).

## Dürüst notlar
- Arşivlenen dosyanın içeriği/panoları/erişimi silinmez; yalnız listeden, Gezgin'den ve sayılardan kalkar. `detail.itemCount` (proje geneli kalıntı sayısı) arşivli dosya öğelerini içerebilir; özet satırı dosya öğelerini toplar.
- Canlı Supabase'e karşı DENENMEDİ; migration canlıya CI ile uygulanır, Edge Function değişikliği yok.
- İngilizce karşılıklar eklendi (`tp.home.*`, `tm.error.file_has_pending`).
