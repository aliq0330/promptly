-- Ekip asıl öğeleri `team_items` alt tablosunda (docs/history/520-*, 518 Faz 2): kimlik koruyan taşıma, üst tablo adıyla okuma/yazma, koruma tetikleyicileri.
-- Çalıştırma: supabase/tests/run-local.sh supabase/tests/team-items.sql ("FAILED=0" beklenir).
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
reset role;
insert into public._ctx values ('SP', :'sp_v');

-- ============================================================================================================================================
-- 1) Yapı
-- ============================================================================================================================================
select public._check(1, 'team_items, space_items''ın miras alt tablosu', exists (select 1 from pg_inherits where inhrelid = 'public.team_items'::regclass and inhparent = 'public.space_items'::regclass));
select public._check(2, 'alt tabloda yalnız asıl öğe biçimi (file_item_id boş) CHECK ile korunur', exists (select 1 from pg_constraint where conrelid = 'public.team_items'::regclass and conname = 'team_items_canon_shape'));
select public._check(3, 'istemci rolleri alt tabloda TRUNCATE alamaz, anon yazamaz', not has_table_privilege('authenticated', 'public.team_items', 'TRUNCATE') and not has_table_privilege('anon', 'public.team_items', 'INSERT'));

-- ============================================================================================================================================
-- 2) Asıl öğeler team_items'ta oluşur; üst tabloda (only) ana alanda asıl satır kalmaz
-- ============================================================================================================================================
set role authenticated;
select public._as_user(:carol);
insert into public.space_items (space_id, kind, title, body, x, y, created_by) values (public._g('B1'), 'note', 'Dolap', 'mat beyaz', 100, 200, :carol::uuid) returning id as v \gset n1_
select public.team_attach_content(public._g('F1'), 'prompt', 'aaaaaaaa-0000-4000-8000-000000000001'::uuid, public._g('B1')) as v \gset at_
reset role;
insert into public._ctx values ('N1', :'n1_v');
insert into public._ctx select 'C1', file_item_id::text from public.space_items where id = :'n1_v'::uuid;
insert into public._ctx values ('PI', (:'at_v'::jsonb ->> 'item_id'));
select public._check(4, 'panoya eklenen notun asıl öğesi team_items''ta', exists (select 1 from public.team_items where id = public._g('C1') and space_id = public._g('A1') and kind = 'note'));
select public._check(5, 'team_attach_content asıl öğeyi team_items''ta açar, yansıma space_items''ta', exists (select 1 from public.team_items where id = public._g('PI') and kind = 'prompt')
  and exists (select 1 from only public.space_items where space_id = public._g('B1') and file_item_id = public._g('PI')));
select public._check(6, 'only space_items: ana alanda asıl satır YOK (kabul ölçütü)', (select count(*) from only public.space_items i join public.team_areas a on a.space_id = i.space_id and a.area_main where i.file_item_id is null) = 0);
select public._check(7, 'team_items yalnız ana alandaki satırları tutar', (select count(*) from public.team_items i where not exists (select 1 from public.team_areas a where a.space_id = i.space_id and a.area_main)) = 0);
select public._check(8, 'üst tablo adıyla okuma asılları da görür', (select count(*) from public.space_items where id in (public._g('C1'), public._g('PI'))) = 2
  and (select count(*) from public.space_items_resolved where id in (public._g('C1'), public._g('PI'))) = 2);

-- ============================================================================================================================================
-- 3) Koruma: üst tabloya asıl öğe eklenemez; alt tabloya yalnız ana alan
-- ============================================================================================================================================
select public._check(9, 'üst tabloya ana alana asıl öğe eklemek reddedilir (team_item_use_team_items)', public._try(format($$insert into public.space_items (space_id, kind, title) values (%L, 'note', 'x')$$, public._g('A1'))) = 'team_item_use_team_items');
select public._check(10, 'alt tabloya ana alan dışına satır eklemek reddedilir (team_item_not_main)', public._try(format($$insert into public.team_items (space_id, kind, title) values (%L, 'note', 'x')$$, public._g('B1'))) = 'team_item_not_main');
select public._check(11, 'kişisel Space''e eklemek etkilenmez', public._try(format($$insert into public.space_items (space_id, kind, title) values (%L, 'note', 'kişisel')$$, public._g('SP'))) is not distinct from 'ok', public._try(format($$insert into public.space_items (space_id, kind, title) values (%L, 'note', 'kişisel2')$$, public._g('SP'))));
select public._check(12, 'kişisel Space satırı alt tabloya yazılamaz', public._try(format($$insert into public.team_items (space_id, kind, title) values (%L, 'note', 'x')$$, public._g('SP'))) = 'team_item_not_main');

-- ============================================================================================================================================
-- 4) Yazma/silme üst tablo adıyla; yetki (RLS) alt tabloda aynı
-- ============================================================================================================================================
set role authenticated;
select public._as_user(:carol);
select public._try(format($$update public.space_items set title = 'Dolap 2' where id = %L$$, public._g('C1'))) as v \gset up_
reset role;
select public._check(13, 'üst tablo adıyla güncelleme alt satıra uygulanır', :'up_v' = 'ok' and (select title from public.team_items where id = public._g('C1')) = 'Dolap 2');
select public._check(14, 'güncelleme yansımaya okumada yansır (space_items_resolved)', (select title from public.space_items_resolved where id = :'n1_v'::uuid) = 'Dolap 2');
set role authenticated;
select public._as_user(:frank);
select public._check(15, 'görüntüleyici asıl öğeyi değiştiremez', public._try(format($$update public.space_items set title = 'H' where id = %L$$, public._g('C1'))) = 'ok'
  and (select title from public.team_items where id = public._g('C1')) = 'Dolap 2');
select public._check(16, 'görüntüleyici team_items''a ekleyemez', public._try(format($$insert into public.team_items (space_id, kind, title, created_by) values (%L, 'note', 'H', %L)$$, public._g('A1'), :frank)) like '%row-level security%');
select public._as_user(:hank);
select public._check(17, 'projeye girişsiz kişi asılları okuyamaz', (select count(*) from public.team_items) = 0 and (select count(*) from public.space_items where id = public._g('C1')) = 0);
select public._as_user(:dave);
select public._check(18, 'düzenleyici team_items''a kendi adına ekleyebilir', public._try(format($$insert into public.team_items (space_id, kind, title, created_by) values (%L, 'note', 'Dave notu', %L)$$, public._g('A1'), :dave)) = 'ok');
select public._check(19, 'başkası adına ekleme reddedilir', public._try(format($$insert into public.team_items (space_id, kind, title, created_by) values (%L, 'note', 'Sahte', %L)$$, public._g('A1'), :carol)) like '%row-level security%');
reset role;

-- ============================================================================================================================================
-- 5) Silme: yansımalar kaskadla gider; öneri ve palet kaynağı bağlantıları
-- ============================================================================================================================================
select public._as_user('');
insert into public.space_item_proposals (item_id, space_id, title, body, note, proposed_by) values (public._g('C1'), public._g('A1'), 'öneri', '', '', :dave::uuid);
select public._check(20, 'öneri tablosu asıl öğeyi team_items''ta arar (FK)', exists (select 1 from pg_constraint c where c.conrelid = 'public.space_item_proposals'::regclass and c.confrelid = 'public.team_items'::regclass));
select public._check(21, 'yansımanın file_item_id FK''si team_items''a gider', exists (select 1 from pg_constraint c where c.conrelid = 'public.space_items'::regclass and c.confrelid = 'public.team_items'::regclass and c.conname = 'space_items_file_item_id_fkey'));
insert into public.space_palettes (id, space_id, name, colors, source_item_id, created_by) values ('bbbbbbbb-0000-4000-8000-000000000001', public._g('A1'), 'Kaynaklı', array['#ff0000'], null, :carol);
insert into public.team_items (id, space_id, kind, media_url, title, created_by) values ('cccccccc-0000-4000-8000-000000000001', public._g('A1'), 'image', 'https://x.test/storage/v1/object/public/space-media/' || public._g('A1') || '/' || gen_random_uuid() || '.png', 'img', :carol);
update public.space_palettes set source_item_id = 'cccccccc-0000-4000-8000-000000000001' where id = 'bbbbbbbb-0000-4000-8000-000000000001';
select public._check(22, 'palet kaynağı asıl görsele bağlanabilir', (select source_item_id from public.space_palettes where id = 'bbbbbbbb-0000-4000-8000-000000000001') = 'cccccccc-0000-4000-8000-000000000001');
delete from public.space_items where id = 'cccccccc-0000-4000-8000-000000000001';
select public._check(23, 'asıl görsel silinince palet kaynağı boşalır (ON DELETE SET NULL davranışı)', (select source_item_id from public.space_palettes where id = 'bbbbbbbb-0000-4000-8000-000000000001') is null);
insert into public.team_items (id, space_id, kind, title, created_by) values
  ('eeeeeeee-0000-4000-8000-000000000001', public._g('A1'), 'note', 'Ok ucu 1', :carol), ('eeeeeeee-0000-4000-8000-000000000002', public._g('A1'), 'note', 'Ok ucu 2', :carol);
insert into public.space_connections (space_id, from_item_id, to_item_id, created_by)
  values (public._g('A1'), 'eeeeeeee-0000-4000-8000-000000000001', 'eeeeeeee-0000-4000-8000-000000000002', :carol);
select public._check(32, 'ana alandaki asıl öğeler arasında ok kurulabilir (FK yerine yazma yolu doğrular)', exists (select 1 from public.space_connections where from_item_id = 'eeeeeeee-0000-4000-8000-000000000001'));
delete from public.space_items where id = 'eeeeeeee-0000-4000-8000-000000000002';
select public._check(33, 'asıl öğe silinince ona bağlı ok kaskadla silinir (silme tetikleyicisi)', not exists (select 1 from public.space_connections where from_item_id = 'eeeeeeee-0000-4000-8000-000000000001' or to_item_id = 'eeeeeeee-0000-4000-8000-000000000002'));
set role authenticated;
select public._as_user(:carol);
select public.team_item_delete(:'n1_v'::uuid) as v \gset del_
reset role;
select public._check(24, 'team_item_delete asılı ve yansımayı siler', not exists (select 1 from public.space_items where id in (public._g('C1'), :'n1_v'::uuid)));
select public._check(29, 'asıl silinince bekleyen önerisi de kaskadla gider (FK team_items''a)', not exists (select 1 from public.space_item_proposals where item_id = public._g('C1')));

-- ============================================================================================================================================
-- 6) Taşıma betiği: üst tabloda kalmış asıl satır (eski veri) kimliği korunarak team_items'a geçer
-- ============================================================================================================================================
select public._as_user('');
alter table public.space_items disable trigger a0_space_items_canon_guard;
insert into public.space_items (id, space_id, kind, title, body, created_by) values ('dddddddd-0000-4000-8000-000000000001', public._g('A1'), 'note', 'Eski asıl', 'g', :carol);
alter table public.space_items enable trigger a0_space_items_canon_guard;
select public._check(25, 'taşıma öncesi: eski asıl satır yalnız üst tabloda', exists (select 1 from only public.space_items where id = 'dddddddd-0000-4000-8000-000000000001'));
alter table public.space_items disable trigger user;
alter table public.team_items disable trigger user;
insert into public.team_items select i.* from only public.space_items i where i.file_item_id is null and exists (select 1 from public.team_areas a where a.space_id = i.space_id and a.area_main);
delete from only public.space_items i where i.file_item_id is null and exists (select 1 from public.team_areas a where a.space_id = i.space_id and a.area_main);
alter table public.team_items enable trigger user;
alter table public.space_items enable trigger user;
select public._check(26, 'taşıma: aynı kimlikle team_items''ta, üst tabloda (only) yok', exists (select 1 from public.team_items where id = 'dddddddd-0000-4000-8000-000000000001' and title = 'Eski asıl')
  and not exists (select 1 from only public.space_items where id = 'dddddddd-0000-4000-8000-000000000001'));
insert into public.space_items (space_id, kind, file_item_id, created_by) values (public._g('B1'), 'note', 'dddddddd-0000-4000-8000-000000000001', :carol) returning id as v \gset mm_
select public._check(27, 'taşınan asıl öğeye yeni yansıma bağlanır (FK team_items''a)', :'mm_v' is not null and (select title from public.space_items_resolved where id = :'mm_v'::uuid) = 'Eski asıl');
delete from public.space_items where id = 'dddddddd-0000-4000-8000-000000000001';
select public._check(28, 'taşınan asıl silinince yansıması da kaskadla gider', not exists (select 1 from public.space_items where id = :'mm_v'::uuid));

-- ============================================================================================================================================
-- 7) space_copy_items hedefi ekip ana alanıysa asıl öğeler team_items'a yazılır
-- ============================================================================================================================================
set role authenticated;
select public._as_user(:carol);
select public.create_space('Carol kişisel') as v \gset cs_
insert into public.space_items (space_id, kind, title, body, x, y, created_by) values (:'cs_v'::uuid, 'note', 'Kopya notu', 'k', 1, 2, :carol::uuid) returning id as v \gset sn_
select public.space_copy_items(:'cs_v'::uuid, public._g('A1'), array[:'sn_v'::uuid]) as v \gset cp_
reset role;
select public._check(30, 'kişisel Space''ten ekip dosyasına kopyalama asıl öğeyi team_items''ta açar', (:'cp_v'::jsonb ->> 'done')::int = 1
  and exists (select 1 from public.team_items where space_id = public._g('A1') and title = 'Kopya notu')
  and not exists (select 1 from only public.space_items where space_id = public._g('A1') and title = 'Kopya notu'));
select public._check(31, 'kopyalama ekip dışına (kişisel Space''e) hâlâ space_items''a yazar', (select count(*) from only public.space_items where space_id = :'cs_v'::uuid) = 1);

select 'FAILED=' || count(*) from public._results where not ok;
select n, name, detail from public._results where not ok order by n;
