# 520 — `team_items`: ekip dosyasının asıl öğeleri ayrı tabloda (518 Faz 2)

**Durum:** yapıldı (expand/taşıma migration'ı `20270107100000_team_items.sql`, CI'da uygulanır; contract dosyaları `supabase/contract/` altında güncellendi,
elle uygulanır). Test: `supabase/tests/team-items.sql` (31 senaryo) + 142 mevcut SQL testi aynen geçer; UI taklit paketlerinden `run-team-projects` 45h senaryosu
`team_items` yazımını sınar.

## Ne yapıldı
- Ekip dosyasının ASIL öğeleri (ana alandaki `file_item_id is null` satırlar) artık fiziksel olarak `public.team_items` tablosunda. Aynı uuid taşındı:
  `file_item_id`, `prompts.team_file_id`, istemci kimlikleri DEĞİŞMEZ.
- **`team_items`, `space_items`'ın miras (`INHERITS`) alt tablosudur.** Sütunlar ve CHECK'ler aynıdır; bu yüzden `space_items`'ı okuyan her işlev, politika ve görünüm
  (`space_items_resolved`) değişmeden asılları da görür, güncelleme/silme üst tablo adıyla da çalışır (PostgreSQL alt satırları işler, alt tablonun tetikleyicileri çalışır).
  Fiziksel ayrım: `only space_items` yalnız yerleşim (yansıma) + kişisel Space satırlarını tutar (kabul ölçütü: `only space_items` içinde ana alanda `file_item_id is null` satır yok).
- Neden miras, neden tam ayrı tablo değil: 50'ye yakın işlev, 17 tetikleyici ve 140+ SQL testi `space_items` adını okur; ayrı bir tablo hepsini aynı anda yeniden yazmayı
  (ve her okumada birleşim görünümü kurmayı) gerektirirdi. Miras ile okuma yolu hiç değişmedi, yalnız asıl öğe EKLEYEN yollar `team_items`'a yönlendi. Dar sütunlu (referans +
  içerik + onay) bir tabloya geçmek istenirse ayrı bir contract'tır; bu iş onu engellemez.

## Çalışma kuralları
- **Asıl öğe eklemek** = `team_items`'a yazmak: `space_items_file_link` (panoya konan içeriğin asılını açar), `_team_backfill_file_items`, `team_attach_content`,
  `space_copy_items` (hedef ana alansa) güncellendi; istemcide `addSpaceItems` ana alana yazarken ilk denemesi `team_item_use_team_items` ile reddedilirse `team_items`'a
  yeniden yazar ve o alanı oturum boyunca hatırlar (ana alan olmak değişmez).
- **Koruma tetikleyicileri** (`a0_space_items_canon_guard`): üst tabloya ana alana asıl öğe eklemek `team_item_use_team_items`, alt tabloya ana alan dışına satır eklemek
  `team_item_not_main` ile reddedilir (yanlış tabloya yazılan satır sessizce kalmaz).
- Alt tabloda üst tablodaki aynı RLS politikaları, aynı 17 tetikleyici ve aynı dizinler/benzersizlik kuralları vardır (`select/insert/update/delete` yalnız `authenticated`;
  `anon` yalnız select). Okuma/güncelleme/silme için istemci üst tablo adını kullanmaya devam eder; yalnız INSERT ... RETURNING `team_items`'a gider.
- **FK'ler:** `space_items.file_item_id → team_items(id)` (cascade) ve `space_item_proposals.item_id → team_items(id)` (cascade) taşındı; alt tablonun kendi FK'leri (alan, profil,
  prompt, palet, grup, workflow) ve kendine başvuran `attached_item_id` kuruldu. Öğe kimliğine başvuran üç yer iki tabloya başvurabildiğinden (`space_connections.from/to_item_id`,
  `space_pin_comments.item_id`, `space_palettes.source_item_id`) FK yerine silme tetikleyicisi vardır (`space_items_clear_refs`, iki tabloda: ok silinir = CASCADE, pin yorumu ve
  palet kaynağı boşalır = SET NULL); varlık denetimi zaten yazma yolundadır (`space_connections_before_write`, `pin_comment_create`, `space_palettes_before_write` öğeyi üst tablo
  adıyla okur). `spaces.cover_item_id` yalnız kişisel Space içindir, FK'si `space_items`'ta kaldı.
- Kimlik değişmediği için `orphan_storage_objects`, `space_items_resolved`, `canvas_access` (alan başına), `team_content_*` zincirleri ve depolama politikaları değişmedi.

## Geri alma
`insert into space_items select * from team_items` + FK'leri eski hâline getirmek (yansıma `file_item_id` ve öneri `item_id` → `space_items`); tablo ve tetikleyiciler zararsız kalabilir.

## Yeni kod için
- Ana alana asıl öğe yazan yeni bir SQL işlevi `insert into public.team_items` yazar; üst tabloya yazarsa koruma tetikleyicisi `team_item_use_team_items` fırlatır (testte yakalanır).
- Ana alandaki satırları SAYAN/süzen sorgu `only space_items` ile değil üst tablo adıyla yazılır (asıl öğeler dahil); yalnız yerleşim satırları gerekiyorsa `only` kullanılır.
- `space_items`'a eklenen bir sütun alt tabloya kendiliğinden geçer (miras); ama dizin/tetikleyici/politika alt tabloya ayrıca yazılır.

## Canlı durum (2026-12-04)

Migration `20270107100000` deploy hattıyla uygulandı. İki contract dosyası (mirror_blank, team_areas_contract) elle ve tek işlemde canlıya uygulandı; sonrasında `canvas_access_reconcile()` farkı 0, yansıma içeriği 0, `spaces.team_*` sütunları 0. Contract dosyaları `supabase/contract/` altında kayıt olarak kalır; yeniden uygulanmaz.
