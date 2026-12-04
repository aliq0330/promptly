-- Ekip dosyası: dosyadaki her öğe dosyanın İLK panosunda kendiliğinden vardır (docs/history/522-*).
-- Çalıştırma: supabase/tests/run-local.sh supabase/tests/team-board-autoplace.sql ("FAILED=0" beklenir). PROMPTLY_CONTRACT=1 ile de geçmelidir.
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
-- 1) Pano yokken eklenen öğeler dosyada durur; İLK pano açılınca hepsi o panoya yerleşir
-- ============================================================================================================================================
set role authenticated;
select public._as_user(:carol);
insert into public.team_items (space_id, kind, title, body, created_by) values (public._g('A1'), 'note', 'Not 1', 'a', :carol::uuid) returning id as v \gset n1_
insert into public.team_items (space_id, kind, title, body, created_by) values (public._g('A1'), 'note', 'Not 2', 'b', :carol::uuid) returning id as v \gset n2_
reset role;
insert into public._ctx values ('N1', :'n1_v'), ('N2', :'n2_v');
select public._check(1, 'pano yokken öğeler dosyada (asıl) durur', (select count(*) from public.space_items where space_id = public._g('A1') and file_item_id is null) = 2);
set role authenticated;
select public._as_user(:carol);
select public.team_create_board(public._g('P'), 'Pano A', public._g('F1')) as v \gset b1_
reset role;
insert into public._ctx values ('B1', :'b1_v');
select public._check(2, 'ilk pano açılınca dosyadaki iki öğe de o panoya yerleşir', (select count(*) from public.space_items where space_id = public._g('B1') and file_item_id in (public._g('N1'), public._g('N2'))) = 2);
select public._check(3, 'yerleşen yansımalar çakışmaz (farklı konum)', (select count(distinct (x, y)) from public.space_items where space_id = public._g('B1') and file_item_id is not null) = 2);

-- ============================================================================================================================================
-- 2) Sonradan eklenen öğe ilk panoya düşer; ikinci pano boş kalır
-- ============================================================================================================================================
set role authenticated;
select public._as_user(:carol);
select public.team_create_board(public._g('P'), 'Pano B', public._g('F1')) as v \gset b2_
insert into public.team_items (space_id, kind, title, body, created_by) values (public._g('A1'), 'note', 'Not 3', 'c', :carol::uuid) returning id as v \gset n3_
reset role;
insert into public._ctx values ('B2', :'b2_v'), ('N3', :'n3_v');
select public._check(4, 'ikinci pano açılınca otomatik yerleşim YOK (boş)', (select count(*) from public.space_items where space_id = public._g('B2') and file_item_id is not null) = 0);
select public._check(5, 'sonradan eklenen öğe dosyanın ilk panosuna düştü', (select count(*) from public.space_items where space_id = public._g('B1') and file_item_id = public._g('N3')) = 1);
select public._check(6, 'ikinci panoya düşmedi', (select count(*) from public.space_items where space_id = public._g('B2') and file_item_id = public._g('N3')) = 0);

-- ============================================================================================================================================
-- 3) "Panodan kaldır" kalıcıdır: öğe dosyada kalır, kendiliğinden geri gelmez
-- ============================================================================================================================================
set role authenticated;
select public._as_user(:carol);
delete from public.space_items where space_id = public._g('B1') and file_item_id = public._g('N1');
select public.team_create_board(public._g('P'), 'Pano C', public._g('F1')) as v \gset b3_
insert into public.team_items (space_id, kind, title, body, created_by) values (public._g('A1'), 'note', 'Not 4', 'd', :carol::uuid);
reset role;
select public._check(7, 'panodan kaldırılan öğe dosyada duruyor', (select count(*) from public.space_items where id = public._g('N1')) = 1);
select public._check(8, 'panodan kaldırılan öğe yeni pano/öğe ekleyince geri gelmedi', (select count(*) from public.space_items where space_id = public._g('B1') and file_item_id = public._g('N1')) = 0);
select public._check(9, 'üçüncü pano da boş', (select count(*) from public.space_items where space_id = (select v::uuid from (select :'b3_v' as v) x) and file_item_id is not null) = 0);

-- ============================================================================================================================================
-- 4) Panodan açılan öğe ikinci yansıma üretmez; başkasının taslağı da yerleşir ama yalnız sahibi görür
-- ============================================================================================================================================
set role authenticated;
select public._as_user(:carol);
insert into public.space_items (space_id, kind, title, body, created_by) values (public._g('B1'), 'note', 'Panoda doğan', 'e', :carol::uuid) returning id as v \gset pn_
reset role;
select public._check(10, 'panodan açılan öğenin dosyada tek asıl öğesi + panoda tek yansıması var', (
  select count(*) = 1 from public.space_items where space_id = public._g('B1') and file_item_id = (select file_item_id from public.space_items where id = :'pn_v'::uuid)));
select public._check(11, 'panodan açılan öğenin asıl öğesi bir kez var', (select count(*) = 1 from public.space_items where space_id = public._g('A1') and title = 'Panoda doğan' and file_item_id is null));

-- Onaylı dosyada (onay açık) dave taslak ekler: yansıma ilk panoda var, lider dışında kimse (carol lider) ... carol lider olduğu için görür; dave kendi taslağını görür
update public.team_files set review_required = true where id = public._g('F1');
set role authenticated;
select public._as_user(:dave);
insert into public.team_items (space_id, kind, title, body, created_by) values (public._g('A1'), 'note', 'Dave taslağı', 'x', :dave::uuid) returning id as v \gset dn_
reset role;
select public._check(12, 'onay açıkken eklenen öğe taslak başlar', (select rev_state = 'draft' from public.space_items where id = :'dn_v'::uuid));
select public._check(13, 'taslak da ilk panoda yansıma olarak var', (select count(*) from public.space_items where space_id = public._g('B1') and file_item_id = :'dn_v'::uuid) = 1);

-- ============================================================================================================================================
-- 5) Yeniden sıralama: dosyanın panoları grupsuz da sıralanır
-- ============================================================================================================================================
set role authenticated;
select public._as_user(:carol);
select public._try(format($$select public.team_reorder_boards(%L, %L, array[%L, %L, %L]::uuid[])$$, public._g('P'), public._g('F1'), :'b3_v', public._g('B2'), public._g('B1'))) as v \gset ro_
reset role;
select public._check(14, 'team_reorder_boards grup şartı olmadan dosyanın panolarını sıralar', :'ro_v' = 'ok', :'ro_v');
select public._check(15, 'sıra kaydedildi', (select array_agg(s.id order by s.team_board_position) from public.spaces_with_team s where s.team_file_id = public._g('F1') and not s.team_area_main) = array[:'b3_v'::uuid, public._g('B2'), public._g('B1')]);
set role authenticated;
select public._as_user(:carol);
select public._try(format($$select public.team_reorder_boards(%L, %L, array[%L]::uuid[])$$, public._g('P'), public._g('F1'), public._g('A1'))) as v \gset ro2_
reset role;
select public._check(16, 'ana alan (pano olmayan) sıralanamaz', :'ro2_v' like '%project_invalid%', :'ro2_v');
select public._check(17, 'yerleşim yardımcıları istemciye kapalı', not has_function_privilege('authenticated', 'public._team_board_autoplace(uuid, uuid[])', 'execute') and not has_function_privilege('authenticated', 'public.team_items_autoplace()', 'execute') and not has_function_privilege('authenticated', 'public.team_areas_autoplace()', 'execute'));

select 'TOTAL=' || count(*) from public._results;
select 'FAILED=' || count(*) from public._results where not ok;
select n, name, detail from public._results where not ok order by n;
