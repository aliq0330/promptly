-- Bildirim standardı Faz 2 (docs/history/486-*): topluluk odası / sohbet düzeyi, ekip sohbet düzeyi, süreli sessizlik (ekip · proje · kanal · oda), v2 listeleri.
-- Çalıştırma: supabase/tests/run-local.sh supabase/tests/notify-standard.sql  ("FAILED=0" beklenir).
-- Kullanıcılar: alice (sahip), bobby (üye), carol (üye/yönetici).
\pset pager off
\set ON_ERROR_STOP off
\set alice '''11111111-1111-4111-8111-111111111111'''
\set bobby '''22222222-2222-4222-8222-222222222222'''
\set carol '''33333333-3333-4333-8333-333333333333'''

insert into auth.users (id, email, raw_user_meta_data) values
  (:alice, 'alice@test.dev', '{"username":"alice","display_name":"Alice"}'),
  (:bobby, 'bobby@test.dev', '{"username":"bobby","display_name":"Bobby"}'),
  (:carol, 'carol@test.dev', '{"username":"carol","display_name":"Carol"}');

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
create or replace function public._msg(p_conv uuid, p_sender uuid, p_body text, p_room uuid default null) returns uuid language plpgsql security definer as $$
declare v uuid;
begin insert into public.messages (conversation_id, sender_id, body, room_id) values (p_conv, p_sender, p_body, p_room) returning id into v; return v; end $$;
create or replace function public._notes(p_user uuid, p_prefix text) returns integer language sql security definer as $$
  select count(*)::integer from public.notifications where recipient_id = p_user and dedupe_key like p_prefix || '%' $$;
create or replace function public._lvl(p_user uuid, p_room uuid) returns text language sql security definer as $$
  select public._community_effective_level(p_user, public._g('C'), p_room) $$;
create or replace function public._unread(p_conv uuid, p_user uuid) returns integer language plpgsql security definer as $$
declare r integer;
begin
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  select unread_count into r from public.group_unread_counts(array[p_conv]);
  return coalesce(r, -1);
end $$;
create or replace function public._read(p_conv uuid, p_user uuid) returns void language sql security definer as $$
  update public.conversation_members set last_read_at = now() where conversation_id = p_conv and user_id = p_user $$;
create or replace function public._chan(p_name text) returns uuid language sql security definer as $$
  select id from public.team_channels where team_id = public._g('T') and project_id is null and name = p_name $$;
create or replace function public._scope(p_chan uuid, p_user uuid) returns text language sql security definer as $$
  select public._team_channel_mute_scope(p_chan, p_user) $$;
grant execute on function public._check(int, text, boolean, text), public._as_user(text), public._try(text), public._g(text), public._msg(uuid, uuid, text, uuid), public._notes(uuid, text),
  public._lvl(uuid, uuid), public._unread(uuid, uuid), public._read(uuid, uuid), public._chan(text), public._scope(uuid, uuid) to public;

-- ----- Kurulum: topluluk C (bobby üye, carol yönetici) + odalar; ekip T (bobby, carol üye).
set role authenticated;
select public._as_user(:alice);
create temp table _c as select public.create_community('Bildirimli', 'd', 'public', null, 50, '{}'::uuid[], 'image', 'members', 'members', null, false) as j;
select public.team_create('Bildirim Ekibi', 'açıklama', 'primary') as v \gset t_
reset role;
insert into public._ctx select 'C', j->>'group_id' from _c;
insert into public._ctx values ('T', :'t_v');
insert into public.conversation_members (conversation_id, user_id, role) values
  (public._g('C'), :bobby, 'member'), (public._g('C'), :carol, 'admin');
insert into public.team_members (team_id, user_id, role) values (public._g('T'), :bobby, 'member'), (public._g('T'), :carol, 'member');
insert into public._ctx select 'GEN', id::text from public.community_rooms where community_id = public._g('C') and is_default;
set role authenticated;
select public._as_user(:alice);
select public.create_community_room(public._g('C'), 'duyurular', 'd', 'megaphone', null, 'members', 'all') as v \gset r_
reset role;
insert into public._ctx values ('R', :'r_v');
insert into public._ctx select 'CH', public._chan('genel')::text;

-- ============================ TOPLULUK ============================
select public._check(1, 'varsayılan etkin düzey "mentions" (bugünkü davranış: yalnız anma bildirimi)', public._lvl(:bobby, public._g('GEN')) = 'mentions');
select public._check(2, 'topluluğa üye olmayan için etkin düzey "none"', public._lvl('99999999-9999-4999-8999-999999999999', public._g('GEN')) = 'none');

set role authenticated;
select public._as_user(:bobby);
select public.set_community_chat_level(public._g('C'), 'all');
reset role;
select public._check(3, 'sohbet düzeyi "all": Genel ve diğer odalar bunu izler', public._lvl(:bobby, public._g('GEN')) = 'all' and public._lvl(:bobby, public._g('R')) = 'all');

set role authenticated;
select public._as_user(:bobby);
select public.set_room_notify(public._g('R'), 'mentions');
reset role;
select public._check(4, 'odanın kendi düzeyi sohbet düzeyini ezer; Genel hâlâ sohbet düzeyini izler',
  public._lvl(:bobby, public._g('R')) = 'mentions' and public._lvl(:bobby, public._g('GEN')) = 'all');

set role authenticated;
select public._as_user(:bobby);
select public.set_room_notify(public._g('R'), null);
reset role;
select public._check(5, '"Varsayılan" (null) odayı sohbet düzeyine geri döndürür', public._lvl(:bobby, public._g('R')) = 'all');

set role authenticated;
select public._as_user(:bobby);
select public.set_room_notify(public._g('R'), 'none');
reset role;
select public._check(6, 'oda "none": eski muted_at ile eşitlenir ve etkin düzey none',
  public._lvl(:bobby, public._g('R')) = 'none'
  and (select muted_at is not null from public.community_room_state where user_id = :bobby and room_id = public._g('R')));

set role authenticated;
select public._as_user(:bobby);
select public.set_room_muted(public._g('R'), false);
reset role;
select public._check(7, 'eski set_room_muted(false) düzeyi de temizler (Varsayılan)',
  public._lvl(:bobby, public._g('R')) = 'all'
  and (select notify_level is null and muted_at is null from public.community_room_state where user_id = :bobby and room_id = public._g('R')));

-- Süreli oda sessizliği
set role authenticated;
select public._as_user(:bobby);
select public.set_room_mute_until(public._g('R'), now() + interval '1 hour');
reset role;
select public._check(8, 'süreli oda sessizliği: etkin düzey none', public._lvl(:bobby, public._g('R')) = 'none');
update public.community_room_state set muted_until = now() - interval '1 minute' where user_id = :bobby and room_id = public._g('R');
select public._check(9, 'süre dolunca oda kendiliğinden eski düzeyine döner', public._lvl(:bobby, public._g('R')) = 'all');
set role authenticated;
select public._as_user(:bobby);
select public._check(10, 'geçmiş zamana süre kurulamaz', public._try('select public.set_room_mute_until(''' || public._g('R') || ''', now() - interval ''1 hour'')') like '%mute_invalid%');
reset role;

-- Topluluk (hub) süreli sessizliği her şeyi susturur
update public.conversation_members set notify_muted_until = now() + interval '1 hour' where conversation_id = public._g('C') and user_id = :bobby;
select public._check(11, 'topluluk süreli sessizliği: tüm odalar none', public._lvl(:bobby, public._g('R')) = 'none' and public._lvl(:bobby, public._g('GEN')) = 'none');
update public.conversation_members set notify_muted_until = null where conversation_id = public._g('C') and user_id = :bobby;

-- Okunmamış sayısı: yalnız "Sessiz"de 0
select public._msg(public._g('C'), :carol, 'genel mesajı', null);
select public._msg(public._g('C'), :carol, 'oda mesajı', public._g('R'));
select public._check(12, 'okunmamış: Genel + oda sayılır', public._unread(public._g('C'), :bobby) = 2, public._unread(public._g('C'), :bobby)::text);
set role authenticated;
select public._as_user(:bobby);
select public.set_room_notify(public._g('R'), 'none');
reset role;
select public._check(13, 'sessiz oda okunmamışa girmez', public._unread(public._g('C'), :bobby) = 1, public._unread(public._g('C'), :bobby)::text);
set role authenticated;
select public._as_user(:bobby);
select public.set_community_chat_level(public._g('C'), 'none');
select public.set_room_notify(public._g('R'), 'all');
reset role;
select public._check(14, 'sohbet düzeyi none ama oda kendi "all"ı: oda sayılır, Genel sayılmaz (düzey varsayılandır, ezilebilir)', public._unread(public._g('C'), :bobby) = 1, public._unread(public._g('C'), :bobby)::text);
set role authenticated;
select public._as_user(:bobby);
select public.set_room_notify(public._g('R'), null);
reset role;
select public._check(15, 'sohbet düzeyi none + oda Varsayılan: hepsi 0', public._unread(public._g('C'), :bobby) = 0, public._unread(public._g('C'), :bobby)::text);
set role authenticated;
select public._as_user(:bobby);
select public.set_community_chat_level(public._g('C'), 'all');
reset role;

-- Bildirim üretimi: "all" düzeyi okunmamış dönem başına tek bildirim
select public._read(public._g('C'), :bobby);
delete from public.notifications where recipient_id = :bobby;
select public._msg(public._g('C'), :carol, 'Merhaba herkese', null);
select public._msg(public._g('C'), :carol, 'ikinci mesaj', null);
select public._check(16, 'chat düzeyi all: aynı okunmamış dönemde tek bildirim', public._notes(:bobby, 'cmsg:') = 1, public._notes(:bobby, 'cmsg:')::text);
select public._check(17, 'gönderen kendine bildirim almaz; varsayılan düzeydeki üye (alice) almaz', public._notes(:carol, 'cmsg:') = 0 and public._notes(:alice, 'cmsg:') = 0);
-- Okundu imleci saniye çözünürlüğünde anahtarlanır (ekip kanalıyla aynı): testte imleci açıkça ilerlet.
update public.conversation_members set last_read_at = now() + interval '10 seconds' where conversation_id = public._g('C') and user_id = :bobby;
select public._msg(public._g('C'), :carol, 'üçüncü', null);
select public._check(18, 'okuyunca yeni dönem: ikinci bildirim', public._notes(:bobby, 'cmsg:') = 2, public._notes(:bobby, 'cmsg:')::text);

delete from public.notifications where recipient_id = :bobby;
set role authenticated;
select public._as_user(:bobby);
select public.set_room_notify(public._g('R'), 'none');
reset role;
select public._msg(public._g('C'), :carol, 'sessiz odaya yazı', public._g('R'));
select public._check(19, 'sessiz odada hiçbir bildirim yok', public._notes(:bobby, 'cmsg:') = 0 and public._notes(:bobby, 'cmention:') = 0);
select public._msg(public._g('C'), :carol, '@bobby bak', public._g('R'));
select public._check(20, 'sessiz odada @anma bildirimi de üretilmez', public._notes(:bobby, 'cmention:') = 0);
set role authenticated;
select public._as_user(:bobby);
select public.set_room_notify(public._g('R'), 'mentions');
reset role;
select public._msg(public._g('C'), :carol, '@bobby gel', public._g('R'));
select public._check(21, '"Bahsetmeler" odasında @anma bildirimi gelir, oda adresiyle',
  public._notes(:bobby, 'cmention:') = 1
  and exists (select 1 from public.notifications where recipient_id = :bobby and dedupe_key like 'cmention:%' and target_href like '%&room=' || public._g('R')::text || '%'));
select public._msg(public._g('C'), :carol, 'sıradan mesaj', public._g('R'));
select public._check(22, '"Bahsetmeler" odasında sıradan mesaj bildirim üretmez', public._notes(:bobby, 'cmsg:') = 0);

-- Oda listesi v2
set role authenticated;
select public._as_user(:bobby);
select public._check(23, 'v2 oda listesi: kendi düzeyim, etkin düzey ve muted',
  (select notify_level = 'mentions' and effective_level = 'mentions' and not muted from public.community_rooms_overview_v2(public._g('C')) where name = 'duyurular')
  and (select notify_level is null and effective_level = 'all' from public.community_rooms_overview_v2(public._g('C')) where is_default));
select public.set_room_mute_until(public._g('R'), now() + interval '2 hours');
select public._check(24, 'v2 oda listesi: süreli sessizlik bitişi + muted',
  (select muted and muted_until is not null and effective_level = 'none' from public.community_rooms_overview_v2(public._g('C')) where name = 'duyurular'));
reset role;

-- ============================ EKİP ============================
select public._check(30, 'ekip: kendi düzeyi yok, sohbet düzeyi yok → kanal varsayılanı (mentions)', public._team_chan_notify_level(:bobby, public._g('CH')) = 'mentions');
set role authenticated;
select public._as_user(:bobby);
select public.team_set_chat_level(public._g('T'), 'all');
reset role;
select public._check(31, '"Tüm ekip sohbetleri" all: kanal bunu izler', public._team_chan_notify_level(:bobby, public._g('CH')) = 'all');
select public._check(32, 'ekip sohbet düzeyi kişiye özel: carol etkilenmez', public._team_chan_notify_level(:carol, public._g('CH')) = 'mentions');

delete from public.notifications where recipient_id in (:bobby, :carol);
select public._msg(public._g('CH'), :alice, 'ekip mesajı');
select public._check(33, 'ekip sohbet düzeyi all: kanal mesajı bobby için tek bildirim, carol için yok', public._notes(:bobby, 'tmsg:') = 1 and public._notes(:carol, 'tmsg:') = 0);

set role authenticated;
select public._as_user(:bobby);
select public.team_set_channel_notify(public._g('CH'), 'mentions');
reset role;
select public._check(34, 'kanalın kendi seçimi sohbet düzeyini ezer', public._team_chan_notify_level(:bobby, public._g('CH')) = 'mentions');
set role authenticated;
select public._as_user(:bobby);
select public.team_set_channel_notify(public._g('CH'), null);
select public._check(35, 'v2 liste: Varsayılan → my_notify_level null, team_chat_level all, notify_level all',
  (select my_notify_level is null and team_chat_level = 'all' and notify_level = 'all' and notify_default = 'mentions' from public.team_channels_overview_v2(public._g('T')) where name = 'genel'));
reset role;

-- Süreli kanal sessizliği
set role authenticated;
select public._as_user(:bobby);
select public.team_mute_channel(public._g('CH'), now() + interval '1 hour');
reset role;
select public._check(36, 'süreli kanal sessizliği: kaynak "channel"', public._scope(public._g('CH'), :bobby) = 'channel');
delete from public.notifications where recipient_id = :bobby;
select public._msg(public._g('CH'), :alice, 'sessizken');
select public._check(37, 'süreli sessiz kanalda "all" bildirimi üretilmez', public._notes(:bobby, 'tmsg:') = 0);
update public.conversation_members set team_muted_until = now() - interval '1 minute' where conversation_id = public._g('CH') and user_id = :bobby;
select public._check(38, 'süre dolunca kanal sessizliği biter', public._scope(public._g('CH'), :bobby) is null);
select public._msg(public._g('CH'), :alice, 'artık açık');
select public._check(39, 'süre dolduktan sonra bildirim yine gelir', public._notes(:bobby, 'tmsg:') = 1, public._notes(:bobby, 'tmsg:')::text);
set role authenticated;
select public._as_user(:bobby);
select public.team_mute_channel(public._g('CH'), now() + interval '1 hour');
select public.team_set_channel_notify(public._g('CH'), 'all');
reset role;
select public._check(40, 'kanal düzeyi seçmek süreli sessizliği iptal eder', public._scope(public._g('CH'), :bobby) is null);
set role authenticated;
select public._as_user(:bobby);
select public.team_mute_channel(public._g('CH'), now() + interval '1 hour');
select public.team_mute_channel(public._g('CH'), null);
reset role;
select public._check(41, 'team_mute_channel(null) süreli sessizliği kaldırır', public._scope(public._g('CH'), :bobby) is null);

-- Süreli ekip / proje sessizliği
set role authenticated;
select public._as_user(:bobby);
select public.team_mute(public._g('T'), null, true, now() + interval '1 hour');
reset role;
select public._check(42, 'süreli ekip sessizliği: kanal kaynağı "team"', public._scope(public._g('CH'), :bobby) = 'team');
set role authenticated;
select public._as_user(:bobby);
select public._check(43, 'team_my_mutes ve team_my_mute_until süreli sessizliği gösterir',
  exists (select 1 from public.team_my_mutes() where project_id is null)
  and exists (select 1 from public.team_my_mute_until() where project_id is null and until_at > now()));
reset role;
update public.team_mutes set until_at = now() - interval '1 minute' where user_id = :bobby and project_id is null;
select public._check(44, 'süre dolunca ekip sessizliği biter (kanal sessizliği, listeler)', public._scope(public._g('CH'), :bobby) is null
  and not exists (select 1 from public.team_mutes m where m.user_id = :bobby and (m.until_at is null or m.until_at > now())));
set role authenticated;
select public._as_user(:bobby);
select public._check(45, 'dolmuş süre team_my_mutes listesinde yok', not exists (select 1 from public.team_my_mutes()));
select public.team_set_mute(public._g('T'), null, true);
select public._check(46, 'eski team_set_mute(true) süresiz sessiz kurar (süreyi siler)',
  exists (select 1 from public.team_my_mutes() where project_id is null) and not exists (select 1 from public.team_my_mute_until()));
select public.team_set_mute(public._g('T'), null, false);
select public._check(47, 'team_mute(false) sessizliği kaldırır', not exists (select 1 from public.team_my_mutes()));
reset role;

-- Yetki
select public._check(48, 'düzey çözümleyicileri istemciye kapalı',
  not has_function_privilege('authenticated', 'public._community_effective_level(uuid,uuid,uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public._team_chan_notify_level(uuid,uuid)', 'execute'));
select public._check(49, 'yeni RPC''ler ziyaretçiye kapalı, üyeye açık',
  not has_function_privilege('anon', 'public.set_room_notify(uuid,text)', 'execute')
  and not has_function_privilege('anon', 'public.team_mute(uuid,uuid,boolean,timestamptz)', 'execute')
  and has_function_privilege('authenticated', 'public.set_room_notify(uuid,text)', 'execute')
  and has_function_privilege('authenticated', 'public.team_set_chat_level(uuid,text)', 'execute'));
select public._check(50, 'geçersiz düzey reddedilir',
  public._try('select public.set_room_notify(''' || public._g('R') || ''', ''xx'')') like '%room_invalid%');

select ' FAILED=' || count(*) as summary from public._results where not ok;
select n, case when ok then 'PASS' else 'FAIL' end as r, name, detail from public._results where not ok order by n;
