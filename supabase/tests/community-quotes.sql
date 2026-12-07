-- Topluluğu akışta gönderi olarak paylaşma (docs/history/537-*). Çalıştırma: supabase/tests/run-local.sh supabase/tests/community-quotes.sql ("FAILED=0" beklenir).
\set ON_ERROR_STOP off
\pset pager off
\set alice '''11111111-1111-4111-8111-111111111111'''
\set bob   '''22222222-2222-4222-8222-222222222222'''
\set carol '''33333333-3333-4333-8333-333333333333'''
\set dave  '''44444444-4444-4444-8444-444444444444'''

insert into auth.users (id, email, raw_user_meta_data)
select u.id::uuid, u.name || '@test.dev', jsonb_build_object('username', u.name, 'display_name', initcap(u.name))
from (values (:alice,'alice'),(:bob,'bobby'),(:carol,'carol'),(:dave,'dave')) as u(id, name);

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
create or replace function public._g(key text) returns uuid language sql stable as $$ select v::uuid from public._ctx where k = key $$;
create or replace function public._raises(stmt text, code text) returns boolean language plpgsql as $$
begin execute stmt; return false; exception when others then return sqlerrm like '%' || code || '%'; end $$;
grant execute on function public._check(int, text, boolean, text), public._as_user(text), public._g(text), public._raises(text, text) to public;

-- Topluluklar: açık (alice sahip, carol yönetici, dave üye), kapalı, tamamen kapalı (eski)
set role authenticated; select public._as_user(:alice);
create temp table _c as select
  public.create_community('Acik Topluluk', 'Herkese acik', 'public', null, 50, array[:carol, :dave]::uuid[]) as pub,
  public.create_community('Kapali Topluluk', 'Kapali', 'restricted', null, 50, array[]::uuid[]) as res,
  public.create_community('Gizli Topluluk', 'Gizli', 'restricted', null, 50, array[]::uuid[]) as prv;
reset role;
insert into public._ctx select 'pub', pub->>'group_id' from _c;
insert into public._ctx select 'res', res->>'group_id' from _c;
insert into public._ctx select 'prv', prv->>'group_id' from _c;
-- Eski "tamamen kapalı" düzey yeni girişe kapalıdır (20261112100000); fixture'ı yerel test ayarıyla (promptly.allow_private_community) güncelleyerek kurulur.
update public.chat_groups set visibility = 'private' where id = public._g('prv');
insert into public.conversation_members (conversation_id, user_id, role) values
  (public._g('pub'), :carol::uuid, 'admin'), (public._g('pub'), :dave::uuid, 'member')
  on conflict (conversation_id, user_id) do update set role = excluded.role;

-- 1) Üye olmayan biri açık topluluğu alıntılar
set role authenticated; select public._as_user(:bob);
insert into public._ctx values ('q1', (select public.create_quote('community', public._g('pub'), 'Bakmanızı öneririm')::text));
select public._check(1, 'a non-member can quote a public community', (select v is not null from public._ctx where k = 'q1'));
select public._check(1, 'the row carries community_id and target_id',
  (select community_id = public._g('pub') and target_id = public._g('pub') and content_type = 'community' from public.content_quotes where id = public._g('q1')));

-- 2) Kapalı (restricted) topluluk de alıntılanır
insert into public._ctx values ('q2', (select public.create_quote('community', public._g('res'), null)::text));
select public._check(2, 'a restricted community can be quoted too', (select v is not null from public._ctx where k = 'q2'));

-- 3) Tamamen kapalı (eski private) ve bilinmeyen kimlik: varlığı sızmaz
select public._check(3, 'a private community looks missing (content_not_found)', public._raises(format($$select public.create_quote('community', %L)$$, public._g('prv')), 'content_not_found'));
select public._check(3, 'an unknown id is content_not_found', public._raises($$select public.create_quote('community', '59400000-0000-4000-8000-0000000000ff')$$, 'content_not_found'));
-- 4) Aynı topluluk 24 saatte bir kez
select public._check(4, 'the same community twice in 24h is already_quoted', public._raises(format($$select public.create_quote('community', %L)$$, public._g('pub')), 'already_quoted'));
reset role;

-- 5) Bildirim: sahip + yönetici alır; üye, yazar ve moderatör olmayan almaz
select public._check(5, 'the owner gets the notification', (select count(*) = 1 from public.notifications where recipient_id = :alice::uuid and dedupe_key = 'cquote:' || public._g('q1') || ':' || :alice));
select public._check(5, 'the admin gets the notification', (select count(*) = 1 from public.notifications where recipient_id = :carol::uuid and dedupe_key like 'cquote:' || public._g('q1') || ':%'));
select public._check(5, 'a plain member does not', (select count(*) = 0 from public.notifications where recipient_id = :dave::uuid and dedupe_key like 'cquote:%'));
select public._check(5, 'the quoter does not notify himself', (select count(*) = 0 from public.notifications where recipient_id = :bob::uuid and dedupe_key like 'cquote:%'));
select public._check(5, 'sentence + target match the client pattern',
  (select message = '"Acik Topluluk" topluluğunu akışında paylaştı.' and target_href = '/quotes/local?id=' || public._g('q1') and type = 'system' and actor_id = :bob::uuid
     from public.notifications where recipient_id = :carol::uuid and dedupe_key like 'cquote:' || public._g('q1') || ':%'));
select public._check(5, 'no "İçeriğini alıntıladı" quote-type notification for communities', (select count(*) = 0 from public.notifications where type = 'quote'));

-- 6) Okuma: ziyaretçi alıntıyı görür; kart RPC'si topluluk türünü döndürür, topluluk kartı kapalı için de çözülür
set role anon; select public._as_user('');
select public._check(6, 'a visitor reads both quotes', (select count(*) = 2 from public.content_quotes where community_id is not null));
select public._check(6, 'quote_feed_cards returns the community quote', (select content_type = 'community' and target_id = public._g('pub') from public.quote_feed_cards(array[public._g('q1')])));
select public._check(6, 'the restricted card resolves for a visitor', (select count(*) = 1 from public.community_cards(array[public._g('res')])));
reset role;

-- 7) Beğeni + yorum alıntıya aittir
set role authenticated; select public._as_user(:dave);
insert into public.prompt_likes (user_id, quote_id) values (:dave::uuid, public._g('q1'));
insert into public.prompt_comments (author_id, quote_id, body) values (:dave::uuid, public._g('q1'), 'güzel');
reset role;
select public._check(7, 'the quote counts its own like and comment', (select like_count = 1 and comment_count = 1 from public.content_quotes where id = public._g('q1')));

-- 8) Topluluk tamamen kapalı olursa alıntı görünmez; geri açılınca geri gelir
update public.chat_groups set visibility = 'private' where id = public._g('pub');
set role anon; select public._as_user('');
select public._check(8, 'a community turned private hides its quote', (select count(*) = 0 from public.content_quotes where community_id = public._g('pub')));
reset role;
update public.chat_groups set visibility = 'public' where id = public._g('pub');
set role anon;
select public._check(8, 'the quote returns when the community is public again', (select count(*) = 1 from public.content_quotes where community_id = public._g('pub')));
reset role;

-- 9) feed_page alıntıyı döndürür
set role authenticated; select public._as_user(:carol);
select public._check(9, 'feed_page lists the community quote as kind quote', exists (select 1 from public.feed_page('all', 'newest', array['quote'], null, null, null, 24, null, null, null, false, null, null, null, null, null, false) f where f.kind = 'quote' and f.id = public._g('q1')));
reset role;

-- 10) Alıntıyı yalnız yazarı siler; bildirimler temizlenir
set role authenticated; select public._as_user(:carol);
delete from public.content_quotes where id = public._g('q1');
select public._check(10, 'another user cannot delete the quote', (select count(*) = 1 from public.content_quotes where id = public._g('q1')));
select public._as_user(:bob);
delete from public.content_quotes where id = public._g('q1');
reset role;
select public._check(10, 'the author deletes it', (select count(*) = 0 from public.content_quotes where id = public._g('q1')));
select public._check(10, 'its notifications are cleaned up', (select count(*) = 0 from public.notifications where target_href = '/quotes/local?id=' || public._g('q1')));

-- 11) Topluluk silinince alıntısı da gider
delete from public.chat_groups where id = public._g('res');
select public._check(11, 'deleting the community removes its quotes', (select count(*) = 0 from public.content_quotes where content_type = 'community'));

-- 12) Engel: yöneticisi tarafından engellenen biri o topluluğu alıntılayamaz
insert into public.blocks (blocker_id, blocked_id) values (:alice::uuid, :dave::uuid) on conflict do nothing;
set role authenticated; select public._as_user(:dave);
select public._check(12, 'a user blocked by the creator cannot quote the community', public._raises(format($$select public.create_quote('community', %L)$$, public._g('pub')), 'blocked'));
reset role;

-- 13) İzinler: anon create_quote çağıramaz
select public._check(13, 'anon cannot execute create_quote', not has_function_privilege('anon', 'public.create_quote(text,uuid,text)', 'execute'));

select n, case when ok then 'PASS' else 'FAIL' end as result, name, detail from public._results order by n, name;
select 'FAILED=' || count(*) filter (where not ok) from public._results;
