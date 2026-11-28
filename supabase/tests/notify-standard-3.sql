-- Bildirim standardı Faz 3 (docs/history/487-*): ekip merkezi "Yalnız önemli" + proje düzeyi sohbet düzeyi.
-- Çalıştırma: supabase/tests/run-local.sh supabase/tests/notify-standard-3.sql  ("FAILED=0" beklenir).
-- Kullanıcılar: alice (ekip sahibi), bobby (üye, projede düzenleyici), carol (üye, proje lideri).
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
create or replace function public._msg(p_conv uuid, p_sender uuid, p_body text) returns uuid language plpgsql security definer as $$
declare v uuid;
begin insert into public.messages (conversation_id, sender_id, body) values (p_conv, p_sender, p_body) returning id into v; return v; end $$;
create or replace function public._notes(p_user uuid, p_prefix text) returns integer language sql security definer as $$
  select count(*)::integer from public.notifications where recipient_id = p_user and dedupe_key like p_prefix || '%' $$;
create or replace function public._notify(p_user uuid, p_dedupe text) returns void language sql security definer as $$
  select public._team_notify(p_user, public._g('A')::uuid, public._g('T'), 'direct', 'deneme', '/teams/local?id=' || public._g('T') || '&tab=projects', p_dedupe) $$;
create or replace function public._lvl(p_user uuid, p_chan uuid) returns text language sql security definer as $$
  select public._team_chan_notify_level(p_user, p_chan) $$;
create or replace function public._scope(p_chan uuid, p_user uuid) returns text language sql security definer as $$
  select public._team_channel_mute_scope(p_chan, p_user) $$;
grant execute on function public._check(int, text, boolean, text), public._as_user(text), public._try(text), public._g(text), public._msg(uuid, uuid, text),
  public._notes(uuid, text), public._notify(uuid, text), public._lvl(uuid, uuid), public._scope(uuid, uuid) to public;

-- Kurulum
set role authenticated;
select public._as_user(:alice);
select public.team_create('Faz Üç', 'açıklama', 'primary') as v \gset t_
reset role;
insert into public._ctx values ('T', :'t_v'), ('A', '11111111-1111-4111-8111-111111111111');
insert into public.team_members (team_id, user_id, role) values (public._g('T'), :bobby, 'member'), (public._g('T'), :carol, 'member');
set role authenticated;
select public._as_user(:alice);
select public.team_create_project(public._g('T'), 'Villa', '', 'selected', 'view',
  jsonb_build_array(jsonb_build_object('type','member','id',:carol,'role','lead'), jsonb_build_object('type','member','id',:bobby,'role','edit')), 'primary') as v \gset p_
reset role;
insert into public._ctx values ('P', :'p_v');
insert into public._ctx select 'MAIN', id::text from public.team_channels where project_id = public._g('P') and project_main;
insert into public._ctx select 'GEN', id::text from public.team_channels where team_id = public._g('T') and project_id is null and name = 'genel';

-- ===== Önem sınıfı =====
select public._check(1, 'bilgi sınıfı: davet kabulü, bağlantıyla katılım, öğeye yorum, ekip alanı olayı',
  public._team_notify_is_info('teaminvite-ok:x') and public._team_notify_is_info('teamlink-join:x') and public._team_notify_is_info('pinc:x') and public._team_notify_is_info('teamspace:x'));
select public._check(2, 'önemli sınıf: onay, öneri, davet, anma, yanıt, projeye ekleme, çıkarılma + bilinmeyen önek',
  not public._team_notify_is_info('revsub:x') and not public._team_notify_is_info('revdec:x') and not public._team_notify_is_info('revprop:x')
  and not public._team_notify_is_info('teaminvite:x') and not public._team_notify_is_info('pinm:x') and not public._team_notify_is_info('pinr:x')
  and not public._team_notify_is_info('projadd:x') and not public._team_notify_is_info('teamremoved:x') and not public._team_notify_is_info('yenitur:x') and not public._team_notify_is_info(null));

-- ===== Ekip merkezi düzeyi =====
select public._notify(:bobby, 'pinc:before');
select public._check(3, 'varsayılan (Tümü): bilgi bildirimi gelir', public._notes(:bobby, 'pinc:before') = 1);

set role authenticated;
select public._as_user(:bobby);
select public.team_set_hub_level(public._g('T'), 'important');
select public._check(4, 'team_my_prefs_v2: hub_level important', (select hub_level = 'important' from public.team_my_prefs_v2(public._g('T'))));
reset role;
select public._notify(:bobby, 'pinc:second');
select public._notify(:bobby, 'teamlink-join:second');
select public._notify(:bobby, 'revsub:second');
select public._notify(:bobby, 'pinm:second');
select public._check(5, '"Yalnız önemli": bilgi sınıfı yazılmaz, önemli sınıf yazılır',
  public._notes(:bobby, 'pinc:second') = 0 and public._notes(:bobby, 'teamlink-join:second') = 0 and public._notes(:bobby, 'revsub:second') = 1 and public._notes(:bobby, 'pinm:second') = 1);
select public._check(6, '"Yalnız önemli" kişiye özel: carol hâlâ bilgi bildirimi alır', (select public._notify(:carol, 'pinc:carol') is null) and public._notes(:carol, 'pinc:carol') = 1);
select public._check(7, 'sahiplik/rol/erişim bildirimi hiçbir düzeyle susmaz', (select public._notify(:bobby, 'teamrole:x') is null) and public._notes(:bobby, 'teamrole:x') = 1);

-- Sohbet bildirimi hub düzeyine bağlı değildir (adreste channel=)
select public._check(8, 'sohbet bildirimleri hub düzeyinden etkilenmez',
  not public._team_notification_silenced(:bobby, '/teams/local?id=' || public._g('T') || '&tab=chat&channel=' || public._g('GEN'), 'tmsg:x'));

set role authenticated;
select public._as_user(:bobby);
select public.team_set_hub_level(public._g('T'), 'none');
select public._check(9, '"Sessiz": ekip sessizliği satırı (süresiz)', exists (select 1 from public.team_my_mutes() where project_id is null) and not exists (select 1 from public.team_my_mute_until()));
select public.team_set_hub_level(public._g('T'), 'all');
select public._check(10, '"Tümü": sessizliği kaldırır ve düzeyi sıfırlar', not exists (select 1 from public.team_my_mutes()) and (select hub_level is null from public.team_my_prefs_v2(public._g('T'))));
select public._check(11, 'geçersiz düzey reddedilir', public._try('select public.team_set_hub_level(''' || public._g('T') || ''', ''xx'')') like '%channel_invalid%');
reset role;
select public._notify(:bobby, 'pinc:third');
select public._check(12, 'Tümü seçilince bilgi bildirimi tekrar gelir', public._notes(:bobby, 'pinc:third') = 1);

-- ===== Proje düzeyi =====
select public._check(20, 'başlangıç: proje ana kanalı kanal varsayılanını izler', public._lvl(:bobby, public._g('MAIN')) = (select notify_default from public.team_channels where id = public._g('MAIN')));
set role authenticated;
select public._as_user(:bobby);
select public.team_set_chat_level(public._g('T'), 'mentions');
select public.team_set_project_level(public._g('T'), public._g('P'), 'all');
reset role;
select public._check(21, 'proje düzeyi ekip sohbet düzeyini ezer; ekip kanalları (proje dışı) ekip düzeyini izler',
  public._lvl(:bobby, public._g('MAIN')) = 'all' and public._lvl(:bobby, public._g('GEN')) = 'mentions');
delete from public.notifications where recipient_id = :bobby;
select public._msg(public._g('MAIN'), :alice, 'proje mesajı');
select public._check(22, 'proje düzeyi "all": proje kanalı mesajı bildirim üretir', public._notes(:bobby, 'tmsg:') = 1, public._notes(:bobby, 'tmsg:')::text);
select public._msg(public._g('GEN'), :alice, 'genel mesaj');
select public._check(23, 'proje dışı kanal (ekip düzeyi mentions) bildirim üretmez', public._notes(:bobby, 'tmsg:') = 1);

set role authenticated;
select public._as_user(:bobby);
select public.team_set_channel_notify(public._g('MAIN'), 'mentions');
select public._check(24, 'kanalın kendi seçimi proje düzeyini ezer', public._lvl(:bobby, public._g('MAIN')) = 'mentions');
select public.team_set_channel_notify(public._g('MAIN'), null);
select public._check(25, 'v2 liste: proje kanalında team_chat_level = proje düzeyi; ekip kanalında ekip düzeyi',
  (select team_chat_level = 'all' and my_notify_level is null and notify_level = 'all' from public.team_channels_overview_v2(public._g('T')) where project_main)
  and (select team_chat_level = 'mentions' from public.team_channels_overview_v2(public._g('T')) where name = 'genel'));
select public._check(26, 'team_my_project_levels yalnız seçilmiş düzeyleri döner',
  (select count(*) = 1 and bool_and(chat_level = 'all') from public.team_my_project_levels(public._g('T'))));
select public.team_set_project_level(public._g('T'), public._g('P'), 'none');
reset role;
select public._check(27, 'proje "none": proje sessizliği (kaynak project), proje düzeyi korunur', public._scope(public._g('MAIN'), :bobby) = 'project'
  and (select chat_level = 'all' from public.team_project_prefs where user_id = :bobby and project_id = public._g('P')));
set role authenticated;
select public._as_user(:bobby);
select public.team_set_project_level(public._g('T'), public._g('P'), null);
reset role;
select public._check(28, 'proje Varsayılan (null): sessizliği ve düzeyi kaldırır, ekip düzeyini izler',
  public._scope(public._g('MAIN'), :bobby) is null and public._lvl(:bobby, public._g('MAIN')) = 'mentions');
select public._check(29, 'projesi olmayan/erişemeyen kişi proje düzeyini değiştiremez',
  public._try('select set_config(''request.jwt.claim.sub'', ''' || '99999999-9999-4999-8999-999999999999' || ''', true), public.team_set_project_level(''' || public._g('T') || ''', ''' || public._g('P') || ''', ''all'')') like '%team_not_found%');

-- Yetki
select public._check(30, 'yeni RPC''ler ziyaretçiye kapalı, üyeye açık; sınıflandırıcı istemciye kapalı',
  not has_function_privilege('anon', 'public.team_set_hub_level(uuid,text)', 'execute')
  and not has_function_privilege('anon', 'public.team_set_project_level(uuid,uuid,text)', 'execute')
  and has_function_privilege('authenticated', 'public.team_my_prefs_v2(uuid)', 'execute')
  and has_function_privilege('authenticated', 'public.team_my_project_levels(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public._team_notify_is_info(text)', 'execute'));

select ' FAILED=' || count(*) as summary from public._results where not ok;
select n, case when ok then 'PASS' else 'FAIL' end as r, name, detail from public._results where not ok order by n;
