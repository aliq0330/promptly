# 518 — Ekip içeriği: "içerik bir kez, pano yalnız yerleşim"

Kaynak: kullanıcı planı "518" (Faz 0–4). Bu oturumda **Faz 0 + Faz 1** uygulandı (expand + istemci + ayrı contract dosyası); Faz 2/3/4 bilerek yapılmadı (aşağıda gerekçe).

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

## Yapılmayanlar ve gerekçe (dürüst rapor)
- **Faz 3 (`team_*` sütunlarını `spaces`ten `team_areas`a çıkarma)**: `spaces.team_*` sütunlarını ~52 işlev, 5 tetikleyici, 2 CHECK, 5 dizin ve bir görünüm kullanıyor. Metin tabanlı toplu yeniden yazım RLS ile iç içe işlevlerde sessiz yetki hatası riski taşır ve migration'lar birleşince CI tarafından incelenmeden uygulanır; canlı veri küçük (5 ekip alanı, 479 öğe) olduğundan getirisi düşük. Elle, işlev işlev ve canlı gözlemle yapılmalı. Hazır başlangıç: `node scripts/inventory-space-items.mjs --pattern 'team_project_id|team_file_id|team_area_main|team_board_group_id|team_board_position|team_creator_id|team_access_mode'`.
- **Faz 2 (asıl satırlar `team_items`e), Faz 4 (`canvas_access`)**: planın kendi kapıları (ölçüm / canlı gözlem penceresi) bu oturumda sağlanamaz; ölçek de gerekçelendirmiyor.
- **Ölü sütun temizliği** (`teams.library_space_id…`, `spaces.project_space_id/approvals_needed`, `space_items.approved_*…`): bu sütunları adıyla anan 30+ canlı işlev önce yeniden yazılmalı; ayrı bir contract'tır.
- Canlı veritabanına HİÇBİR yazma yapılmadı (yalnız salt-okunur sorgu); PR açılmadı.

## i18n
Yeni kullanıcıya görünen metin yok — İngilizce karşılık gerekmedi.
