-- Ekip kanalında kişisel "Arşivle" / "Listemden kaldır" (docs/history/489-*): kişisel işaretler zaten kendi üyelik satırımdadır (`conversation_members.archived_at/deleted_at`,
-- istemci yazar, mesaj okuma `cleared_at`'ı zaten süzer; yeni mesaj `deleted_at`'ı sunucuda temizler) ama ekip kanal listesi (`team_channels_overview_v2`)
-- bunları döndürmediği için eylem hiçbir listede görünmüyordu. Bu işlev v2 ile AYNIDIR + iki sütun (`my_archived_at`, `my_deleted_at`); v2 olduğu gibi kalır (expand → contract).

create or replace function public.team_channels_overview_v3(p_team uuid)
returns table (id uuid, name text, description text, mode text, posting_policy text, notify_default text, is_default boolean, "position" integer, archived_at timestamptz,
               unread_count integer, muted boolean, mute_scope text, notify_level text, last_message_at timestamptz, member_count integer, can_post boolean,
               project_id uuid, project_title text, file_id uuid, file_title text, project_main boolean,
               my_notify_level text, muted_until timestamptz, team_chat_level text,
               my_archived_at timestamptz, my_deleted_at timestamptz)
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
         coalesce(pp.chat_level, tmp.chat_level),
         m.archived_at, m.deleted_at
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

revoke execute on function public.team_channels_overview_v3(uuid) from public, anon;
grant execute on function public.team_channels_overview_v3(uuid) to authenticated;
