-- Ekip "Üyeler" ekranının "Çevrimiçi" süzgeci (docs/history/517-*): topluluktaki `community_online_members` ile AYNI kural, ekip üyeliği için.
-- Yalnız EKLER (expand): yeni fonksiyon; var olan hiçbir şeye dokunmaz.
--  * Çağıran ekibin konuk olmayan üyesi olmalı (`team_list_members` ile aynı kapı); değilse `team_not_found` (ekibin varlığı sızmaz).
--  * Kişi başına görünürlük TEK yerde `_presence_can_view` (kitle, görünmez, karşılıklılık, engel); son 5 dakikada nabız atmış kişiler.
--  * Satır biçimi `team_list_members` ile aynıdır → istemci aynı eşlemeyi kullanır; sıra rütbeye göre, sonra en yeni etkinlik.
create or replace function public.team_online_members(p_team uuid, p_limit integer default 100)
returns table (user_id uuid, username text, display_name text, avatar_url text, role text, joined_at timestamptz, guest_org text, guest_until timestamptz,
               group_ids uuid[], group_names text[])
language plpgsql stable security definer set search_path = public as $$
declare v_role text := public._team_role(p_team, auth.uid());
begin
  if auth.uid() is null or v_role is null or v_role = 'guest' then raise exception 'team_not_found'; end if;
  return query
  select m.user_id, p.username, p.display_name, p.avatar_url, m.role, m.joined_at, m.guest_org, m.guest_until,
         coalesce((select array_agg(g.id order by g.name) from public.team_group_members gm join public.team_groups g on g.id = gm.group_id where g.team_id = p_team and gm.user_id = m.user_id), '{}'),
         coalesce((select array_agg(g.name order by g.name) from public.team_group_members gm join public.team_groups g on g.id = gm.group_id where g.team_id = p_team and gm.user_id = m.user_id), '{}')
    from public.team_members m
    join public.presence_state s on s.user_id = m.user_id
    join public.profiles p on p.id = m.user_id
   where m.team_id = p_team
     and s.mode = 'auto' and s.audience <> 'nobody'
     and s.last_active_at > now() - public._presence_active_window()
     and public._presence_can_view(auth.uid(), s.user_id)
   order by public._team_rank(m.role) desc, s.last_active_at desc, p.id
   limit greatest(1, least(coalesce(p_limit, 100), 200));
end $$;

revoke execute on function public.team_online_members(uuid, integer) from public, anon;
grant execute on function public.team_online_members(uuid, integer) to authenticated;
