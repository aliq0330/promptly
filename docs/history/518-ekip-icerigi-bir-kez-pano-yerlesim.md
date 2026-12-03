# 518 — Ekip içeriği: "içerik bir kez, pano yalnız yerleşim"

Kaynak: kullanıcı planı "518" (Faz 0–4). Bu oturumda **Faz 0 + Faz 1 + Faz 3 (+ ölü sütun temizliği)** uygulandı (expand + istemci + ayrı contract dosyaları); Faz 2 ve Faz 4 planın kendi kapıları yüzünden yapılmadı (aşağıda gerekçe).

## Ne yapıldı

**Faz 0 (hazırlık, davranış değiştirmez)**
- `supabase/tests/team-mirror-invariant.sql` — yansımanın içerik + onay + başvuru sütunları HER ZAMAN asıl öğeyle aynıdır (13 kontrol). `_mirror_diff()` yansımayı `space_items_resolved`dan okur, bu yüzden test contract öncesi ve sonrası AYNI geçer.
- `20270102100000_team_file_items_view.sql` — `team_file_items_v` (security_invoker; yalnız ana alandaki asıl öğeler; ziyaretçiye kapalı). "Yansımayı iki kez sayma" artık yapısal.
- `scripts/inventory-space-items.mjs` — migration'lardan bir kalıba dokunan işlevlerin SON tanımını listeler (canlı `pg_proc` asıl kaynaktır).

**Faz 1 (yansıma yalnız yerleşim taşır; içerik asıldan çözülür)**
- `20270103100000_team_item_resolved_reads.sql` (expand): `space_items_resolved` görünümü (yansıma satırı içerik/onay/başvuru sütunlarını asıl öğeden alır), `_team_row_visible` / `_space_row_private` (VOLATILE: INSERT…RETURNING tuzağı), yeni RLS politikaları ve görünürlüğü/sayımı yansımadan okuyan ~15 işlevin yeniden yazımı (pano silme/ok/pin/aktarım/kopya/özet/etkinlik/onay panosu). `anon` için `_team_row_visible`, `_space_row_private` EXECUTE ve görünüm SELECT verildi (ziyaretçi sorguları "permission denied" değil BOŞ dönsün).
- İstemci: `fetchSpaceItems` → `space_items_resolved`; `updateSpaceItem` içerik alanlarını (başlık/gövde/not/gizlilik) ASIL öğeye, yerleşim alanlarını (renk, grup, ok, kilit, `data`) yansımaya yazar; `space-provider` yansımanın asıl kimliğini iletir. (`src/lib/supabase/spaces.ts`, `space-provider.tsx`; UI taklidi `mock-spaces.mjs` görünüm adını tabloya eşler.)
- Testler: `team-mirror-blanked.sql` (14 kontrol: yansımalar tetikleyicisiz boşaltılınca bütün okumalar, sayımlar, ok/pin/taslak gizleme aynı kalır) + var olan ekip testlerinin ham `space_items` okumaları `space_items_resolved`a çevrildi (iki durumda da geçer).

## Contract (otomatik UYGULANMAZ) — `supabase/contract/20270104100000_team_mirror_blank.sql`
CI yalnız `supabase/migrations/`ı uygular; contract, yeni istemci yayınlandıktan SONRA elle (SQL Editor / MCP, `schema_migrations` kaydıyla) çalıştırılır. İçeriği (`-- ci:allow-destructive`):
1. `space_items_file_link` / `space_items_area_review_insert` / `_team_backfill_file_items`: yansıma boş doğar/bağlanır.
2. `space_items_file_fanout` (asıl → yansıma yayma) tetikleyicisi + işlevi DÜŞER.
3. `space_items_mirror_forward` GEÇİŞ KAYRAĞI olarak kalır: eski bir istemci yansıma kimliğine içerik yazarsa değişiklik asıl öğeye iletilir, yansıma boş kalır (sessiz kayıp yok). Ayrı, sonraki bir contract bu kayrağı ve `promptly.team_item_sync/origin` kayraklarını kaldırır.
4. Var olan yansımaları boşaltır (`promptly.team_item_sync` ile korumalar/iletme atlanır) ve `space_items_mirror_blank` CHECK'ini ekler (yansımada içerik/onay sütunu dolu olamaz).

Yerelde doğrulama: `PROMPTLY_CONTRACT=1 supabase/tests/run-local.sh <test.sql>` migration'ların üstüne `supabase/contract/*.sql`i oynatır. Ekip/Space ailesinin 29 SQL testi contract öncesi VE sonrası yeşil.

**Uygulama sırası:** (1) dal birleşir → CI migration'ları uygular + istemci yayınlanır; (2) istemci canlıda kararlıyken contract elle uygulanır; (3) bir sürüm sonra `mirror_forward` kayrağı kaldırılır. Contract'ı istemciden ÖNCE uygulamak eski istemcide yansımaların boş görünmesine yol açar.

## Faz 3 — `team_*` sütunları `spaces`ten `team_areas`a (expand CI'da, contract elle)

**Expand — `supabase/migrations/20270105100000_team_areas.sql` (CI uygular, davranış koruyucu):**
- `team_areas(space_id pk → spaces cascade, team_id, creator_id, access_mode, project_id, file_id, area_main, board_group_id, board_position)` + dizinler + RLS (okuma `can_read_space(space_id)`; istemci YAZAMAZ) + `spaces`ten tek sorguluk dolgu.
- `spaces → team_areas` TEK YÖNLÜ eşitleme tetikleyicisi (`spaces_team_areas_sync`): expand sürecinde yazıcılar eski sütunlara yazar, tablo kendiliğinden doğru kalır.
- **Uyumluluk görünümü `spaces_with_team`** (security_invoker; eski `team_*` adlarını `team_areas`tan verir). 67 okuyucu işlev `public.spaces` yerine bunu okur (sütun adları aynı kaldığı için gövde değişmedi; `for update` olan tek işlev `perform 1 … for update` + görünüm okumasına bölündü).
- İstemci: `spaces.ts` `spaces_with_team`'ten okur (`fetchSpace`, `withTeamIds`, `fetchSpacePalettes`); `updateSpace` artık yalnız `spaces` tablosuna yazar ve güncel satırı görünümden okur (contract sonrası tabloda `team_*` yok). `scripts/smoke-test.mjs` görünümü + `team_areas`'ı denetler (eski `spaces.team_id` denetimi kalktı).

**Contract — `supabase/contract/20270105100000_team_areas_contract.sql` (CI UYGULAMAZ):**
1. Yazıcılar `team_areas`a yazar: `_team_area_make`, `team_create_space/board/board_in_group`, `team_reorder_boards`, `_team_board_group_tidy`, `_team_offboard`, `teams_before_delete`, `team_delete`, `team_set_space_access`, `team_projects_after_update`, `team_rename_board/file`, `team_update_project`; `spaces_team_area_guard`/`spaces_before_update`/`spaces_team_counter`/`spaces_team_channels_archive` yeniden yazıldı. Eski `spaces_team_area_shape` CHECK'i yerine `team_areas_shape` CHECK'i + ertelenmiş kısıt tetikleyicisi (`kind='team_area' ⇔ project_id var`); proje/dosya silinince alan Space'i `team_areas_after_delete` ile gider (eski FK cascade'in karşılığı); sayaç `team_areas_counter`da.
2. Ölü sütun temizliği: `spaces.project_space_id/approvals_needed`, `teams.library_space_id/require_approval/approvals_needed/hide_unapproved/version_keep/mcp_*`, `space_items.approved_*/review_requested_*/deprecated_*/content_rev/use_count/works_*/review_started_at` + yalnız onlara bakan tetikleyiciler (`space_items_approval_guard/review_guard/rev_bump/review_started/protect_counters`, `spaces_project_link_guard/children_sync`). `my_teams`/`team_list_spaces`/`team_access_overview` dönüş şekli korunur (`library_space_id`/`is_library` artık hep boş/false).
3. `spaces.team_*` sütunları düşer; `spaces_with_team` ve `team_file_items_v` yeniden kurulur.

**Davranış notu:** contract sonrası kişisel Space'in `team_areas` satırı yoktur; `spaces_with_team.team_access_mode` onda `null` döner (eski `'all'` değeri yalnız dolgu idi). Ekip silinince proje-dışı alan satırları silinir, diğerleri `team_id=null/access_mode='all'` olur.

**Doğrulama (yerel PostgreSQL 16):** 141 SQL test dosyası hem yalnız-expand hem `PROMPTLY_CONTRACT=1` (Faz 1 + Faz 3 contract'ları) durumunda yeşil; 21 test dosyasının ham `spaces.team_*` okumaları görünüme çevrildi, iki durumda çalışır (`team-membership` fixture'ı `\if` ile, `teams-core` korumalı-yazma kontrolü sütun varlığına göre). Birim 1687/1687, tsc ve lint (0 hata) temiz, `npm run build` temiz; ağ taklitli UI: `run-team-projects` 61/61, `run-team-board` 23/23, `run-space-personal-canvas` yeşil, `run-spaces` 29/30 ve `run-workflow-space` 43–44/46 (başarısız senaryolar değişiklikten ÖNCEKİ taban çizgide de aynı). Gerçek Supabase'e KARŞI DENENMEDİ.

**Uygulama sırası:** (1) dal birleşir → CI expand'ı uygular + istemci yayınlanır; (2) önce `select count(*) from spaces where team_id is not null or team_project_id is not null` = `select count(*) from team_areas` doğrulanır; (3) sırayla `20270104100000_team_mirror_blank.sql`, ardından `20270105100000_team_areas_contract.sql` elle uygulanır (`schema_migrations` kaydıyla). Contract'ı istemciden ÖNCE uygulamak eski istemcide ekip alanı okumalarını bozar.

**Ayrı küçük adım (yapılmadı):** 3.3b — `rewriteAreaTerms` yaması yerine ekip bileşenlerine kendi metin anahtarı geçirme.

## Yapılmayanlar ve gerekçe (dürüst rapor)
- **Faz 2 (asıl satırlar `team_items`e)**: plan "kapı K4"e bağlıdır — Faz 1 canlıda oturmadan ve "asıl satırlar ana alanda duruyor" karmaşası canlıda gözlenmeden başlanmaz; ayrıca ~15 işlev + depolama politikası + `team-file-items`/`team-content-isolation` testlerinin atomik yeniden yazımıdır. Canlı veri çok küçük (5 ekip alanı, 479 öğe), getirisi düşük; Faz 1 sonrası sistem zaten tutarlı.
- **Faz 4 (`canvas_access`)**: plan "kapı K6" (ölçüm) ve "kapı K7" (reconcile'ın canlıda 0'da kararlı kalması, atlanamaz — güvenlik) ister; canlıda salt-okunur sayım (bu oturumda): 35 Space, 5 ekip alanı, 479 öğe, 10 yansıma, EN BÜYÜK PANO 34 öğe (planın ölçüm senaryosu 500) — RLS maliyetini gerekçelendirmiyor; planın karar kuralı gereği Faz 4 yapılmaz, gölge çalışma penceresi bu oturumda yaşanamaz. Gerekçesiz gölge tablo + üyelik tetikleyicisi canlı üyelik yazımlarına risk ekler.
- Canlı veritabanına HİÇBİR yazma yapılmadı (yalnız salt-okunur sorgu).

## i18n
Yeni kullanıcıya görünen metin yok — İngilizce karşılık gerekmedi.
