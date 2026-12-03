-- canvas_access (docs/history/518-*, Faz 4): düz erişim tablosu kaynakla (space_members + ekip rolü + konuk süresi) tutarlı, eski karar işlevleriyle birebir, fail-closed.
-- Çalıştırma: supabase/tests/run-local.sh supabase/tests/canvas-access.sql ("FAILED=0" beklenir).
\pset pager off
\set ON_ERROR_STOP off
\set alice '''11111111-1111-4111-8111-111111111111'''
\set bobby '''22222222-2222-4222-8222-222222222222'''
\set carol '''33333333-3333-4333-8333-333333333333'''
\set dave  '''44444444-4444-4444-8444-444444444444'''
\set frank '''66666666-6666-4666-8666-666666666666'''
\set hank  '''88888888-8888-4888-8888-888888888888'''

insert into auth.users (id, email, raw_user_meta_data)
select u.id::uuid, u.name || '@test.dev', jsonb_build_object('username', u.name, 'display_name', initcap(u.name))
from (values (:alice,'alice'),(:bobby,'bobby'),(:carol,'carol'),(:dave,'dave'),(:frank,'frank'),(:hank,'hank')) as u(id, name);

create table public._results (n int, name text, ok boolean, detail text);
create table public._ctx (k text primary key, v text);
grant all on public._results, public._ctx to public;
create or replace function public._check(n int, name text, ok boolean, detail text default '') returns void language sql as
  $$ insert into public._results values (n, name, coalesce(ok,false), detail) $$;
create or replace function public._as_user(uid text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', uid, false);
  perform set_config('request.jwt.claim.role', case when uid = '' then 'anon' else 'authenticated' end, false);
end $$;
create or replace function public._try(q text) returns text language plpgsql as $$
begin execute q; return 'ok'; exception when others then return sqlerrm; end $$;
create or replace function public._g(key text) returns uuid language sql stable as $$ select v::uuid from public._ctx where k = key $$;
create or replace function public._state(i uuid) returns text language sql security definer as $$ select rev_state from public.space_items_resolved where id = i $$;
create or replace function public._n(q text) returns integer language plpgsql security definer as $$
declare r integer; begin execute q into r; return r; end $$;
grant execute on function public._check(int, text, boolean, text), public._as_user(text), public._try(text), public._g(text), public._state(uuid), public._n(text) to public;

-- Kurulum: T (alice sahip, bobby yönetici, carol düzenleyici → projeyi açar = lider, dave düzenleyici, frank görüntüleyici, hank projeye girişsiz).
set role authenticated;
select public._as_user(:alice);
select public.team_create('Atölye Mor', '', 'primary') as v \gset t_
reset role;
insert into public._ctx values ('T', :'t_v');
insert into public.team_members (team_id, user_id, role) values
  (public._g('T'), :bobby, 'admin'), (public._g('T'), :carol, 'editor'), (public._g('T'), :dave, 'member'),
  (public._g('T'), :frank, 'member'), (public._g('T'), :hank, 'member');
set role authenticated;
select public._as_user(:carol);
select public.team_create_project(public._g('T'), 'Villa', '', 'selected', 'view', jsonb_build_array(
  jsonb_build_object('type','member','id',:dave,'role','edit'), jsonb_build_object('type','member','id',:frank,'role','view'))) as v \gset p_
select public.team_create_file(:'p_v'::uuid, 'Mutfak') as v \gset f1_
select public.team_create_file(:'p_v'::uuid, 'Banyo') as v \gset f2_
select public.team_create_board(:'p_v'::uuid, 'Pano A', :'f1_v'::uuid) as v \gset b1_
select public.team_create_board(:'p_v'::uuid, 'Pano B', :'f1_v'::uuid) as v \gset b2_
select public.team_create_board(:'p_v'::uuid, 'Banyo panosu', :'f2_v'::uuid) as v \gset b3_
reset role;
insert into public._ctx values ('P', :'p_v'), ('F1', :'f1_v'), ('F2', :'f2_v'), ('B1', :'b1_v'), ('B2', :'b2_v'), ('B3', :'b3_v');
insert into public._ctx select 'A1', id::text from public.spaces_with_team where team_file_id = public._g('F1') and team_area_main;
insert into public._ctx select 'A2', id::text from public.spaces_with_team where team_file_id = public._g('F2') and team_area_main;

-- Herkese açık, yayınlanmış bir prompt (başvuru için) ve kişisel bir Space (sızıntı denemesi için).
insert into public.prompts (id, author_id, title, description, prompt_text, content_type, status, visibility) values
  ('aaaaaaaa-0000-4000-8000-000000000001', :alice, 'Genel prompt', '', 'merhaba {isim}', 'text', 'published', 'public');
set role authenticated;
select public._as_user(:dave);
select public.create_space('Dave kişisel') as v \gset sp_

-- Kurulum devamı: hank'a konuk gibi süreli üyelik, kişisel Space'ler.
reset role;
create or replace function public._legacy_expired(sp uuid, u uuid) returns boolean language sql stable as $$
  select exists (select 1 from public.spaces_with_team s join public.team_members tm on tm.team_id = s.team_id and tm.user_id = u
                  where s.id = sp and tm.role = 'guest' and tm.guest_until <= now()) $$;
create or replace function public._legacy_read(sp uuid, u uuid) returns boolean language sql stable as $$
  select exists (select 1 from public.spaces s where s.id = sp and exists (select 1 from public.space_members m where m.space_id = s.id and m.user_id = u)
                  and not public._legacy_expired(s.id, u)) $$;
create or replace function public._legacy_edit(sp uuid, u uuid) returns boolean language sql stable as $$
  select exists (select 1 from public.spaces s join public.space_members m on m.space_id = s.id and m.user_id = u
                  where s.id = sp and s.archived_at is null and m.role in ('owner','editor') and not public._legacy_expired(s.id, u)) $$;
create or replace function public._legacy_role(sp uuid, u uuid) returns text language sql stable as $$
  select case when public._legacy_expired(s.id, u) then null when m.role = 'owner' then 'owner'
              when s.team_id is not null and (public._team_role(s.team_id, u) in ('owner','admin') or s.team_creator_id = u) then 'owner'
              else m.role end
    from public.space_members m join public.spaces_with_team s on s.id = m.space_id where m.space_id = sp and m.user_id = u $$;
create or replace function public._cx_diff() returns bigint language sql stable security definer as $$
  select count(*) from public.canvas_access_reconcile() $$;
grant execute on function public._legacy_read(uuid,uuid), public._legacy_edit(uuid,uuid), public._legacy_role(uuid,uuid), public._cx_diff() to public;

-- Eski karar işlevinin birebir sonucu, kullanıcı × alan için (aynı kullanıcı kimliği altında) karşılaştırılır.
create or replace function public._cx_mismatch() returns bigint language plpgsql security definer as $$
declare r record; n bigint := 0; ok_r boolean; ok_e boolean; ro text;
begin
  for r in select s.id sp, u.id u from public.spaces s cross join auth.users u loop
    perform set_config('request.jwt.claim.sub', r.u::text, true);
    ok_r := public.can_read_space(r.sp); ok_e := public.can_edit_space(r.sp); ro := public.space_role(r.sp);
    if ok_r is distinct from public._legacy_read(r.sp, r.u) or ok_e is distinct from public._legacy_edit(r.sp, r.u)
       or ro is distinct from public._legacy_role(r.sp, r.u) then n := n + 1; end if;
  end loop;
  perform set_config('request.jwt.claim.sub', '', true);
  return n;
end $$;
grant execute on function public._cx_mismatch() to public;

-- Kişisel Space'ler: dave sahip (viewer erin... yerine hank), frank yabancı.
set role authenticated;
select public._as_user(:dave);
select public.create_space('Dave kişisel') as v \gset sp_
reset role;
insert into public._ctx values ('SP', :'sp_v');

-- ============================================================================================================================================
-- 1) Dolgu/tetikleyiciler: kaynakla tablo tutarlı, eski kararla birebir
-- ============================================================================================================================================
select public._check(1, 'kurulumdan sonra canvas_access kaynakla tutarlı (reconcile boş)', public._cx_diff() = 0);
select public._check(2, 'her üyelik satırının canvas_access karşılığı var',
  (select count(*) from public.space_members) = (select count(*) from public.canvas_access));
select public._check(3, 'yeni can_read/can_edit/space_role eski formülle birebir (tüm kullanıcı × alan)', public._cx_mismatch() = 0);
select public._check(4, 'proje lideri carol ana alan/panoyu okur ve düzenler; görüntüleyici frank okur ama düzenleyemez',
  public._legacy_read(public._g('B1'), :carol) and public._legacy_edit(public._g('B1'), :carol)
  and public._legacy_read(public._g('B1'), :frank) and not public._legacy_edit(public._g('B1'), :frank));

-- ============================================================================================================================================
-- 2) Üyelik değişince satır anında değişir (aynı işlem; zamanlayıcı yok)
-- ============================================================================================================================================
set role authenticated;
select public._as_user(:dave);
select public.invite_space_member(public._g('SP'), 'frank', 'viewer') as v \gset inv_
reset role;
select public._check(5, 'davet beklerken erişim yok', not exists (select 1 from public.canvas_access where space_id = public._g('SP') and user_id = :frank));
set role authenticated;
select public._as_user(:frank);
select public.respond_space_invitation(:'inv_v'::uuid, true);
reset role;
select public._check(6, 'daveti kabul edince frank viewer olarak satır alır',
  (select member_role = 'viewer' and role = 'viewer' and expires_at is null from public.canvas_access where space_id = public._g('SP') and user_id = :frank));
set role authenticated;
select public._as_user(:frank);
select public._check(7, 'frank kişisel Space öğesini okur ama ekleyemez', public.can_read_space(public._g('SP')) and not public.can_edit_space(public._g('SP')));
select public._as_user(:dave);
select public.set_space_member_role(public._g('SP'), :frank, 'editor');
reset role;
select public._check(8, 'rol değişince satır güncellenir (editor)',
  (select member_role = 'editor' and role = 'editor' from public.canvas_access where space_id = public._g('SP') and user_id = :frank));
set role authenticated;
select public._as_user(:frank);
select public._check(9, 'frank artık düzenleyebilir', public.can_edit_space(public._g('SP')));
select public._as_user(:dave);
select public.remove_space_member(public._g('SP'), :frank);
reset role;
select public._check(10, 'üye çıkarılınca satır silinir ve erişim biter',
  not exists (select 1 from public.canvas_access where space_id = public._g('SP') and user_id = :frank));
set role authenticated;
select public._as_user(:frank);
select public._check(11, 'çıkarılan frank kişisel Space öğelerini ve Space satırını göremez',
  (select count(*) from public.spaces where id = public._g('SP')) = 0 and (select count(*) from public.space_items where space_id = public._g('SP')) = 0);
reset role;

-- ============================================================================================================================================
-- 3) Ekip rolü / konuk süresi
-- ============================================================================================================================================
select public._check(12, 'ekip sahibi alice ve alan yaratıcısı carol ETKİN sahiptir (space_role owner), düzenleyici dave değil',
  (select role from public.canvas_access where space_id = public._g('B1') and user_id = :alice) = 'owner'
  and (select role from public.canvas_access where space_id = public._g('B1') and user_id = :carol) = 'owner'
  and (select role from public.canvas_access where space_id = public._g('B1') and user_id = :dave) = 'editor');
-- bobby'yi member yapınca etkin sahiplik düşer (ekip rolü tetikleyicisi)
select (select role from public.canvas_access where space_id = public._g('B1') and user_id = :bobby) as before_role \gset
update public.team_members set role = 'member' where team_id = public._g('T') and user_id = :bobby;
select public._check(13, 'ekip yöneticisi member olunca etkin rol yeniden hesaplanır (bayat owner kalmaz)',
  :'before_role' = 'owner' and coalesce((select role from public.canvas_access where space_id = public._g('B1') and user_id = :bobby), '') <> 'owner'
  and public._cx_mismatch() = 0);
update public.team_members set role = 'admin' where team_id = public._g('T') and user_id = :bobby;
select public._check(14, 'tekrar yönetici olunca owner geri gelir', (select role from public.canvas_access where space_id = public._g('B1') and user_id = :bobby) = 'owner');

-- konuk: hank'ı süreli konuk yap, alana elle (ekip eşitleme işaretiyle) üye ekle
update public.team_members set role = 'guest', guest_until = now() + interval '5 days', guest_org = 'K' where team_id = public._g('T') and user_id = :hank;
select set_config('promptly.team_sync', '1', false);
insert into public.space_members (space_id, user_id, role) values (public._g('B1'), :hank, 'editor') on conflict do nothing;
select set_config('promptly.team_sync', '', false);
select public._check(15, 'konuk satırı süreyi taşır (expires_at = guest_until)',
  (select expires_at between now() + interval '4 days' and now() + interval '6 days' from public.canvas_access where space_id = public._g('B1') and user_id = :hank));
set role authenticated;
select public._as_user(:hank);
select public._check(16, 'süresi dolmamış konuk okur', public.can_read_space(public._g('B1')) and public.space_role(public._g('B1')) = 'editor');
reset role;
update public.team_members set guest_until = now() - interval '1 hour' where team_id = public._g('T') and user_id = :hank;
set role authenticated;
select public._as_user(:hank);
select public._check(17, 'süresi dolan konuk okuyamaz/düzenleyemez ve alan satırlarını görmez',
  not public.can_read_space(public._g('B1')) and not public.can_edit_space(public._g('B1')) and public.space_role(public._g('B1')) is null
  and (select count(*) from public.space_items where space_id = public._g('B1')) = 0);
reset role;
-- zaman geçişi: satır YAZILMADAN bile süre dolar (okuma `expires_at > now()` ile süzer)
update public.team_members set guest_until = now() + interval '5 days' where team_id = public._g('T') and user_id = :hank;
select set_config('promptly.team_sync', '1', false);
insert into public.space_members (space_id, user_id, role) values (public._g('B1'), :hank, 'editor') on conflict do nothing;
select set_config('promptly.team_sync', '', false);
update public.canvas_access set expires_at = now() - interval '1 second' where space_id = public._g('B1') and user_id = :hank;
set role authenticated;
select public._as_user(:hank);
select public._check(18, 'tablodaki süre geçince (yazma olmadan) erişim kapanır', not public.can_read_space(public._g('B1')));
reset role;
select public._check(19, 'reconcile bu bayat süreyi yakalar', exists (select 1 from public.canvas_access_reconcile() where problem = 'differs' and user_id = :hank));
select public.canvas_access_repair() as v \gset rep_
select public._check(20, 'repair farkı düzeltir', :rep_v >= 1 and public._cx_diff() = 0);

-- ============================================================================================================================================
-- 4) Fail-closed, bayat satır, onarım
-- ============================================================================================================================================
delete from public.canvas_access where space_id = public._g('B1') and user_id = :dave;
set role authenticated;
select public._as_user(:dave);
select public._check(21, 'satır yoksa erişim YOK (fail-closed), kaynakta üyelik olsa bile', not public.can_read_space(public._g('B1'))
  and (select count(*) from public.space_items where space_id = public._g('B1')) = 0);
reset role;
select public._check(22, 'reconcile eksik satırı missing diye bildirir', exists (select 1 from public.canvas_access_reconcile() where problem = 'missing' and user_id = :dave));
select public.canvas_access_repair();
select public._check(23, 'repair sonrası dave tekrar okur', public._cx_diff() = 0 and public._legacy_read(public._g('B1'), :dave));
insert into public.canvas_access (space_id, user_id, member_role, role) values (public._g('SP'), :hank, 'viewer', 'viewer');
set role authenticated;
select public._as_user(:hank);
select public._check(24, 'üyeliği olmayan kişiye yazılmış bayat satır erişim verir → reconcile bunu stale diye yakalar (güvenlik kapısı)',
  public.can_read_space(public._g('SP')));
reset role;
select public._check(25, 'reconcile stale satırı bildirir', exists (select 1 from public.canvas_access_reconcile() where problem = 'stale' and user_id = :hank));
select public.canvas_access_repair();
set role authenticated;
select public._as_user(:hank);
select public._check(26, 'repair bayat satırı siler, erişim kapanır', not public.can_read_space(public._g('SP')));
reset role;

-- ============================================================================================================================================
-- 5) İstemci yüzeyi kapalı; politikalar düz alt sorguyla çalışır
-- ============================================================================================================================================
set role authenticated;
select public._as_user(:carol);
select public._check(27, 'authenticated canvas_access tablosunu OKUYAMAZ', public._try('select * from public.canvas_access') like '%permission denied%');
select public._check(28, 'authenticated reconcile/repair/refresh çağıramaz',
  public._try('select * from public.canvas_access_reconcile()') like '%permission denied%'
  and public._try('select public.canvas_access_repair()') like '%permission denied%'
  and public._try(format('select public.canvas_access_refresh(%L, %L)', public._g('B1'), :carol)) like '%permission denied%');
select public._check(29, 'canvas_my_access yalnız çağıranın satırlarını verir', (select count(*) from public.canvas_my_access) > 0
  and (select count(*) from public.canvas_my_access where space_id = public._g('SP')) = 0);
select public._as_user('');
select public._check(30, 'anon canvas_my_access boş, tablo kapalı', (select count(*) from public.canvas_my_access) = 0
  and public._try('select * from public.canvas_access') like '%permission denied%');
reset role;

-- Plan: okuma politikası satır başına işlev çağırmaz (karma alt sorgu); yalnız canon/görünürlük işlevi kalır.
create or replace function public._plan_text(q text) returns text language plpgsql security definer as $$
declare r text; acc text := ''; begin for r in execute 'explain (costs off) ' || q loop acc := acc || r || E'\n'; end loop; return acc; end $$;
grant execute on function public._plan_text(text) to public;
set role authenticated;
select public._as_user(:carol);
select public._plan_text(format('select id from public.space_items where space_id = %L', public._g('B1'))) as plan \gset
select public._check(31, 'space_items okuma planı can_read_space/space_role çağırmaz (alt sorgu)', :'plan' not like '%can_read_space%' and :'plan' not like '%space_role%', :'plan');
reset role;

select 'FAILED=' || count(*) from public._results where not ok;
