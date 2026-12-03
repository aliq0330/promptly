# 519 — `canvas_access`: tuval erişimi düz tablo (518 Faz 4)

**Durum:** yapıldı (expand migration `20270106100000_canvas_access.sql`, CI'da uygulanır; contract gerekmez). Test: `supabase/tests/canvas-access.sql` (31 senaryo).

## Neden (ölçüm — plandaki kapı K6)
500 öğeli bir panoyu açan sorgu (`space_items_resolved`, üye kullanıcı) yerel veritabanında **260–330 ms** sürüyordu; aynı sorgu RLS'siz **0,4 ms**.
Maliyetin neredeyse tamamı her satırda ayrı çağrılan `can_read_space` (~0,16 ms) ve `space_role` (~0,22 ms) SECURITY DEFINER işlevlerindeydi
(canon birleşimi yüzünden satır başına iki kez). Plandaki karar kuralı ("RLS işlevlerine atfediliyorsa → Faz 4") karşılandı.
Faz 4'ten sonra aynı sorgu **~8 ms** (karma alt sorgu + hash join; satır başına işlev çağrısı yok).

## Ne değişti
- `public.canvas_access (space_id, user_id, member_role, role, expires_at)` — bir (alan, kişi) için TEK karar satırı. `member_role` = `space_members.role`
  (`can_edit_space` bunu okur), `role` = etkin `space_role` (ekip sahibi/yöneticisi/alan yaratıcısı → `owner`), `expires_at` = konuk üyelik bitişi.
- **Tek karar formülü** `_canvas_access_expected(space, user)`; eski `can_read_space/space_role/can_edit_space` tanımlarının birebir karşılığı
  (testte eski formül kopyasıyla her kullanıcı × alan için karşılaştırılır).
- **Yazıcılar (tetikleyici):** `space_members` (ekle/değiştir/sil), `team_members` (rol, konuk süresi), `team_areas` (ekip/yaratıcı). İstemci tabloya hiç dokunmaz
  (`revoke all`, politikasız RLS); okuma yalnız `canvas_my_access` görünümünden (`auth.uid()` süzgeçli, süresi dolmamış satırlar).
- **Okuma politikaları** (`space_items`, `space_connections`, `space_groups`, `space_palettes`, `space_pin_comments`, `spaces`, `team_areas`, `space_members`,
  `space_invitations`, `spaces` güncelle/sil, `space-media` depolama okuması) artık `space_id in (select space_id from canvas_my_access)` yazar. "Özel not yalnız üyeye"
  koşulu (`space_role(...) is not null or not özel`) kalktı: okumak zaten üyelik ister, koşul hep doğruydu. `can_read_space/can_edit_space/space_role` işlevleri
  aynı tabloyu okur (RPC'ler ve yazma politikaları onları kullanmaya devam eder).
- **Güvenlik:** satır YOKSA erişim YOK (fail-closed). Konuk süresi satırdadır ve okumada `expires_at > now()` ile süzülür → zaman geçince yazma olmadan da kapanır.
  `canvas_access_reconcile()` kaynakla tablo arasındaki her farkı döndürür (`missing` erişim kaybı, `stale` yetkisiz erişim riski, `differs`), `canvas_access_repair()`
  onarır; ikisi de yalnız sahip rol (istemciye kapalı). Testler farkın 0 olduğunu ve fail-closed davranışı sınar.

## Geri alma
Migration dosyasındaki "ESKİ TANIMLAR" bloğundaki işlev gövdeleri + eski politikalar yeniden kurulur; tablo ve tetikleyiciler zararsız kalabilir.

## Kurallar (yeni kod için)
- Yeni bir tuval/alan okuma politikası `space_id in (select a.space_id from public.canvas_my_access a)` yazar; satır başına `can_read_space(...)` YAZMA.
- Üyelik/ekip rolü/konuk süresi/alan sahibi kuralı değişirse `_canvas_access_expected` tek yerde güncellenir (ve yazıcı tetikleyicisi yeni kaynağı dinler); `canvas-access.sql` kırılırsa kaynak eşleşmiyor demektir.
