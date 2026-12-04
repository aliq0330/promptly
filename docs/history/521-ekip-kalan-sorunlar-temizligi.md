# 521 — Ekip: 518–520 sonrası kalan beş sorunun temizliği

**Durum:** kısmen yapıldı (aşağıda ne yapıldığı ve ne yapılmadığı açık yazıldı). Canlı veritabanına HİÇBİR şey uygulanmadı; yeni contract dosyası elle uygulanır.

## Yapılanlar
1. **CLAUDE.md eski kurallar temizlendi** (Bölüm 6, "(11-12)", "Ekip dosyası ASIL", "Yansıma içerik taşımaz" maddeleri): ekip kütüphanesi / Space erişim seviyeleri / proje
   kütüphanesi / `space` kanalı kalıntıları tek "KALDIRILDI" cümlesine indi, `mirror_forward`/`file_fanout`/`team_item_sync` anlatımı kalktı, `addSpaceItems`
   anlatımı güncellendi, `spaces_with_team` "KALICI okuma görünümü" olarak belgelendi (67 okuyucu, kaldırma planı yok).
2. **`addSpaceItems` hata-sürümlü yeniden deneme kalktı** (`src/lib/supabase/spaces.ts`): hedefin ana alan olup olmadığı `spaces_with_team.team_area_main`'den bilinir
   (`fetchSpace` doldurur, yoksa tek okuma; oturum önbellekli, okunamayan alan önbelleğe girmez) ve satırlar doğru tabloya (`team_items` ya da `space_items`) ilk seferde yazılır.
   Sunucu koruması (`team_item_use_team_items`, `team_item_not_main`) aynen durur; istemci artık onu "deneme-yanılma" için kullanmaz. UI testi: `run-team-projects` 45h
   (tek `team_items` POST'u, reddedilen üst tablo yazımı 0).
3. **Geçiş kayrakları için contract** (`supabase/contract/20270108100000_team_transition_shims.sql`, CI uygulamaz, istemci yayınlandıktan + eski sekmeler yenilendikten sonra elle):
   `space_items_mirror_forward` (tetikleyici + işlev), tek seferlik `_team_backfill_file_items` ve `promptly.team_item_sync` bayrağının iki koruma işlevindeki kontrolü
   (`space_items_lock_guard`, `space_items_area_review_update`) kalkar. **Davranış değişikliği:** yansıma kimliğine içerik yazan eski bir istemci artık sessizce iletilmez,
   `space_items_mirror_blank` CHECK hatası alır (yeni istemci içeriği zaten asıl öğeye yazar). Testler iki modda da (yalnız migration / `PROMPTLY_CONTRACT=1`) geçer:
   `team-file-items.sql` ve `team-mirror-invariant.sql` kayrak yokken "yansımaya yazmak reddedilir, asıla yazmak çalışır" diye doğrular (yeni kontroller 108 ve 103);
   dönüşüm testleri (57–59, 63) işlev yoksa atlanır.

## Bilerek yapılmayanlar
- **`canvas_my_access` advisor ERROR'u (`security_definer_view`)** olduğu gibi bırakıldı. Görünüm sahibi-çalıştırır olmalıdır çünkü `canvas_access` tablosu istemciye kapalıdır
  (test 27: `authenticated` okuyamaz) ve görünüm yalnız `auth.uid()` satırını döndürür; `security_invoker`a çevirmek tabloyu (kendi satırlarıyla sınırlı da olsa) istemciye açar
  ve her Space okuma politikasının sıcak yolunu (519'da 260–330 ms → ~8 ms) değiştirir; canlı veriyle ölçemeden yapılmadı. İstenirse ayrı bir iş: invoker + `user_id = (select auth.uid())`
  politikası + test 27'nin güncellenmesi + `EXPLAIN` karşılaştırması.
- **`team_library_locked` hata kodu silinmedi:** ölü değil — `team_set_space_access` hâlâ fırlatır, yalnız `teams.library_space_id` ölü sütunu dolu olsaydı (kimse yazmıyor).
  Sütunla birlikte düşmelidir; o güne kadar `teams.ts` eşlemesi ve `tm.error.team_library_locked` çevirisi kalır.
- **`rewriteAreaTerms` / `LanguageTermScope` (518 "3.3b") kalktı DEĞİL:** yerine ortak Space bileşenlerinin (pano, öğe pencereleri) tümüne ekip-özel metin anahtarı geçirmek
  geniş bir arayüz refaktörüdür; bu turda güvenle doğrulanamadı. Yama çalışıyor ve testli (`team-area-terms.test.ts`).

## Doğrulama
- `npx tsc --noEmit`, `npm run lint` (0 hata), `npm test` (1687/1687), `npm run build` temiz.
- SQL: ekip/Space/`canvas-access`/`anon-hardening`/`rls-initplan` ailesi (29 dosya) yalnız migration modunda ve `PROMPTLY_CONTRACT=1` modunda tek tek çalıştırıldı, hepsi `FAILED=0`.
  Not: `run-local.sh`'a birden çok test dosyası verilirse hepsi AYNI veritabanında koşar ve sabit kimlikler çakışır — testleri tek tek çalıştır.
- UI: `run-team-projects` 61/61, `run-team-board` 23/23, `run-team-hub` 56/56, `run-team-chat-hub` 24/24, `run-space-board-tools` 17/17, `run-space-connectors` 15/15.
  `run-spaces` 29/30: senaryo 30 (iOS klavyesi, "normalde arka plan hafif bulanık") kırmızı — bu değişiklikten ÖNCEKİ temiz `HEAD`'te de aynı mesajla kırmızı olduğu ayrı derlemeyle doğrulandı (önceden var, bu işle ilgisiz).
- İngilizce karşılıklar: yeni görünür metin yok (yalnız CLAUDE.md/test/SQL değişti), çeviri eklenmedi.
- Gerçek Supabase'e karşı DENENMEDİ: contract dosyası canlıda uygulanmadı, yalnız yerel PostgreSQL 16'da denendi.
