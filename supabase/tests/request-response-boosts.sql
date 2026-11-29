-- İstek yanıtlarında "Üste çıkar" oyu + istek sahibinin seçim notu (docs/history/497-*): DB testi.
-- Çalıştırma: supabase/tests/run-local.sh supabase/tests/request-response-boosts.sql  ("FAILED=0" beklenir).
-- alice, gina = izleyen; bobby, dave, erin = yanıt yazarı; carol = istek sahibi.
\pset pager off
\set ON_ERROR_STOP off
\set alice '''11111111-1111-4111-8111-111111111111'''
\set bobby '''22222222-2222-4222-8222-222222222222'''
\set carol '''33333333-3333-4333-8333-333333333333'''
\set dave  '''44444444-4444-4444-8444-444444444444'''
\set erin  '''55555555-5555-4555-8555-555555555555'''
\set gina  '''66666666-6666-4666-8666-666666666666'''

insert into auth.users (id, email, raw_user_meta_data)
select u.id::uuid, u.name || '@test.dev', jsonb_build_object('username', u.name, 'display_name', initcap(u.name))
from (values (:alice,'alice'),(:bobby,'bobby'),(:carol,'carol'),(:dave,'dave'),(:erin,'erin'),(:gina,'gina')) as u(id, name);

create table public._results (n int, name text, ok boolean, detail text);
grant all on public._results to public;
create or replace function public._check(n int, name text, ok boolean, detail text default '') returns void language sql as
  $$ insert into public._results values (n, name, coalesce(ok,false), detail) $$;
create or replace function public._as_user(uid text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', uid, false);
  perform set_config('request.jwt.claim.role', case when uid = '' then 'anon' else 'authenticated' end, false);
end $$;
create or replace function public._try(q text) returns text language plpgsql as $$
begin execute q; return 'ok'; exception when others then return sqlerrm; end $$;
grant execute on function public._check(int, text, boolean, text), public._as_user(text), public._try(text) to public;

-- İstek 1 (carol'ın): dört yanıt (r1 bobby, r2 dave, r3 erin, r4 bobby). İstek 2 (carol'ın): bir yanıt. İstek 3: özel.
insert into public.prompt_requests (id, author_id, title, description) values
  ('b2000000-0000-4000-8000-000000000001', :carol, 'İstek bir',  'd'),
  ('b2000000-0000-4000-8000-000000000002', :carol, 'İstek iki',  'd'),
  ('b2000000-0000-4000-8000-000000000003', :carol, 'İstek üç',   'd');
update public.prompt_requests set visibility = 'private' where id = 'b2000000-0000-4000-8000-000000000003';

insert into public.prompts (id, author_id, title, description, prompt_text, content_type, status, visibility, origin_type, request_id) values
  ('b1000000-0000-4000-8000-000000000001', :bobby, 'Yanıt 1', 'd', 'm', 'image', 'published', 'public', 'request_response', 'b2000000-0000-4000-8000-000000000001'),
  ('b1000000-0000-4000-8000-000000000002', :dave,  'Yanıt 2', 'd', 'm', 'image', 'published', 'public', 'request_response', 'b2000000-0000-4000-8000-000000000001'),
  ('b1000000-0000-4000-8000-000000000003', :erin,  'Yanıt 3', 'd', 'm', 'image', 'published', 'public', 'request_response', 'b2000000-0000-4000-8000-000000000001'),
  ('b1000000-0000-4000-8000-000000000004', :bobby, 'Yanıt 4', 'd', 'm', 'image', 'published', 'public', 'request_response', 'b2000000-0000-4000-8000-000000000001'),
  ('b1000000-0000-4000-8000-000000000005', :dave,  'İkinci istekte yanıt', 'd', 'm', 'image', 'published', 'public', 'request_response', 'b2000000-0000-4000-8000-000000000002'),
  ('b1000000-0000-4000-8000-000000000006', :dave,  'Özel istekte yanıt', 'd', 'm', 'image', 'published', 'public', 'request_response', 'b2000000-0000-4000-8000-000000000003'),
  ('b1000000-0000-4000-8000-000000000007', :erin,  'Özel yanıt', 'd', 'm', 'image', 'published', 'private', 'request_response', 'b2000000-0000-4000-8000-000000000001');

-- 1. Sınır tek yerde
select public._check(1, 'request_boost_limit() = 3', public.request_boost_limit() = 3);

-- 2. Ziyaretçi oy veremez; durumu okuyabilir (hepsi 0)
set role anon;
select public._as_user('');
select public._check(2, 'ziyaretçi oy veremez',
  public._try($q$select * from public.set_response_boost('b1000000-0000-4000-8000-000000000001', true)$q$) ilike '%permission denied%');
select public._check(3, 'ziyaretçi durumu okur: 4 görünür yanıt, hepsi 0 oy, my_boost false',
  (select count(*) from public.request_response_boost_state('b2000000-0000-4000-8000-000000000001')) = 4
  and (select count(*) from public.request_response_boost_state('b2000000-0000-4000-8000-000000000001') where boost_count > 0 or my_boost) = 0);
reset role;

-- 4. alice oy verir: sayı 1, oyum true, kalan 2
set role authenticated;
select public._as_user(:alice);
select * from public.set_response_boost('b1000000-0000-4000-8000-000000000001', true) \gset first_
select public._check(4, 'oy verilir: 1 oy, benim oyum, 2 hak kaldı', :first_boost_count = 1 and :'first_my_boost' = 't' and :first_rights_left = 2);
-- 5. Aynı oyu tekrar vermek idempotent
select * from public.set_response_boost('b1000000-0000-4000-8000-000000000001', true) \gset again_
select public._check(5, 'aynı yanıta ikinci kez vermek sayıyı artırmaz, hak yemez', :again_boost_count = 1 and :again_rights_left = 2);
-- 6. Üç hakkı bitir, dördüncü reddedilir
select public.set_response_boost('b1000000-0000-4000-8000-000000000002', true);
select public.set_response_boost('b1000000-0000-4000-8000-000000000003', true);
select public._check(6, 'dördüncü oy boost_limit',
  public._try($q$select * from public.set_response_boost('b1000000-0000-4000-8000-000000000004', true)$q$) ilike '%boost_limit%');
-- 7. Başka istekte haklar ayrıdır
select public._check(7, 'başka isteğin yanıtına hâlâ oy verilebilir (hak istek başına)',
  public._try($q$select * from public.set_response_boost('b1000000-0000-4000-8000-000000000005', true)$q$) = 'ok');
-- 8. Geri alınca hak geri gelir
select * from public.set_response_boost('b1000000-0000-4000-8000-000000000001', false) \gset undo_
select public._check(8, 'oy geri alınır: 0 oy, oy yok, 1 hak kaldı', :undo_boost_count = 0 and :'undo_my_boost' = 'f' and :undo_rights_left = 1);
select public._check(9, 'geri alınca dördüncü yanıta oy verilebilir',
  public._try($q$select * from public.set_response_boost('b1000000-0000-4000-8000-000000000004', true)$q$) = 'ok');
-- 10. Durum: benim oylarım işaretli
select public._check(10, 'durum: alice için 2,3,4 işaretli, 1 değil',
  (select count(*) from public.request_response_boost_state('b2000000-0000-4000-8000-000000000001') where my_boost) = 3
  and not (select my_boost from public.request_response_boost_state('b2000000-0000-4000-8000-000000000001') where prompt_id = 'b1000000-0000-4000-8000-000000000001'));
reset role;

-- 11. Yazar kendi yanıtını, istek sahibi hiçbir yanıtı yükseltemez
set role authenticated;
select public._as_user(:bobby);
select public._check(11, 'yazar kendi yanıtına oy veremez',
  public._try($q$select * from public.set_response_boost('b1000000-0000-4000-8000-000000000001', true)$q$) ilike '%self_boost_not_allowed%');
select public._as_user(:carol);
select public._check(12, 'istek sahibi oy veremez',
  public._try($q$select * from public.set_response_boost('b1000000-0000-4000-8000-000000000001', true)$q$) ilike '%request_owner_cannot_boost%');
reset role;

-- 13. Özel istek / özel yanıt / olmayan yanıt: not_found
set role authenticated;
select public._as_user(:gina);
select public._check(13, 'özel istekteki, özel ve olmayan yanıt not_found',
  public._try($q$select * from public.set_response_boost('b1000000-0000-4000-8000-000000000006', true)$q$) ilike '%not_found%'
  and public._try($q$select * from public.set_response_boost('b1000000-0000-4000-8000-000000000007', true)$q$) ilike '%not_found%'
  and public._try($q$select * from public.set_response_boost('b1000000-0000-4000-8000-0000000000ff', true)$q$) ilike '%not_found%');
select public._check(14, 'durum: özel isteğin yanıtı sızmaz, özel yanıt sayılmaz',
  (select count(*) from public.request_response_boost_state('b2000000-0000-4000-8000-000000000003')) = 0
  and (select count(*) from public.request_response_boost_state('b2000000-0000-4000-8000-000000000001')) = 4);
-- 15. İstemci tabloya dokunamaz
select public._check(15, 'tabloya doğrudan okuma/yazma yok',
  public._try($q$select * from public.request_response_boosts$q$) ilike '%permission denied%'
  and public._try(format($q$insert into public.request_response_boosts (prompt_id, request_id, user_id) values ('b1000000-0000-4000-8000-000000000001','b2000000-0000-4000-8000-000000000001', %L)$q$, :gina)) ilike '%permission denied%');
-- 16. Başkasının oyu görünmez: gina'nın my_boost'u hep false, ama sayılar herkese görünür
select public._check(16, 'sayılar herkese, oy sahibi yalnız kendine görünür',
  (select boost_count from public.request_response_boost_state('b2000000-0000-4000-8000-000000000001') where prompt_id = 'b1000000-0000-4000-8000-000000000002') = 1
  and (select count(*) from public.request_response_boost_state('b2000000-0000-4000-8000-000000000001') where my_boost) = 0);
reset role;

-- 17. Engelleme iki yönlü: dave, gina'yı engelledi → gina dave'in yanıtına oy veremez
insert into public.blocks (blocker_id, blocked_id) values (:dave, :gina);
set role authenticated;
select public._as_user(:gina);
select public._check(17, 'engellenen kişi oy veremez',
  public._try($q$select * from public.set_response_boost('b1000000-0000-4000-8000-000000000002', true)$q$) ilike '%interaction_blocked%');
reset role;
delete from public.blocks;

-- 18. Yanıt silinince oyları da gider
delete from public.prompts where id = 'b1000000-0000-4000-8000-000000000002';
select public._check(18, 'yanıt silinince oyları da silinir',
  (select count(*) from public.request_response_boosts where prompt_id = 'b1000000-0000-4000-8000-000000000002') = 0);

-- ====== Seçim notu ======
-- 19. İstek sahibi notla seçer
set role authenticated;
select public._as_user(:carol);
select * from public.select_request_response('b2000000-0000-4000-8000-000000000001', 'b1000000-0000-4000-8000-000000000001', '  Harika kontrast  ') \gset sel_
select public._check(19, 'notla seçim: answered + kırpılmış not', :'sel_status' = 'answered' and :'sel_selection_note' = 'Harika kontrast');
-- 20. Aynı yanıtı yeni notla vermek yalnız notu günceller
select * from public.select_request_response('b2000000-0000-4000-8000-000000000001', 'b1000000-0000-4000-8000-000000000001', 'Yeni not') \gset upd_
select public._check(20, 'aynı yanıt + yeni not: not güncellenir', :'upd_selection_note' = 'Yeni not' and :'upd_selected_response_prompt_id' = 'b1000000-0000-4000-8000-000000000001');
-- 21. Başka yanıta notsuz geçiş eski notu bırakmaz
select public.select_request_response('b2000000-0000-4000-8000-000000000001', 'b1000000-0000-4000-8000-000000000003', null);
select public._check(21, 'başka yanıta notsuz geçiş notu temizler',
  (select selection_note is null and selected_response_prompt_id = 'b1000000-0000-4000-8000-000000000003' from public.prompt_requests where id = 'b2000000-0000-4000-8000-000000000001'));
-- 22. Uzun not reddedilir
select public._check(22, '300 karakterden uzun not reddedilir',
  public._try(format($q$select * from public.select_request_response('b2000000-0000-4000-8000-000000000001', 'b1000000-0000-4000-8000-000000000003', %L)$q$, repeat('a', 301))) ilike '%note_too_long%');
-- 23. Seçimi kaldırınca not da gider, durum açık
select public.select_request_response('b2000000-0000-4000-8000-000000000001', 'b1000000-0000-4000-8000-000000000003', 'Not');
select public.select_request_response('b2000000-0000-4000-8000-000000000001', null, 'yok sayılır');
select public._check(23, 'seçimi kaldırınca not gider, istek yeniden açılır',
  (select selection_note is null and status = 'open' and selected_response_prompt_id is null from public.prompt_requests where id = 'b2000000-0000-4000-8000-000000000001'));
-- 24. Eski RPC ile değiştirilen seçim bayat not bırakmaz
select public.select_request_response('b2000000-0000-4000-8000-000000000001', 'b1000000-0000-4000-8000-000000000001', 'Eski not');
select public.select_prompt_request_response('b2000000-0000-4000-8000-000000000001', 'b1000000-0000-4000-8000-000000000003');
select public._check(24, 'eski RPC ile seçim değişince not temizlenir',
  (select selection_note from public.prompt_requests where id = 'b2000000-0000-4000-8000-000000000001') is null);
reset role;

-- 25. İstek sahibi olmayan seçemez, başka isteğin yanıtı seçilemez
set role authenticated;
select public._as_user(:alice);
select public._check(25, 'sahibi olmayan seçemez',
  public._try($q$select * from public.select_request_response('b2000000-0000-4000-8000-000000000001', 'b1000000-0000-4000-8000-000000000001', 'x')$q$) ilike '%Yalnızca isteğin sahibi%');
select public._as_user(:carol);
select public._check(26, 'başka isteğin yanıtı seçilemez',
  public._try($q$select * from public.select_request_response('b2000000-0000-4000-8000-000000000001', 'b1000000-0000-4000-8000-000000000005', 'x')$q$) ilike '%bu isteğe ait değil%');
reset role;

select 'FAILED=' || count(*) filter (where not ok) from public._results;
select n, name, detail from public._results where not ok order by n;
