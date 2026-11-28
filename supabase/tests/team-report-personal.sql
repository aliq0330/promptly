-- Ekip şikâyeti + ekip kanalında kişisel arşiv/listemden kaldır (docs/history/489-*).
-- Çalıştırma: supabase/tests/run-local.sh supabase/tests/team-report-personal.sql  ("FAILED=0" beklenir).
-- Kullanıcılar: alice (ekip sahibi), bobby (üye), dave (ekip dışı), mod (moderatör).
\pset pager off
\set ON_ERROR_STOP off
\set alice '''11111111-1111-4111-8111-111111111111'''
\set bobby '''22222222-2222-4222-8222-222222222222'''
\set dave '''44444444-4444-4444-8444-444444444444'''
\set mod '''55555555-5555-4555-8555-555555555555'''

insert into auth.users (id, email, raw_user_meta_data) values
  (:alice, 'alice@test.dev', '{"username":"alice","display_name":"Alice"}'),
  (:bobby, 'bobby@test.dev', '{"username":"bobby","display_name":"Bobby"}'),
  (:dave, 'dave@test.dev', '{"username":"dave","display_name":"Dave"}'),
  (:mod, 'mod@test.dev', '{"username":"modu","display_name":"Mod"}');
update public.profiles set role = 'moderator' where id = :mod;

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

-- Kurulum: ekip + üye
set role authenticated;
select public._as_user(:alice);
select public.team_create('Şikâyet Ekibi', 'özel ekip', 'primary') as v \gset t_
reset role;
insert into public._ctx values ('T', :'t_v');
insert into public.team_members (team_id, user_id, role) values (public._g('T'), :bobby, 'member');
insert into public._ctx select 'GEN', id::text from public.team_channels where team_id = public._g('T') and project_id is null and name = 'genel';

-- ===== Ekip şikâyeti =====
select public._check(1, 'neden tablosu: team için sekiz neden, sonuncusu other', public._report_reasons_for('team') = array['spam','hate','harassment','violence','fraud','impersonation','sexual','other']);
set role authenticated;
select public._as_user(:bobby);
select public._try('select public.submit_report(''team'', ''' || public._g('T') || ''', ''spam'', null)') as r1 \gset
select public._check(2, 'üye ekibi şikâyet edebilir', :'r1' = 'ok', :'r1');
select public._try('select public.submit_report(''team'', ''' || public._g('T') || ''', ''spam'', null)') as r2 \gset
select public._check(3, 'aynı açık şikâyet ikinci kez yazılmaz (report_duplicate)', :'r2' like '%report_duplicate%', :'r2');
select public._try('select public.submit_report(''team'', ''' || public._g('T') || ''', ''copyright'', null)') as r3 \gset
select public._check(4, 'ekip için geçersiz neden reddedilir', :'r3' like '%invalid_report_reason%', :'r3');
select public._try('select public.submit_report(''team'', ''' || public._g('T') || ''', ''other'', null)') as r4 \gset
select public._check(5, '"Diğer" ayrıntı ister', :'r4' like '%details_required%', :'r4');
select public._as_user(:dave);
select public._try('select public.submit_report(''team'', ''' || public._g('T') || ''', ''spam'', null)') as r5 \gset
select public._check(6, 'ekip dışı kişi için ekibin varlığı sızmaz (report_target_not_found)', :'r5' like '%report_target_not_found%', :'r5');
select public._as_user(:alice);
select public._try('select public.submit_report(''team'', ''' || public._g('T') || ''', ''spam'', null)') as r6 \gset
select public._check(7, 'sahip kendi ekibini şikâyet edemez', :'r6' like '%report_target_not_found%', :'r6');
reset role;
select public._check(8, 'şikâyet reports tablosuna team türüyle yazıldı',
  (select count(*) = 1 from public.reports where target_type = 'team' and target_id = public._g('T') and reporter_id = :bobby));

-- Moderatör kuyruğu: yalnız ad; bağlantı ve yazar boş
set role authenticated;
select public._as_user(:mod);
select public._check(9, 'kuyruk: ekip satırı yalnız ad taşır (bağlantı ve yazar boş)',
  (select count(*) = 1 and bool_and(target_title = 'Şikâyet Ekibi' and target_href is null and target_author_id is null and target_exists) from public.moderation_report_queue('all', 'all') q where q.target_type = 'team'));
select public._try('select public.moderate_report((select id from public.reports where target_type = ''team'' limit 1), ''removed'', null)') as r7 \gset
select public._check(10, 'ekip için "kaldır" eylemi yok', :'r7' like '%kaldırılamaz%', :'r7');
select public._try('select public.moderate_report((select id from public.reports where target_type = ''team'' limit 1), ''reviewed'', ''incelendi'')') as r8 \gset
select public._check(11, 'moderatör şikâyeti incelendi işaretler', :'r8' = 'ok', :'r8');
reset role;

-- ===== Kişisel arşiv / listemden kaldır =====
set role authenticated;
select public._as_user(:bobby);
select public._check(12, 'v3: kişisel işaretler başta boş', (select my_archived_at is null and my_deleted_at is null from public.team_channels_overview_v3(public._g('T')) where id = public._g('GEN')));
update public.conversation_members set archived_at = now() where conversation_id = public._g('GEN') and user_id = :bobby;
select public._check(13, 'v3: arşivlediğim kanal my_archived_at döner', (select my_archived_at is not null and my_deleted_at is null from public.team_channels_overview_v3(public._g('T')) where id = public._g('GEN')));
update public.conversation_members set archived_at = null, deleted_at = now() where conversation_id = public._g('GEN') and user_id = :bobby;
select public._check(14, 'v3: listemden kaldırdığım kanal my_deleted_at döner', (select my_deleted_at is not null from public.team_channels_overview_v3(public._g('T')) where id = public._g('GEN')));
select public._as_user(:alice);
select public._check(15, 'işaretler KİŞİSELDİR: başka üyenin satırı etkilenmez', (select my_archived_at is null and my_deleted_at is null from public.team_channels_overview_v3(public._g('T')) where id = public._g('GEN')));
reset role;
select public._check(16, 'v2 olduğu gibi durur (eski istemci kırılmaz)', has_function_privilege('authenticated', 'public.team_channels_overview_v2(uuid)', 'execute'));
select public._check(17, 'v3 ziyaretçiye kapalı, üyeye açık', not has_function_privilege('anon', 'public.team_channels_overview_v3(uuid)', 'execute') and has_function_privilege('authenticated', 'public.team_channels_overview_v3(uuid)', 'execute'));

select ' FAILED=' || count(*) as summary from public._results where not ok;
select n, case when ok then 'PASS' else 'FAIL' end as r, name, detail from public._results where not ok order by n;
