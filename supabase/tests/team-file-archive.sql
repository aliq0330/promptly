-- Ekip dosyası arşivi: team_archive_file / team_project_archived_files (docs/history/523-*).
-- Çalıştırma: supabase/tests/run-local.sh supabase/tests/team-file-archive.sql ("FAILED=0" beklenir). PROMPTLY_CONTRACT=1 ile de geçmelidir.
\pset pager off
\set ON_ERROR_STOP off
\set alice '''11111111-1111-4111-8111-111111111111'''
\set carol '''33333333-3333-4333-8333-333333333333'''
\set dave  '''44444444-4444-4444-8444-444444444444'''

insert into auth.users (id, email, raw_user_meta_data)
select u.id::uuid, u.name || '@test.dev', jsonb_build_object('username', u.name, 'display_name', initcap(u.name))
from (values (:alice,'alice'),(:carol,'carol'),(:dave,'dave')) as u(id, name);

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
grant execute on function public._check(int, text, boolean, text), public._as_user(text), public._try(text), public._g(text) to public;

-- Kurulum: alice ekip sahibi, carol düzenleyici (projeyi açar = lider), dave düzenleyici (projeye düzenleyici olarak eklenir).
set role authenticated;
select public._as_user(:alice);
select public.team_create('Atölye', '', 'primary') as v \gset t_
reset role;
insert into public._ctx values ('T', :'t_v');
insert into public.team_members (team_id, user_id, role) values (public._g('T'), :carol, 'editor'), (public._g('T'), :dave, 'member');
set role authenticated;
select public._as_user(:carol);
select public.team_create_project(public._g('T'), 'Villa', '', 'selected', 'view', jsonb_build_array(jsonb_build_object('type','member','id',:dave,'role','edit'))) as v \gset p_
select public.team_create_file(:'p_v'::uuid, 'Mutfak') as v \gset f1_
reset role;
insert into public._ctx values ('P', :'p_v'), ('F1', :'f1_v');
insert into public._ctx select 'A1', id::text from public.spaces_with_team where team_file_id = public._g('F1') and team_area_main;

-- ============================================================================================================================================
-- 1) Lider arşivler: dosya proje listesinden kalkar, arşiv listesinde görünür; düzenleyici/ziyaretçi yapamaz
-- ============================================================================================================================================
set role authenticated;
select public._as_user(:dave);
select public._check(1, 'düzenleyici dosyayı arşivleyemez', public._try(format($$select public.team_archive_file(%L, true)$$, public._g('F1'))) like '%forbidden%' or public._try(format($$select public.team_archive_file(%L, true)$$, public._g('F1'))) like '%project%');
select public._check(2, 'düzenleyici arşiv listesini okuyamaz', public._try(format($$select * from public.team_project_archived_files(%L)$$, public._g('P'))) <> 'ok');
reset role;
set role anon;
select public._as_user('');
select public._check(3, 'ziyaretçi arşivleyemez (EXECUTE kapalı)', public._try(format($$select public.team_archive_file(%L, true)$$, public._g('F1'))) like '%permission denied%');
reset role;
set role authenticated;
select public._as_user(:carol);
select public.team_archive_file(public._g('F1'), true) as v \gset a_
select public._check(4, 'lider arşivler', true);
select public._check(5, 'proje listesinde (team_project_get) dosya yok', jsonb_array_length(public.team_project_get(public._g('P')) -> 'files') = 0);
select public._check(6, 'arşiv listesinde dosya var (başlık + zaman)', (select count(*) from public.team_project_archived_files(public._g('P')) where id = public._g('F1') and archived_at is not null) = 1);
select public._check(7, 'tekrar arşivlemek sessizce geçer (idempotent)', public._try(format($$select public.team_archive_file(%L, true)$$, public._g('F1'))) = 'ok');
select public._check(8, 'geri alma çağrısı geçer', public._try(format($$select public.team_archive_file(%L, false)$$, public._g('F1'))) = 'ok');
select public._check(81, 'geri alınan dosya proje listesine döner', jsonb_array_length(public.team_project_get(public._g('P')) -> 'files') = 1);
select public._check(9, 'geri alınan dosya arşiv listesinden çıkar', (select count(*) from public.team_project_archived_files(public._g('P'))) = 0);
reset role;
select public._check(10, 'denetim günlüğüne arşiv + geri alma yazıldı', (select count(*) from public.team_audit where team_id = public._g('T') and action in ('file_archived', 'file_restored')) = 2);

-- ============================================================================================================================================
-- 2) Onay bekleyen öğesi olan dosya arşivlenmez
-- ============================================================================================================================================
set role authenticated;
select public._as_user(:dave);
insert into public.team_items (space_id, kind, title, body, created_by) values (public._g('A1'), 'note', 'Bekleyen', 'x', :dave::uuid) returning id as v \gset pn_
reset role;
select set_config('promptly.team_review', '1', false);
update public.space_items set rev_state = 'pending' where id = :'pn_v'::uuid;
select set_config('promptly.team_review', '', false);
set role authenticated;
select public._as_user(:carol);
select public._check(11, 'bekleyen öğesi olan dosya arşivlenemez (file_has_pending)', public._try(format($$select public.team_archive_file(%L, true)$$, public._g('F1'))) like '%file_has_pending%');
reset role;
select set_config('promptly.team_review', '1', false);
update public.space_items set rev_state = 'approved' where id = :'pn_v'::uuid;
select set_config('promptly.team_review', '', false);
set role authenticated;
select public._as_user(:carol);
select public._check(12, 'onaylanınca arşivlenir', public._try(format($$select public.team_archive_file(%L, true)$$, public._g('F1'))) = 'ok');
reset role;

-- ============================================================================================================================================
-- 3) Geri alma 30 dosya sınırını aşamaz; arşivli proje değiştirilemez
-- ============================================================================================================================================
insert into public.team_files (project_id, title, created_by) select public._g('P'), 'Dolgu ' || g, :carol::uuid from generate_series(1, 30) g;
set role authenticated;
select public._as_user(:carol);
select public._check(13, 'etkin 30 dosya varken geri alma team_file_limit ile reddedilir', public._try(format($$select public.team_archive_file(%L, false)$$, public._g('F1'))) like '%team_file_limit%');
select public._check(14, 'olmayan dosya project_not_found', public._try($$select public.team_archive_file(gen_random_uuid(), true)$$) like '%project_not_found%');
select public._check(15, 'null bayrak project_invalid', public._try(format($$select public.team_archive_file(%L, null)$$, public._g('F1'))) like '%project_invalid%');
reset role;
select ' FAILED=' || count(*) from public._results where not ok;
select 'FAIL ' || n || ' ' || name from public._results where not ok order by n;
