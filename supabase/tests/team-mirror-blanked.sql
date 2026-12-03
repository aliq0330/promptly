-- Yansıma içeriği BOŞALTILSA BİLE okuyucular aynı sonucu verir (docs/history/518-*, Faz 1.1–1.3 doğrulaması).
-- Yöntem: gerçek ekip verisi kur → her kullanıcı için okuma görüntüsü al (görünür öğeler, çözümlenmiş içerik, bağlantı/pin sayıları, pano sayacı,
-- görsel gizleme) → yansımaların değişken içeriğini + onay sütunlarını tetikleyicisiz BOŞALT (contract'ın yapacağı şey) → aynı görüntüyü yeniden al,
-- eşit olmalı. Taslak sızıntısı özel olarak sınanır: boşaltılmış yansıma 'approved' görünür ama asıl öğe taslaktır → görüntüleyici GÖRMEMELİ.
-- Çalıştırma: supabase/tests/run-local.sh supabase/tests/team-mirror-blanked.sql ("FAILED=0" beklenir).
\pset pager off
\set ON_ERROR_STOP off
\set alice '''11111111-1111-4111-8111-111111111111'''
\set carol '''33333333-3333-4333-8333-333333333333'''
\set dave  '''44444444-4444-4444-8444-444444444444'''
\set frank '''66666666-6666-4666-8666-666666666666'''
\set hank  '''88888888-8888-4888-8888-888888888888'''

insert into auth.users (id, email, raw_user_meta_data)
select u.id::uuid, u.name || '@test.dev', jsonb_build_object('username', u.name, 'display_name', initcap(u.name))
from (values (:alice,'alice'),(:carol,'carol'),(:dave,'dave'),(:frank,'frank'),(:hank,'hank')) as u(id, name);

create table public._results (n int, name text, ok boolean, detail text);
create table public._ctx (k text primary key, v text);
create table public._snap (phase text, u text, k text, v jsonb, primary key (phase, u, k));
grant all on public._results, public._ctx, public._snap to public;
create or replace function public._check(n int, name text, ok boolean, detail text default '') returns void language sql as
  $$ insert into public._results values (n, name, coalesce(ok,false), detail) $$;
create or replace function public._as_user(uid text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', uid, false);
  perform set_config('request.jwt.claim.role', case when uid = '' then 'anon' else 'authenticated' end, false);
end $$;
create or replace function public._g(key text) returns uuid language sql stable as $$ select v::uuid from public._ctx where k = key $$;
grant execute on function public._check(int, text, boolean, text), public._as_user(text), public._g(text) to public;

-- Kurulum: alice sahip; carol lider; dave düzenleyici; frank görüntüleyici; hank projeye girişsiz.
set role authenticated;
select public._as_user(:alice);
select public.team_create('Atölye', '', 'primary') as v \gset t_
reset role;
insert into public._ctx values ('T', :'t_v');
insert into public.team_members (team_id, user_id, role) values
  (public._g('T'), :carol, 'editor'), (public._g('T'), :dave, 'member'), (public._g('T'), :frank, 'member'), (public._g('T'), :hank, 'member');
set role authenticated;
select public._as_user(:carol);
select public.team_create_project(public._g('T'), 'Villa', '', 'selected', 'view', jsonb_build_array(
  jsonb_build_object('type','member','id',:dave,'role','edit'), jsonb_build_object('type','member','id',:frank,'role','view'))) as v \gset p_
select public.team_create_file(:'p_v'::uuid, 'Mutfak') as v \gset f_
select public.team_create_board(:'p_v'::uuid, 'Pano A', :'f_v'::uuid) as v \gset b1_
select public.team_create_board(:'p_v'::uuid, 'Pano B', :'f_v'::uuid) as v \gset b2_
reset role;
insert into public._ctx values ('P', :'p_v'), ('F', :'f_v'), ('B1', :'b1_v'), ('B2', :'b2_v');
insert into public.prompts (id, author_id, title, description, prompt_text, content_type, status, visibility) values
  ('aaaaaaaa-0000-4000-8000-000000000001', :alice, 'Genel prompt', '', 'merhaba {isim}', 'text', 'published', 'public');

-- İçerik: lider onaylı not + gizli not + prompt (iki panoda); düzenleyici taslak + bekleyen not.
set role authenticated;
select public._as_user(:carol);
insert into public.space_items (space_id, kind, title, body, x, y, created_by) values (public._g('B1'), 'note', 'Onaylı not', 'herkes görür', 10, 10, :carol::uuid) returning id as v \gset a_
insert into public.space_items (space_id, kind, title, body, is_private, x, y, created_by) values (public._g('B1'), 'note', 'Gizli not', 'yalnız üyeler', true, 20, 20, :carol::uuid) returning id as v \gset g_
insert into public.space_items (space_id, kind, prompt_id, x, y, created_by) values (public._g('B1'), 'prompt', 'aaaaaaaa-0000-4000-8000-000000000001', 30, 30, :carol::uuid) returning id as v \gset pr_
select public.team_board_place_items(public._g('B2'), array[(select file_item_id from public.space_items where id = :'a_v'::uuid)], 5, 5);
select public._as_user(:dave);
insert into public.space_items (space_id, kind, title, body, x, y, created_by) values (public._g('B1'), 'note', 'Dave taslağı', 'gizli kalmalı', 40, 40, :dave::uuid) returning id as v \gset d_
insert into public.space_items (space_id, kind, title, body, x, y, created_by) values (public._g('B1'), 'note', 'Dave bekleyen', 'lider görür', 50, 50, :dave::uuid) returning id as v \gset w_
select public.team_review_submit(array[:'w_v'::uuid]);
reset role;
insert into public._ctx values ('A', :'a_v'), ('G', :'g_v'), ('PR', :'pr_v'), ('D', :'d_v'), ('W', :'w_v');

-- Bağlantılar ve konumlu yorumlar (taslağa değen bağlantı/yorum görüntüleyiciden gizli olmalı)
set role authenticated;
select public._as_user(:carol);
insert into public.space_connections (space_id, from_item_id, to_item_id, created_by) values (public._g('B1'), public._g('A'), public._g('PR'), :carol::uuid);
insert into public.space_connections (space_id, from_item_id, to_item_id, created_by) values (public._g('B1'), public._g('A'), public._g('G'), :carol::uuid);
select public.pin_comment_create(public._g('B1'), 'onaylı nota yorum', 1, 1, public._g('A'), 2, 2);
-- taslağı yalnız YAZARI görür (liderden de gizli): taslağa değen bağlantı/yorum onun elinden
select public._as_user(:dave);
insert into public.space_connections (space_id, from_item_id, to_item_id, created_by) values (public._g('B1'), public._g('A'), public._g('D'), :dave::uuid);
select public.pin_comment_create(public._g('B1'), 'taslağa yorum', 1, 1, public._g('D'), 2, 2);
reset role;

-- `_team_area_item_count` iç işlevdir (istemciye kapalı); test onu çağıranın kimliğiyle (auth.uid() GUC'tan) saran bir sarmalayıcıyla okur.
create or replace function public._cnt(p_space uuid, p_state text default null) returns integer language sql security definer as
  $$ select public._team_area_item_count(p_space, p_state) $$;
grant execute on function public._cnt(uuid, text) to public;

-- Görüntü: bir kullanıcının gördüğü her şey
create or replace function public._take(p_phase text, p_user text) returns void language plpgsql as $$
begin
  perform public._as_user(p_user);
  insert into public._snap values (p_phase, p_user, 'items',
    (select coalesce(jsonb_agg(jsonb_build_array(id, kind, title, body, note, is_private, rev_state, created_by) order by id), '[]') from public.space_items_resolved));
  insert into public._snap values (p_phase, p_user, 'raw_ids', (select coalesce(jsonb_agg(id order by id), '[]') from public.space_items));
  insert into public._snap values (p_phase, p_user, 'conns', (select coalesce(jsonb_agg(id order by id), '[]') from public.space_connections));
  insert into public._snap values (p_phase, p_user, 'pins', (select coalesce(jsonb_agg(body order by body), '[]') from public.space_pin_comments));
  insert into public._snap values (p_phase, p_user, 'counts',
    jsonb_build_object('b1', public._cnt(public._g('B1')), 'b2', public._cnt(public._g('B2')),
                       'b1_draft', public._cnt(public._g('B1'), 'draft')));
  insert into public._snap values (p_phase, p_user, 'board', (select coalesce(jsonb_agg(b -> 'item_count' order by b ->> 'id'), '[]') from jsonb_array_elements(public.team_project_get(public._g('P')) -> 'boards') b));
end $$;
grant execute on function public._take(text, text) to public;

set role authenticated;
select public._take('before', :carol);
select public._take('before', :dave);
select public._take('before', :frank);
reset role;

select public._check(1, 'kurulum: görüntüleyici taslağı/bekleyeni göremez, lider bekleyeni görür ama taslağı görmez',
  (select jsonb_array_length(v) from public._snap where phase='before' and u=:carol and k='raw_ids') > (select jsonb_array_length(v) from public._snap where phase='before' and u=:frank and k='raw_ids')
  and not exists (select 1 from public._snap s, jsonb_array_elements(s.v) e where s.phase='before' and s.u=:frank and s.k='items' and e ->> 2 in ('Dave taslağı', 'Dave bekleyen')));

-- BOŞALT: contract'ın yapacağı şey (tetikleyicisiz; yansımaların değişken içeriği + onay sütunları)
set session_replication_role = replica;
update public.space_items set title = '', body = '', note = '', is_private = false, rev_state = 'approved', rev_unit = null, rev_note = null,
       rev_submitted_at = null, rev_submitted_by = null, rev_decided_at = null, rev_decided_by = null where file_item_id is not null;
set session_replication_role = origin;
select public._check(2, 'boşaltma uygulandı (yansımalarda içerik yok)', (select count(*) from public.space_items where file_item_id is not null and (title <> '' or body <> '')) = 0
  and (select count(*) from public.space_items where file_item_id is not null) >= 5);

set role authenticated;
select public._take('after', :carol);
select public._take('after', :dave);
select public._take('after', :frank);
reset role;

select public._check(3, 'lider: görüntü boşaltmadan önce/sonra aynı', (select v from public._snap where phase='before' and u=:carol and k='items') = (select v from public._snap where phase='after' and u=:carol and k='items')
  and (select v from public._snap where phase='before' and u=:carol and k='raw_ids') = (select v from public._snap where phase='after' and u=:carol and k='raw_ids'));
select public._check(4, 'düzenleyici: görüntü aynı', (select v from public._snap where phase='before' and u=:dave and k='items') = (select v from public._snap where phase='after' and u=:dave and k='items')
  and (select v from public._snap where phase='before' and u=:dave and k='raw_ids') = (select v from public._snap where phase='after' and u=:dave and k='raw_ids'));
select public._check(5, 'görüntüleyici: görünen öğeler aynı (taslak/bekleyen SIZMAZ)', (select v from public._snap where phase='before' and u=:frank and k='items') = (select v from public._snap where phase='after' and u=:frank and k='items')
  and (select v from public._snap where phase='before' and u=:frank and k='raw_ids') = (select v from public._snap where phase='after' and u=:frank and k='raw_ids'));
select public._check(6, 'bağlantılar aynı (taslağa değen bağlantı görüntüleyiciden gizli)', (select bool_and(b.v = a.v) from public._snap b join public._snap a on a.u = b.u and a.k = b.k where b.phase = 'before' and a.phase = 'after' and b.k = 'conns'));
select public._check(7, 'konumlu yorumlar aynı (taslağa yorum görüntüleyiciden gizli)', (select bool_and(b.v = a.v) from public._snap b join public._snap a on a.u = b.u and a.k = b.k where b.phase = 'before' and a.phase = 'after' and b.k = 'pins'));
select public._check(8, 'pano sayaçları aynı', (select bool_and(b.v = a.v) from public._snap b join public._snap a on a.u = b.u and a.k = b.k where b.phase = 'before' and a.phase = 'after' and b.k in ('counts', 'board')));

-- Boşaltılmış yansıma 'approved' gözükse de asıl öğe taslaksa görüntüleyici görmez (fail-closed çekirdek)
set role authenticated;
select public._as_user(:frank);
select public._check(9, 'taslak notun boşaltılmış yansıması görüntüleyiciden gizli (ham tabloda da)', (select count(*) from public.space_items where id = public._g('D')) = 0
  and (select count(*) from public.space_items where id = public._g('W')) = 0);
select public._check(10, 'onaylı notun boşaltılmış yansıması çözümlenmiş içerikle görünür', (select title from public.space_items_resolved where id = public._g('A')) = 'Onaylı not'
  and (select body from public.space_items_resolved where id = public._g('A')) = 'herkes görür');
select public._as_user(:hank);
select public._check(11, 'projeye girişsiz kişi hiçbir şey görmez', (select count(*) from public.space_items_resolved) = 0);
set role anon;
select public._as_user('');
select public._check(12, 'ziyaretçi görünümü okuyabilir ama RLS ona hiçbir satır vermez', (select count(*) from public.space_items_resolved) = 0);
reset role;
reset role;
select public._check(13, 'gizli notun yansıması asıl öğenin gizli bayrağını izler (RLS hâlâ üyeye açık, çözümlenmiş is_private doğru)',
  (select is_private from public.space_items_resolved where id = public._g('G')) is true);
select public._check(14, 'liderin görünümünde taslak ve bekleyen yansımalar çözümlenmiş durumla gelir',
  (select rev_state from public.space_items_resolved where id = public._g('D')) = 'draft'
  and (select rev_state from public.space_items_resolved where id = public._g('W')) = 'pending');

select n, name, detail from public._results where not ok order by n;
select 'FAILED=' || count(*) from public._results where not ok;
select 'TOTAL=' || count(*) from public._results;
