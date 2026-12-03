-- Üye daveti + kapalı toplulukta davet kabulü = katılma isteği (docs/history/514-*).
-- Çalıştırma: supabase/tests/run-local.sh supabase/tests/member-invites.sql  ("FAILED=0" beklenir).
--
-- Kurallar: (1) açık/kapalı toplulukta SIRADAN ÜYE davet edebilir, tamamen kapalıda ve üye olmayan edemez; (2) açık toplulukta kabul = üyelik;
-- (3) kapalı toplulukta ÜYE davetinin kabulü = katılma isteği (davetli üye OLMAZ), YETKİLİ davetinin kabulü = üyelik (eski davranış);
-- (4) `request_join_community` üye davetini "doğrudan katıl" kısayoluna çevirmez; (5) üye başına 24 saatte ≤ 30 davet; (6) bildirim adresi
-- `hl=invitation:<id>` taşır.
-- Aktörler: alice (sahip) · bob (üye) · cara, dan, ivy, jay, kim (davetli) · eve (hiçbir toplulukta üye değil).
\pset pager off
\set ON_ERROR_STOP off
set jit = off;
\set alice '''11111111-1111-4111-8111-111111111111'''
\set bob   '''22222222-2222-4222-8222-222222222222'''
\set cara  '''33333333-3333-4333-8333-333333333333'''
\set dan   '''44444444-4444-4444-8444-444444444444'''
\set eve   '''55555555-5555-4555-8555-555555555555'''
\set ivy   '''66666666-6666-4666-8666-666666666666'''
\set jay   '''77777777-7777-4777-8777-777777777777'''
\set kim   '''88888888-8888-4888-8888-888888888888'''

insert into auth.users (id, email, raw_user_meta_data)
select u.id::uuid, u.name || '@test.dev', jsonb_build_object('username', u.name, 'display_name', initcap(u.name))
from (values (:alice,'alice'),(:bob,'bob'),(:cara,'cara'),(:dan,'dan'),(:eve,'eve'),(:ivy,'ivy'),(:jay,'jay'),(:kim,'kim')) as u(id, name);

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
-- Aktörün davet edilmiş olduğu topluluktaki EN SON davetin kimliği.
create or replace function public._inv(p_gid uuid, p_invitee uuid) returns uuid language sql stable security definer as
  $$ select id from public.chat_group_invitations where group_id = p_gid and invitee_id = p_invitee order by created_at desc limit 1 $$;
grant execute on function public._check(int, text, boolean, text), public._as_user(text), public._try(text), public._g(text), public._inv(uuid, uuid) to public;

-- ============================================================================
-- 0. Fixture: her düzeyde bir topluluk (sahip alice, üye bob)
-- ============================================================================
create or replace function public._mk(p_level text) returns uuid language plpgsql as $$
declare
  v_gid uuid;
  v_alice uuid := '11111111-1111-4111-8111-111111111111'; v_bob uuid := '22222222-2222-4222-8222-222222222222';
begin
  perform public._as_user(v_alice::text);
  v_gid := (public.create_community('Davet ' || p_level, 'açıklama ' || p_level, p_level, null, 50, array[v_bob]::uuid[],
    'general', 'members', 'members', null, false) ->> 'group_id')::uuid;
  perform public._as_user(v_bob::text);
  perform public.respond_community_invitation(public._inv(v_gid, v_bob), true, false);
  return v_gid;
end $$;
select 'gid' as k, public._mk('public') as v \gset pub_
select 'gid' as k, public._mk('restricted') as v \gset res_
select 'gid' as k, public._mk('private') as v \gset prv_
insert into public._ctx values ('public', :'pub_v'), ('restricted', :'res_v'), ('private', :'prv_v');
reset role;
select public._check(1, 'fixture: üç topluluk, her birinde sahip + üye bob',
  (select count(*) from public.chat_groups where id in (public._g('public'), public._g('restricted'), public._g('private'))) = 3
  and (select min(member_count) from public.chat_groups where id in (public._g('public'), public._g('restricted'), public._g('private'))) = 2);

-- ============================================================================
-- 1. Davet GÖNDERME yetkisi
-- ============================================================================
select public._as_user(:bob);
-- NOT: işlemi çağıran ifade ile sonucu sorgulayan ifade AYRI olmalı (aynı ifadedeki alt sorgu işlemden önceki anlık görüntüyü okur).
select (public.invite_to_chat_group(public._g('public'), array[:cara]::uuid[]) ->> 'invited_count')::int as n \gset i10_
select public._check(10, 'açık toplulukta sıradan üye davet edebilir (invited_count=1, bayrak requires_approval=false)',
  :i10_n = 1 and (select not requires_approval and inviter_id = :bob from public.chat_group_invitations where id = public._inv(public._g('public'), :cara)));
select (public.invite_to_chat_group(public._g('restricted'), array[:dan]::uuid[]) ->> 'invited_count')::int as n \gset i11_
select public._check(11, 'kapalı toplulukta sıradan üye davet edebilir; davet requires_approval=true yazılır',
  :i11_n = 1 and (select requires_approval from public.chat_group_invitations where id = public._inv(public._g('restricted'), :dan)));
select public._check(12, 'tamamen kapalı toplulukta sıradan üye davet EDEMEZ (forbidden)',
  public._try(format('select public.invite_to_chat_group(%L, array[%L]::uuid[])', public._g('private'), :ivy)) like '%forbidden%');
select public._as_user(:eve);
select public._check(13, 'üye olmayan açık/kapalı toplulukta davet EDEMEZ (forbidden)',
  public._try(format('select public.invite_to_chat_group(%L, array[%L]::uuid[])', public._g('public'), :ivy)) like '%forbidden%'
  and public._try(format('select public.invite_to_chat_group(%L, array[%L]::uuid[])', public._g('restricted'), :ivy)) like '%forbidden%');
select public._as_user(:alice);
select (public.invite_to_chat_group(public._g('restricted'), array[:jay]::uuid[]) ->> 'invited_count')::int as n \gset i14_
select public._check(14, 'yetkili (sahip) kapalı toplulukta davet eder: requires_approval=false (doğrudan üyelik hakkı)',
  :i14_n = 1 and (select not requires_approval from public.chat_group_invitations where id = public._inv(public._g('restricted'), :jay)));
select public._check(15, 'sahip tamamen kapalıda davet etmeye devam eder (eski davranış)',
  (public.invite_to_chat_group(public._g('private'), array[:ivy]::uuid[]) ->> 'invited_count')::int = 1);
reset role;
select public._check(16, 'davet bildiriminin adresi davet kimliğini taşır: /communities?tab=invites&hl=invitation:<id>',
  (select target_href from public.notifications where recipient_id = :cara and dedupe_key = 'grpinv:' || public._inv(public._g('public'), :cara))
  = '/communities?tab=invites&hl=invitation:' || public._inv(public._g('public'), :cara));

-- ============================================================================
-- 2. Davet KABUL / RET
-- ============================================================================
select public._as_user(:cara);
select (public.respond_community_invitation(public._inv(public._g('public'), :cara), true, false) ->> 'outcome') as o \gset a20_
select public._check(20, 'açık topluluk: üye davetinin kabulü doğrudan üyelik verir (outcome=accepted)',
  :'a20_o' = 'accepted' and exists (select 1 from public.conversation_members where conversation_id = public._g('public') and user_id = :cara));
select public._as_user(:dan);
select (public.respond_community_invitation(public._inv(public._g('restricted'), :dan), true, false) ->> 'outcome') as o \gset a21_
select public._check(21, 'kapalı topluluk: ÜYE davetinin kabulü katılma isteğine döner (outcome=requested), davetli ÜYE OLMAZ',
  :'a21_o' = 'requested' and not exists (select 1 from public.conversation_members where conversation_id = public._g('restricted') and user_id = :dan));
reset role;
select public._check(22, 'o kabulden sonra: bekleyen katılma isteği var, davet "accepted", yöneticilere istek bildirimi gitti',
  exists (select 1 from public.chat_group_join_requests where group_id = public._g('restricted') and user_id = :dan and status = 'pending')
  and (select status from public.chat_group_invitations where id = public._inv(public._g('restricted'), :dan)) = 'accepted'
  and exists (select 1 from public.notifications where recipient_id = :alice and message like '%katılma isteği gönderdi%' and target_href like '%' || public._g('restricted') || '%'));
select public._as_user(:jay);
select (public.respond_community_invitation(public._inv(public._g('restricted'), :jay), true, false) ->> 'outcome') as o \gset a23_
select public._check(23, 'kapalı topluluk: YETKİLİ davetinin kabulü doğrudan üyelik verir (eski davranış korunur)',
  :'a23_o' = 'accepted' and exists (select 1 from public.conversation_members where conversation_id = public._g('restricted') and user_id = :jay));
select public._as_user(:alice);
select (public.decide_chat_group_join_request((select id from public.chat_group_join_requests where group_id = public._g('restricted') and user_id = :dan and status = 'pending'), true) ->> 'outcome') as o \gset a24_
select public._check(24, 'yönetici isteği onaylayınca dan üye olur (istek akışı bozulmadı)',
  :'a24_o' = 'accepted' and exists (select 1 from public.conversation_members where conversation_id = public._g('restricted') and user_id = :dan));

-- Ret: üyelik de istek de oluşmaz
select public._as_user(:bob);
select public.invite_to_chat_group(public._g('restricted'), array[:kim]::uuid[]);
select public._as_user(:kim);
select (public.respond_community_invitation(public._inv(public._g('restricted'), :kim), false, false) ->> 'outcome') as o \gset a30_
select public._check(30, 'kapalı topluluk: daveti reddetmek ne üyelik ne istek oluşturur (outcome=declined)',
  :'a30_o' = 'declined'
  and not exists (select 1 from public.conversation_members where conversation_id = public._g('restricted') and user_id = :kim)
  and not exists (select 1 from public.chat_group_join_requests where group_id = public._g('restricted') and user_id = :kim)
  and (select status from public.chat_group_invitations where id = public._inv(public._g('restricted'), :kim)) = 'declined');

-- ============================================================================
-- 3. Kısayol açığı: üye davetiyle `request_join_community` doğrudan üyelik vermemeli
-- ============================================================================
select public._as_user(:bob);
select public.invite_to_chat_group(public._g('restricted'), array[:ivy]::uuid[]);
select public._as_user(:ivy);
select (public.request_join_community(public._g('restricted'), null, false) ->> 'outcome') as o \gset a40_
select public._check(40, 'bekleyen ÜYE daveti varken request_join_community doğrudan katılım VERMEZ (outcome=requested, üye değil)',
  :'a40_o' = 'requested'
  and not exists (select 1 from public.conversation_members where conversation_id = public._g('restricted') and user_id = :ivy));
reset role;
-- yetkili davetinde kısayol çalışmaya devam eder
delete from public.chat_group_join_requests where user_id = :ivy;
update public.chat_group_invitations set status = 'cancelled', responded_at = now() where invitee_id = :ivy and group_id = public._g('restricted');
select public._as_user(:alice);
select public.invite_to_chat_group(public._g('restricted'), array[:ivy]::uuid[]);
select public._as_user(:ivy);
select (public.request_join_community(public._g('restricted'), null, false) ->> 'outcome') as o \gset a41_
select public._check(41, 'bekleyen YETKİLİ daveti varken request_join_community doğrudan üyelik verir (eski kısayol)',
  :'a41_o' = 'joined'
  and exists (select 1 from public.conversation_members where conversation_id = public._g('restricted') and user_id = :ivy));

-- ============================================================================
-- 4. Sınırlar
-- ============================================================================
reset role;
-- bob'un 24 saatte gönderdiği 30 davet (sentetik, iptal edilmiş satırlar) → yenisi reddedilir
insert into auth.users (id, email, raw_user_meta_data)
select ('a0000000-0000-4000-8000-' || lpad(g::text, 12, '0'))::uuid, 'sy' || g || '@test.dev', jsonb_build_object('username', 'sy' || g, 'display_name', 'Sy' || g)
from generate_series(1, 30) g;
insert into public.chat_group_invitations (group_id, invitee_id, inviter_id, status, responded_at)
select public._g('public'), ('a0000000-0000-4000-8000-' || lpad(g::text, 12, '0'))::uuid, :bob, 'cancelled', now() from generate_series(1, 30) g;
select public._as_user(:bob);
select public._check(50, 'üye başına 24 saatte en çok 30 davet: aşılınca invite_rate_limit',
  public._try(format('select public.invite_to_chat_group(%L, array[%L]::uuid[])', public._g('public'), :kim)) like '%invite_rate_limit%');
select public._as_user(:alice);
select public._check(51, 'sınır yalnız yetkisiz üyeye uygulanır: sahip aynı topluluğa davet etmeye devam eder',
  (public.invite_to_chat_group(public._g('public'), array[:kim]::uuid[]) ->> 'invited_count')::int = 1);
select public._as_user(:bob);
select public._check(52, 'üye tek çağrıda en çok 10 kişi davet eder (fazlası kırpılır)',
  (public.invite_to_chat_group(public._g('restricted'),
     (select array_agg(('a0000000-0000-4000-8000-' || lpad(g::text, 12, '0'))::uuid) from generate_series(1, 14) g)) ->> 'invited_count')::int = 10);

-- Kapatılmış topluluk: üye davet edemez
reset role;
update public.chat_groups set closed_at = now() where id = public._g('public');
select public._as_user(:bob);
select public._check(53, 'kapatılmış toplulukta sıradan üye davet edemez (forbidden)',
  public._try(format('select public.invite_to_chat_group(%L, array[%L]::uuid[])', public._g('public'), :eve)) like '%forbidden%');

-- ============================================================================
-- 5. Topluluk SONRADAN kapatılırsa bekleyen üye daveti "istek gönder"e döner (docs/history/516-*)
-- ============================================================================
reset role;
insert into auth.users (id, email, raw_user_meta_data)
select u.id::uuid, u.name || '@test.dev', jsonb_build_object('username', u.name, 'display_name', initcap(u.name))
from (values ('b1000000-0000-4000-8000-000000000001','zed1'),('b1000000-0000-4000-8000-000000000002','zed2'),
             ('b1000000-0000-4000-8000-000000000003','zed3'),('b1000000-0000-4000-8000-000000000004','zed4')) as u(id, name);
select public._as_user(:alice);
select (public.create_community('Davet donusum', 'acik', 'public', null, 50, array[:bob]::uuid[], 'general', 'members', 'members', null, false) ->> 'group_id')::uuid as v \gset flip_
select public._as_user(:bob);
select public.respond_community_invitation(public._inv(:'flip_v'::uuid, :bob), true, false);
-- bob (üye) zed1 + zed3'ü, alice (sahip) zed2'yi açık toplulukta davet eder
select public.invite_to_chat_group(:'flip_v'::uuid, array['b1000000-0000-4000-8000-000000000001', 'b1000000-0000-4000-8000-000000000003']::uuid[]);
select public._as_user(:alice);
select public.invite_to_chat_group(:'flip_v'::uuid, array['b1000000-0000-4000-8000-000000000002']::uuid[]);
reset role;
select public._check(60, 'açık toplulukta gönderilen üye davetinin bayrağı false (kapatılmadan önce)',
  (select not requires_approval from public.chat_group_invitations where id = public._inv(:'flip_v'::uuid, 'b1000000-0000-4000-8000-000000000001')));
-- zed3'ü davet eden bob topluluktan ayrılır (artık üye değil → yetkisi yok sayılır)
delete from public.conversation_members where conversation_id = :'flip_v'::uuid and user_id = :bob;
-- topluluk kapatılır (gerçek RPC)
select public._as_user(:alice);
select (public.set_chat_group_visibility(:'flip_v'::uuid, 'restricted') ->> 'changed')::boolean as v \gset flip2_
reset role;
select public._check(61, 'açık → kapalı: bekleyen ÜYE daveti requires_approval=true olur',
  :'flip2_v' = 't'
  and (select requires_approval from public.chat_group_invitations where id = public._inv(:'flip_v'::uuid, 'b1000000-0000-4000-8000-000000000001')));
select public._check(62, 'açık → kapalı: bekleyen YETKİLİ (sahip) daveti değişmez (false kalır)',
  (select not requires_approval from public.chat_group_invitations where id = public._inv(:'flip_v'::uuid, 'b1000000-0000-4000-8000-000000000002')));
select public._check(63, 'açık → kapalı: daveti gönderen artık üye değilse de onay istenir',
  (select requires_approval from public.chat_group_invitations where id = public._inv(:'flip_v'::uuid, 'b1000000-0000-4000-8000-000000000003')));
select public._as_user('b1000000-0000-4000-8000-000000000001');
select (public.respond_community_invitation(public._inv(:'flip_v'::uuid, 'b1000000-0000-4000-8000-000000000001'), true, false) ->> 'outcome') as o \gset a64_
select public._check(64, 'kapatıldıktan sonra üye davetini kabul eden üye OLMAZ, katılma isteği gider (outcome=requested)',
  :'a64_o' = 'requested'
  and not exists (select 1 from public.conversation_members where conversation_id = :'flip_v'::uuid and user_id = 'b1000000-0000-4000-8000-000000000001')
  and exists (select 1 from public.chat_group_join_requests where group_id = :'flip_v'::uuid and user_id = 'b1000000-0000-4000-8000-000000000001' and status = 'pending'));
select public._as_user('b1000000-0000-4000-8000-000000000002');
select (public.respond_community_invitation(public._inv(:'flip_v'::uuid, 'b1000000-0000-4000-8000-000000000002'), true, false) ->> 'outcome') as o \gset a65_
select public._check(65, 'kapatıldıktan sonra YETKİLİ davetini kabul eden doğrudan üye olur (eski davranış)',
  :'a65_o' = 'accepted'
  and exists (select 1 from public.conversation_members where conversation_id = :'flip_v'::uuid and user_id = 'b1000000-0000-4000-8000-000000000002'));
-- kapalı → açık: bayrak true kalsa da topluluk açıkken kabul doğrudan üyelik verir; sonra tekrar kapatmak bayrağı yine true yapar
reset role;
select public._as_user(:alice);
select public.invite_to_chat_group(:'flip_v'::uuid, array['b1000000-0000-4000-8000-000000000004']::uuid[]);
select public.set_chat_group_visibility(:'flip_v'::uuid, 'public');
select public._as_user('b1000000-0000-4000-8000-000000000003');
select (public.respond_community_invitation(public._inv(:'flip_v'::uuid, 'b1000000-0000-4000-8000-000000000003'), true, false) ->> 'outcome') as o \gset a66_
select public._check(66, 'kapalı → açık: onay bayraklı eski üye daveti artık doğrudan üyelik verir (topluluk açık)',
  :'a66_o' = 'accepted'
  and exists (select 1 from public.conversation_members where conversation_id = :'flip_v'::uuid and user_id = 'b1000000-0000-4000-8000-000000000003'));

select n, case when ok then 'PASS' else 'FAIL' end as result, name, detail from public._results order by n, name;
select 'FAILED=' || count(*) filter (where not ok) || ' TOTAL=' || count(*) from public._results;
