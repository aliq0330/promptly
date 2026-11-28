-- Bildirim standardı Faz 3 (docs/history/487-*): ekip merkezi "Yalnız önemli" + proje düzeyi sohbet düzeyi.
--   Ekip zinciri artık: kanalın kendi seçimi → PROJE sohbet düzeyim → "Tüm ekip sohbetleri" düzeyim → kanalın varsayılanı.
--   Ekip merkezi: Tümü · Yalnız önemli · Sessiz. "Sessiz" eskisi gibi `team_mutes` (süreli olabilir); "Yalnız önemli" `team_member_prefs.hub_level`.
-- YALNIZ EKLER (expand): yeni sütun/tablo/fonksiyon; var olan fonksiyonlardan yalnız AYNI İMZALI `create or replace`'ler var, `drop` yok.

-- ============================================================================
-- 1. Sütun / tablo
-- ============================================================================
alter table public.team_member_prefs add column if not exists hub_level text check (hub_level is null or hub_level in ('all', 'important'));

create table if not exists public.team_project_prefs (
  user_id uuid not null references public.profiles (id) on delete cascade,
  project_id uuid not null references public.team_projects (id) on delete cascade,
  chat_level text check (chat_level is null or chat_level in ('all', 'mentions')),
  updated_at timestamptz not null default now(),
  primary key (user_id, project_id)
);
alter table public.team_project_prefs enable row level security;
revoke all on public.team_project_prefs from public, anon, authenticated;

-- ============================================================================
-- 2. Önem sınıfı (ekip merkezi bildirimleri) — tek yer
-- ============================================================================
-- BİLGİ (yalnız "Tümü"nde gelir): kişiye YÖNELİK olmayan, yalnız olan biteni haber veren bildirimler — biri davetini kabul etti, davet bağlantınla biri katıldı,
-- panoda öğene yorum yapıldı (anma/yanıt DEĞİL), ekip alanı olayı. ÖNEMLİ (varsayılan; "Yalnız önemli"de de gelir): onay isteği/kararı, değişiklik önerisi,
-- davet, projeye ekleme, anma, yanıt, ekipten çıkarılma/silinme, mesaj şikâyeti. Bilinmeyen önek ÖNEMLİ sayılır (yeni tür sessizce yutulmaz).
-- Sahiplik/rol/erişim süresi (`teamowner|teamrole|teamguest`) hiçbir düzeyle susmaz (aşağıdaki `_team_notification_silenced`).
-- Sohbet bildirimleri (`tmsg:`, `tmention:`, adreste `channel=`) bu sınıfa girmez: onları sohbet düzeyleri belirler.
create or replace function public._team_notify_is_info(p_dedupe text)
returns boolean language sql immutable set search_path = public as $$
  select coalesce(p_dedupe, '') ~ '^(teaminvite-ok|teamlink-join|pinc|teamspace):'
$$;

-- Gövde 20261224100000'dakinin (20261120100000) aynısı + "Yalnız önemli": sohbet DIŞI, bilgi sınıfı bildirim hub düzeyi 'important' olana yazılmaz.
create or replace function public._team_notification_silenced(p_user uuid, p_href text, p_dedupe text)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare
  v_team uuid;
  v_project uuid;
  v_channel uuid;
begin
  if coalesce(p_href, '') !~ '^/teams/local\?' then return false; end if;
  if coalesce(p_dedupe, '') ~ '^(teamowner|teamrole|teamguest):' then return false; end if;
  begin v_team := substring(p_href from '[?&]id=([0-9a-fA-F-]{36})')::uuid; exception when others then v_team := null; end;
  if v_team is null then return false; end if;
  begin v_channel := substring(p_href from '[?&]channel=([0-9a-fA-F-]{36})')::uuid; exception when others then v_channel := null; end;
  if v_channel is not null then
    if exists (select 1 from public.team_channels tc where tc.id = v_channel and tc.team_id = v_team) then
      return public._team_channel_mute_scope(v_channel, p_user) is not null;
    end if;
  end if;
  if public._team_notify_is_info(p_dedupe)
     and exists (select 1 from public.team_member_prefs p where p.user_id = p_user and p.team_id = v_team and p.hub_level = 'important') then
    return true;
  end if;
  begin v_project := substring(p_href from '[?&]project=([0-9a-fA-F-]{36})')::uuid; exception when others then v_project := null; end;
  return public._team_mute_scope(p_user, v_team, v_project) is not null;
end $$;

-- ============================================================================
-- 3. Yazma / okuma RPC'leri
-- ============================================================================
-- Ekip merkezi düzeyi: 'all' | 'important' | 'none'. 'none' = ekibi süresiz sessize al (süreli için `team_mute`); 'all'/'important' sessizliği de kaldırır.
create or replace function public.team_set_hub_level(p_team uuid, p_level text)
returns void language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if p_level is null or p_level not in ('all', 'important', 'none') then raise exception 'channel_invalid'; end if;
  if public._team_role(p_team, v_uid) is null then raise exception 'team_not_found'; end if;
  if p_level = 'none' then
    perform public.team_mute(p_team, null, true, null);
    return;
  end if;
  perform public.team_mute(p_team, null, false, null);
  insert into public.team_member_prefs (user_id, team_id, hub_level) values (v_uid, p_team, case when p_level = 'important' then 'important' end)
  on conflict (user_id, team_id) do update set hub_level = excluded.hub_level, updated_at = now();
end $$;

-- Tercihlerim (v2): "Tüm ekip sohbetleri" düzeyi + ekip merkezi düzeyi (boş = Tümü).
create or replace function public.team_my_prefs_v2(p_team uuid)
returns table (chat_level text, hub_level text)
language sql stable security definer set search_path = public as $$
  select p.chat_level, p.hub_level from public.team_member_prefs p
   where p.user_id = auth.uid() and p.team_id = p_team and public._team_role(p_team, auth.uid()) is not null
$$;

-- Proje düzeyi: 'all' | 'mentions' (projedeki kanalların varsayılanı) | 'none' (projeyi süresiz sessize al) | null (Varsayılan: ekip sohbet düzeyini izle; sessizliği de kaldırır).
create or replace function public.team_set_project_level(p_team uuid, p_project uuid, p_level text)
returns void language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if p_level is not null and p_level not in ('all', 'mentions', 'none') then raise exception 'channel_invalid'; end if;
  if public._team_role(p_team, v_uid) is null then raise exception 'team_not_found'; end if;
  if not exists (select 1 from public.team_projects pr where pr.id = p_project and pr.team_id = p_team) or public._team_project_role(p_project, v_uid) is null then
    raise exception 'project_not_found';
  end if;
  if p_level = 'none' then
    perform public.team_mute(p_team, p_project, true, null);
    return;
  end if;
  perform public.team_mute(p_team, p_project, false, null);
  insert into public.team_project_prefs (user_id, project_id, chat_level) values (v_uid, p_project, p_level)
  on conflict (user_id, project_id) do update set chat_level = excluded.chat_level, updated_at = now();
end $$;

-- Proje sohbet düzeylerim (yalnız seçilmiş olanlar).
create or replace function public.team_my_project_levels(p_team uuid)
returns table (project_id uuid, chat_level text)
language sql stable security definer set search_path = public as $$
  select pp.project_id, pp.chat_level
    from public.team_project_prefs pp join public.team_projects pr on pr.id = pp.project_id
   where pp.user_id = auth.uid() and pr.team_id = p_team and pp.chat_level is not null and public._team_role(p_team, auth.uid()) is not null
$$;

-- ============================================================================
-- 4. Düzey zinciri: kanal → PROJE → ekip sohbet düzeyi → kanal varsayılanı (aynı imzalar)
-- ============================================================================
create or replace function public._team_chan_notify_level(p_user uuid, p_channel uuid)
returns text language sql stable security definer set search_path = public as $$
  select coalesce(m.team_notify_level, pp.chat_level, tmp.chat_level, tc.notify_default)
    from public.team_channels tc
    join public.conversation_members m on m.conversation_id = tc.id and m.user_id = p_user
    left join public.team_project_prefs pp on pp.user_id = p_user and pp.project_id = tc.project_id
    left join public.team_member_prefs tmp on tmp.user_id = p_user and tmp.team_id = tc.team_id
   where tc.id = p_channel
$$;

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
    left join public.team_project_prefs pp on pp.user_id = m.user_id and pp.project_id = tc.project_id
    left join public.team_member_prefs tmp on tmp.user_id = m.user_id and tmp.team_id = tc.team_id
   where m.conversation_id = tc.id and m.user_id <> new.sender_id
     and coalesce(m.team_notify_level, pp.chat_level, tmp.chat_level, tc.notify_default) = 'all'
     and (m.muted_at is null or (m.team_muted_until is not null and m.team_muted_until <= now()))
     and public._team_role(tc.team_id, m.user_id) is not null
     and public._team_mute_scope(m.user_id, tc.team_id, tc.project_id) is null
     and not exists (select 1 from public.notifications n where n.dedupe_key = 'tmention:' || new.id || ':' || m.user_id)
   limit 500
  on conflict (dedupe_key) where dedupe_key is not null do nothing;
  return null;
end $$;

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
    select distinct m.user_id, coalesce(m.team_notify_level, pp.chat_level, tmp.chat_level, tc.notify_default) as lvl
      from (select lower(x[1]) as uname from regexp_matches(new.body, '(?:^|[^a-zA-Z0-9_])@([a-zA-Z0-9_]{3,30})', 'g') as x limit 20) mt
      join public.profiles p on lower(p.username) = mt.uname
      join public.conversation_members m on m.conversation_id = new.conversation_id and m.user_id = p.id
      left join public.team_project_prefs pp on pp.user_id = m.user_id and pp.project_id = tc.project_id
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

-- Kanal listesi v2 (aynı imza): `team_chat_level` artık "ÜST KADEME düzeyim" = proje düzeyi, yoksa ekip sohbet düzeyi (kanal "Varsayılan"ın izlediği).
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
         coalesce(m.team_notify_level, pp.chat_level, tmp.chat_level, tc.notify_default),
         c.last_message_at,
         (select count(*)::integer from public.conversation_members x where x.conversation_id = tc.id),
         public.can_send_message(tc.id),
         tc.project_id, pr.title, tc.file_id, f.title, tc.project_main,
         m.team_notify_level,
         case when m.team_muted_until > now() then m.team_muted_until end,
         coalesce(pp.chat_level, tmp.chat_level)
    from public.team_channels tc
    join public.conversation_members m on m.conversation_id = tc.id and m.user_id = auth.uid()
    join public.conversations c on c.id = tc.id
    left join public.team_project_prefs pp on pp.user_id = auth.uid() and pp.project_id = tc.project_id
    left join public.team_member_prefs tmp on tmp.user_id = auth.uid() and tmp.team_id = tc.team_id
    left join public.team_projects pr on pr.id = tc.project_id
    left join public.team_files f on f.id = tc.file_id
   where tc.team_id = p_team and public._team_role(tc.team_id, auth.uid()) is not null
   order by tc.archived_at is not null, tc.project_id is not null, tc.is_default desc, pr.created_at, tc.project_main desc, tc.position, tc.name
$$;

-- ============================================================================
-- 5. Yetkiler
-- ============================================================================
do $$
declare f text;
begin
  foreach f in array array['team_set_hub_level(uuid, text)', 'team_my_prefs_v2(uuid)', 'team_set_project_level(uuid, uuid, text)', 'team_my_project_levels(uuid)'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  revoke execute on function public._team_notify_is_info(text) from public, anon, authenticated;
end $$;
