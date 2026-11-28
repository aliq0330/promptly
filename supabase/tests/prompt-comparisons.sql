-- Prompt Compare oturumları (docs/history/490-*): prompt_comparisons + prompt_comparison_items — RLS, erişim koruması, sınırlar.
-- Çalıştırma: supabase/tests/run-local.sh supabase/tests/prompt-comparisons.sql  ("FAIL" satırı beklenmez).
\set ON_ERROR_STOP off
\pset pager off
insert into auth.users (id, email, raw_user_meta_data) values
  ('11111111-1111-4111-8111-111111111111', 'alice@test.dev', '{"username":"alice","display_name":"Alice"}'),
  ('22222222-2222-4222-8222-222222222222', 'bob@test.dev',   '{"username":"bobby","display_name":"Bob"}');
create or replace function pg_temp.as_user(uid text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', uid, false); perform set_config('request.jwt.claim.role', case when uid = '' then 'anon' else 'authenticated' end, false); end $$;
create or replace function pg_temp.try(q text) returns text language plpgsql as $$ begin execute q; return 'ok'; exception when others then return coalesce(nullif(sqlerrm, ''), sqlstate); end $$;
create table pg_temp.results (n int, name text, ok boolean, detail text);
grant all on pg_temp.results to public;
create or replace function pg_temp.check(n int, name text, ok boolean, detail text default '') returns void language sql as
  $$ insert into pg_temp.results values (n, name, coalesce(ok,false), detail) $$;
\set alice '''11111111-1111-4111-8111-111111111111'''
\set bob   '''22222222-2222-4222-8222-222222222222'''

-- Fixture: alice → herkese açık (P1), özel (P2); bob → herkese açık (P3), özel (P4), taslak (P5)
insert into public.prompts (id, author_id, title, description, prompt_text, content_type, status, visibility) values
  ('aaaaaaaa-0000-4000-8000-000000000001', :alice, 'A pub', 'd', 'Create a portrait of a woman wearing a black dress', 'image', 'published', 'public'),
  ('aaaaaaaa-0000-4000-8000-000000000002', :alice, 'A priv', 'd', 'Secret alice prompt', 'image', 'published', 'private'),
  ('bbbbbbbb-0000-4000-8000-000000000003', :bob, 'B pub', 'd', 'Create a portrait of a woman wearing a red dress', 'image', 'published', 'public'),
  ('bbbbbbbb-0000-4000-8000-000000000004', :bob, 'B priv', 'd', 'Secret bob prompt', 'image', 'published', 'private'),
  ('bbbbbbbb-0000-4000-8000-000000000005', :bob, 'B draft', 'd', 'Bob draft', 'image', 'draft', 'public');
insert into public.prompt_versions (prompt_id, version_number, title, description, prompt_text, source, created_by, created_at) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 1, 'A pub', 'd', 'v1 text', 'initial', :alice, now());

-- 1) sahibi karşılaştırma ve öğeleri kurar
select pg_temp.as_user('11111111-1111-4111-8111-111111111111');
set role authenticated;
select pg_temp.check(1, 'alice karşılaştırma oluşturur', pg_temp.try($q$insert into public.prompt_comparisons (id, title, kind) values ('cccccccc-0000-4000-8000-000000000001', 'My comparison', 'difference')$q$) = 'ok');
select pg_temp.check(1, 'owner_id oturumdan gelir', (select owner_id from public.prompt_comparisons where id = 'cccccccc-0000-4000-8000-000000000001') = :alice);
select pg_temp.check(1, 'kendi herkese açık promptu eklenir', pg_temp.try($q$insert into public.prompt_comparison_items (comparison_id, position, prompt_id) values ('cccccccc-0000-4000-8000-000000000001', 0, 'aaaaaaaa-0000-4000-8000-000000000001')$q$) = 'ok');
select pg_temp.check(1, 'başkasının herkese açık promptu eklenir', pg_temp.try($q$insert into public.prompt_comparison_items (comparison_id, position, prompt_id) values ('cccccccc-0000-4000-8000-000000000001', 1, 'bbbbbbbb-0000-4000-8000-000000000003')$q$) = 'ok');
select pg_temp.check(1, 'kendi özel promptu eklenir (konum değiştirilebilir)', pg_temp.try($q$update public.prompt_comparison_items set prompt_id = 'aaaaaaaa-0000-4000-8000-000000000002' where comparison_id = 'cccccccc-0000-4000-8000-000000000001' and position = 1$q$) = 'ok');

-- 2) erişim koruması: başkasının özel / taslak promptu eklenemez
select pg_temp.check(2, 'başkasının ÖZEL promptu eklenemez', pg_temp.try($q$insert into public.prompt_comparison_items (comparison_id, position, prompt_id) values ('cccccccc-0000-4000-8000-000000000001', 2, 'bbbbbbbb-0000-4000-8000-000000000004')$q$) = 'compare_forbidden');
select pg_temp.check(2, 'başkasının TASLAK promptu eklenemez', pg_temp.try($q$insert into public.prompt_comparison_items (comparison_id, position, prompt_id) values ('cccccccc-0000-4000-8000-000000000001', 2, 'bbbbbbbb-0000-4000-8000-000000000005')$q$) = 'compare_forbidden');
select pg_temp.check(2, 'olmayan prompt eklenemez', pg_temp.try($q$insert into public.prompt_comparison_items (comparison_id, position, prompt_id) values ('cccccccc-0000-4000-8000-000000000001', 2, 'ffffffff-0000-4000-8000-000000000009')$q$) <> 'ok');
select pg_temp.check(2, 'özel promptla güncelleme de korunur', pg_temp.try($q$update public.prompt_comparison_items set prompt_id = 'bbbbbbbb-0000-4000-8000-000000000004' where comparison_id = 'cccccccc-0000-4000-8000-000000000001' and position = 0$q$) = 'compare_forbidden');

-- 3) sürüm numarası: var olan kabul, olmayan red
select pg_temp.check(3, 'var olan sürüm eklenir', pg_temp.try($q$insert into public.prompt_comparison_items (comparison_id, position, prompt_id, version_number) values ('cccccccc-0000-4000-8000-000000000001', 2, 'aaaaaaaa-0000-4000-8000-000000000001', 1)$q$) = 'ok');
select pg_temp.check(3, 'olmayan sürüm reddedilir', pg_temp.try($q$update public.prompt_comparison_items set version_number = 9 where comparison_id = 'cccccccc-0000-4000-8000-000000000001' and position = 2$q$) = 'compare_version_not_found');

-- 4) en çok 3 prompt (konum 0–2)
select pg_temp.check(4, 'konum 3 reddedilir', pg_temp.try($q$insert into public.prompt_comparison_items (comparison_id, position, prompt_id) values ('cccccccc-0000-4000-8000-000000000001', 3, 'aaaaaaaa-0000-4000-8000-000000000001')$q$) <> 'ok');
select pg_temp.check(4, 'aynı konuma ikinci satır reddedilir', pg_temp.try($q$insert into public.prompt_comparison_items (comparison_id, position, prompt_id) values ('cccccccc-0000-4000-8000-000000000001', 0, 'bbbbbbbb-0000-4000-8000-000000000003')$q$) <> 'ok');

-- 5) başka kullanıcı göremez / yazamaz
select pg_temp.as_user('22222222-2222-4222-8222-222222222222');
select pg_temp.check(5, 'bob alice’in karşılaştırmasını göremez', (select count(*) from public.prompt_comparisons) = 0);
select pg_temp.check(5, 'bob alice’in öğelerini göremez', (select count(*) from public.prompt_comparison_items) = 0);
select pg_temp.check(5, 'bob alice’in karşılaştırmasına öğe ekleyemez', pg_temp.try($q$insert into public.prompt_comparison_items (comparison_id, position, prompt_id) values ('cccccccc-0000-4000-8000-000000000001', 2, 'bbbbbbbb-0000-4000-8000-000000000003')$q$) <> 'ok');
select pg_temp.check(5, 'bob başkası adına karşılaştırma açamaz', pg_temp.try($q$insert into public.prompt_comparisons (owner_id, title) values ('11111111-1111-4111-8111-111111111111', 'x')$q$) <> 'ok');
with u as (update public.prompt_comparisons set title = 'hacked' where id = 'cccccccc-0000-4000-8000-000000000001' returning 1) select pg_temp.check(5, 'bob başkasının karşılaştırmasını güncelleyemez', (select count(*) from u) = 0);
with d as (delete from public.prompt_comparisons where id = 'cccccccc-0000-4000-8000-000000000001' returning 1) select pg_temp.check(5, 'bob başkasının karşılaştırmasını silemez', (select count(*) from d) = 0);

-- 6) ziyaretçi hiçbir şey yapamaz
select pg_temp.as_user('');
reset role;
set role anon;
select pg_temp.check(6, 'anon karşılaştırma okuyamaz', pg_temp.try($q$select count(*) from public.prompt_comparisons$q$) <> 'ok');
select pg_temp.check(6, 'anon karşılaştırma yazamaz', pg_temp.try($q$insert into public.prompt_comparisons (title) values ('x')$q$) <> 'ok');
reset role;

-- 7) birleştirme sonucu yalnız kendi promptu olabilir; owner_id değişmez
select pg_temp.as_user('11111111-1111-4111-8111-111111111111');
set role authenticated;
select pg_temp.check(7, 'başkasının promptu merge sonucu olamaz', pg_temp.try($q$update public.prompt_comparisons set merge_prompt_id = 'bbbbbbbb-0000-4000-8000-000000000003' where id = 'cccccccc-0000-4000-8000-000000000001'$q$) = 'compare_merge_not_owned');
select pg_temp.check(7, 'kendi promptu merge sonucu olabilir', pg_temp.try($q$update public.prompt_comparisons set merge_prompt_id = 'aaaaaaaa-0000-4000-8000-000000000002', analysis = '{"ok":true}'::jsonb, analysis_key = 'k1' where id = 'cccccccc-0000-4000-8000-000000000001'$q$) = 'ok');
select pg_temp.check(7, 'owner_id güncellemede değişmez', pg_temp.try($q$update public.prompt_comparisons set owner_id = '22222222-2222-4222-8222-222222222222' where id = 'cccccccc-0000-4000-8000-000000000001'$q$) <> 'ok' or (select owner_id from public.prompt_comparisons where id = 'cccccccc-0000-4000-8000-000000000001') = :alice);
select pg_temp.check(7, 'geçersiz tür reddedilir', pg_temp.try($q$insert into public.prompt_comparisons (kind) values ('bogus')$q$) <> 'ok');
select pg_temp.check(7, 'başlık 120 karakteri aşamaz', pg_temp.try($q$insert into public.prompt_comparisons (title) values (repeat('x', 121))$q$) <> 'ok');
select pg_temp.check(7, 'analiz 64 KB’ı aşamaz', pg_temp.try($q$update public.prompt_comparisons set analysis = to_jsonb(repeat('x', 70000)) where id = 'cccccccc-0000-4000-8000-000000000001'$q$) <> 'ok');

-- 8) merge prompt silinince oturum kalır (SET NULL); prompt silinince öğe gider (CASCADE)
reset role;
delete from public.prompts where id = 'aaaaaaaa-0000-4000-8000-000000000002';
select pg_temp.check(8, 'merge prompt silinince karşılaştırma kalır', (select merge_prompt_id is null from public.prompt_comparisons where id = 'cccccccc-0000-4000-8000-000000000001'));
select pg_temp.check(8, 'silinen prompt’un öğesi de gider', not exists (select 1 from public.prompt_comparison_items where prompt_id = 'aaaaaaaa-0000-4000-8000-000000000002'));

-- 9) kişi başına 50 sınır
select pg_temp.as_user('22222222-2222-4222-8222-222222222222');
reset role;
alter table public.prompt_comparisons disable trigger prompt_comparisons_rate_limit;
insert into public.prompt_comparisons (owner_id, title) select '22222222-2222-4222-8222-222222222222', 'c' || g from generate_series(1, 50) g;
alter table public.prompt_comparisons enable trigger prompt_comparisons_rate_limit;
set role authenticated;
select pg_temp.check(9, '51. karşılaştırma reddedilir', pg_temp.try($q$insert into public.prompt_comparisons (title) values ('fazla')$q$) = 'comparison_limit');

-- 10) karşılaştırma silinince öğeleri de gider; sahibi kendi karşılaştırmasını siler
reset role;
select pg_temp.as_user('11111111-1111-4111-8111-111111111111');
set role authenticated;
with d as (delete from public.prompt_comparisons where id = 'cccccccc-0000-4000-8000-000000000001' returning 1) select pg_temp.check(10, 'alice kendi karşılaştırmasını siler', (select count(*) from d) = 1);
reset role;
select pg_temp.check(10, 'karşılaştırma silinince öğeler de gider', not exists (select 1 from public.prompt_comparison_items where comparison_id = 'cccccccc-0000-4000-8000-000000000001'));

select format('%s %s%s', case when ok then 'PASS' else 'FAIL' end, name, case when ok then '' else ' — ' || detail end) as sonuc from pg_temp.results order by n;
select 'FAILED=' || count(*) from pg_temp.results where not ok;
