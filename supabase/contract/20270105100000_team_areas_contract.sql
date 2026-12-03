-- 518 Faz 3 CONTRACT — CI TARAFINDAN UYGULANMAZ. Yeni istemci (spaces_with_team / team_areas okuyan) yayınlandıktan SONRA elle uygulanır.
-- (1) Yazıcılar/tetikleyiciler `team_areas`a geçer, (2) ölü sütunlara bakan kod temizlenir, (3) `spaces.team_*` + ölü sütunlar düşer.
-- Geri alınamaz değildir ama pahalıdır: önce `supabase/migrations/20270105100000_team_areas.sql` canlıda olmalı ve `team_areas` doluyken
-- `select count(*) from spaces where team_id is not null or team_project_id is not null` = `select count(*) from team_areas` olmalı.
set local promptly.team_item_sync = '1';

-- (yeniden) _team_backfill_file_items()
CREATE OR REPLACE FUNCTION public._team_backfill_file_items()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  r record;
  v_main uuid;
  v_canon uuid;
  v_n integer := 0;
begin
  perform set_config('promptly.team_item_sync', '1', true);
  perform set_config('promptly.team_review', '1', true);
  perform set_config('promptly.team_sync', '1', true);
  perform set_config('promptly.team_backfill', '1', true);
  for r in
    select i.*, s.team_file_id as fid
      from public.space_items i join public.spaces_with_team s on s.id = i.space_id
     where s.team_project_id is not null and s.team_file_id is not null and not s.team_area_main
       and i.file_item_id is null and public._team_file_kind(i.kind, i.attached_item_id)
     order by i.created_at, i.id
  loop
    v_main := public._team_file_main_area(r.fid);
    if v_main is null then continue; end if;
    if r.kind = 'palette' then
      update public.space_palettes set space_id = v_main where id = r.palette_id and space_id is distinct from v_main;
    end if;
    select x.id into v_canon from public.space_items x
     where x.space_id = v_main and x.file_item_id is null and x.kind = r.kind
       and x.rev_state = r.rev_state and x.title = r.title and x.body = r.body and x.note = r.note
       and ((r.kind = 'prompt' and not r.is_draft and r.prompt_id is not null and not x.is_draft and x.prompt_id = r.prompt_id)
            or (r.kind = 'content' and x.content_type = r.content_type and x.content_id = r.content_id)
            or (r.kind = 'image' and x.media_url = r.media_url)
            or (r.kind = 'palette' and x.palette_id = r.palette_id)
            or (r.source_workflow_id is not null and x.source_workflow_id = r.source_workflow_id
                and x.source_role is not distinct from r.source_role and x.source_step_id is not distinct from r.source_step_id
                and x.source_step_no is not distinct from r.source_step_no))
     order by x.created_at limit 1;
    if v_canon is null then
      insert into public.team_items (space_id, kind, x, y, w, h, z, prompt_id, media_url, media_width, media_height, is_draft, source_prompt_id,
                                      content_type, content_id, palette_id, title, body, note, color, is_private, created_by,
                                      source_workflow_id, source_step_id, source_role, source_step_no)
      values (v_main, r.kind, r.x, r.y, r.w, r.h, r.z, r.prompt_id, r.media_url, r.media_width, r.media_height, r.is_draft, r.source_prompt_id,
              r.content_type, r.content_id, r.palette_id, r.title, r.body, r.note, r.color, r.is_private, r.created_by,
              r.source_workflow_id, r.source_step_id, r.source_role, r.source_step_no)
      returning id into v_canon;
      update public.space_items set rev_state = r.rev_state, rev_submitted_at = r.rev_submitted_at, rev_submitted_by = r.rev_submitted_by,
                                    rev_decided_at = r.rev_decided_at, rev_decided_by = r.rev_decided_by, rev_note = r.rev_note, rev_unit = r.rev_unit
       where id = v_canon;
    end if;
    -- 518 contract: yansıma içerik/onay taşımaz — bağlarken sütunları boşalt (içerik asıl öğededir).
    update public.space_items set file_item_id = v_canon, title = '', body = '', note = '', is_private = false, rev_state = 'approved', rev_unit = null,
           rev_note = null, rev_submitted_at = null, rev_submitted_by = null, rev_decided_at = null, rev_decided_by = null where id = r.id;
    v_n := v_n + 1;
  end loop;
  perform set_config('promptly.team_item_sync', '', true);
  perform set_config('promptly.team_review', '', true);
  perform set_config('promptly.team_sync', '', true);
  perform set_config('promptly.team_backfill', '', true);
  return v_n;
end $function$;

-- (yeniden) space_items_area_review_insert()
CREATE OR REPLACE FUNCTION public.space_items_area_review_insert()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_project uuid; v_uid uuid := auth.uid();
begin
  select s.team_project_id into v_project from public.spaces_with_team s where s.id = new.space_id;
  new.rev_submitted_at := null; new.rev_submitted_by := null; new.rev_decided_at := null; new.rev_decided_by := null; new.rev_note := null;
  if v_project is null then
    new.rev_state := 'approved'; new.rev_unit := null;
    return new;
  end if;
  -- Yansıma: durumu asıl öğeden kopyalar (yansımanın kendi başına bir onay yaşamı yoktur).
  -- 518 contract: yansımanın kendi onay durumu YOKTUR (asıl öğeden çözülür); sütunlar nötr değerde kalır.
  if new.file_item_id is not null then
    new.rev_state := 'approved'; new.rev_unit := null;
    return new;
  end if;
  new.rev_unit := new.source_workflow_id;
  if new.kind in ('frame', 'text', 'shape') then new.rev_state := 'approved'; return new; end if;
  if v_uid is null then new.rev_state := 'approved'; return new; end if;
  new.rev_state := case when public._team_area_review_on(new.space_id) and public._team_project_role(v_project, v_uid) is distinct from 'lead' then 'draft' else 'approved' end;
  return new;
end $function$;

-- (yeniden) space_items_file_link()
CREATE OR REPLACE FUNCTION public.space_items_file_link()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  s public.spaces_with_team;
  v_main uuid;
  v_scope uuid;
  v_canon uuid;
  c public.space_items;
  v_uid uuid := auth.uid();
begin
  select * into s from public.spaces_with_team where id = new.space_id;

  -- (a) ekibe özgü içerik başvurusu
  v_scope := coalesce(
    (select p.team_file_id from public.prompts p where p.id = new.prompt_id),
    (select p.team_file_id from public.prompts p where p.id = new.source_prompt_id),
    case new.content_type
      when 'request' then (select r.team_file_id from public.prompt_requests r where r.id = new.content_id)
      when 'workflow' then (select w.team_file_id from public.workflows w where w.id = new.content_id)
      when 'preset' then (select x.team_file_id from public.presets x where x.id = new.content_id)
    end);
  if v_scope is not null and s.team_project_id is distinct from public.team_file_project(v_scope) then
    raise exception 'space_source_unavailable';
  end if;

  if s.team_project_id is null or s.team_file_id is null or s.team_area_main or not public._team_file_kind(new.kind, new.attached_item_id) then
    return new;
  end if;
  v_main := public._team_file_main_area(s.team_file_id);
  if v_main is null then return new; end if;

  -- (b) asıl öğeyi bul / aç
  if new.file_item_id is null then
    select i.id into v_canon from public.space_items i
     where i.space_id = v_main and i.file_item_id is null and i.kind = new.kind
       and (i.rev_state = 'approved' or public._team_item_visible(i.space_id, i.rev_state, i.created_by))
       and ((new.kind = 'prompt' and not new.is_draft and new.prompt_id is not null and not i.is_draft and i.prompt_id = new.prompt_id)
            or (new.kind = 'content' and i.content_type = new.content_type and i.content_id = new.content_id)
            or (new.kind = 'image' and i.media_url = new.media_url)
            or (new.kind = 'palette' and i.palette_id = new.palette_id)
            or (new.source_workflow_id is not null and i.source_workflow_id = new.source_workflow_id
                and i.source_role is not distinct from new.source_role and i.source_step_id is not distinct from new.source_step_id
                and i.source_step_no is not distinct from new.source_step_no))
     order by i.created_at limit 1;
    if v_canon is null then
      new.created_by := coalesce(new.created_by, v_uid);
      insert into public.team_items (space_id, kind, x, y, w, h, z, prompt_id, media_url, media_width, media_height, is_draft, source_prompt_id,
                                      content_type, content_id, palette_id, title, body, note, color, is_private, created_by,
                                      source_workflow_id, source_step_id, source_role, source_step_no)
      values (v_main, new.kind, new.x, new.y, new.w, new.h, new.z, new.prompt_id, new.media_url, new.media_width, new.media_height, new.is_draft,
              new.source_prompt_id, new.content_type, new.content_id, new.palette_id, new.title, new.body, new.note, new.color, new.is_private,
              new.created_by, new.source_workflow_id, new.source_step_id, new.source_role, new.source_step_no)
      returning id into v_canon;
    end if;
    new.file_item_id := v_canon;
  end if;

  -- (c) içeriği asıl öğeden al
  select * into c from public.space_items where id = new.file_item_id;
  if not found or c.file_item_id is not null or c.space_id is distinct from v_main
     or (v_uid is not null and not (c.rev_state = 'approved' or public._team_item_visible(c.space_id, c.rev_state, c.created_by))) then
    raise exception 'space_invalid';
  end if;
  new.kind := c.kind;
  new.prompt_id := c.prompt_id; new.media_url := c.media_url; new.media_width := c.media_width; new.media_height := c.media_height;
  new.is_draft := c.is_draft; new.source_prompt_id := c.source_prompt_id; new.content_type := c.content_type; new.content_id := c.content_id;
  new.palette_id := c.palette_id;
  -- 518 contract: yansıma içerik taşımaz (başlık/gövde/not/gizlilik asıl öğeden `space_items_resolved` ile çözülür).
  new.title := ''; new.body := ''; new.note := ''; new.is_private := false;
  new.source_workflow_id := c.source_workflow_id; new.source_step_id := c.source_step_id; new.source_role := c.source_role; new.source_step_no := c.source_step_no;
  new.created_by := c.created_by;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public._team_recount(p_team uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if coalesce(current_setting('promptly.team_deleting', true), '') = '1' then return; end if;
  update public.teams t set
    member_count = (select count(*) from public.team_members m where m.team_id = t.id and m.role <> 'guest'),
    guest_count = (select count(*) from public.team_members m where m.team_id = t.id and m.role = 'guest'),
    space_count = (select count(*) from public.spaces_with_team s where s.team_id = t.id and s.archived_at is null and s.team_project_id is null)
                + (select count(*) from public.team_projects p where p.team_id = t.id and p.archived_at is null),
    channel_count = (select count(*) from public.team_channels c where c.team_id = t.id and c.archived_at is null)
  where t.id = p_team;
end $function$;

CREATE OR REPLACE FUNCTION public._team_space_access_level(p_space uuid, p_user uuid)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  s record;
  v_role text;
  v_base integer := 0;
  v_entry integer := 0;
  v_best integer;
begin
  select sp.team_id, sp.team_access_mode, sp.team_project_id into s from public.spaces_with_team sp where sp.id = p_space;
  if s.team_id is null then return null; end if;
  if s.team_project_id is not null then
    v_role := public._team_project_role(s.team_project_id, p_user);
    return case v_role when 'view' then 'view' when 'edit' then 'edit' when 'lead' then 'manage' else null end;
  end if;
  v_role := public._team_role(s.team_id, p_user);
  if v_role is null then return null; end if;
  if v_role in ('owner', 'admin') then return 'manage'; end if;
  if s.team_access_mode = 'admins' then return null; end if;
  if s.team_access_mode = 'all' then
    if v_role = 'guest' then return null; end if;
    v_base := case when v_role = 'member' then 1 else 2 end;
  end if;
  select coalesce(max(public._team_space_level_rank(a.level)), 0) into v_entry
    from public.team_access a
   where a.space_id = p_space
     and ((a.subject_type = 'member' and a.subject_id = p_user)
          or (a.subject_type = 'group' and exists (select 1 from public.team_group_members gm where gm.group_id = a.subject_id and gm.user_id = p_user)));
  if s.team_access_mode = 'selected' and v_entry = 0 then return null; end if;
  v_best := greatest(v_base, v_entry);
  if v_role = 'guest' then v_best := least(v_best, 2); end if;
  return case v_best when 1 then 'view' when 2 then 'edit' when 3 then 'approve' when 4 then 'manage' else null end;
end $function$;

CREATE OR REPLACE FUNCTION public._team_sync_space(p_space uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_team uuid; u record;
begin
  select team_id into v_team from public.spaces_with_team where id = p_space;
  if v_team is null then return; end if;
  for u in (select m.user_id from public.team_members m where m.team_id = v_team union select x.user_id from public.space_members x where x.space_id = p_space) loop
    perform public._team_sync_space_user(p_space, u.user_id);
  end loop;
end $function$;

CREATE OR REPLACE FUNCTION public.team_access_overview(p_team uuid)
 RETURNS TABLE(space_id uuid, title text, kind text, is_library boolean, mode text, member_count integer, guest_count integer, entry_count integer, creator_name text, updated_at timestamp with time zone, archived_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  perform public._team_require(p_team, 'manage_members');
  return query
  select s.id, s.title, s.kind, false, s.team_access_mode,
         (select count(*)::integer from public.space_members m where m.space_id = s.id),
         (select count(*)::integer from public.space_members m join public.team_members tm on tm.team_id = p_team and tm.user_id = m.user_id and tm.role = 'guest' where m.space_id = s.id),
         (select count(*)::integer from public.team_access a where a.space_id = s.id),
         (select coalesce(nullif(p.display_name, ''), p.username) from public.profiles p where p.id = s.team_creator_id), s.updated_at, s.archived_at
    from public.spaces_with_team s join public.teams t on t.id = s.team_id
   where s.team_id = p_team
   order by s.archived_at is not null, s.updated_at desc;
end $function$;

CREATE OR REPLACE FUNCTION public.team_create_project_channel(p_space uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_uid uuid := auth.uid();
  s public.spaces_with_team;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  select * into s from public.spaces_with_team where id = p_space;
  if not found or s.team_id is null or public._team_role(s.team_id, v_uid) is null then raise exception 'space_not_found'; end if;
  if s.kind = 'team_library' or s.archived_at is not null then raise exception 'space_invalid'; end if;
  if not (public._team_can(s.team_id, v_uid, 'manage_channels') or s.team_creator_id = v_uid or public._team_space_cap(p_space, v_uid, 'manage')) then
    raise exception 'team_forbidden';
  end if;
  perform public._assert_can_act(true);
  perform public._rate_limit('team_channel_create', 30, interval '1 hour');
  if exists (select 1 from public.team_channels c where c.space_id = p_space and c.archived_at is null) then raise exception 'project_channel_exists'; end if;
  if (select count(*) from public.team_channels c where c.team_id = s.team_id and c.mode = 'space' and c.archived_at is null) >= 50 then raise exception 'team_channel_limit'; end if;
  return public._team_project_channel(s.team_id, p_space, s.title, v_uid);
end $function$;

CREATE OR REPLACE FUNCTION public.team_list_spaces(p_team uuid, p_limit integer DEFAULT 50, p_offset integer DEFAULT 0)
 RETURNS TABLE(id uuid, owner_id uuid, owner_username text, owner_display_name text, owner_avatar_url text, title text, description text, kind text, visibility text, cover_url text, cover_item_id uuid, cover_item_url text, preview_urls text[], image_count integer, prompt_count integer, note_count integer, member_count integer, my_role text, last_opened_at timestamp with time zone, created_at timestamp with time zone, updated_at timestamp with time zone, archived_at timestamp with time zone, access_mode text, guest_count integer, is_library boolean)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  select s.id, s.owner_id, op.username, op.display_name, op.avatar_url, s.title, s.description, s.kind, s.visibility, s.cover_url, s.cover_item_id,
         (select ci.media_url from public.space_items ci where ci.id = s.cover_item_id),
         array(select pi.media_url from public.space_items pi where pi.space_id = s.id and pi.kind = 'image' order by pi.created_at desc limit 4),
         (select count(*)::integer from public.space_items c where c.space_id = s.id and c.kind = 'image'),
         (select count(*)::integer from public.space_items c where c.space_id = s.id and c.kind = 'prompt'),
         (select count(*)::integer from public.space_items c where c.space_id = s.id and c.kind = 'note'),
         (select count(*)::integer from public.space_members c where c.space_id = s.id),
         public.space_role(s.id), us.last_opened_at, s.created_at, s.updated_at, s.archived_at, s.team_access_mode,
         (select count(*)::integer from public.space_members c join public.team_members tm on tm.team_id = s.team_id and tm.user_id = c.user_id and tm.role = 'guest' where c.space_id = s.id),
         false
    from public.spaces_with_team s
    join public.space_members m on m.space_id = s.id and m.user_id = auth.uid()
    left join public.profiles op on op.id = s.owner_id
    left join public.space_user_state us on us.space_id = s.id and us.user_id = auth.uid()
   where s.team_id = p_team
   order by s.archived_at is not null, s.updated_at desc, s.id
   limit greatest(1, least(coalesce(p_limit, 50), 60)) offset greatest(0, coalesce(p_offset, 0))
$function$;

CREATE OR REPLACE FUNCTION public.team_space_access(p_space uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_uid uuid := auth.uid();
  s public.spaces_with_team;
begin
  select * into s from public.spaces_with_team where id = p_space;
  if not found or s.team_id is null or v_uid is null then raise exception 'space_not_found'; end if;
  if public._team_role(s.team_id, v_uid) is null then raise exception 'space_not_found'; end if;
  if not (public._team_can(s.team_id, v_uid, 'manage_members') or s.team_creator_id = v_uid or public._team_space_cap(p_space, v_uid, 'manage')) then raise exception 'team_forbidden'; end if;
  return jsonb_build_object(
    'mode', s.team_access_mode,
    'is_library', false,
    'entries', coalesce((
      select jsonb_agg(jsonb_build_object(
               'type', a.subject_type, 'id', a.subject_id, 'level', a.level,
               'name', coalesce(g.name, p.display_name, p.username),
               'username', p.username,
               'sub', case when a.subject_type = 'group' then (select count(*) from public.team_group_members gm where gm.group_id = a.subject_id)::text
                           else tm.role end,
               'guest_until', tm.guest_until)
             order by a.subject_type desc, coalesce(g.name, p.display_name, p.username))
        from public.team_access a
        left join public.team_groups g on a.subject_type = 'group' and g.id = a.subject_id
        left join public.profiles p on a.subject_type = 'member' and p.id = a.subject_id
        left join public.team_members tm on a.subject_type = 'member' and tm.team_id = a.team_id and tm.user_id = a.subject_id
       where a.space_id = p_space), '[]'::jsonb),
    'member_count', (select count(*) from public.space_members m where m.space_id = p_space));
end $function$;

CREATE OR REPLACE FUNCTION public.my_teams(p_limit integer DEFAULT 50, p_offset integer DEFAULT 0)
 RETURNS TABLE(id uuid, slug text, name text, description text, tone text, my_role text, member_count integer, guest_count integer, space_count integer, channel_count integer, unread_count integer, last_activity_at timestamp with time zone, library_space_id uuid, guest_until timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select t.id, t.slug, t.name, t.description, t.tone, m.role, t.member_count, t.guest_count, t.space_count, t.channel_count,
         coalesce((select sum(u.unread_count)::integer
                     from public.team_channels tc
                     join public.conversation_members cm on cm.conversation_id = tc.id and cm.user_id = auth.uid()
                     cross join lateral public.group_unread_counts(array[tc.id]) u
                    where tc.team_id = t.id and tc.archived_at is null), 0),
         greatest(t.updated_at,
                  coalesce((select max(s.updated_at) from public.spaces_with_team s join public.space_members sm on sm.space_id = s.id and sm.user_id = auth.uid()
                             where s.team_id = t.id and s.archived_at is null), t.updated_at),
                  coalesce((select max(c.last_message_at) from public.team_channels tc join public.conversations c on c.id = tc.id
                              join public.conversation_members cm on cm.conversation_id = tc.id and cm.user_id = auth.uid() where tc.team_id = t.id), t.updated_at)),
         null::uuid, m.guest_until
    from public.team_members m
    join public.teams t on t.id = m.team_id
   where m.user_id = auth.uid() and (m.role <> 'guest' or m.guest_until > now())
   order by 12 desc, t.name
   limit greatest(1, least(coalesce(p_limit, 50), 100)) offset greatest(0, coalesce(p_offset, 0))
$function$;

CREATE OR REPLACE FUNCTION public._team_area_make(p_project uuid, p_file uuid, p_title text, p_main boolean, p_by uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_team uuid;
  v_owner uuid;
  v_id uuid;
begin
  select pr.team_id into v_team from public.team_projects pr where pr.id = p_project;
  select m.user_id into v_owner from public.team_members m where m.team_id = v_team and m.role = 'owner';
  if v_team is null or v_owner is null then raise exception 'project_not_found'; end if;
  perform set_config('promptly.team_sync', '1', true);
  insert into public.spaces (owner_id, title, description, kind, visibility, updated_by)
  values (v_owner, btrim(p_title), '', 'team_area', 'private', p_by)
  returning id into v_id;
  insert into public.team_areas (space_id, team_id, creator_id, access_mode, project_id, file_id, area_main)
  values (v_id, v_team, p_by, 'selected', p_project, p_file, coalesce(p_main, false));
  perform set_config('promptly.team_sync', '', true);
  perform public._team_sync_space(v_id);
  return v_id;
end $function$;

CREATE OR REPLACE FUNCTION public.team_create_space(p_team uuid, p_title text, p_description text, p_kind text, p_groups text[], p_mode text, p_channel boolean)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_uid uuid := public._team_require(p_team, 'create_spaces');
  v_owner uuid;
  v_id uuid;
  v_name text;
  v_pos integer := 0;
begin
  perform public._assert_can_act(true);
  if p_title is null or char_length(btrim(p_title)) not between 1 and 80 then raise exception 'space_title_required'; end if;
  if coalesce(p_kind, '') not in ('moodboard', 'character', 'brand', 'game_world', 'interior', 'free')
     or char_length(coalesce(p_description, '')) > 500 or coalesce(cardinality(p_groups), 0) > 12
     or coalesce(p_mode, '') not in ('all', 'selected', 'admins') then
    raise exception 'space_invalid';
  end if;
  if (select count(*) from public.spaces_with_team s where s.team_id = p_team and s.archived_at is null) >= 50 then raise exception 'team_space_limit'; end if;
  select m.user_id into v_owner from public.team_members m where m.team_id = p_team and m.role = 'owner';
  perform set_config('promptly.team_sync', '1', true);
  insert into public.spaces (owner_id, title, description, kind, visibility, updated_by)
  values (v_owner, btrim(p_title), coalesce(p_description, ''), p_kind, 'private', v_uid)
  returning id into v_id;
  insert into public.team_areas (space_id, team_id, creator_id, access_mode) values (v_id, p_team, v_uid, p_mode);
  foreach v_name in array coalesce(p_groups, '{}') loop
    if char_length(btrim(v_name)) between 1 and 40 then
      insert into public.space_groups (space_id, name, position, created_by) values (v_id, btrim(v_name), v_pos, v_uid);
      v_pos := v_pos + 1;
    end if;
  end loop;
  perform set_config('promptly.team_sync', '', true);
  perform public._team_sync_space(v_id);
  if coalesce(p_channel, false) then perform public._team_project_channel(p_team, v_id, btrim(p_title), v_uid); end if;
  perform public._team_audit(p_team, 'access', 'space_created', btrim(p_title), jsonb_build_object('mode', p_mode));
  return v_id;
end $function$;

CREATE OR REPLACE FUNCTION public.team_create_board(p_project uuid, p_title text, p_file uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_uid uuid := public._team_project_require(p_project, 'edit'); pr public.team_projects; v_id uuid;
begin
  perform public._assert_can_act(true);
  perform public._rate_limit('team_board_create', 60, interval '1 hour');
  if p_title is null or char_length(btrim(p_title)) not between 1 and 80 or p_file is null then raise exception 'project_invalid'; end if;
  select * into pr from public.team_projects where id = p_project for update;
  if pr.archived_at is not null then raise exception 'project_archived'; end if;
  if not exists (select 1 from public.team_files f where f.id = p_file and f.project_id = p_project) then raise exception 'project_not_found'; end if;
  if (select count(*) from public.spaces_with_team s where s.team_project_id = p_project and not s.team_area_main) >= 20 then raise exception 'team_board_limit'; end if;
  v_id := public._team_area_make(p_project, p_file, p_title, false, v_uid);
  update public.team_areas set board_position = coalesce((select max(s2.board_position) + 1 from public.team_areas s2
                                                          where s2.project_id = p_project and s2.file_id = p_file and not s2.area_main and s2.space_id <> v_id), 0)
   where space_id = v_id;
  return v_id;
end $function$;

CREATE OR REPLACE FUNCTION public.team_create_board_in_group(p_from uuid, p_title text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_project uuid := public._team_area_project(p_from);
  v_uid uuid;
  s public.spaces_with_team; pr public.team_projects; v_group uuid; v_id uuid;
begin
  if v_project is null then raise exception 'project_not_found'; end if;
  v_uid := public._team_project_require(v_project, 'edit');
  perform public._assert_can_act(true);
  perform public._rate_limit('team_board_create', 60, interval '1 hour');
  if p_title is null or char_length(btrim(p_title)) not between 1 and 80 then raise exception 'project_invalid'; end if;
  select * into pr from public.team_projects where id = v_project for update;
  if pr.archived_at is not null then raise exception 'project_archived'; end if;
  select * into s from public.spaces_with_team where id = p_from;
  if s.team_area_main or s.team_file_id is null then raise exception 'project_invalid'; end if;
  if (select count(*) from public.spaces_with_team x where x.team_project_id = v_project and not x.team_area_main) >= 20 then raise exception 'team_board_limit'; end if;
  v_group := s.team_board_group_id;
  if v_group is null then
    insert into public.team_board_groups (project_id, file_id, title) values (v_project, s.team_file_id, s.title) returning id into v_group;
    update public.team_areas set board_group_id = v_group, board_position = 0 where space_id = p_from;
  end if;
  v_id := public._team_area_make(v_project, s.team_file_id, p_title, false, v_uid);
  update public.team_areas set board_group_id = v_group,
         board_position = coalesce((select max(x.board_position) + 1 from public.team_areas x where x.board_group_id = v_group and x.space_id <> v_id), 0)
   where space_id = v_id;
  return v_id;
end $function$;

CREATE OR REPLACE FUNCTION public.team_reorder_boards(p_project uuid, p_file uuid, p_ids uuid[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_uid uuid := public._team_project_require(p_project, 'edit'); n integer; v_group uuid;
begin
  perform public._assert_can_act(true);
  if exists (select 1 from public.team_projects pr where pr.id = p_project and pr.archived_at is not null) then raise exception 'project_archived'; end if;
  if p_ids is null or cardinality(p_ids) = 0 or cardinality(p_ids) > 40 then raise exception 'project_invalid'; end if;
  if (select count(distinct x) from unnest(p_ids) x) <> cardinality(p_ids) then raise exception 'project_invalid'; end if;
  select s.team_board_group_id into v_group from public.spaces_with_team s where s.id = p_ids[1];
  if v_group is null then raise exception 'project_invalid'; end if;
  select count(*) into n from public.spaces_with_team s
   where s.id = any(p_ids) and s.team_project_id = p_project and s.team_file_id is not distinct from p_file and not s.team_area_main and s.team_board_group_id = v_group;
  if n <> cardinality(p_ids) then raise exception 'project_invalid'; end if;
  update public.team_areas s set board_position = o.ord - 1 from unnest(p_ids) with ordinality as o(id, ord) where s.space_id = o.id;
end $function$;

CREATE OR REPLACE FUNCTION public._team_board_group_tidy(p_group uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if p_group is null then return; end if;
  if (select count(*) from public.spaces_with_team s where s.team_board_group_id = p_group) < 2 then
    update public.team_areas set board_group_id = null where board_group_id = p_group;
    delete from public.team_board_groups where id = p_group;
  end if;
end $function$;

CREATE OR REPLACE FUNCTION public._team_offboard(p_team uuid, p_user uuid, p_mode text, p_new_owner uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_sum jsonb;
begin
  v_sum := jsonb_build_object(
    'prompts', (select count(*) from public.space_items i join public.spaces_with_team s on s.id = i.space_id where s.team_id = p_team and i.created_by = p_user and i.kind = 'prompt'),
    'items', (select count(*) from public.space_items i join public.spaces_with_team s on s.id = i.space_id where s.team_id = p_team and i.created_by = p_user and i.kind <> 'prompt'),
    'variables', (select count(*) from public.team_variables v where v.team_id = p_team and v.updated_by = p_user));
  perform set_config('promptly.team_sync', '1', true);
  if p_mode = 'member' and p_new_owner is not null then
    update public.space_items i set created_by = case when i.created_by = p_user then p_new_owner else i.created_by end,
                                    updated_by = case when i.updated_by = p_user then p_new_owner else i.updated_by end
      from public.spaces_with_team s where s.id = i.space_id and s.team_id = p_team and (i.created_by = p_user or i.updated_by = p_user);
    update public.team_variables v set updated_by = p_new_owner where v.team_id = p_team and v.updated_by = p_user;
    update public.team_areas set creator_id = p_new_owner where team_id = p_team and creator_id = p_user;
  end if;
  update public.team_groups set lead_id = null where team_id = p_team and lead_id = p_user;
  delete from public.team_members where team_id = p_team and user_id = p_user;
  perform set_config('promptly.team_sync', '', true);
  return v_sum;
end $function$;

CREATE OR REPLACE FUNCTION public.teams_before_delete()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  perform set_config('promptly.team_deleting', '1', true);
  perform set_config('promptly.team_sync', '1', true);
  delete from public.space_members m using public.team_areas s where s.team_id = old.id and m.space_id = s.space_id and m.role <> 'owner';
  delete from public.team_access where team_id = old.id;
  delete from public.team_areas where team_id = old.id and project_id is null;
  update public.team_areas set team_id = null, creator_id = null, access_mode = 'all' where team_id = old.id;
  delete from public.team_audit where team_id = old.id;
  perform set_config('promptly.team_sync', '', true);
  return old;
end $function$;

CREATE OR REPLACE FUNCTION public.team_delete(p_team uuid, p_confirm text, p_delete_spaces boolean DEFAULT false)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_uid uuid := public._group_actor();
  t public.teams;
  u record;
begin
  select * into t from public.teams where id = p_team;
  if not found or public._team_role(p_team, v_uid) is distinct from 'owner' then raise exception 'team_forbidden'; end if;
  if lower(btrim(coalesce(p_confirm, ''))) <> lower(t.name) then raise exception 'team_confirm_mismatch'; end if;
  for u in select m.user_id from public.team_members m where m.team_id = p_team and m.user_id <> v_uid and m.role <> 'guest' loop
    perform public._notify_system(u.user_id, v_uid, '"' || public.truncate_preview(t.name, 60) || '" ekibi silindi.', '/teams', 'teamdeleted:' || p_team || ':' || u.user_id);
  end loop;
  if coalesce(p_delete_spaces, false) then
    perform set_config('promptly.team_sync', '1', true);
    delete from public.spaces where id in (select ta.space_id from public.team_areas ta where ta.team_id = p_team);
    perform set_config('promptly.team_sync', '', true);
  end if;
  delete from public.teams where id = p_team;
end $function$;

CREATE OR REPLACE FUNCTION public.team_set_space_access(p_space uuid, p_mode text, p_entries jsonb DEFAULT '[]'::jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_uid uuid := auth.uid();
  s public.spaces_with_team;
  e jsonb;
  v_type text; v_id uuid; v_level text;
  v_old text;
  v_old_elev integer;
  v_new_elev integer := 0;
begin
  perform 1 from public.spaces where id = p_space for update;
  select * into s from public.spaces_with_team where id = p_space;
  if not found or s.team_id is null or v_uid is null then raise exception 'space_not_found'; end if;
  if public._team_role(s.team_id, v_uid) is null then raise exception 'space_not_found'; end if;
  if not (public._team_can(s.team_id, v_uid, 'manage_members') or s.team_creator_id = v_uid or public._team_space_cap(p_space, v_uid, 'manage')) then
    raise exception 'team_forbidden';
  end if;
  if coalesce(p_mode, '') not in ('all', 'selected', 'admins') or jsonb_typeof(coalesce(p_entries, '[]'::jsonb)) <> 'array'
     or jsonb_array_length(coalesce(p_entries, '[]'::jsonb)) > 100 then
    raise exception 'space_invalid';
  end if;
  if p_mode = 'admins' and jsonb_array_length(coalesce(p_entries, '[]'::jsonb)) > 0 then raise exception 'space_invalid'; end if;

  v_old := s.team_access_mode;
  select count(*) into v_old_elev from public.team_access a where a.space_id = p_space and a.level in ('approve', 'manage');
  perform set_config('promptly.team_sync', '1', true);
  delete from public.team_access where space_id = p_space;
  for e in select * from jsonb_array_elements(coalesce(p_entries, '[]'::jsonb)) loop
    v_type := e ->> 'type'; v_level := e ->> 'level';
    begin v_id := (e ->> 'id')::uuid; exception when others then raise exception 'space_invalid'; end;
    if v_type not in ('member', 'group') or v_level not in ('view', 'edit', 'approve', 'manage') then raise exception 'space_invalid'; end if;
    if p_mode = 'all' and v_level not in ('approve', 'manage') then raise exception 'space_invalid'; end if;
    if v_type = 'member' and not exists (select 1 from public.team_members m where m.team_id = s.team_id and m.user_id = v_id) then raise exception 'space_invalid'; end if;
    if v_type = 'member' and v_level in ('approve', 'manage') and coalesce(public._team_role(s.team_id, v_id), 'guest') = 'guest' then raise exception 'space_invalid'; end if;
    if v_type = 'group' and not exists (select 1 from public.team_groups g where g.id = v_id and g.team_id = s.team_id) then raise exception 'space_invalid'; end if;
    insert into public.team_access (team_id, space_id, subject_type, subject_id, level, created_by)
    values (s.team_id, p_space, v_type, v_id, v_level, v_uid) on conflict do nothing;
    if v_level in ('approve', 'manage') then v_new_elev := v_new_elev + 1; end if;
  end loop;
  update public.team_areas set access_mode = p_mode where space_id = p_space;
  perform set_config('promptly.team_sync', '', true);
  perform public._team_sync_space(p_space);
  perform public._team_audit(s.team_id, 'access', 'access_changed', s.title,
    jsonb_build_object('from', v_old, 'to', p_mode, 'entries', jsonb_array_length(coalesce(p_entries, '[]'::jsonb))));
  if v_old_elev > 0 or v_new_elev > 0 then
    perform public._team_audit(s.team_id, 'access', 'space_level_changed', s.title, jsonb_build_object('elevated_before', v_old_elev, 'elevated_after', v_new_elev));
  end if;
end $function$;

CREATE OR REPLACE FUNCTION public.team_projects_after_update()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if new.archived_at is distinct from old.archived_at then
    perform set_config('promptly.team_sync', '1', true);
    update public.spaces set archived_at = new.archived_at where id in (select ta.space_id from public.team_areas ta where ta.project_id = new.id) and archived_at is distinct from new.archived_at;
    update public.team_channels set archived_at = new.archived_at where project_id = new.id and archived_at is distinct from new.archived_at;
    perform set_config('promptly.team_sync', '', true);
  end if;
  return null;
end $function$;

CREATE OR REPLACE FUNCTION public.team_rename_board(p_space uuid, p_title text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_project uuid := public._team_area_project(p_space);
begin
  if v_project is null then raise exception 'project_not_found'; end if;
  perform public._team_project_require(v_project, 'edit');
  if p_title is null or char_length(btrim(p_title)) not between 1 and 80 then raise exception 'project_invalid'; end if;
  update public.spaces set title = btrim(p_title) where id = p_space and not exists (select 1 from public.team_areas ta where ta.space_id = p_space and ta.area_main);
  if not found then raise exception 'project_invalid'; end if;
end $function$;

CREATE OR REPLACE FUNCTION public.team_rename_file(p_file uuid, p_title text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare f public.team_files; pr public.team_projects;
begin
  select * into f from public.team_files where id = p_file;
  if not found then raise exception 'project_not_found'; end if;
  perform public._team_project_require(f.project_id, 'lead');
  if p_title is null or char_length(btrim(p_title)) not between 1 and 80 then raise exception 'project_invalid'; end if;
  select * into pr from public.team_projects where id = f.project_id;
  update public.team_files set title = btrim(p_title) where id = p_file;
  update public.spaces set title = btrim(p_title) where id in (select ta.space_id from public.team_areas ta where ta.file_id = p_file and ta.area_main);
  perform public._team_audit(pr.team_id, 'access', 'file_renamed', btrim(p_title), jsonb_build_object('project', pr.title));
end $function$;

CREATE OR REPLACE FUNCTION public.team_update_project(p_project uuid, p_patch jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_uid uuid := public._team_project_require(p_project, 'lead');
  pr public.team_projects;
  v_key text;
  v_title text;
begin
  if jsonb_typeof(p_patch) is distinct from 'object' then raise exception 'project_invalid'; end if;
  for v_key in select jsonb_object_keys(p_patch) loop
    if v_key not in ('title', 'description', 'tone', 'review_default') then raise exception 'project_invalid'; end if;
  end loop;
  select * into pr from public.team_projects where id = p_project for update;
  v_title := case when p_patch ? 'title' then btrim(coalesce(p_patch ->> 'title', '')) else pr.title end;
  if char_length(v_title) not between 1 and 80 then raise exception 'project_invalid'; end if;
  begin
    update public.team_projects set
      title = v_title,
      description = case when p_patch ? 'description' then btrim(coalesce(p_patch ->> 'description', '')) else description end,
      tone = coalesce(p_patch ->> 'tone', tone),
      review_default = case when p_patch ? 'review_default' then (p_patch ->> 'review_default')::boolean else review_default end,
      updated_at = now()
    where id = p_project;
  exception when check_violation or invalid_text_representation then raise exception 'project_invalid';
  end;
  if v_title <> pr.title then
    update public.spaces set title = v_title where id in (select ta.space_id from public.team_areas ta where ta.project_id = p_project and ta.file_id is null and ta.area_main);
  end if;
  perform public._team_audit(pr.team_id, 'access', 'project_updated', v_title);
end $function$;

CREATE OR REPLACE FUNCTION public.spaces_before_update()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
begin
  if new.id <> old.id or new.created_at <> old.created_at then
    raise exception 'space_invalid';
  end if;
  if new.owner_id <> old.owner_id and not public._team_sync_on() and pg_trigger_depth() <= 1 then
    raise exception 'space_invalid';
  end if;
  if new.visibility <> 'private' and exists (select 1 from public.team_areas ta where ta.space_id = new.id and ta.team_id is not null) then
    raise exception 'space_team_managed';
  end if;
  new.title := btrim(new.title);
  if new.cover_url is distinct from old.cover_url and new.cover_url is not null
     and not public._space_valid_upload_url(new.id, new.cover_url) then
    raise exception 'space_invalid';
  end if;
  if new.cover_item_id is distinct from old.cover_item_id and new.cover_item_id is not null
     and not exists (select 1 from public.space_items i where i.id = new.cover_item_id and i.space_id = new.id and i.kind = 'image') then
    raise exception 'space_invalid';
  end if;
  if (new.title, new.description, new.kind, new.visibility, new.cover_url, new.cover_item_id, new.archived_at)
     is distinct from (old.title, old.description, old.kind, old.visibility, old.cover_url, old.cover_item_id, old.archived_at) then
    new.updated_at := now();
    new.updated_by := auth.uid();
  end if;
  return new;
end $function$;

drop trigger if exists spaces_project_link_guard on public.spaces;
drop trigger if exists spaces_project_children_sync on public.spaces;
drop function if exists public.spaces_project_link_guard();
drop function if exists public.spaces_project_children_sync();
drop trigger if exists spaces_team_areas_sync on public.spaces;
drop function if exists public.spaces_team_areas_sync();

-- Sayaç: ekibe bağlı alan sayısı artık team_areas satırı (ekip/erişim modu) + spaces.archived_at ile değişir
drop trigger if exists spaces_team_counter on public.spaces;
create or replace function public.spaces_team_counter() returns trigger language plpgsql security definer set search_path = public as $$
declare v_team uuid;
begin
  select ta.team_id into v_team from public.team_areas ta where ta.space_id = new.id;
  if v_team is not null then perform public._team_recount(v_team); end if;
  return null;
end $$;
create trigger spaces_team_counter after update of archived_at on public.spaces for each row execute function public.spaces_team_counter();
create or replace function public.team_areas_counter() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op in ('UPDATE', 'DELETE') and old.team_id is not null then perform public._team_recount(old.team_id); end if;
  if tg_op in ('INSERT', 'UPDATE') and new.team_id is not null then perform public._team_recount(new.team_id); end if;
  if tg_op = 'UPDATE' and new.team_id is not null and new.access_mode is distinct from old.access_mode then
    perform public._team_sync_space(new.space_id);
  end if;
  return null;
end $$;
create trigger team_areas_counter after insert or delete or update of team_id, access_mode on public.team_areas for each row execute function public.team_areas_counter();
revoke all on function public.spaces_team_counter(), public.team_areas_counter() from public, anon, authenticated;

-- Arşiv kanal eşlemesi artık ekip koşulu aramaz (team_channels.space_id zaten yalnız ekip alanı kanalıdır)
drop trigger if exists spaces_team_channels_archive on public.spaces;
create trigger spaces_team_channels_archive after update of archived_at on public.spaces for each row
  when (old.archived_at is distinct from new.archived_at) execute function public.spaces_team_channels_archive();

CREATE OR REPLACE FUNCTION public.spaces_team_area_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if exists (select 1 from public.team_areas ta where ta.space_id = old.id and ta.project_id is not null) and not public._team_sync_on() and pg_trigger_depth() <= 1 then
    raise exception 'team_area_managed';
  end if;
  return old;
end $function$;

-- Eski spaces_team_area_shape CHECK'inin karşılığı: tablo içi kurallar CHECK, `kind` ↔ proje bağı ertelenmiş kısıt tetikleyicisi
alter table public.team_areas add constraint team_areas_shape check ((file_id is null or project_id is not null) and (not area_main or project_id is not null));
create or replace function public.team_area_kind_ok(p_space uuid) returns void language plpgsql security definer set search_path = public as $$
declare v_kind text; v_proj boolean;
begin
  select s.kind into v_kind from public.spaces s where s.id = p_space;
  if v_kind is null then return; end if;
  select exists (select 1 from public.team_areas ta where ta.space_id = p_space and ta.project_id is not null) into v_proj;
  if (v_kind = 'team_area') <> v_proj then raise exception 'space_invalid'; end if;
end $$;
create or replace function public.spaces_team_area_kind() returns trigger language plpgsql security definer set search_path = public as $$
begin perform public.team_area_kind_ok(new.id); return null; end $$;
create or replace function public.team_areas_team_area_kind() returns trigger language plpgsql security definer set search_path = public as $$
begin perform public.team_area_kind_ok(new.space_id); return null; end $$;
revoke all on function public.team_area_kind_ok(uuid), public.spaces_team_area_kind(), public.team_areas_team_area_kind() from public, anon, authenticated;
create constraint trigger spaces_team_area_kind after insert or update of kind on public.spaces deferrable initially deferred
  for each row execute function public.spaces_team_area_kind();
create constraint trigger team_areas_kind after insert or update of project_id on public.team_areas deferrable initially deferred
  for each row execute function public.team_areas_team_area_kind();

-- Proje/dosya silinince alan Space'i de gider (eski spaces.team_project_id/team_file_id ON DELETE CASCADE yerine)
create or replace function public.team_areas_after_delete() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.project_id is not null then delete from public.spaces where id = old.space_id and kind = 'team_area'; end if;
  return null;
end $$;
revoke all on function public.team_areas_after_delete() from public, anon, authenticated;
create trigger team_areas_after_delete after delete on public.team_areas for each row execute function public.team_areas_after_delete();

-- ---- ölü space_items sütunları (362: kütüphane kalktı) ----
drop trigger if exists space_items_approval_guard on public.space_items;
drop trigger if exists space_items_review_guard on public.space_items;
drop trigger if exists space_items_rev_bump on public.space_items;
drop trigger if exists space_items_review_started on public.space_items;
drop trigger if exists space_items_protect_counters on public.space_items;
drop trigger if exists space_items_approval_guard on public.team_items;
drop trigger if exists space_items_review_guard on public.team_items;
drop trigger if exists space_items_rev_bump on public.team_items;
drop trigger if exists space_items_review_started on public.team_items;
drop trigger if exists space_items_protect_counters on public.team_items;
drop function if exists public.space_items_approval_guard();
drop function if exists public.space_items_review_guard();
drop function if exists public.space_items_rev_bump();
drop function if exists public.space_items_review_started();

CREATE OR REPLACE FUNCTION public.space_items_lock_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  v_skip text[] := array['locked', 'updated_at', 'updated_by',
                         'rev_state', 'rev_submitted_at', 'rev_submitted_by', 'rev_decided_at', 'rev_decided_by', 'rev_note', 'rev_unit'];
begin
  if tg_op = 'DELETE' then
    if old.locked and pg_trigger_depth() <= 1 then raise exception 'space_item_locked'; end if;
    return old;
  end if;
  if coalesce(current_setting('promptly.team_item_sync', true), '') = '1' then return new; end if;
  if old.locked and (to_jsonb(new) - v_skip) is distinct from (to_jsonb(old) - v_skip) then
    raise exception 'space_item_locked';
  end if;
  return new;
end $function$;

-- ---- görünümleri düşür, sütunları sil, görünümleri yeniden kur ----
drop view if exists public.spaces_with_team;
drop view if exists public.team_file_items_v;
alter table public.space_items
  drop column if exists approved_at, drop column if exists approved_by, drop column if exists review_requested_at, drop column if exists review_requested_by,
  drop column if exists deprecated_at, drop column if exists deprecated_by, drop column if exists content_rev, drop column if exists use_count,
  drop column if exists works_yes, drop column if exists works_no, drop column if exists review_started_at;
alter table public.teams
  drop column if exists library_space_id, drop column if exists require_approval, drop column if exists approvals_needed, drop column if exists hide_unapproved,
  drop column if exists version_keep, drop column if exists mcp_enabled, drop column if exists mcp_audience;
alter table public.spaces
  drop column if exists team_id, drop column if exists team_access_mode, drop column if exists team_creator_id, drop column if exists team_project_id,
  drop column if exists team_file_id, drop column if exists team_area_main, drop column if exists team_board_position, drop column if exists team_board_group_id,
  drop column if exists project_space_id, drop column if exists approvals_needed;

create or replace view public.spaces_with_team with (security_invoker = true) as
select s.id, s.owner_id, s.title, s.description, s.kind, s.visibility, s.cover_url, s.cover_item_id, s.archived_at, s.created_at, s.updated_at, s.updated_by,
       ta.team_id, ta.access_mode as team_access_mode, ta.creator_id as team_creator_id, ta.project_id as team_project_id, ta.file_id as team_file_id,
       coalesce(ta.area_main, false) as team_area_main, coalesce(ta.board_position, 0) as team_board_position, ta.board_group_id as team_board_group_id
  from public.spaces s
  left join public.team_areas ta on ta.space_id = s.id;
revoke all on public.spaces_with_team from public;
grant select on public.spaces_with_team to anon, authenticated;

create or replace view public.team_file_items_v with (security_invoker = true) as
select i.id, i.space_id, ta.project_id as project_id, ta.file_id as file_id, i.kind,
       i.title, i.body, i.note, i.is_private, i.color, i.group_id,
       i.prompt_id, i.media_url, i.media_width, i.media_height, i.is_draft, i.source_prompt_id,
       i.content_type, i.content_id, i.palette_id,
       i.source_workflow_id, i.source_step_id, i.source_role, i.source_step_no,
       i.rev_state, i.rev_unit, i.rev_note, i.rev_submitted_at, i.rev_submitted_by, i.rev_decided_at, i.rev_decided_by,
       i.created_by, i.created_at, i.updated_by, i.updated_at
  from public.space_items i
  join public.team_areas ta on ta.space_id = i.space_id
 where i.file_item_id is null and ta.file_id is not null and ta.area_main;
revoke all on public.team_file_items_v from public, anon;
grant select on public.team_file_items_v to authenticated;
