-- Bildirim standardı Faz 2 (docs/history/486-*): Topluluk ve Ekip'te aynı kademe/düzey/süre.
--   Kademeler:  merkez → tüm sohbetler → oda / kanal.   Düzeyler: Tüm mesajlar · Bahsetmeler · Sessiz (+ "Varsayılan" = üst kademeyi izle).
--   Düzey BİLDİRİMİ belirler; okunmamış sayısı yalnız "Sessiz"de 0 olur (bugünkü ekip davranışı topluluğa da uygulanır).
--   Süreli sessizlik her kademede: süre dolunca kendiliğinden biter (zamanlayıcı yok; her okuma `until > now()` ile bakar).
-- YALNIZ EKLER (expand): yeni sütun/tablo/fonksiyon; var olan fonksiyonlardan yalnız aynı imzalı `create or replace`'ler (gövde başka yerde belirtildi) var, `drop` yok.
-- Eski istemciler kırılmaz: eski `community_rooms_overview`/`team_channels_overview` AYNEN durur, yenileri `_v2`'dir.

-- ============================================================================
-- 1. Sütunlar / tablolar
-- ============================================================================
-- Topluluk odası: kendi düzeyim (boş = Varsayılan: topluluk sohbet düzeyini izle) + süreli sessizlik. `muted_at` = "Sessiz" (eski anahtar; düzey 'none' ile eşitlenir).
alter table public.community_room_state
  add column if not exists notify_level text check (notify_level is null or notify_level in ('all', 'mentions', 'none')),
  add column if not exists muted_until timestamptz;
create index if not exists community_room_state_notify_all_idx on public.community_room_state (room_id) where notify_level = 'all';

-- Topluluk: "Tüm topluluk sohbetleri" düzeyi (all | mentions; "Sessiz" eskisi gibi `muted_at`). Ekip kanalı: süreli sessizlik.
alter table public.conversation_members
  add column if not exists chat_notify_level text check (chat_notify_level is null or chat_notify_level in ('all', 'mentions')),
  add column if not exists team_muted_until timestamptz;
create index if not exists conversation_members_chat_all_idx on public.conversation_members (conversation_id) where chat_notify_level = 'all';

-- Ekip/proje sessizliğine süre.
alter table public.team_mutes add column if not exists until_at timestamptz;

-- Ekip: "Tüm ekip sohbetleri" düzeyim (kanalın kendi seçimi yoksa onu, o da yoksa kanalın varsayılanını izler).
create table if not exists public.team_member_prefs (
  user_id uuid not null references public.profiles (id) on delete cascade,
  team_id uuid not null references public.teams (id) on delete cascade,
  chat_level text check (chat_level is null or chat_level in ('all', 'mentions', 'none')),
  updated_at timestamptz not null default now(),
  primary key (user_id, team_id)
);
alter table public.team_member_prefs enable row level security;
revoke all on public.team_member_prefs from public, anon, authenticated;

-- ============================================================================
-- 2. Saf çözümleyiciler
-- ============================================================================
-- Topluluk sohbetinde (oda) kişinin ETKİN düzeyi: 'all' | 'mentions' | 'none'. p_room boşsa varsayılan oda (Genel).
-- Sıra: üye değil → none; topluluk süreli sessizliği (hub) → none; odanın süreli sessizliği → none; odanın kendi düzeyi (ya da eski `muted_at`);
-- topluluk sohbet düzeyi (eski sohbet `muted_at` = none, yoksa `chat_notify_level`); varsayılan 'mentions' (bugünkü davranış: yalnız anma bildirimi).
create or replace function public._community_effective_level(p_user uuid, p_community uuid, p_room uuid)
returns text language sql stable security definer set search_path = public as $$
  with m as (
    select muted_at, chat_notify_level, notify_muted_until from public.conversation_members where conversation_id = p_community and user_id = p_user
  ), r as (
    select coalesce(p_room, (select d.id from public.community_rooms d where d.community_id = p_community and d.is_default)) as id
  ), s as (
    select st.notify_level, st.muted_at, st.muted_until from public.community_room_state st join r on r.id = st.room_id where st.user_id = p_user
  )
  select case
    when not exists (select 1 from m) then 'none'
    when (select notify_muted_until from m) > now() then 'none'
    when (select muted_until from s) > now() then 'none'
    else coalesce(
      (select notify_level from s),
      case when (select muted_at from s) is not null then 'none' end,
      case when (select muted_at from m) is not null then 'none' end,
      (select chat_notify_level from m),
      'mentions')
  end
$$;

-- Ekip kanalında düzey (SESSİZLİK hariç; o `_team_channel_mute_scope`'ta): kendi seçimim → "Tüm ekip sohbetleri" düzeyim → kanalın varsayılanı.
create or replace function public._team_chan_notify_level(p_user uuid, p_channel uuid)
returns text language sql stable security definer set search_path = public as $$
  select coalesce(m.team_notify_level, tmp.chat_level, tc.notify_default)
    from public.team_channels tc
    join public.conversation_members m on m.conversation_id = tc.id and m.user_id = p_user
    left join public.team_member_prefs tmp on tmp.user_id = p_user and tmp.team_id = tc.team_id
   where tc.id = p_channel
$$;

-- Ekip/proje sessizliği süreyi gözetir (süre dolunca sessizlik biter).
create or replace function public._team_mute_scope(p_user uuid, p_team uuid, p_project uuid)
returns text language sql stable security definer set search_path = public as $$
  select case
    when exists (select 1 from public.team_mutes m where m.user_id = p_user and m.team_id = p_team and m.project_id is null and (m.until_at is null or m.until_at > now())) then 'team'
    when p_project is not null and exists (select 1 from public.team_mutes m where m.user_id = p_user and m.team_id = p_team and m.project_id = p_project and (m.until_at is null or m.until_at > now())) then 'project'
  end
$$;

-- Kanal sessizliği de süreyi gözetir: `muted_at` dolu VE (süre yok ya da dolmamış).
create or replace function public._team_channel_mute_scope(p_channel uuid, p_user uuid)
returns text language sql stable security definer set search_path = public as $$
  select coalesce(public._team_mute_scope(p_user, tc.team_id, tc.project_id),
                  case when exists (select 1 from public.conversation_members m where m.conversation_id = tc.id and m.user_id = p_user
                                       and m.muted_at is not null and (m.team_muted_until is null or m.team_muted_until > now())) then 'channel' end)
    from public.team_channels tc where tc.id = p_channel
$$;

-- team_my_mutes: dolmuş süreli sessizlikleri saymaz (imza aynı).
create or replace function public.team_my_mutes()
returns table (team_id uuid, project_id uuid)
language sql stable security definer set search_path = public as $$
  select m.team_id, m.project_id from public.team_mutes m where m.user_id = auth.uid() and (m.until_at is null or m.until_at > now())
$$;

-- Süreli olanların bitişi (arayüz "14:30'a kadar" yazsın diye). Yeni fonksiyon.
create or replace function public.team_my_mute_until()
returns table (team_id uuid, project_id uuid, until_at timestamptz)
language sql stable security definer set search_path = public as $$
  select m.team_id, m.project_id, m.until_at from public.team_mutes m where m.user_id = auth.uid() and m.until_at is not null and m.until_at > now()
$$;

-- ============================================================================
-- 3. Ekip: yazma RPC'leri
-- ============================================================================
-- Ekip/proje sessizliği süreyle: p_until boşsa süresiz. `p_muted=false` sessizliği kaldırır. (Eski `team_set_mute` aynen durur.)
create or replace function public.team_mute(p_team uuid, p_project uuid, p_muted boolean, p_until timestamptz default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if public._team_role(p_team, v_uid) is null then raise exception 'team_not_found'; end if;
  if p_project is not null then
    if not exists (select 1 from public.team_projects pr where pr.id = p_project and pr.team_id = p_team) or public._team_project_role(p_project, v_uid) is null then
      raise exception 'project_not_found';
    end if;
  end if;
  if p_until is not null and (p_until <= now() or p_until > now() + interval '400 days') then raise exception 'mute_invalid'; end if;
  if coalesce(p_muted, true) then
    update public.team_mutes set until_at = p_until where user_id = v_uid and team_id = p_team and project_id is not distinct from p_project;
    if not found then
      insert into public.team_mutes (user_id, team_id, project_id, until_at) values (v_uid, p_team, p_project, p_until) on conflict do nothing;
    end if;
  else
    delete from public.team_mutes where user_id = v_uid and team_id = p_team and project_id is not distinct from p_project;
  end if;
end $$;

-- Eski `team_set_mute(…, true)` süresiz sessiz kurar: varsa eski süreyi de siler (süreli sessiz, süresize dönsün).
create or replace function public.team_set_mute(p_team uuid, p_project uuid default null, p_muted boolean default true)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.team_mute(p_team, p_project, p_muted, null);
end $$;

-- Kanalı süreyle sessize al (düzeyine dokunmaz). p_until boşsa süreli sessizliği kaldırır VE kanalı açar.
create or replace function public.team_mute_channel(p_channel uuid, p_until timestamptz)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  if p_until is not null and (p_until <= now() or p_until > now() + interval '400 days') then raise exception 'mute_invalid'; end if;
  if not exists (select 1 from public.team_channels tc where tc.id = p_channel) then raise exception 'channel_not_found'; end if;
  update public.conversation_members
     set muted_at = case when p_until is null then null else now() end, team_muted_until = p_until
   where conversation_id = p_channel and user_id = auth.uid();
  if not found then raise exception 'channel_not_found'; end if;
end $$;

-- Kanal düzeyi seçimi süreli sessizliği iptal eder (aynı imza; gövde 20261110120000'dakiyle aynı + team_muted_until sıfırlanır).
create or replace function public.team_set_channel_notify(p_channel uuid, p_level text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  if p_level is not null and p_level not in ('all', 'mentions', 'none') then raise exception 'channel_invalid'; end if;
  if not exists (select 1 from public.team_channels tc where tc.id = p_channel) then raise exception 'channel_not_found'; end if;
  update public.conversation_members
     set team_notify_level = p_level, team_muted_until = null, muted_at = case when p_level = 'none' then coalesce(muted_at, now()) else null end
   where conversation_id = p_channel and user_id = auth.uid();
  if not found then raise exception 'channel_not_found'; end if;
end $$;

-- "Tüm ekip sohbetleri" düzeyim. p_level boşsa kanalın kendi varsayılanına döner.
create or replace function public.team_set_chat_level(p_team uuid, p_level text)
returns void language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if p_level is not null and p_level not in ('all', 'mentions', 'none') then raise exception 'channel_invalid'; end if;
  if public._team_role(p_team, v_uid) is null then raise exception 'team_not_found'; end if;
  insert into public.team_member_prefs (user_id, team_id, chat_level) values (v_uid, p_team, p_level)
  on conflict (user_id, team_id) do update set chat_level = excluded.chat_level, updated_at = now();
end $$;

create or replace function public.team_my_prefs(p_team uuid)
returns table (chat_level text)
language sql stable security definer set search_path = public as $$
  select p.chat_level from public.team_member_prefs p where p.user_id = auth.uid() and p.team_id = p_team and public._team_role(p_team, auth.uid()) is not null
$$;

-- ============================================================================
-- 4. Ekip: bildirim üretimi "tüm ekip sohbetleri" düzeyini ve süreyi gözetir
-- ============================================================================
-- Gövde 20261120100000'dakiyle aynıdır; yalnız düzey zinciri (kendi → ekip sohbet düzeyi → kanal varsayılanı) ve süreli sessizlik eklendi.
create or replace function public.team_channel_notify_all()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  tc public.team_channels;
  v_name text;
begin
  select * into tc from public.team_channels where id = new.conversation_id;
  if not found or tc.archived_at is not null then return null; end if;
  select coalesce(nullif(p.display_name, ''), p.username) into v_name from public.profiles p where p.id = new.sender_id;
  insert into public.notifications (recipient_id, actor_id, type, message, target_href, dedupe_key)
  select m.user_id, new.sender_id, 'system',
         coalesce(v_name, 'Biri') || ' #' || tc.name || ' kanalına yazdı: "' || public.truncate_preview(coalesce(nullif(btrim(new.body), ''), '…'), 80) || '"',
         '/teams/local?id=' || tc.team_id || '&tab=chat&channel=' || tc.id || '&hl=message:' || new.id,
         'tmsg:' || tc.id || ':' || m.user_id || ':' || coalesce(extract(epoch from m.last_read_at)::bigint, 0)
    from public.conversation_members m
    left join public.team_member_prefs tmp on tmp.user_id = m.user_id and tmp.team_id = tc.team_id
   where m.conversation_id = tc.id and m.user_id <> new.sender_id
     and coalesce(m.team_notify_level, tmp.chat_level, tc.notify_default) = 'all'
     and (m.muted_at is null or (m.team_muted_until is not null and m.team_muted_until <= now()))
     and public._team_role(tc.team_id, m.user_id) is not null
     and public._team_mute_scope(m.user_id, tc.team_id, tc.project_id) is null
     and not exists (select 1 from public.notifications n where n.dedupe_key = 'tmention:' || new.id || ':' || m.user_id)
   limit 500
  on conflict (dedupe_key) where dedupe_key is not null do nothing;
  return null;
end $$;

-- Gövde 20261110120000'dakiyle aynıdır; yalnız düzey zinciri "tüm ekip sohbetleri" düzeyini de içerir.
create or replace function public.team_channel_mentions()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  tc public.team_channels;
  r record;
  v_name text;
begin
  if new.body is null or position('@' in new.body) = 0 then return null; end if;
  select * into tc from public.team_channels where id = new.conversation_id;
  if not found then return null; end if;
  select coalesce(nullif(p.display_name, ''), p.username) into v_name from public.profiles p where p.id = new.sender_id;
  for r in
    select distinct m.user_id, coalesce(m.team_notify_level, tmp.chat_level, tc.notify_default) as lvl
      from (select lower(x[1]) as uname from regexp_matches(new.body, '(?:^|[^a-zA-Z0-9_])@([a-zA-Z0-9_]{3,30})', 'g') as x limit 20) mt
      join public.profiles p on lower(p.username) = mt.uname
      join public.conversation_members m on m.conversation_id = new.conversation_id and m.user_id = p.id
      left join public.team_member_prefs tmp on tmp.user_id = m.user_id and tmp.team_id = tc.team_id
     where p.id <> new.sender_id
     limit 20
  loop
    continue when r.lvl = 'none';
    insert into public.notifications (recipient_id, actor_id, type, message, target_href, dedupe_key)
    values (r.user_id, new.sender_id, 'system',
            coalesce(v_name, 'Biri') || ' seni #' || tc.name || ' kanalında andı: "' || public.truncate_preview(new.body, 80) || '"',
            '/teams/local?id=' || tc.team_id || '&tab=chat&channel=' || tc.id || '&hl=message:' || new.id,
            'tmention:' || new.id || ':' || r.user_id)
    on conflict (dedupe_key) where dedupe_key is not null do nothing;
  end loop;
  return null;
end $$;

-- Kanalların listesi (v2): eski sütunlar + kendi düzeyim (boş = Varsayılan), süreli sessizlik bitişi ve "tüm ekip sohbetleri" düzeyim.
-- `notify_level` = ETKİN düzey (kendi → ekip sohbet düzeyi → kanal varsayılanı); `notify_default` kanalın kendi varsayılanıdır.
create or replace function public.team_channels_overview_v2(p_team uuid)
returns table (id uuid, name text, description text, mode text, posting_policy text, notify_default text, is_default boolean, "position" integer, archived_at timestamptz,
               unread_count integer, muted boolean, mute_scope text, notify_level text, last_message_at timestamptz, member_count integer, can_post boolean,
               project_id uuid, project_title text, file_id uuid, file_title text, project_main boolean,
               my_notify_level text, muted_until timestamptz, team_chat_level text)
language sql stable security definer set search_path = public as $$
  select tc.id, tc.name, tc.description, tc.mode, tc.posting_policy, tc.notify_default, tc.is_default, tc.position, tc.archived_at,
         coalesce((select u.unread_count from public.group_unread_counts(array[tc.id]) u), 0),
         public._team_channel_mute_scope(tc.id, auth.uid()) is not null,
         public._team_channel_mute_scope(tc.id, auth.uid()),
         coalesce(m.team_notify_level, tmp.chat_level, tc.notify_default),
         c.last_message_at,
         (select count(*)::integer from public.conversation_members x where x.conversation_id = tc.id),
         public.can_send_message(tc.id),
         tc.project_id, pr.title, tc.file_id, f.title, tc.project_main,
         m.team_notify_level,
         case when m.team_muted_until > now() then m.team_muted_until end,
         tmp.chat_level
    from public.team_channels tc
    join public.conversation_members m on m.conversation_id = tc.id and m.user_id = auth.uid()
    join public.conversations c on c.id = tc.id
    left join public.team_member_prefs tmp on tmp.user_id = auth.uid() and tmp.team_id = tc.team_id
    left join public.team_projects pr on pr.id = tc.project_id
    left join public.team_files f on f.id = tc.file_id
   where tc.team_id = p_team and public._team_role(tc.team_id, auth.uid()) is not null
   order by tc.archived_at is not null, tc.project_id is not null, tc.is_default desc, pr.created_at, tc.project_main desc, tc.position, tc.name
$$;

-- ============================================================================
-- 5. Topluluk: yazma RPC'leri
-- ============================================================================
-- Oda düzeyim: 'all' | 'mentions' | 'none' | null (Varsayılan). 'none' eski `muted_at` ile eşitlenir; düzey seçmek süreli sessizliği iptal eder.
create or replace function public.set_room_notify(p_room_id uuid, p_level text)
returns void language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if p_level is not null and p_level not in ('all', 'mentions', 'none') then raise exception 'room_invalid'; end if;
  if not public.can_read_room(p_room_id) then raise exception 'room_not_found'; end if;
  insert into public.community_room_state (user_id, room_id, notify_level, muted_at, muted_until)
  values (v_uid, p_room_id, p_level, case when p_level = 'none' then now() end, null)
  on conflict (user_id, room_id) do update
    set notify_level = excluded.notify_level, muted_at = excluded.muted_at, muted_until = null;
end $$;

-- Odayı süreyle sessize al (düzeyine dokunmaz). p_until boşsa süreli sessizliği kaldırır.
create or replace function public.set_room_mute_until(p_room_id uuid, p_until timestamptz)
returns void language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if p_until is not null and (p_until <= now() or p_until > now() + interval '400 days') then raise exception 'mute_invalid'; end if;
  if not public.can_read_room(p_room_id) then raise exception 'room_not_found'; end if;
  insert into public.community_room_state (user_id, room_id, muted_until) values (v_uid, p_room_id, p_until)
  on conflict (user_id, room_id) do update set muted_until = excluded.muted_until;
end $$;

-- Eski anahtar (Sessiz/Açık): düzeyle eşitlenir. Gövde 20261109100000'dakinin üstüne `notify_level` eklendi.
create or replace function public.set_room_muted(p_room_id uuid, p_muted boolean)
returns void language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if not public.can_read_room(p_room_id) then raise exception 'room_not_found'; end if;
  insert into public.community_room_state (user_id, room_id, muted_at, notify_level, muted_until)
  values (v_uid, p_room_id, case when p_muted then now() end, case when p_muted then 'none' end, null)
  on conflict (user_id, room_id) do update
    set muted_at = case when p_muted then now() end, notify_level = case when p_muted then 'none' end, muted_until = null;
end $$;

-- "Tüm topluluk sohbetleri" düzeyim: all | mentions | none ('none' eski sohbet `muted_at`'ıdır).
create or replace function public.set_community_chat_level(p_community uuid, p_level text)
returns void language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if p_level not in ('all', 'mentions', 'none') then raise exception 'room_invalid'; end if;
  update public.conversation_members
     set muted_at = case when p_level = 'none' then coalesce(muted_at, now()) end,
         chat_notify_level = case when p_level = 'none' then chat_notify_level else p_level end
   where conversation_id = p_community and user_id = v_uid
     and exists (select 1 from public.chat_groups g where g.id = p_community);
  if not found then raise exception 'group_not_found'; end if;
end $$;

-- ============================================================================
-- 6. Topluluk: okunmamış sayısı + oda listesi (v2) + bildirim üretimi
-- ============================================================================
-- Topluluk dalı: ODA başına etkin düzey ("Sessiz" → 0; Genel de dahil: eskiden Genel sessize alma ile susmuyordu). Ekip dalı aynen.
-- Gövde 20261120100000'dakinin ikinci dalıyla aynıdır.
create or replace function public.group_unread_counts(p_ids uuid[])
returns table (conversation_id uuid, unread_count integer)
language sql stable security definer set search_path = public as $$
  select m.conversation_id,
         (select least(100, coalesce(sum(rc.n), 0))::integer from (
            select (select count(*)::integer from (
                      select 1 from public.messages x
                       where x.conversation_id = m.conversation_id
                         and (case when r.is_default then x.room_id is null else x.room_id = r.id end)
                         and x.created_at > coalesce(case when r.is_default then m.last_read_at else s.last_read_at end, '-infinity'::timestamptz)
                         and x.created_at > coalesce(m.cleared_at, '-infinity'::timestamptz)
                         and x.created_at >= m.joined_at
                         and x.sender_id is distinct from m.user_id
                         and x.deleted_at is null
                       limit 100) c) as n
              from public.community_rooms r
              left join public.community_room_state s on s.room_id = r.id and s.user_id = m.user_id
             where r.community_id = m.conversation_id and r.archived_at is null
               and (r.read_policy = 'all' or m.role in ('owner', 'admin', 'moderator'))
               and public._community_effective_level(m.user_id, m.conversation_id, r.id) <> 'none') rc) as unread_count
    from public.conversation_members m
    join public.conversations c on c.id = m.conversation_id
   where m.user_id = auth.uid() and c.kind = 'group' and m.conversation_id = any (coalesce(p_ids, '{}'::uuid[]))
  union all
  select m.conversation_id,
         case when public._team_channel_mute_scope(m.conversation_id, m.user_id) is not null then 0 else
           (select count(*)::integer
              from (select 1 from public.messages x
                     where x.conversation_id = m.conversation_id
                       and x.created_at > coalesce(m.cleared_at, '-infinity'::timestamptz)
                       and x.created_at >= m.joined_at
                       and x.created_at > coalesce(m.last_read_at, '-infinity'::timestamptz)
                       and x.sender_id is distinct from m.user_id
                       and x.deleted_at is null
                     limit 100) c) end
    from public.conversation_members m
    join public.conversations c on c.id = m.conversation_id
   where m.user_id = auth.uid() and c.kind = 'team_channel' and m.conversation_id = any (coalesce(p_ids, '{}'::uuid[]));
$$;

-- Oda listesi (v2): eski sütunlar + kendi düzeyim (boş = Varsayılan), süreli sessizlik bitişi, ETKİN düzey. `muted` = etkin düzey 'none'.
create or replace function public.community_rooms_overview_v2(p_community_id uuid)
returns table (
  id uuid, name text, description text, icon text, section text, "position" integer,
  posting_policy text, read_policy text, is_default boolean, archived_at timestamptz,
  muted boolean, unread_count integer, last_message_at timestamptz, can_post boolean,
  notify_level text, muted_until timestamptz, effective_level text
)
language sql stable security definer set search_path = public as $$
  with me as (
    select m.role, m.joined_at, m.last_read_at, m.cleared_at
      from public.conversation_members m
     where m.conversation_id = p_community_id and m.user_id = auth.uid()
  )
  select r.id, r.name, r.description, r.icon, r.section, r.position, r.posting_policy, r.read_policy, r.is_default, r.archived_at,
         lvl.v = 'none' as muted,
         case when r.archived_at is not null or lvl.v = 'none' then 0 else
           (select count(*)::integer from (
              select 1 from public.messages x
               where x.conversation_id = r.community_id
                 and (case when r.is_default then x.room_id is null else x.room_id = r.id end)
                 and x.created_at > coalesce(case when r.is_default then me.last_read_at else s.last_read_at end, '-infinity'::timestamptz)
                 and x.created_at > coalesce(me.cleared_at, '-infinity'::timestamptz)
                 and x.created_at >= me.joined_at
                 and x.sender_id is distinct from auth.uid()
                 and x.deleted_at is null
               limit 100) c)
         end as unread_count,
         (select max(x.created_at) from public.messages x
           where x.conversation_id = r.community_id
             and (case when r.is_default then x.room_id is null else x.room_id = r.id end)
             and x.deleted_at is null) as last_message_at,
         (r.archived_at is null and g.closed_at is null
            and (r.posting_policy = 'members' or me.role in ('owner', 'admin', 'moderator'))
            and (not r.is_default or g.posting_policy = 'members' or me.role in ('owner', 'admin', 'moderator'))) as can_post,
         coalesce(s.notify_level, case when s.muted_at is not null then 'none' end) as notify_level,
         case when s.muted_until > now() then s.muted_until end as muted_until,
         lvl.v as effective_level
    from public.community_rooms r
    join public.chat_groups g on g.id = r.community_id
    cross join me
    left join public.community_room_state s on s.room_id = r.id and s.user_id = auth.uid()
    cross join lateral (select public._community_effective_level(auth.uid(), r.community_id, r.id) as v) lvl
   where r.community_id = p_community_id
     and (r.read_policy = 'all' or me.role in ('owner', 'admin', 'moderator'))
   order by r.position, r.created_at;
$$;

-- @anma bildirimi: anılanın bu odadaki etkin düzeyi "Sessiz" ise üretilmez. Gövde 20260920060000'dakiyle aynıdır; yalnız bu koşul eklendi.
create or replace function public.notify_community_chat_mentions()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_names text[];
  v_name text;
  v_user uuid;
  v_group_name text;
begin
  if new.body is null or new.deleted_at is not null or new.announcement_id is not null then
    return new;
  end if;
  select g.name into v_group_name from public.chat_groups g where g.id = new.conversation_id;
  if not found then
    return new;
  end if;
  v_names := public.extract_mentioned_usernames(new.body, 5);
  if coalesce(array_length(v_names, 1), 0) = 0 then
    return new;
  end if;
  foreach v_name in array v_names loop
    select p.id into v_user
      from public.profiles p
      join public.conversation_members m on m.conversation_id = new.conversation_id and m.user_id = p.id
     where p.username = v_name and p.id <> new.sender_id;
    if v_user is not null and not public.is_blocked(new.sender_id, v_user)
       and public._community_effective_level(v_user, new.conversation_id, new.room_id) <> 'none' then
      perform public._community_notify(
        v_user, new.sender_id, new.conversation_id, 'important',
        'Seni "' || public.truncate_preview(v_group_name, 60) || '" topluluğunun sohbetinde andı.',
        '/messages/local?id=' || new.conversation_id || case when new.room_id is not null then '&room=' || new.room_id else '' end || '&hl=message:' || new.id,
        'cmention:' || new.id || ':' || v_user
      );
    end if;
    v_user := null;
  end loop;
  return new;
end $$;

-- "Tüm mesajlar" düzeyi (ekip kanalıyla AYNI kural): yeni mesaj, etkin düzeyi 'all' olan üyelere okunmamış dönem başına BİR bildirim yazar
-- (en çok 500 satır; yalnız "all"ı AÇIKÇA seçenler aday: `chat_notify_level='all'` ya da odada `notify_level='all'` — büyük toplulukta tüm üyeler taranmaz).
create or replace function public.community_chat_notify_all()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_group text;
  v_room_id uuid;
  v_room_name text;
  v_name text;
begin
  if new.deleted_at is not null or new.announcement_id is not null then return null; end if;
  select g.name into v_group from public.chat_groups g where g.id = new.conversation_id;
  if not found then return null; end if;
  select r.id, r.name into v_room_id, v_room_name from public.community_rooms r
   where r.community_id = new.conversation_id and (r.id = new.room_id or (new.room_id is null and r.is_default)) and r.archived_at is null;
  if v_room_id is null then return null; end if;
  select coalesce(nullif(p.display_name, ''), p.username) into v_name from public.profiles p where p.id = new.sender_id;
  insert into public.notifications (recipient_id, actor_id, type, message, target_href, dedupe_key)
  select m.user_id, new.sender_id, 'system',
         coalesce(v_name, 'Biri') || ' ' || public.truncate_preview(v_group, 40) || ' #' || v_room_name || ' odasına yazdı: "' || public.truncate_preview(coalesce(nullif(btrim(new.body), ''), '…'), 80) || '"',
         '/messages/local?id=' || new.conversation_id || case when new.room_id is not null then '&room=' || new.room_id else '' end || '&hl=message:' || new.id,
         'cmsg:' || v_room_id || ':' || m.user_id || ':' || coalesce(extract(epoch from case when new.room_id is null then m.last_read_at else s.last_read_at end)::bigint, 0)
    from (
      select cm.user_id from public.conversation_members cm where cm.conversation_id = new.conversation_id and cm.chat_notify_level = 'all'
      union
      select st.user_id from public.community_room_state st where st.room_id = v_room_id and st.notify_level = 'all'
    ) cand
    join public.conversation_members m on m.conversation_id = new.conversation_id and m.user_id = cand.user_id
    left join public.community_room_state s on s.room_id = v_room_id and s.user_id = m.user_id
   where m.user_id <> new.sender_id
     and m.notify_level <> 'none'
     and public._community_effective_level(m.user_id, new.conversation_id, v_room_id) = 'all'
     and not public.is_blocked(new.sender_id, m.user_id)
     and not exists (select 1 from public.notifications n where n.dedupe_key = 'cmention:' || new.id || ':' || m.user_id)
   limit 500
  on conflict (dedupe_key) where dedupe_key is not null do nothing;
  return null;
end $$;
drop trigger if exists community_chat_notify_all on public.messages;
create trigger community_chat_notify_all after insert on public.messages for each row execute function public.community_chat_notify_all();

-- ============================================================================
-- 7. Yetkiler
-- ============================================================================
do $$
declare f text;
begin
  foreach f in array array[
    'team_my_mute_until()', 'team_mute(uuid, uuid, boolean, timestamptz)', 'team_mute_channel(uuid, timestamptz)', 'team_set_chat_level(uuid, text)', 'team_my_prefs(uuid)',
    'team_channels_overview_v2(uuid)', 'set_room_notify(uuid, text)', 'set_room_mute_until(uuid, timestamptz)', 'set_community_chat_level(uuid, text)',
    'community_rooms_overview_v2(uuid)'
  ] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  foreach f in array array[
    '_community_effective_level(uuid, uuid, uuid)', '_team_chan_notify_level(uuid, uuid)', 'community_chat_notify_all()'
  ] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
  end loop;
end $$;
