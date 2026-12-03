-- 518 Faz 3 (expand): ekip alanı sütunları `spaces`ten `team_areas` tablosuna taşınmaya başlar.
-- Bu dosya YALNIZ ekler: yeni tablo + dolgu + spaces→team_areas tek yönlü eşitleme tetikleyicisi + eski sütun adlarını veren uyumluluk görünümü
-- (`spaces_with_team`) ve okuyucu işlevlerin o görünüme geçişi. Yazıcılar henüz `spaces` sütunlarına yazar (eşitleme tetikleyicisi yansıtır);
-- sütunları düşürme + yazıcı/tetikleyici geçişi `supabase/contract/20270105100000_team_areas_contract.sql` (CI uygulamaz, istemci yayınlandıktan sonra elle).
-- ci:allow-destructive  (yalnız `create or replace function` gövde değişimleri; veri silinmez)

create table if not exists public.team_areas (
  space_id uuid primary key references public.spaces(id) on delete cascade,
  team_id uuid references public.teams(id) on delete set null,
  creator_id uuid references public.profiles(id) on delete set null,
  access_mode text not null default 'all' check (access_mode in ('all', 'selected', 'admins')),
  project_id uuid references public.team_projects(id) on delete cascade,
  file_id uuid references public.team_files(id) on delete cascade,
  area_main boolean not null default false,
  board_group_id uuid references public.team_board_groups(id) on delete set null,
  board_position integer not null default 0
);
create index if not exists team_areas_team_idx on public.team_areas (team_id) where team_id is not null;
create index if not exists team_areas_project_idx on public.team_areas (project_id, file_id) where project_id is not null;
create unique index if not exists team_areas_main_uniq on public.team_areas (project_id, coalesce(file_id, '00000000-0000-0000-0000-000000000000'::uuid)) where area_main;
create index if not exists team_areas_board_group_idx on public.team_areas (board_group_id) where board_group_id is not null;
alter table public.team_areas enable row level security;
-- Okuma: alanı okuyabilen satırı da okur (spaces ile aynı kural; `can_read_space` SECURITY DEFINER). İstemci YAZAMAZ.
drop policy if exists "team_areas readable with the space" on public.team_areas;
create policy "team_areas readable with the space" on public.team_areas for select using (public.can_read_space(space_id));
revoke all on public.team_areas from public, anon, authenticated;
grant select on public.team_areas to anon, authenticated;

insert into public.team_areas (space_id, team_id, creator_id, access_mode, project_id, file_id, area_main, board_group_id, board_position)
select s.id, s.team_id, s.team_creator_id, coalesce(s.team_access_mode, 'all'), s.team_project_id, s.team_file_id, coalesce(s.team_area_main, false), s.team_board_group_id, coalesce(s.team_board_position, 0)
  from public.spaces s where s.team_id is not null or s.team_project_id is not null
on conflict (space_id) do nothing;

-- spaces → team_areas tek yönlü eşitleme (expand sürecinde yazıcılar spaces'e yazar)
create or replace function public.spaces_team_areas_sync() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.team_id is null and new.team_project_id is null then
    delete from public.team_areas where space_id = new.id;
  else
    insert into public.team_areas (space_id, team_id, creator_id, access_mode, project_id, file_id, area_main, board_group_id, board_position)
    values (new.id, new.team_id, new.team_creator_id, coalesce(new.team_access_mode, 'all'), new.team_project_id, new.team_file_id,
            coalesce(new.team_area_main, false), new.team_board_group_id, coalesce(new.team_board_position, 0))
    on conflict (space_id) do update set team_id = excluded.team_id, creator_id = excluded.creator_id, access_mode = excluded.access_mode,
      project_id = excluded.project_id, file_id = excluded.file_id, area_main = excluded.area_main,
      board_group_id = excluded.board_group_id, board_position = excluded.board_position;
  end if;
  return null;
end $$;
revoke all on function public.spaces_team_areas_sync() from public, anon, authenticated;
drop trigger if exists spaces_team_areas_sync on public.spaces;
create trigger spaces_team_areas_sync after insert or update of team_id, team_creator_id, team_access_mode, team_project_id, team_file_id, team_area_main, team_board_group_id, team_board_position
  on public.spaces for each row execute function public.spaces_team_areas_sync();

-- Uyumluluk görünümü: eski `spaces.team_*` adlarını `team_areas`tan verir; okuyucu işlevler `public.spaces` yerine bunu okur (sütun adları aynı kalır).
-- `project_space_id` / `approvals_needed` ölü sütunlardır (362: kütüphane kalktı) ve spaces'ten aynen geçer.
create or replace view public.spaces_with_team with (security_invoker = true) as
select s.id, s.owner_id, s.title, s.description, s.kind, s.visibility, s.cover_url, s.cover_item_id, s.archived_at, s.created_at, s.updated_at, s.updated_by,
       s.project_space_id, s.approvals_needed,
       ta.team_id, ta.access_mode as team_access_mode, ta.creator_id as team_creator_id, ta.project_id as team_project_id, ta.file_id as team_file_id,
       coalesce(ta.area_main, false) as team_area_main, coalesce(ta.board_position, 0) as team_board_position, ta.board_group_id as team_board_group_id
  from public.spaces s
  left join public.team_areas ta on ta.space_id = s.id;
revoke all on public.spaces_with_team from public;
grant select on public.spaces_with_team to anon, authenticated;

-- _pin_comment_require(uuid)
CREATE OR REPLACE FUNCTION public._pin_comment_require(p_space uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_uid uuid := auth.uid(); v_project uuid; v_found boolean;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  select s.team_project_id, true into v_project, v_found from public.spaces_with_team s where s.id = p_space;
  if v_found is not true then raise exception 'space_not_found'; end if;
  if v_project is not null then
    if public._team_project_role(v_project, v_uid) is null then raise exception 'space_not_found'; end if;
  elsif not public.can_read_space(p_space) then
    raise exception 'space_not_found';
  end if;
  return v_uid;
end $function$;

-- _quote_content_info(text,uuid)
CREATE OR REPLACE FUNCTION public._quote_content_info(p_type text, p_id uuid)
 RETURNS TABLE(owner_id uuid, shareable boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if p_type = 'prompt' then
    return query select x.author_id, (x.status = 'published' and x.visibility = 'public' and x.deleted_at is null and x.community_id is null and x.team_file_id is null)
      from public.prompts x where x.id = p_id;
  elsif p_type = 'request' then
    return query select x.author_id, (not x.is_draft and x.visibility = 'public' and x.deleted_at is null and x.community_id is null and x.team_file_id is null)
      from public.prompt_requests x where x.id = p_id;
  elsif p_type = 'workflow' then
    return query select x.creator_id, (x.status = 'published' and x.visibility = 'public' and x.community_id is null and x.team_file_id is null)
      from public.workflows x where x.id = p_id;
  elsif p_type = 'preset' then
    return query select x.creator_id, (x.status = 'published' and x.visibility = 'public' and x.community_id is null and x.team_file_id is null)
      from public.presets x where x.id = p_id;
  elsif p_type = 'space' then
    return query select x.owner_id, (x.visibility = 'public' and x.archived_at is null)
      from public.spaces_with_team x where x.id = p_id;
  elsif p_type = 'skill' then
    return query select x.author_id, (x.status = 'published' and x.visibility = 'public')
      from public.skills x where x.id = p_id;
  end if;
end;
$function$;

-- _space_member_expired(uuid,uuid)
CREATE OR REPLACE FUNCTION public._space_member_expired(p_space uuid, p_user uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (select 1 from public.spaces_with_team s join public.team_members tm on tm.team_id = s.team_id and tm.user_id = p_user
                  where s.id = p_space and tm.role = 'guest' and tm.guest_until <= now())
$function$;

-- _space_same_project(uuid,uuid)
CREATE OR REPLACE FUNCTION public._space_same_project(p_a uuid, p_b uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select p_a = p_b or exists (select 1 from public.spaces_with_team a join public.spaces_with_team b on b.team_project_id = a.team_project_id
                               where a.id = p_a and b.id = p_b and a.team_project_id is not null)
$function$;

-- _team_area_project(uuid)
CREATE OR REPLACE FUNCTION public._team_area_project(p_space uuid)
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select s.team_project_id from public.spaces_with_team s where s.id = p_space
$function$;

-- _team_area_review_on(uuid)
CREATE OR REPLACE FUNCTION public._team_area_review_on(p_space uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce((
    select case when s.team_file_id is not null then (select f.review_required from public.team_files f where f.id = s.team_file_id)
                else (select p.review_default from public.team_projects p where p.id = s.team_project_id) end
      from public.spaces_with_team s where s.id = p_space and s.team_project_id is not null), false)
$function$;

-- _team_backfill_file_items()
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
      insert into public.space_items (space_id, kind, x, y, w, h, z, prompt_id, media_url, media_width, media_height, is_draft, source_prompt_id,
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
    update public.space_items set file_item_id = v_canon where id = r.id;
    v_n := v_n + 1;
  end loop;
  perform set_config('promptly.team_item_sync', '', true);
  perform set_config('promptly.team_review', '', true);
  perform set_config('promptly.team_sync', '', true);
  perform set_config('promptly.team_backfill', '', true);
  return v_n;
end $function$;

-- _team_board_group_tidy(uuid)
CREATE OR REPLACE FUNCTION public._team_board_group_tidy(p_group uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if p_group is null then return; end if;
  if (select count(*) from public.spaces_with_team s where s.team_board_group_id = p_group) < 2 then
    update public.spaces set team_board_group_id = null where team_board_group_id = p_group;
    delete from public.team_board_groups where id = p_group;
  end if;
end $function$;

-- _team_file_main_area(uuid)
CREATE OR REPLACE FUNCTION public._team_file_main_area(p_file uuid)
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select s.id from public.spaces_with_team s where s.team_file_id = p_file and s.team_area_main limit 1
$function$;

-- _team_item_visible(uuid,text,uuid)
CREATE OR REPLACE FUNCTION public._team_item_visible(p_space uuid, p_state text, p_author uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select case
    when p_state = 'approved' then true
    else coalesce((
      select case
               when s.team_project_id is null then true
               when auth.uid() is null then false
               when p_author is not distinct from auth.uid() then true
               when p_state = 'draft' then false
               else public._team_project_role(s.team_project_id, auth.uid()) = 'lead'
             end
        from public.spaces_with_team s where s.id = p_space), true)
  end
$function$;

-- _team_media_hidden(text)
CREATE OR REPLACE FUNCTION public._team_media_hidden(p_name text)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_space uuid := public._space_media_space_id(p_name);
begin
  if v_space is null then return false; end if;
  if not exists (select 1 from public.space_items_resolved i join public.spaces_with_team s on s.id = i.space_id
                  where s.team_project_id is not null and i.rev_state <> 'approved'
                    and substring(i.media_url from '/storage/v1/object/public/space-media/([^?#]+)') = p_name
                    and not public._team_item_visible(i.space_id, i.rev_state, i.created_by)) then
    return false;
  end if;
  return not exists (select 1 from public.space_items_resolved i
                      where substring(i.media_url from '/storage/v1/object/public/space-media/([^?#]+)') = p_name
                        and (i.rev_state = 'approved' or public._team_item_visible(i.space_id, i.rev_state, i.created_by)));
end $function$;

-- _team_offboard(uuid,uuid,text,uuid)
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
    update public.spaces set team_creator_id = p_new_owner where team_id = p_team and team_creator_id = p_user;
  end if;
  update public.team_groups set lead_id = null where team_id = p_team and lead_id = p_user;
  delete from public.team_members where team_id = p_team and user_id = p_user;
  perform set_config('promptly.team_sync', '', true);
  return v_sum;
end $function$;

-- _team_recount(uuid)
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
    space_count = (select count(*) from public.spaces_with_team s where s.team_id = t.id and s.archived_at is null and s.team_project_id is null and s.project_space_id is null)
                + (select count(*) from public.team_projects p where p.team_id = t.id and p.archived_at is null),
    channel_count = (select count(*) from public.team_channels c where c.team_id = t.id and c.archived_at is null)
  where t.id = p_team;
end $function$;

-- _team_reown(uuid,uuid)
CREATE OR REPLACE FUNCTION public._team_reown(p_team uuid, p_new_owner uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare r record;
begin
  perform set_config('promptly.team_sync', '1', true);
  update public.team_members set role = 'admin' where team_id = p_team and role = 'owner' and user_id <> p_new_owner;
  update public.team_members set role = 'owner', guest_until = null, guest_org = null where team_id = p_team and user_id = p_new_owner;
  for r in select s.id, s.owner_id from public.spaces_with_team s where s.team_id = p_team and s.owner_id <> p_new_owner loop
    update public.space_members set role = 'editor' where space_id = r.id and user_id = r.owner_id and role = 'owner';
    update public.spaces set owner_id = p_new_owner where id = r.id;
    insert into public.space_members (space_id, user_id, role, added_by) values (r.id, p_new_owner, 'owner', p_new_owner)
    on conflict (space_id, user_id) do update set role = 'owner';
  end loop;
  perform set_config('promptly.team_sync', '', true);
end $function$;

-- _team_space_access_level(uuid,uuid)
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
  select sp.team_id, sp.team_access_mode, sp.project_space_id, sp.team_project_id into s from public.spaces_with_team sp where sp.id = p_space;
  if s.team_id is null then return null; end if;
  if s.team_project_id is not null then
    v_role := public._team_project_role(s.team_project_id, p_user);
    return case v_role when 'view' then 'view' when 'edit' then 'edit' when 'lead' then 'manage' else null end;
  end if;
  if s.project_space_id is not null then return public._team_space_access_level(s.project_space_id, p_user); end if;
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

-- _team_sync_project(uuid)
CREATE OR REPLACE FUNCTION public._team_sync_project(p_project uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare a record; c record;
begin
  for a in select s.id from public.spaces_with_team s where s.team_project_id = p_project loop
    perform public._team_sync_space(a.id);
  end loop;
  for c in select tc.id from public.team_channels tc where tc.project_id = p_project loop
    perform public._team_sync_channel(c.id);
  end loop;
end $function$;

-- _team_sync_space(uuid)
CREATE OR REPLACE FUNCTION public._team_sync_space(p_space uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_team uuid; u record; c record;
begin
  select team_id into v_team from public.spaces_with_team where id = p_space;
  if v_team is null then return; end if;
  for u in (select m.user_id from public.team_members m where m.team_id = v_team union select x.user_id from public.space_members x where x.space_id = p_space) loop
    perform public._team_sync_space_user(p_space, u.user_id);
  end loop;
  for c in select s.id from public.spaces_with_team s where s.project_space_id = p_space loop
    perform public._team_sync_space(c.id);
  end loop;
end $function$;

-- _team_sync_user_spaces(uuid,uuid)
CREATE OR REPLACE FUNCTION public._team_sync_user_spaces(p_team uuid, p_user uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare r record;
begin
  for r in select s.id from public.spaces_with_team s where s.team_id = p_team loop
    perform public._team_sync_space_user(r.id, p_user);
  end loop;
end $function$;

-- create_space(text,text,text,text,text[])
CREATE OR REPLACE FUNCTION public.create_space(p_title text, p_description text DEFAULT ''::text, p_kind text DEFAULT 'free'::text, p_visibility text DEFAULT 'private'::text, p_groups text[] DEFAULT '{}'::text[])
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_id uuid;
  v_name text;
  v_pos integer := 0;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if p_title is null or char_length(btrim(p_title)) not between 1 and 80 then raise exception 'space_title_required'; end if;
  if coalesce(p_kind, '') not in ('moodboard', 'character', 'brand', 'game_world', 'interior', 'free', 'team_library')
     or coalesce(p_visibility, '') not in ('private', 'link', 'public')
     or char_length(coalesce(p_description, '')) > 500
     or coalesce(cardinality(p_groups), 0) > 12 then
    raise exception 'space_invalid';
  end if;
  if (select count(*) from public.spaces_with_team s where s.owner_id = v_uid and s.team_id is null) >= 200 then raise exception 'space_limit'; end if;
  insert into public.spaces (owner_id, title, description, kind, visibility, updated_by)
  values (v_uid, btrim(p_title), coalesce(p_description, ''), p_kind, p_visibility, v_uid)
  returning id into v_id;
  foreach v_name in array coalesce(p_groups, '{}') loop
    if char_length(btrim(v_name)) between 1 and 40 then
      insert into public.space_groups (space_id, name, position, created_by) values (v_id, btrim(v_name), v_pos, v_uid);
      v_pos := v_pos + 1;
    end if;
  end loop;
  return v_id;
end;
$function$;

-- list_spaces(text,text,text,integer,integer)
CREATE OR REPLACE FUNCTION public.list_spaces(p_filter text DEFAULT 'all'::text, p_query text DEFAULT NULL::text, p_sort text DEFAULT 'updated'::text, p_limit integer DEFAULT 24, p_offset integer DEFAULT 0)
 RETURNS TABLE(id uuid, owner_id uuid, owner_username text, owner_display_name text, owner_avatar_url text, title text, description text, kind text, visibility text, cover_url text, cover_item_id uuid, cover_item_url text, preview_urls text[], image_count integer, prompt_count integer, note_count integer, member_count integer, my_role text, last_opened_at timestamp with time zone, created_at timestamp with time zone, updated_at timestamp with time zone, archived_at timestamp with time zone)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  with params as (
    select nullif(btrim(coalesce(p_query, '')), '') as q,
           '%' || replace(replace(replace(btrim(coalesce(p_query, '')), '\', '\\'), '%', '\%'), '_', '\_') || '%' as pattern
  )
  select s.id, s.owner_id, op.username, op.display_name, op.avatar_url,
         s.title, s.description, s.kind, s.visibility, s.cover_url, s.cover_item_id,
         (select ci.media_url from public.space_items ci where ci.id = s.cover_item_id),
         array(select pi.media_url from public.space_items pi where pi.space_id = s.id and pi.kind = 'image' order by pi.created_at desc limit 4),
         (select count(*)::integer from public.space_items c where c.space_id = s.id and c.kind = 'image'),
         (select count(*)::integer from public.space_items c where c.space_id = s.id and c.kind = 'prompt'),
         (select count(*)::integer from public.space_items c where c.space_id = s.id and c.kind = 'note'),
         case when m.role is not null then (select count(*)::integer from public.space_members c where c.space_id = s.id) end,
         m.role, us.last_opened_at,
         s.created_at, s.updated_at, s.archived_at
    from public.spaces_with_team s
    cross join params
    left join public.profiles op on op.id = s.owner_id
    left join public.space_members m on m.space_id = s.id and m.user_id = auth.uid()
    left join public.space_user_state us on us.space_id = s.id and us.user_id = auth.uid()
   where s.team_id is null
     and case coalesce(p_filter, 'all')
           when 'all' then m.role is not null and s.archived_at is null
           when 'mine' then m.role = 'owner' and s.archived_at is null
           when 'shared' then m.role in ('editor', 'viewer') and s.archived_at is null
           when 'recent' then us.last_opened_at is not null and s.archived_at is null
           when 'archived' then m.role = 'owner' and s.archived_at is not null
           else false
         end
     and (
       params.q is null
       or s.title ilike params.pattern or s.description ilike params.pattern
       or exists (
         select 1 from public.space_items si
          where si.space_id = s.id and (si.title ilike params.pattern or si.body ilike params.pattern or si.note ilike params.pattern)
       )
       or exists (
         select 1 from public.space_items si join public.prompts pr on pr.id = si.prompt_id
          where si.space_id = s.id and (pr.title ilike params.pattern or pr.prompt_text ilike params.pattern)
       )
     )
   order by
     case when p_sort = 'title' then lower(s.title) end asc,
     case when p_sort = 'created' then s.created_at end desc,
     case when p_sort = 'opened' then us.last_opened_at end desc nulls last,
     s.updated_at desc,
     s.id
   limit greatest(1, least(coalesce(p_limit, 24), 60))
  offset greatest(0, coalesce(p_offset, 0));
$function$;

-- my_teams(integer,integer)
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
         t.library_space_id, m.guest_until
    from public.team_members m
    join public.teams t on t.id = m.team_id
   where m.user_id = auth.uid() and (m.role <> 'guest' or m.guest_until > now())
   order by 12 desc, t.name
   limit greatest(1, least(coalesce(p_limit, 50), 100)) offset greatest(0, coalesce(p_offset, 0))
$function$;

-- pin_comment_create(uuid,text,real,real,uuid,real,real,uuid,uuid)
CREATE OR REPLACE FUNCTION public.pin_comment_create(p_space uuid, p_body text, p_x real DEFAULT NULL::real, p_y real DEFAULT NULL::real, p_item uuid DEFAULT NULL::uuid, p_off_x real DEFAULT NULL::real, p_off_y real DEFAULT NULL::real, p_parent uuid DEFAULT NULL::uuid, p_id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_uid uuid := public._pin_comment_require(p_space);
  v_body text := btrim(coalesce(p_body, ''));
  s public.spaces_with_team; pr public.team_projects; par public.space_pin_comments; v_item public.space_items;
  v_id uuid := coalesce(p_id, gen_random_uuid());
  v_actor text; v_href text; v_team boolean; v_msg text; m record; v_rcp uuid; v_notified uuid[] := '{}';
begin
  perform public._assert_can_act(true);
  perform public._rate_limit('pin_comment_create', 60, interval '1 hour');
  if char_length(v_body) not between 1 and 2000 then raise exception 'space_invalid'; end if;
  select * into s from public.spaces_with_team where id = p_space;
  select * into pr from public.team_projects where id = s.team_project_id;
  v_team := s.team_project_id is not null;
  if pr.archived_at is not null or s.archived_at is not null then raise exception 'space_archived'; end if;
  if p_parent is not null then
    select * into par from public.space_pin_comments c where c.id = p_parent and c.space_id = p_space and c.parent_id is null;
    if not found then raise exception 'space_invalid'; end if;
    if par.item_id is not null and not exists (
         select 1 from public.space_items i where i.id = par.item_id and public._team_row_visible(i.space_id, i.file_item_id, i.rev_state, i.created_by)) then
      raise exception 'space_invalid';
    end if;
    if (select count(*) from public.space_pin_comments c where c.parent_id = p_parent) >= 200 then raise exception 'space_limit'; end if;
    p_x := null; p_y := null; p_item := par.item_id; p_off_x := null; p_off_y := null;
  else
    if p_x is null or p_y is null or abs(p_x) > 100000 or abs(p_y) > 100000 then raise exception 'space_invalid'; end if;
    if p_item is not null then
      select * into v_item from public.space_items i where i.id = p_item and i.space_id = p_space;
      if not found or not public._team_row_visible(v_item.space_id, v_item.file_item_id, v_item.rev_state, v_item.created_by) then raise exception 'space_invalid'; end if;
      if p_off_x is null or p_off_y is null then raise exception 'space_invalid'; end if;
    else
      p_off_x := null; p_off_y := null;
    end if;
    if (select count(*) from public.space_pin_comments c where c.space_id = p_space and c.parent_id is null) >= 500 then raise exception 'space_limit'; end if;
  end if;
  insert into public.space_pin_comments (id, space_id, parent_id, author_id, body, x, y, item_id, off_x, off_y)
  values (v_id, p_space, p_parent, v_uid, v_body, p_x, p_y, p_item, p_off_x, p_off_y);

  -- Bildirimler: önce @bahsetme, sonra yanıt (kök yazara), sonra öğenin sahibi. Aynı kişiye tek bildirim.
  v_actor := public._team_actor_name(v_uid);
  v_href := case when v_team
    then '/teams/local?id=' || s.team_id || '&tab=projects&project=' || pr.id || '&board=' || p_space || '&sub=board&comment=' || coalesce(p_parent, v_id)
    else '/spaces/local?id=' || p_space || '&tab=board&comment=' || coalesce(p_parent, v_id) end;
  for m in select distinct lower(x[1]) as uname from regexp_matches(v_body, '@([A-Za-z0-9_]{2,30})', 'g') as x loop
    select p.id into v_rcp from public.profiles p where lower(p.username) = m.uname;
    if v_rcp is not null and v_rcp <> v_uid and (case when v_team then public._team_project_role(pr.id, v_rcp) is not null else exists (select 1 from public.space_members sm where sm.space_id = p_space and sm.user_id = v_rcp) end) then
      if v_team then perform public._team_notify(v_rcp, v_uid, s.team_id, 'direct', v_actor || ' panoda bir yorumda sizden bahsetti: "' || public.truncate_preview(v_body, 80) || '"', v_href, 'pinm:' || v_id || ':' || v_rcp); else perform public._space_member_notify(p_space, v_rcp, v_uid, v_actor || ' panoda bir yorumda sizden bahsetti: "' || public.truncate_preview(v_body, 80) || '"', v_href, 'pinm:' || v_id || ':' || v_rcp); end if;
      v_notified := v_notified || v_rcp;
    end if;
  end loop;
  if p_parent is not null then
    if par.author_id is not null and par.author_id <> v_uid and not (par.author_id = any(v_notified)) then
      if v_team then perform public._team_notify(par.author_id, v_uid, s.team_id, 'direct', v_actor || ' panodaki yorumunuzu yanıtladı: "' || public.truncate_preview(v_body, 80) || '"', v_href, 'pinr:' || v_id || ':' || par.author_id); else perform public._space_member_notify(p_space, par.author_id, v_uid, v_actor || ' panodaki yorumunuzu yanıtladı: "' || public.truncate_preview(v_body, 80) || '"', v_href, 'pinr:' || v_id || ':' || par.author_id); end if;
    end if;
  elsif v_item.id is not null and v_item.created_by is not null and v_item.created_by <> v_uid and not (v_item.created_by = any(v_notified)) then
    if v_team then perform public._team_notify(v_item.created_by, v_uid, s.team_id, 'direct', v_actor || ' panoda öğenize yorum yaptı: "' || public.truncate_preview(v_body, 80) || '"', v_href, 'pinc:' || v_id || ':' || v_item.created_by); else perform public._space_member_notify(p_space, v_item.created_by, v_uid, v_actor || ' panoda öğenize yorum yaptı: "' || public.truncate_preview(v_body, 80) || '"', v_href, 'pinc:' || v_id || ':' || v_item.created_by); end if;
  end if;
  return v_id;
end $function$;

-- pin_comment_delete(uuid)
CREATE OR REPLACE FUNCTION public.pin_comment_delete(p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare c public.space_pin_comments; v_uid uuid; v_project uuid;
begin
  select * into c from public.space_pin_comments where id = p_id;
  if not found then raise exception 'space_not_found'; end if;
  v_uid := public._pin_comment_require(c.space_id);
  select s.team_project_id into v_project from public.spaces_with_team s where s.id = c.space_id;
  if c.author_id is distinct from v_uid and not (case when v_project is not null then public._team_project_role(v_project, v_uid) = 'lead'
       else coalesce(public.space_role(c.space_id), '') = 'owner' end) then raise exception 'space_forbidden'; end if;
  delete from public.space_pin_comments where id = p_id;
end $function$;

-- pin_comment_set_resolved(uuid,boolean)
CREATE OR REPLACE FUNCTION public.pin_comment_set_resolved(p_id uuid, p_resolved boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare c public.space_pin_comments; v_uid uuid; v_project uuid;
begin
  select * into c from public.space_pin_comments where id = p_id and parent_id is null;
  if not found then raise exception 'space_not_found'; end if;
  v_uid := public._pin_comment_require(c.space_id);
  select s.team_project_id into v_project from public.spaces_with_team s where s.id = c.space_id;
  if c.author_id is distinct from v_uid and not (case when v_project is not null then public._team_project_role(v_project, v_uid) in ('edit', 'lead')
       else coalesce(public.space_role(c.space_id), '') in ('owner', 'editor') end) then raise exception 'space_forbidden'; end if;
  update public.space_pin_comments
     set resolved_at = case when coalesce(p_resolved, true) then now() else null end,
         resolved_by = case when coalesce(p_resolved, true) then v_uid else null end
   where id = p_id;
end $function$;

-- space_copy_items(uuid,uuid,uuid[],jsonb)
CREATE OR REPLACE FUNCTION public.space_copy_items(p_from uuid, p_to uuid, p_ids uuid[] DEFAULT NULL::uuid[], p_media jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_to public.spaces_with_team;
  it public.space_items;
  src public.space_items;
  g public.space_groups;
  pal public.space_palettes;
  c public.space_connections;
  v_new uuid; v_url text; v_gid uuid; v_pid uuid;
  v_old uuid[] := '{}'; v_newids uuid[] := '{}';
  v_done integer := 0; v_private integer := 0; v_media integer := 0; v_unavailable integer := 0; v_drawing integer := 0; v_dup integer := 0;
  v_gmap jsonb := '{}'::jsonb; v_pmap jsonb := '{}'::jsonb;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if p_from is null or p_to is null or p_from = p_to then raise exception 'space_invalid'; end if;
  if p_ids is not null and cardinality(p_ids) > 500 then raise exception 'space_invalid'; end if;
  if not exists (select 1 from public.spaces_with_team s where s.id = p_from) then raise exception 'space_not_found'; end if;
  select * into v_to from public.spaces_with_team where id = p_to;
  if not found then raise exception 'space_not_found'; end if;
  if not public.can_edit_space(p_to) then raise exception 'space_forbidden'; end if;

  for it in
    select i.* from public.space_items i
     where i.space_id = p_from and (p_ids is null or i.id = any (p_ids))
     order by i.z, i.created_at
     limit 500
  loop
    -- Yansıma satırı (ekip panosu): içerik asıl öğeden okunur.
    src := it;
    if it.file_item_id is not null then
      select * into src from public.space_items a where a.id = it.file_item_id;
      if not found then v_unavailable := v_unavailable + 1; continue; end if;
    end if;
    if src.is_private then v_private := v_private + 1; continue; end if;
    if src.kind in ('frame', 'text', 'shape') and v_to.team_area_main then v_drawing := v_drawing + 1; continue; end if;

    v_gid := null;
    if it.group_id is not null then
      if v_gmap ? it.group_id::text then
        v_gid := (v_gmap ->> it.group_id::text)::uuid;
      else
        select * into g from public.space_groups x where x.id = it.group_id;
        if found then
          insert into public.space_groups (space_id, name, color, position, created_by)
          values (p_to, g.name, g.color, coalesce((select max(position) + 1 from public.space_groups where space_id = p_to), 0), v_uid)
          returning id into v_gid;
          v_gmap := v_gmap || jsonb_build_object(it.group_id::text, v_gid);
        end if;
      end if;
    end if;

    v_url := null; v_pid := null;
    if src.kind = 'image' and src.prompt_id is null then
      v_url := p_media ->> it.id::text;
      if v_url is null then v_media := v_media + 1; continue; end if;
    elsif src.kind = 'image' then
      v_url := src.media_url;
    end if;
    if src.kind = 'palette' then
      if v_pmap ? src.palette_id::text then
        v_pid := (v_pmap ->> src.palette_id::text)::uuid;
      else
        select * into pal from public.space_palettes x where x.id = src.palette_id;
        if not found then v_unavailable := v_unavailable + 1; continue; end if;
        insert into public.space_palettes (space_id, name, description, colors, source, position, created_by)
        values (p_to, pal.name, pal.description, pal.colors, 'manual', coalesce((select max(position) + 1 from public.space_palettes where space_id = p_to), 0), v_uid)
        returning id into v_pid;
        v_pmap := v_pmap || jsonb_build_object(src.palette_id::text, v_pid);
      end if;
    end if;

    begin
      insert into public.space_items (space_id, kind, x, y, w, h, z, group_id, prompt_id, media_url, media_width, media_height, is_draft, source_prompt_id,
                                      content_type, content_id, palette_id, title, body, note, color, data, created_by)
      values (p_to, src.kind, it.x, it.y, it.w, it.h, it.z, v_gid, src.prompt_id, v_url, src.media_width, src.media_height, src.is_draft, src.source_prompt_id,
              src.content_type, src.content_id, v_pid, src.title, src.body, src.note, src.color, src.data, v_uid)
      returning id into v_new;
      v_old := v_old || it.id;
      v_newids := v_newids || v_new;
      v_done := v_done + 1;
    exception
      when unique_violation then v_dup := v_dup + 1;
      when others then
        -- Kaynak hedefte kullanılamıyor (ekibe özgü/topluluk içeriği, okunamayan kaynak…): bu öğe atlanır, geri kalanı kopyalanır.
        if sqlerrm = 'space_item_limit' then
          raise;
        elsif sqlerrm like 'space_%' or sqlerrm like 'team_%' then
          v_unavailable := v_unavailable + 1;
        else
          raise;
        end if;
    end;
  end loop;

  for c in select x.* from public.space_connections x where x.space_id = p_from and x.from_item_id = any (v_old) and x.to_item_id = any (v_old) loop
    begin
      insert into public.space_connections (space_id, from_item_id, to_item_id, label, line_style, arrow, route, color, created_by)
      values (p_to, v_newids[array_position(v_old, c.from_item_id)], v_newids[array_position(v_old, c.to_item_id)], c.label, c.line_style, c.arrow, c.route, c.color, v_uid);
    exception when unique_violation then null;
    end;
  end loop;

  return jsonb_build_object(
    'done', v_done, 'old_ids', to_jsonb(v_old), 'new_ids', to_jsonb(v_newids),
    'skipped', jsonb_build_object('private_note', v_private, 'media', v_media, 'unavailable', v_unavailable, 'drawing_in_file', v_drawing, 'duplicate', v_dup));
end $function$;

-- space_copy_pin_comments(uuid,uuid,uuid[],uuid[],boolean)
CREATE OR REPLACE FUNCTION public.space_copy_pin_comments(p_from uuid, p_to uuid, p_old_ids uuid[] DEFAULT '{}'::uuid[], p_new_ids uuid[] DEFAULT '{}'::uuid[], p_floating boolean DEFAULT true)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_uid uuid := auth.uid();
  r public.space_pin_comments;
  v_map jsonb := '{}'::jsonb;
  v_new uuid; v_item uuid; v_roots integer := 0; v_replies integer := 0; v_private integer := 0; v_existing integer;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if p_from is null or p_to is null or p_from = p_to then raise exception 'space_invalid'; end if;
  if coalesce(cardinality(p_old_ids), 0) <> coalesce(cardinality(p_new_ids), 0) then raise exception 'space_invalid'; end if;
  if not public.can_read_space(p_from) then raise exception 'space_not_found'; end if;
  if not public.can_edit_space(p_to) then raise exception 'space_forbidden'; end if;
  if exists (select 1 from public.spaces_with_team s where s.id = p_to and s.team_area_main) then raise exception 'space_invalid'; end if;
  select count(*) into v_existing from public.space_pin_comments c where c.space_id = p_to and c.parent_id is null;

  -- Kökler: eski sıra korunur (created_at); yorumlar kaynağı okuyabilen herkesin göreceği kadarıyla.
  for r in
    select c.* from public.space_pin_comments c
     where c.space_id = p_from and c.parent_id is null
     order by c.created_at, c.id
  loop
    if r.item_id is not null then
      select i.id into v_item from public.space_items i
       where i.id = r.item_id and i.space_id = p_from and public._team_row_visible(i.space_id, i.file_item_id, i.rev_state, i.created_by);
      if not found then continue; end if;                       -- çağıranın göremediği öğe: yorum da görünmez
      if exists (select 1 from public.space_items_resolved i where i.id = r.item_id and i.is_private) then v_private := v_private + 1; continue; end if;
    end if;
    v_item := null;
    if r.item_id is not null and array_position(p_old_ids, r.item_id) is not null then v_item := p_new_ids[array_position(p_old_ids, r.item_id)]; end if;
    if r.item_id is not null and v_item is null and not p_floating then continue; end if;
    if r.item_id is null and not p_floating then continue; end if;
    if v_existing + v_roots >= 500 then exit; end if;
    insert into public.space_pin_comments (space_id, parent_id, author_id, body, x, y, item_id, off_x, off_y, resolved_at, resolved_by, edited_at, created_at)
    values (p_to, null, r.author_id, r.body, r.x, r.y, v_item, case when v_item is null then null else r.off_x end, case when v_item is null then null else r.off_y end,
            r.resolved_at, r.resolved_by, r.edited_at, r.created_at)
    returning id into v_new;
    v_map := v_map || jsonb_build_object(r.id::text, v_new);
    v_roots := v_roots + 1;
  end loop;

  -- Yanıtlar: yalnız kopyalanan bir kökün yanıtları.
  for r in
    select c.* from public.space_pin_comments c
     where c.space_id = p_from and c.parent_id is not null and v_map ? c.parent_id::text
     order by c.created_at, c.id
  loop
    insert into public.space_pin_comments (space_id, parent_id, author_id, body, edited_at, created_at)
    values (p_to, (v_map ->> r.parent_id::text)::uuid, r.author_id, r.body, r.edited_at, r.created_at);
    v_replies := v_replies + 1;
  end loop;

  return jsonb_build_object('roots', v_roots, 'replies', v_replies, 'skipped_private', v_private);
end $function$;

-- space_invitations_team_guard()
CREATE OR REPLACE FUNCTION public.space_invitations_team_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if exists (select 1 from public.spaces_with_team s where s.id = new.space_id and s.team_id is not null) then
    raise exception 'space_team_managed';
  end if;
  return new;
end $function$;

-- space_items_area_review_delete()
CREATE OR REPLACE FUNCTION public.space_items_area_review_delete()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_project uuid; v_uid uuid := auth.uid();
begin
  if pg_trigger_depth() > 1 or v_uid is null or public._team_review_flag() or public._team_sync_on() then return old; end if;
  select s.team_project_id into v_project from public.spaces_with_team s where s.id = old.space_id;
  if v_project is null then return old; end if;
  if old.kind in ('frame', 'text', 'shape') then return old; end if;
  -- Yansımayı (panodan kaldırmayı) onay kuralı bağlamaz: yalnız yerleşimi siler, içerik dosyada kalır.
  if old.file_item_id is not null then return old; end if;
  if public._team_project_role(v_project, v_uid) = 'lead' then return old; end if;
  if old.created_by is not distinct from v_uid and old.rev_state in ('draft', 'changes') then return old; end if;
  raise exception 'review_delete_forbidden';
end $function$;

-- space_items_area_review_insert()
CREATE OR REPLACE FUNCTION public.space_items_area_review_insert()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_project uuid; v_uid uuid := auth.uid(); c public.space_items;
begin
  select s.team_project_id into v_project from public.spaces_with_team s where s.id = new.space_id;
  new.rev_submitted_at := null; new.rev_submitted_by := null; new.rev_decided_at := null; new.rev_decided_by := null; new.rev_note := null;
  if v_project is null then
    new.rev_state := 'approved'; new.rev_unit := null;
    return new;
  end if;
  -- Yansıma: durumu asıl öğeden kopyalar (yansımanın kendi başına bir onay yaşamı yoktur).
  if new.file_item_id is not null then
    select * into c from public.space_items where id = new.file_item_id;
    new.rev_state := c.rev_state; new.rev_unit := c.rev_unit;
    new.rev_submitted_at := c.rev_submitted_at; new.rev_submitted_by := c.rev_submitted_by;
    new.rev_decided_at := c.rev_decided_at; new.rev_decided_by := c.rev_decided_by; new.rev_note := c.rev_note;
    return new;
  end if;
  new.rev_unit := new.source_workflow_id;
  if new.kind in ('frame', 'text', 'shape') then new.rev_state := 'approved'; return new; end if;
  if v_uid is null then new.rev_state := 'approved'; return new; end if;
  new.rev_state := case when public._team_area_review_on(new.space_id) and public._team_project_role(v_project, v_uid) is distinct from 'lead' then 'draft' else 'approved' end;
  return new;
end $function$;

-- space_items_area_review_update()
CREATE OR REPLACE FUNCTION public.space_items_area_review_update()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_project uuid; v_uid uuid := auth.uid();
begin
  -- Asıl öğeden yansımalara yayılan yazım (yalnız `space_items_file_fanout` kurar).
  if coalesce(current_setting('promptly.team_item_sync', true), '') = '1' then return new; end if;
  if (new.rev_state, new.rev_submitted_at, new.rev_submitted_by, new.rev_decided_at, new.rev_decided_by, new.rev_note, new.rev_unit)
     is distinct from (old.rev_state, old.rev_submitted_at, old.rev_submitted_by, old.rev_decided_at, old.rev_decided_by, old.rev_note, old.rev_unit)
     and not public._team_review_flag() then
    raise exception 'review_protected';
  end if;
  if public._team_review_flag() or v_uid is null then return new; end if;
  select s.team_project_id into v_project from public.spaces_with_team s where s.id = new.space_id;
  if v_project is null then return new; end if;
  if new.kind not in ('frame', 'text', 'shape')
     and (new.title, new.body, new.note) is distinct from (old.title, old.body, old.note)
     and old.rev_state in ('approved', 'pending')
     and public._team_project_role(v_project, v_uid) is distinct from 'lead' then
    raise exception 'review_content_locked';
  end if;
  return new;
end $function$;

-- space_items_file_link()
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
      insert into public.space_items (space_id, kind, x, y, w, h, z, prompt_id, media_url, media_width, media_height, is_draft, source_prompt_id,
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
  new.palette_id := c.palette_id; new.title := c.title; new.body := c.body; new.note := c.note; new.is_private := c.is_private;
  new.source_workflow_id := c.source_workflow_id; new.source_step_id := c.source_step_id; new.source_role := c.source_role; new.source_step_no := c.source_step_no;
  new.created_by := c.created_by;
  return new;
end $function$;

-- space_members_team_guard()
CREATE OR REPLACE FUNCTION public.space_members_team_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_space uuid := case when tg_op = 'DELETE' then old.space_id else new.space_id end;
begin
  if public._team_sync_on() or pg_trigger_depth() > 1 then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if exists (select 1 from public.spaces_with_team s where s.id = v_space and s.team_id is not null) then
    raise exception 'space_team_managed';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $function$;

-- space_palettes_file_main()
CREATE OR REPLACE FUNCTION public.space_palettes_file_main()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare s public.spaces_with_team; v_main uuid;
begin
  select * into s from public.spaces_with_team where id = new.space_id;
  if s.team_project_id is not null and s.team_file_id is not null and not s.team_area_main then
    v_main := public._team_file_main_area(s.team_file_id);
    if v_main is not null then new.space_id := v_main; end if;
  end if;
  return new;
end $function$;

-- space_role(uuid)
CREATE OR REPLACE FUNCTION public.space_role(p_space uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select case
    when public._space_member_expired(s.id, auth.uid()) then null
    when m.role = 'owner' then 'owner'
    when s.team_id is not null and (public._team_role(s.team_id, auth.uid()) in ('owner', 'admin') or s.team_creator_id = auth.uid()) then 'owner'
    else m.role
  end
  from public.space_members m
  join public.spaces_with_team s on s.id = m.space_id
  where m.space_id = p_space and m.user_id = auth.uid();
$function$;

-- spaces_project_link_guard()
CREATE OR REPLACE FUNCTION public.spaces_project_link_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if new.project_space_id is null then return new; end if;
  if new.kind <> 'team_library' or new.team_id is null or new.project_space_id = new.id then raise exception 'space_invalid'; end if;
  if not exists (select 1 from public.spaces_with_team p where p.id = new.project_space_id and p.team_id = new.team_id and p.kind <> 'team_library' and p.project_space_id is null) then
    raise exception 'space_invalid';
  end if;
  if exists (select 1 from public.teams t where t.library_space_id = new.id) then raise exception 'space_invalid'; end if;
  return new;
end $function$;

-- submit_report(text,uuid,text,text)
CREATE OR REPLACE FUNCTION public.submit_report(p_target_type text, p_target_id uuid, p_reason_code text, p_details text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  v_actor uuid := auth.uid();
  v_details text := nullif(btrim(coalesce(p_details, '')), '');
  v_label text;
  v_reason text;
  v_group uuid;
  v_ok boolean := false;
  v_id uuid := gen_random_uuid();
begin
  if v_actor is null then
    raise exception 'not_authenticated';
  end if;
  if p_target_type is null or p_target_id is null or coalesce(array_length(public._report_reasons_for(p_target_type), 1), 0) = 0 then
    raise exception 'report_target_not_found';
  end if;
  if p_reason_code is null or not (p_reason_code = any (public._report_reasons_for(p_target_type))) then
    raise exception 'invalid_report_reason';
  end if;
  if v_details is not null and char_length(v_details) > 1000 then
    raise exception 'details_too_long';
  end if;
  if p_reason_code = 'other' and (v_details is null or char_length(v_details) < 3) then
    raise exception 'details_required';
  end if;
  v_label := public._report_reason_label(p_reason_code);

  -- Hedef: çağıranın kendi RLS'i altında okunabilir olmalı (göremediğin içeriği şikâyet edemezsin; varlığı da sızmaz).
  if p_target_type = 'community_post' then
    select community_id into v_group from public.community_posts where id = p_target_id;
    if v_group is null then raise exception 'report_target_not_found'; end if;
    return public.report_community_content(v_group, 'post', p_target_id, v_label, p_reason_code, v_details);
  elsif p_target_type = 'chat_message' then
    select conversation_id into v_group from public.messages where id = p_target_id;
    if v_group is null then raise exception 'report_target_not_found'; end if;
    -- Ekip kanalı mesajı: site moderatörlerine DEĞİL ekip yönetimine gider (özel kanal içeriği ekip dışına çıkmaz).
    if exists (select 1 from public.conversations c where c.id = v_group and c.kind = 'team_channel') then
      return public.team_report_message(p_target_id, p_reason_code, v_details);
    end if;
    return public.report_community_content(v_group, 'message', p_target_id, v_label, p_reason_code, v_details);
  end if;

  v_ok := case p_target_type
    when 'prompt' then exists (select 1 from public.prompts where id = p_target_id)
    when 'request' then exists (select 1 from public.prompt_requests where id = p_target_id)
    when 'workflow' then exists (select 1 from public.workflows where id = p_target_id)
    when 'preset' then exists (select 1 from public.presets where id = p_target_id)
    when 'skill' then exists (select 1 from public.skills where id = p_target_id)
    when 'comment' then exists (select 1 from public.prompt_comments where id = p_target_id)
    when 'user' then exists (select 1 from public.profiles where id = p_target_id)
    when 'message' then exists (select 1 from public.messages where id = p_target_id)
    when 'story' then exists (select 1 from public.stories where id = p_target_id)
    when 'space' then exists (select 1 from public.spaces_with_team where id = p_target_id)
    when 'quote' then exists (select 1 from public.content_quotes where id = p_target_id)
    when 'community' then exists (select 1 from public.community_cards(array[p_target_id]))
    -- Ekip: yalnız ekibin ÜYESİ (sahip hariç: kendi ekibini şikâyet edemez) şikâyet edebilir; üyelik satırı çağıranın kendi RLS'inden okunur
    -- (`_team_role` istemciye kapalıdır); üye olmayan için ekibin varlığı sızmaz.
    when 'team' then exists (select 1 from public.team_members tm where tm.team_id = p_target_id and tm.user_id = v_actor and tm.role <> 'owner')
    else false
  end;
  if not v_ok then
    raise exception 'report_target_not_found';
  end if;

  v_reason := v_label || case when v_details is not null then E'\n' || v_details else '' end;
  -- Yazma kapısı: `reports` INSERT politikası bu işlem-yerel işareti ister; istemci tabloya doğrudan yazarsa işaret yoktur ve reddedilir.
  perform set_config('promptly.submit_report', '1', true);
  begin
    insert into public.reports (id, reporter_id, target_type, target_id, reason, reason_code, details)
    values (v_id, v_actor, p_target_type, p_target_id, v_reason, p_reason_code, v_details);
  exception when unique_violation then
    perform set_config('promptly.submit_report', '', true);
    raise exception 'report_duplicate';
  end;
  perform set_config('promptly.submit_report', '', true);
  return v_id;
end;
$function$;

-- team_access_overview(uuid)
CREATE OR REPLACE FUNCTION public.team_access_overview(p_team uuid)
 RETURNS TABLE(space_id uuid, title text, kind text, is_library boolean, mode text, member_count integer, guest_count integer, entry_count integer, creator_name text, updated_at timestamp with time zone, archived_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  perform public._team_require(p_team, 'manage_members');
  return query
  select s.id, s.title, s.kind, t.library_space_id = s.id, s.team_access_mode,
         (select count(*)::integer from public.space_members m where m.space_id = s.id),
         (select count(*)::integer from public.space_members m join public.team_members tm on tm.team_id = p_team and tm.user_id = m.user_id and tm.role = 'guest' where m.space_id = s.id),
         (select count(*)::integer from public.team_access a where a.space_id = s.id),
         (select coalesce(nullif(p.display_name, ''), p.username) from public.profiles p where p.id = s.team_creator_id), s.updated_at, s.archived_at
    from public.spaces_with_team s join public.teams t on t.id = s.team_id
   where s.team_id = p_team and s.project_space_id is null
   order by s.archived_at is not null, (t.library_space_id = s.id) desc, s.updated_at desc;
end $function$;

-- team_area_info(uuid)
CREATE OR REPLACE FUNCTION public.team_area_info(p_space uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare s public.spaces_with_team; v_role text;
begin
  select * into s from public.spaces_with_team where id = p_space;
  if not found or s.team_project_id is null then return null; end if;
  v_role := public._team_project_role(s.team_project_id, auth.uid());
  if v_role is null then return null; end if;
  return jsonb_build_object(
    'space_id', s.id, 'team_id', s.team_id, 'project_id', s.team_project_id, 'file_id', s.team_file_id, 'is_main', s.team_area_main, 'my_role', v_role,
    'project_title', (select p.title from public.team_projects p where p.id = s.team_project_id),
    'file_title', (select f.title from public.team_files f where f.id = s.team_file_id),
    'review_required', case when s.team_file_id is not null then (select f.review_required from public.team_files f where f.id = s.team_file_id)
                            else (select p.review_default from public.team_projects p where p.id = s.team_project_id) end);
end $function$;

-- team_attach_content(uuid,text,uuid,uuid)
CREATE OR REPLACE FUNCTION public.team_attach_content(p_file uuid, p_type text, p_id uuid, p_board uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  f public.team_files;
  v_uid uuid;
  v_main uuid;
  v_team_file uuid;
  v_ok boolean := false;
  v_canon uuid;
  v_existing boolean := false;
  v_mirror uuid;
  b public.spaces_with_team;
begin
  select * into f from public.team_files where id = p_file;
  if not found then raise exception 'project_not_found'; end if;
  v_uid := public._team_project_require(f.project_id, 'edit');
  perform public._assert_can_act(true);
  perform public._rate_limit('team_attach_content', 200, interval '1 hour');
  if f.archived_at is not null or exists (select 1 from public.team_projects pr where pr.id = f.project_id and pr.archived_at is not null) then raise exception 'project_archived'; end if;
  if coalesce(p_type, '') not in ('prompt', 'request', 'workflow', 'preset') then raise exception 'project_invalid'; end if;
  v_main := public._team_file_main_area(p_file);
  if v_main is null then raise exception 'project_not_found'; end if;

  if p_type = 'prompt' then
    select p.team_file_id, (p.status = 'published' and p.community_id is null and (p.team_file_id = p_file or (p.team_file_id is null and p.visibility = 'public')))
      into v_team_file, v_ok from public.prompts p where p.id = p_id;
  elsif p_type = 'request' then
    select r.team_file_id, (not r.is_draft and r.community_id is null and (r.team_file_id = p_file or (r.team_file_id is null and r.visibility = 'public')))
      into v_team_file, v_ok from public.prompt_requests r where r.id = p_id;
  elsif p_type = 'workflow' then
    select w.team_file_id, (w.status = 'published' and w.community_id is null and (w.team_file_id = p_file or (w.team_file_id is null and w.visibility = 'public')))
      into v_team_file, v_ok from public.workflows w where w.id = p_id;
  else
    select x.team_file_id, (x.status = 'published' and x.community_id is null and (x.team_file_id = p_file or (x.team_file_id is null and x.visibility = 'public')))
      into v_team_file, v_ok from public.presets x where x.id = p_id;
  end if;
  if not coalesce(v_ok, false) then raise exception 'space_source_unavailable'; end if;

  if p_board is not null then
    select * into b from public.spaces_with_team where id = p_board;
    if not found or b.team_file_id is distinct from p_file or b.team_area_main or b.team_project_id is distinct from f.project_id then raise exception 'project_invalid'; end if;
  end if;

  select i.id into v_canon from public.space_items i
   where i.space_id = v_main and i.file_item_id is null
     and ((p_type = 'prompt' and i.kind = 'prompt' and not i.is_draft and i.prompt_id = p_id)
          or (p_type <> 'prompt' and i.kind = 'content' and i.content_type = p_type and i.content_id = p_id))
     and (i.rev_state = 'approved' or public._team_item_visible(i.space_id, i.rev_state, i.created_by))
   limit 1;
  v_existing := v_canon is not null;
  if v_canon is null then
    if p_type = 'prompt' then
      insert into public.space_items (space_id, kind, prompt_id, created_by) values (v_main, 'prompt', p_id, v_uid) returning id into v_canon;
    else
      insert into public.space_items (space_id, kind, content_type, content_id, created_by, w, h) values (v_main, 'content', p_type, p_id, v_uid, 280, 160) returning id into v_canon;
    end if;
  end if;
  if p_board is not null then
    select m.id into v_mirror from public.space_items m where m.space_id = p_board and m.file_item_id = v_canon;
    if v_mirror is null then
      insert into public.space_items (space_id, kind, file_item_id, w, h, created_by)
      select p_board, i.kind, i.id, i.w, i.h, i.created_by from public.space_items i where i.id = v_canon
      returning id into v_mirror;
    end if;
  end if;
  return jsonb_build_object('item_id', v_canon, 'board_item_id', v_mirror, 'existing', v_existing);
end $function$;

-- team_board_place_items(uuid,uuid[],real,real)
CREATE OR REPLACE FUNCTION public.team_board_place_items(p_board uuid, p_items uuid[], p_x real DEFAULT NULL::real, p_y real DEFAULT NULL::real)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  s public.spaces_with_team;
  v_uid uuid;
  v_main uuid;
  c public.space_items;
  v_id uuid;
  v_new uuid;
  v_ids uuid[] := '{}';
  v_placed integer := 0;
  v_skipped integer := 0;
  v_i integer := 0;
  v_z integer;
  v_bx real := coalesce(p_x, 0);
  v_by real := coalesce(p_y, 0);
begin
  select * into s from public.spaces_with_team where id = p_board;
  if not found or s.team_project_id is null or s.team_area_main or s.team_file_id is null then raise exception 'project_invalid'; end if;
  v_uid := public._team_project_require(s.team_project_id, 'edit');
  perform public._assert_can_act(true);
  perform public._rate_limit('team_board_place', 120, interval '1 hour');
  if exists (select 1 from public.team_projects pr where pr.id = s.team_project_id and pr.archived_at is not null) then raise exception 'project_archived'; end if;
  if p_items is null or cardinality(p_items) not between 1 and 200 then raise exception 'space_invalid'; end if;
  v_main := public._team_file_main_area(s.team_file_id);
  select coalesce(max(z), 0) into v_z from public.space_items where space_id = p_board;
  foreach v_id in array p_items loop
    select i.* into c from public.space_items i where i.id = coalesce((select m.file_item_id from public.space_items m where m.id = v_id), v_id) and i.file_item_id is null;
    if not found or c.space_id is distinct from v_main or not public._team_file_kind(c.kind, c.attached_item_id)
       or not (c.rev_state = 'approved' or public._team_item_visible(c.space_id, c.rev_state, c.created_by))
       or exists (select 1 from public.space_items m where m.space_id = p_board and m.file_item_id = c.id) then
      v_skipped := v_skipped + 1;
      continue;
    end if;
    v_z := v_z + 1;
    insert into public.space_items (space_id, kind, x, y, w, h, z, file_item_id, color, created_by)
    values (p_board, c.kind, v_bx + (v_i % 4) * (c.w + 24), v_by + (v_i / 4) * (c.h + 24), c.w, c.h, v_z, c.id, c.color, c.created_by)
    returning id into v_new;
    v_ids := v_ids || v_new;
    v_placed := v_placed + 1;
    v_i := v_i + 1;
  end loop;
  return jsonb_build_object('placed', v_placed, 'skipped', v_skipped, 'ids', to_jsonb(v_ids));
end $function$;

-- team_create_board(uuid,text,uuid)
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
  update public.spaces set team_board_position = coalesce((select max(s2.team_board_position) + 1 from public.spaces_with_team s2
                                                           where s2.team_project_id = p_project and s2.team_file_id = p_file and not s2.team_area_main and s2.id <> v_id), 0)
   where id = v_id;
  return v_id;
end $function$;

-- team_create_board_in_group(uuid,text)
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
    update public.spaces set team_board_group_id = v_group, team_board_position = 0 where id = p_from;
  end if;
  v_id := public._team_area_make(v_project, s.team_file_id, p_title, false, v_uid);
  update public.spaces set team_board_group_id = v_group,
         team_board_position = coalesce((select max(x.team_board_position) + 1 from public.spaces_with_team x where x.team_board_group_id = v_group and x.id <> v_id), 0)
   where id = v_id;
  return v_id;
end $function$;

-- team_create_channel(uuid,text,text,text,uuid,text,text,jsonb)
CREATE OR REPLACE FUNCTION public.team_create_channel(p_team uuid, p_name text, p_description text DEFAULT ''::text, p_mode text DEFAULT 'open'::text, p_space uuid DEFAULT NULL::uuid, p_posting text DEFAULT 'members'::text, p_notify text DEFAULT 'mentions'::text, p_entries jsonb DEFAULT '[]'::jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_uid uuid := public._team_require(p_team, 'manage_channels');
  v_name text := public._team_channel_name(p_name);
  v_id uuid;
begin
  perform public._assert_can_act(true);
  perform public._rate_limit('team_channel_create', 30, interval '1 hour');
  if v_name !~ '^[a-z0-9][a-z0-9-]{0,39}$' or char_length(coalesce(p_description, '')) > 200
     or coalesce(p_mode, '') not in ('open', 'private', 'space') or coalesce(p_posting, '') not in ('members', 'admins')
     or coalesce(p_notify, '') not in ('all', 'mentions', 'none') then
    raise exception 'channel_invalid';
  end if;
  if (p_mode = 'space') <> (p_space is not null) then raise exception 'channel_invalid'; end if;
  if p_mode = 'space' and not exists (select 1 from public.spaces_with_team s where s.id = p_space and s.team_id = p_team) then raise exception 'channel_invalid'; end if;
  if p_mode <> 'private' and jsonb_array_length(coalesce(p_entries, '[]'::jsonb)) > 0 then raise exception 'channel_invalid'; end if;
  if exists (select 1 from public.team_channels c where c.team_id = p_team and c.project_id is null and lower(c.name) = v_name) then raise exception 'channel_name_taken'; end if;
  if p_mode <> 'space' and (select count(*) from public.team_channels c where c.team_id = p_team and c.project_id is null and c.archived_at is null and c.mode <> 'space') >= 50 then raise exception 'team_channel_limit'; end if;
  if p_mode = 'space' and (select count(*) from public.team_channels c where c.team_id = p_team and c.project_id is null and c.archived_at is null and c.mode = 'space') >= 50 then raise exception 'team_channel_limit'; end if;

  perform set_config('promptly.team_sync', '1', true);
  v_id := public._team_make_channel(p_team, v_name, btrim(coalesce(p_description, '')), p_mode, p_space, p_posting, p_notify, false,
                                    coalesce((select max(position) + 1 from public.team_channels where team_id = p_team), 0), v_uid);
  if p_mode = 'private' then
    perform public._team_channel_entries(v_id, p_team, p_entries, v_uid);
  end if;
  perform public._team_sync_channel(v_id);
  perform set_config('promptly.team_sync', '', true);
  perform public._team_audit(p_team, 'channel', 'channel_created', v_name, jsonb_build_object('mode', p_mode));
  return v_id;
end $function$;

-- team_create_project_channel(uuid)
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
  if s.kind = 'team_library' or s.project_space_id is not null or s.archived_at is not null then raise exception 'space_invalid'; end if;
  if not (public._team_can(s.team_id, v_uid, 'manage_channels') or s.team_creator_id = v_uid or public._team_space_cap(p_space, v_uid, 'manage')) then
    raise exception 'team_forbidden';
  end if;
  perform public._assert_can_act(true);
  perform public._rate_limit('team_channel_create', 30, interval '1 hour');
  if exists (select 1 from public.team_channels c where c.space_id = p_space and c.archived_at is null) then raise exception 'project_channel_exists'; end if;
  if (select count(*) from public.team_channels c where c.team_id = s.team_id and c.mode = 'space' and c.archived_at is null) >= 50 then raise exception 'team_channel_limit'; end if;
  return public._team_project_channel(s.team_id, p_space, s.title, v_uid);
end $function$;

-- team_create_space(uuid,text,text,text,text[],text,boolean)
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
  if (select count(*) from public.spaces_with_team s where s.team_id = p_team and s.archived_at is null and s.project_space_id is null) >= 50 then raise exception 'team_space_limit'; end if;
  select m.user_id into v_owner from public.team_members m where m.team_id = p_team and m.role = 'owner';
  perform set_config('promptly.team_sync', '1', true);
  insert into public.spaces (owner_id, title, description, kind, visibility, team_id, team_creator_id, team_access_mode, updated_by)
  values (v_owner, btrim(p_title), coalesce(p_description, ''), p_kind, 'private', p_team, v_uid, p_mode, v_uid)
  returning id into v_id;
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

-- team_delete_board(uuid)
CREATE OR REPLACE FUNCTION public.team_delete_board(p_space uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_project uuid := public._team_area_project(p_space); s public.spaces_with_team;
begin
  if v_project is null then raise exception 'project_not_found'; end if;
  perform public._team_project_require(v_project, 'lead');
  select * into s from public.spaces_with_team where id = p_space;
  if s.team_area_main then raise exception 'project_invalid'; end if;
  perform public._team_audit(s.team_id, 'access', 'board_deleted', s.title);
  perform set_config('promptly.team_sync', '1', true);
  delete from public.spaces where id = p_space;
  perform set_config('promptly.team_sync', '', true);
  perform public._team_board_group_tidy(s.team_board_group_id);
end $function$;

-- team_file_set_review(uuid,boolean)
CREATE OR REPLACE FUNCTION public.team_file_set_review(p_file uuid, p_on boolean)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare f public.team_files; pr public.team_projects; v_left integer;
begin
  select * into f from public.team_files where id = p_file for update;
  if not found then raise exception 'project_not_found'; end if;
  perform public._team_project_require(f.project_id, 'lead');
  select * into pr from public.team_projects where id = f.project_id;
  update public.team_files set review_required = coalesce(p_on, true) where id = p_file;
  select count(*)::integer into v_left from public.space_items i join public.spaces_with_team s on s.id = i.space_id
   where s.team_file_id = p_file and i.rev_state <> 'approved' and public._team_item_visible(i.space_id, i.rev_state, i.created_by);
  perform public._team_audit(pr.team_id, 'approval', 'file_review_toggled', f.title, jsonb_build_object('project', pr.title, 'on', coalesce(p_on, true), 'unapproved', v_left));
  return v_left;
end $function$;

-- team_insights(uuid,integer)
CREATE OR REPLACE FUNCTION public.team_insights(p_team uuid, p_days integer DEFAULT 30)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  t public.teams;
  v_days integer := greatest(7, least(coalesce(p_days, 30), 90));
  v_from date := (now() at time zone 'utc')::date - (greatest(7, least(coalesce(p_days, 30), 90)) - 1);
  v_prev_from date := (now() at time zone 'utc')::date - (2 * greatest(7, least(coalesce(p_days, 30), 90)) - 1);
  v_areas uuid[];
  v_added integer; v_added_prev integer;
  v_med numeric; v_med_prev numeric;
  v_contrib integer; v_contrib_prev integer;
begin
  perform public._team_require(p_team, 'view_audit');
  select * into t from public.teams where id = p_team;
  select coalesce(array_agg(s.id), '{}') into v_areas from public.spaces_with_team s where s.team_id = p_team and s.kind = 'team_area';
  select count(*) into v_added from (select * from public.space_items where file_item_id is null) i where i.space_id = any (v_areas) and i.created_at::date >= v_from;
  select count(*) into v_added_prev from (select * from public.space_items where file_item_id is null) i where i.space_id = any (v_areas) and i.created_at::date >= v_prev_from and i.created_at::date < v_from;
  select (percentile_cont(0.5) within group (order by extract(epoch from i.rev_decided_at - i.rev_submitted_at) / 3600.0))::numeric into v_med
    from (select * from public.space_items where file_item_id is null) i where i.space_id = any (v_areas) and i.rev_state = 'approved' and i.rev_submitted_at is not null and i.rev_decided_at > i.rev_submitted_at and i.rev_decided_at::date >= v_from;
  select (percentile_cont(0.5) within group (order by extract(epoch from i.rev_decided_at - i.rev_submitted_at) / 3600.0))::numeric into v_med_prev
    from (select * from public.space_items where file_item_id is null) i where i.space_id = any (v_areas) and i.rev_state = 'approved' and i.rev_submitted_at is not null and i.rev_decided_at > i.rev_submitted_at
     and i.rev_decided_at::date >= v_prev_from and i.rev_decided_at::date < v_from;
  select count(distinct coalesce(i.updated_by, i.created_by)) into v_contrib from (select * from public.space_items where file_item_id is null) i where i.space_id = any (v_areas) and i.updated_at::date >= v_from;
  select count(distinct coalesce(i.updated_by, i.created_by)) into v_contrib_prev from (select * from public.space_items where file_item_id is null) i where i.space_id = any (v_areas) and i.updated_at::date >= v_prev_from and i.updated_at::date < v_from;
  return jsonb_build_object(
    'days', v_days,
    'added', v_added, 'added_prev', v_added_prev,
    'approval_hours', v_med, 'approval_hours_prev', v_med_prev,
    'contributors', v_contrib, 'contributors_prev', v_contrib_prev, 'members', t.member_count,
    'projects', (select count(*) from public.team_projects p where p.team_id = p_team and p.archived_at is null),
    'daily', coalesce((select jsonb_agg(jsonb_build_object('day', d::date, 'n', coalesce(c.n, 0)) order by d)
                         from generate_series(v_from, (now() at time zone 'utc')::date, interval '1 day') d
                         left join (select i.created_at::date as day, count(*)::integer as n from (select * from public.space_items where file_item_id is null) i
                                     where i.space_id = any (v_areas) and i.created_at::date >= v_from group by 1) c on c.day = d::date), '[]'::jsonb),
    'alerts', jsonb_build_object(
      'pending', (select count(*) from (select * from public.space_items where file_item_id is null) i where i.space_id = any (v_areas) and i.rev_state = 'pending'),
      'oldest_pending_days', (select extract(day from now() - min(i.rev_submitted_at))::integer from (select * from public.space_items where file_item_id is null) i where i.space_id = any (v_areas) and i.rev_state = 'pending'),
      'changes', (select count(*) from (select * from public.space_items where file_item_id is null) i where i.space_id = any (v_areas) and i.rev_state = 'changes')),
    'top', coalesce((
      select jsonb_agg(jsonb_build_object('id', x.id, 'title', x.title, 'added', x.added, 'pending', x.pending) order by x.added desc, x.title)
        from (select p.id, p.title,
                     (select count(*)::integer from (select * from public.space_items where file_item_id is null) i join public.spaces_with_team s on s.id = i.space_id
                       where s.team_project_id = p.id and i.created_at::date >= v_from) as added,
                     (select count(*)::integer from (select * from public.space_items where file_item_id is null) i join public.spaces_with_team s on s.id = i.space_id
                       where s.team_project_id = p.id and i.rev_state = 'pending') as pending
                from public.team_projects p where p.team_id = p_team and p.archived_at is null order by 3 desc, p.title limit 8) x
       where x.added > 0 or x.pending > 0), '[]'::jsonb));
end $function$;

-- team_link_space_group(uuid,uuid)
CREATE OR REPLACE FUNCTION public.team_link_space_group(p_space_group uuid, p_team_group uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_team uuid;
begin
  select s.team_id into v_team from public.space_groups g join public.spaces_with_team s on s.id = g.space_id where g.id = p_space_group;
  if v_team is null then raise exception 'space_not_found'; end if;
  perform public._team_require(v_team, 'manage_groups');
  if p_team_group is not null and not exists (select 1 from public.team_groups tg where tg.id = p_team_group and tg.team_id = v_team) then raise exception 'space_invalid'; end if;
  update public.space_groups set team_group_id = p_team_group where id = p_space_group;
  perform public._team_audit(v_team, 'group', 'folder_linked', (select name from public.space_groups where id = p_space_group));
end $function$;

-- team_list_channels(uuid)
CREATE OR REPLACE FUNCTION public.team_list_channels(p_team uuid)
 RETURNS TABLE(id uuid, name text, description text, mode text, space_id uuid, space_title text, posting_policy text, notify_default text, is_default boolean, "position" integer, archived_at timestamp with time zone, unread_count integer, muted boolean, notify_level text, last_message_at timestamp with time zone, member_count integer, can_post boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select tc.id, tc.name, tc.description, tc.mode, tc.space_id, s.title, tc.posting_policy, tc.notify_default, tc.is_default, tc.position, tc.archived_at,
         coalesce((select u.unread_count from public.group_unread_counts(array[tc.id]) u), 0),
         m.muted_at is not null, coalesce(m.team_notify_level, tc.notify_default), c.last_message_at,
         (select count(*)::integer from public.conversation_members x where x.conversation_id = tc.id),
         public.can_send_message(tc.id)
    from public.team_channels tc
    join public.conversation_members m on m.conversation_id = tc.id and m.user_id = auth.uid()
    join public.conversations c on c.id = tc.id
    left join public.spaces_with_team s on s.id = tc.space_id and public.can_read_space(s.id)
   where tc.team_id = p_team and public._team_role(tc.team_id, auth.uid()) is not null
   order by tc.archived_at is not null, tc.is_default desc, tc.position, tc.name
$function$;

-- team_list_groups(uuid)
CREATE OR REPLACE FUNCTION public.team_list_groups(p_team uuid)
 RETURNS TABLE(id uuid, name text, tone text, lead_id uuid, lead_name text, leads_approve boolean, member_count integer, member_ids uuid[], spaces jsonb, folders jsonb)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_role text := public._team_role(p_team, auth.uid());
begin
  if v_role is null or v_role = 'guest' then raise exception 'team_not_found'; end if;
  return query
  select g.id, g.name, g.tone, g.lead_id, (select coalesce(nullif(p.display_name, ''), p.username) from public.profiles p where p.id = g.lead_id), g.leads_approve,
         (select count(*)::integer from public.team_group_members gm where gm.group_id = g.id),
         coalesce((select array_agg(gm.user_id) from public.team_group_members gm where gm.group_id = g.id), '{}'),
         case when public._team_can(p_team, auth.uid(), 'manage_groups') then
           coalesce((select jsonb_agg(jsonb_build_object('space_id', s.id, 'title', s.title, 'level', a.level) order by s.title)
                       from public.team_access a join public.spaces_with_team s on s.id = a.space_id where a.subject_type = 'group' and a.subject_id = g.id), '[]'::jsonb)
         else '[]'::jsonb end,
         coalesce((select jsonb_agg(jsonb_build_object('space_group_id', sg.id, 'name', sg.name, 'prompts', (select count(*) from public.space_items i where i.group_id = sg.id and i.kind = 'prompt' and i.is_draft)) order by sg.name)
                     from public.space_groups sg where sg.team_group_id = g.id), '[]'::jsonb)
    from public.team_groups g where g.team_id = p_team order by g.name;
end $function$;

-- team_list_guests(uuid)
CREATE OR REPLACE FUNCTION public.team_list_guests(p_team uuid)
 RETURNS TABLE(user_id uuid, username text, display_name text, avatar_url text, guest_org text, guest_until timestamp with time zone, joined_at timestamp with time zone, expired boolean, spaces jsonb, channels jsonb)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  perform public._team_require(p_team, 'invite_guests');
  return query
  select m.user_id, p.username, p.display_name, p.avatar_url, m.guest_org, m.guest_until, m.joined_at, m.guest_until <= now(),
         coalesce((select jsonb_agg(jsonb_build_object('space_id', s.id, 'title', s.title, 'role', sm.role) order by s.title)
                     from public.space_members sm join public.spaces_with_team s on s.id = sm.space_id where s.team_id = p_team and sm.user_id = m.user_id), '[]'::jsonb),
         coalesce((select jsonb_agg(jsonb_build_object('channel_id', tc.id, 'name', tc.name) order by tc.name)
                     from public.conversation_members cm join public.team_channels tc on tc.id = cm.conversation_id where tc.team_id = p_team and cm.user_id = m.user_id), '[]'::jsonb)
    from public.team_members m join public.profiles p on p.id = m.user_id
   where m.team_id = p_team and m.role = 'guest'
   order by m.guest_until;
end $function$;

-- team_list_spaces(uuid,integer,integer)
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
         exists (select 1 from public.teams t where t.id = s.team_id and t.library_space_id = s.id)
    from public.spaces_with_team s
    join public.space_members m on m.space_id = s.id and m.user_id = auth.uid()
    left join public.profiles op on op.id = s.owner_id
    left join public.space_user_state us on us.space_id = s.id and us.user_id = auth.uid()
   where s.team_id = p_team and s.project_space_id is null
   order by s.archived_at is not null, (s.id = (select t.library_space_id from public.teams t where t.id = p_team)) desc, s.updated_at desc, s.id
   limit greatest(1, least(coalesce(p_limit, 50), 60)) offset greatest(0, coalesce(p_offset, 0))
$function$;

-- team_member_content_summary(uuid,uuid)
CREATE OR REPLACE FUNCTION public.team_member_content_summary(p_team uuid, p_user uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  perform public._team_require(p_team, 'manage_members');
  return jsonb_build_object(
    'prompts', (select count(*) from public.space_items i join public.spaces_with_team s on s.id = i.space_id where s.team_id = p_team and i.created_by = p_user and i.kind = 'prompt'),
    'items', (select count(*) from public.space_items i join public.spaces_with_team s on s.id = i.space_id where s.team_id = p_team and i.created_by = p_user and i.kind <> 'prompt'),
    'variables', (select count(*) from public.team_variables v where v.team_id = p_team and v.updated_by = p_user),
    'personal', (select count(*) from public.prompts p where p.author_id = p_user and p.community_id is null and p.visibility = 'private'));
end $function$;

-- team_my_space_levels(uuid)
CREATE OR REPLACE FUNCTION public.team_my_space_levels(p_team uuid)
 RETURNS TABLE(space_id uuid, level text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select x.id, x.lvl
    from (select s.id, public._team_space_access_level(s.id, auth.uid()) as lvl
            from public.spaces_with_team s
           where s.team_id = p_team and auth.uid() is not null and public._team_role(p_team, auth.uid()) is not null) x
   where x.lvl is not null
$function$;

-- team_project_get(uuid)
CREATE OR REPLACE FUNCTION public.team_project_get(p_project uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_uid uuid := public._team_project_require(p_project, 'view');
  pr public.team_projects;
  v_role text := public._team_project_role(p_project, v_uid);
begin
  select * into pr from public.team_projects where id = p_project;
  return jsonb_build_object(
    'project', jsonb_build_object('id', pr.id, 'team_id', pr.team_id, 'title', pr.title, 'description', pr.description, 'tone', pr.tone,
                                  'access_mode', pr.access_mode, 'base_role', pr.base_role, 'review_default', pr.review_default,
                                  'archived_at', pr.archived_at, 'created_at', pr.created_at),
    'my_role', v_role,
    'main_area_id', (select s.id from public.spaces_with_team s where s.team_project_id = p_project and s.team_file_id is null and s.team_area_main),
    'channel_id', (select tc.id from public.team_channels tc where tc.project_id = p_project and tc.project_main),
    'item_count', (select coalesce(sum(public._team_area_item_count(s.id)), 0)::integer from public.spaces_with_team s where s.team_project_id = p_project and s.team_file_id is null),
    'pending_count', case when v_role = 'lead' then (select coalesce(sum(public._team_area_item_count(s.id, 'pending')), 0)::integer from public.spaces_with_team s
                                                      where s.team_project_id = p_project and (s.team_area_main or s.team_file_id is null)) end,
    'files', coalesce((select jsonb_agg(jsonb_build_object(
                         'id', f.id, 'title', f.title, 'position', f.position, 'review_required', f.review_required,
                         'main_area_id', (select s.id from public.spaces_with_team s where s.team_file_id = f.id and s.team_area_main),
                         'item_count', (select coalesce(sum(public._team_area_item_count(s.id)), 0)::integer from public.spaces_with_team s where s.team_file_id = f.id and s.team_area_main),
                         'board_count', (select count(*)::integer from public.spaces_with_team s where s.team_file_id = f.id and not s.team_area_main),
                         'pending_count', case when v_role = 'lead' then (select coalesce(sum(public._team_area_item_count(s.id, 'pending')), 0)::integer from public.spaces_with_team s where s.team_file_id = f.id and s.team_area_main) end)
                       order by f.position, f.created_at)
                       from public.team_files f where f.project_id = p_project and f.archived_at is null), '[]'::jsonb),
    'boards', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'title', s.title, 'file_id', s.team_file_id, 'item_count', public._team_area_item_count(s.id), 'position', s.team_board_position, 'group_id', s.team_board_group_id) order by s.team_board_position, s.created_at)
                          from public.spaces_with_team s where s.team_project_id = p_project and not s.team_area_main), '[]'::jsonb),
    'areas', coalesce((select jsonb_agg(jsonb_build_object(
                         'id', s.id, 'title', s.title, 'file_id', s.team_file_id, 'is_main', s.team_area_main, 'position', s.team_board_position, 'group_id', s.team_board_group_id,
                         'item_count', public._team_area_item_count(s.id),
                         'updated_at', greatest(s.updated_at, coalesce((select max(i.updated_at) from public.space_items i where i.space_id = s.id), s.updated_at)),
                         'pending_count', case when v_role = 'lead' and (s.team_area_main or s.team_file_id is null) then public._team_area_item_count(s.id, 'pending') end,
                         'open_comments', (select count(*)::integer from public.space_pin_comments c
                                            where c.space_id = s.id and c.parent_id is null and c.resolved_at is null
                                              and (c.item_id is null or exists (select 1 from public.space_items ci where ci.id = c.item_id and public._team_row_visible(ci.space_id, ci.file_item_id, ci.rev_state, ci.created_by)))))
                       order by s.team_area_main desc, s.team_board_position, s.created_at)
                         from public.spaces_with_team s where s.team_project_id = p_project), '[]'::jsonb),
    'groups', coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'title', g.title, 'file_id', g.file_id,
                          'board_count', (select count(*)::integer from public.spaces_with_team s where s.team_board_group_id = g.id))
                          order by g.created_at) from public.team_board_groups g where g.project_id = p_project), '[]'::jsonb),
    'people', (
      select coalesce(jsonb_agg(jsonb_build_object('type', q.type, 'id', q.id, 'name', q.name, 'username', q.username, 'avatar_url', q.avatar_url,
                                                   'role', q.role, 'implicit', q.implicit, 'member_count', q.member_count)
                               order by public._team_project_rank(q.role) desc, lower(q.name)), '[]'::jsonb)
        from (
          select 'member'::text as type, a.subject_id as id, coalesce(p.display_name, p.username) as name, p.username, p.avatar_url, a.role, false as implicit, null::integer as member_count
            from public.team_project_access a join public.profiles p on p.id = a.subject_id
           where a.project_id = p_project and a.subject_type = 'member'
             and coalesce(public._team_role(pr.team_id, a.subject_id), '') not in ('owner', 'admin')
          union all
          select 'group', a.subject_id, g.name, null, null, a.role, false, (select count(*)::integer from public.team_group_members gm where gm.group_id = g.id)
            from public.team_project_access a join public.team_groups g on g.id = a.subject_id
           where a.project_id = p_project and a.subject_type = 'group'
          union all
          select 'member', m.user_id, coalesce(p.display_name, p.username), p.username, p.avatar_url, 'lead', true, null
            from public.team_members m join public.profiles p on p.id = m.user_id
           where m.team_id = pr.team_id and m.role in ('owner', 'admin')
        ) q),
    'variables', coalesce((select jsonb_agg(jsonb_build_object('id', v.id, 'file_id', v.file_id, 'name', v.name, 'value', v.value) order by v.file_id nulls first, lower(v.name))
                             from public.team_variables v where v.project_id = p_project), '[]'::jsonb));
end $function$;

-- team_project_todos()
CREATE OR REPLACE FUNCTION public.team_project_todos()
 RETURNS TABLE(team_id uuid, team_name text, team_slug text, project_id uuid, project_title text, kind text, n integer, href text, at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_uid uuid := auth.uid(); r record; v_n integer; v_at timestamptz;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  for r in select p.id as pid, p.title as ptitle, t.id as tid, t.name as tname, t.slug as tslug
             from public.team_projects p join public.teams t on t.id = p.team_id
            where p.archived_at is null and public._team_project_role(p.id, v_uid) is not null order by t.name, p.created_at loop
    if public._team_project_role(r.pid, v_uid) = 'lead' then
      select count(*)::integer, max(i.rev_submitted_at) into v_n, v_at
        from public.space_items i join public.spaces_with_team s on s.id = i.space_id
       where s.team_project_id = r.pid and i.rev_state = 'pending' and i.file_item_id is null;
      v_n := v_n + (select count(*)::integer from public.space_item_proposals pp join public.spaces_with_team s on s.id = pp.space_id where s.team_project_id = r.pid and pp.state = 'pending');
      if v_n > 0 then
        return query select r.tid, r.tname, r.tslug, r.pid, r.ptitle, 'review'::text, v_n, '/teams/local?id=' || r.tid || '&tab=projects&project=' || r.pid || '&review=1', coalesce(v_at, now());
      end if;
    end if;
    select count(*)::integer, max(i.rev_decided_at) into v_n, v_at
      from public.space_items i join public.spaces_with_team s on s.id = i.space_id
     where s.team_project_id = r.pid and i.rev_state = 'changes' and i.created_by = v_uid and i.file_item_id is null;
    if v_n > 0 then
      return query select r.tid, r.tname, r.tslug, r.pid, r.ptitle, 'changes'::text, v_n, '/teams/local?id=' || r.tid || '&tab=projects&project=' || r.pid, coalesce(v_at, now());
    end if;
  end loop;
end $function$;

-- team_projects_list(uuid)
CREATE OR REPLACE FUNCTION public.team_projects_list(p_team uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if public._team_role(p_team, v_uid) is null then raise exception 'team_not_found'; end if;
  return coalesce((
    select jsonb_agg(x.j order by x.created_at)
      from (
        select p.created_at,
               jsonb_build_object(
                 'id', p.id, 'title', p.title, 'description', p.description, 'tone', p.tone, 'archived_at', p.archived_at,
                 'review_default', p.review_default, 'access_mode', p.access_mode, 'base_role', p.base_role,
                 'my_role', public._team_project_role(p.id, v_uid),
                 'main_area_id', (select s.id from public.spaces_with_team s where s.team_project_id = p.id and s.team_file_id is null and s.team_area_main),
                 'channel_id', (select tc.id from public.team_channels tc where tc.project_id = p.id and tc.project_main),
                 'member_count', (select count(*)::integer from public.team_members m where m.team_id = p.team_id and public._team_project_role(p.id, m.user_id) is not null),
                 'board_count', (select count(*)::integer from public.spaces_with_team s where s.team_project_id = p.id and not s.team_area_main),
                 'item_count', (select coalesce(sum(public._team_area_item_count(s.id)), 0)::integer from public.spaces_with_team s where s.team_project_id = p.id),
                 'pending_count', case when public._team_project_role(p.id, v_uid) = 'lead'
                                       then (select coalesce(sum(public._team_area_item_count(s.id, 'pending')), 0)::integer from public.spaces_with_team s where s.team_project_id = p.id) end,
                 'files', coalesce((select jsonb_agg(jsonb_build_object(
                                      'id', f.id, 'title', f.title, 'review_required', f.review_required,
                                      'main_area_id', (select s.id from public.spaces_with_team s where s.team_file_id = f.id and s.team_area_main),
                                      'item_count', (select coalesce(sum(public._team_area_item_count(s.id)), 0)::integer from public.spaces_with_team s where s.team_file_id = f.id),
                                      'pending_count', case when public._team_project_role(p.id, v_uid) = 'lead'
                                                            then (select coalesce(sum(public._team_area_item_count(s.id, 'pending')), 0)::integer from public.spaces_with_team s where s.team_file_id = f.id) end)
                                    order by f.position, f.created_at)
                                    from public.team_files f where f.project_id = p.id and f.archived_at is null), '[]'::jsonb)) as j
          from public.team_projects p
         where p.team_id = p_team and public._team_project_role(p.id, v_uid) is not null
      ) x), '[]'::jsonb);
end $function$;

-- team_recent_activity(uuid,integer)
CREATE OR REPLACE FUNCTION public.team_recent_activity(p_team uuid, p_limit integer DEFAULT 8)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_role text;
  v_limit integer := least(greatest(coalesce(p_limit, 8), 1), 30);
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  v_role := public._team_role(p_team, v_uid);
  if v_role is null then raise exception 'team_not_found'; end if;
  return coalesce((
    select jsonb_agg(e.j order by e.at desc)
      from (
        select x.at,
               jsonb_build_object('kind', x.kind, 'actor_id', x.actor, 'actor_name', coalesce(nullif(pf.display_name, ''), pf.username), 'title', x.title,
                                  'item_kind', x.item_kind, 'project_id', x.project_id, 'project_title', x.project_title, 'file_title', x.file_title, 'at', x.at) as j
          from (
            select i.created_at as at, 'added'::text as kind, i.created_by as actor, i.title, i.kind as item_kind, pr.id as project_id, pr.title as project_title, f.title as file_title
              from (select * from public.space_items where file_item_id is null) i
              join public.spaces_with_team s on s.id = i.space_id and s.team_project_id is not null
              join public.team_projects pr on pr.id = s.team_project_id and pr.team_id = p_team and pr.archived_at is null
              left join public.team_files f on f.id = s.team_file_id
             where public._team_project_role(pr.id, v_uid) is not null and i.rev_state <> 'draft'
               and public._team_item_visible(i.space_id, i.rev_state, i.created_by) and i.created_at > now() - interval '30 days'
            union all
            select i.rev_decided_at, 'approved', i.rev_decided_by, i.title, i.kind, pr.id, pr.title, f.title
              from (select * from public.space_items where file_item_id is null) i
              join public.spaces_with_team s on s.id = i.space_id and s.team_project_id is not null
              join public.team_projects pr on pr.id = s.team_project_id and pr.team_id = p_team and pr.archived_at is null
              left join public.team_files f on f.id = s.team_file_id
             where public._team_project_role(pr.id, v_uid) is not null and i.rev_state = 'approved' and i.rev_decided_at is not null
               and i.rev_decided_by is not null and i.rev_decided_at > now() - interval '30 days'
            union all
            select i.rev_decided_at, 'changes', i.rev_decided_by, i.title, i.kind, pr.id, pr.title, f.title
              from (select * from public.space_items where file_item_id is null) i
              join public.spaces_with_team s on s.id = i.space_id and s.team_project_id is not null
              join public.team_projects pr on pr.id = s.team_project_id and pr.team_id = p_team and pr.archived_at is null
              left join public.team_files f on f.id = s.team_file_id
             where public._team_project_role(pr.id, v_uid) is not null and i.rev_state = 'changes' and i.rev_decided_at is not null
               and public._team_item_visible(i.space_id, i.rev_state, i.created_by) and i.rev_decided_at > now() - interval '30 days'
            union all
            select tf.created_at, 'file', tf.created_by, tf.title, 'file', pr.id, pr.title, null::text
              from public.team_files tf
              join public.team_projects pr on pr.id = tf.project_id and pr.team_id = p_team and pr.archived_at is null
             where tf.archived_at is null and public._team_project_role(pr.id, v_uid) is not null and tf.created_at > now() - interval '30 days'
            union all
            select m.joined_at, 'joined', m.user_id, null::text, null::text, null::uuid, null::text, null::text
              from public.team_members m
             where m.team_id = p_team and v_role <> 'guest' and m.joined_at > now() - interval '30 days'
          ) x
          left join public.profiles pf on pf.id = x.actor
         order by x.at desc
         limit v_limit) e), '[]'::jsonb);
end $function$;

-- team_reorder_boards(uuid,uuid,uuid[])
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
  update public.spaces s set team_board_position = o.ord - 1 from unnest(p_ids) with ordinality as o(id, ord) where s.id = o.id;
end $function$;

-- team_review_board(uuid)
CREATE OR REPLACE FUNCTION public.team_review_board(p_team uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if public._team_role(p_team, v_uid) is null then raise exception 'team_not_found'; end if;
  return jsonb_build_object(
    'items', coalesce((
      select jsonb_agg(x.j order by x.at desc)
        from (
          select coalesce(i.rev_decided_at, i.rev_submitted_at, i.created_at) as at,
                 jsonb_build_object(
                   'id', i.id, 'kind', i.kind, 'state', i.rev_state, 'title', i.title, 'body', left(i.body, 300), 'note', i.rev_note,
                   'media_url', i.media_url, 'content_type', i.content_type, 'color', i.color,
                   'space_id', i.space_id, 'project_id', pr.id, 'project_title', pr.title, 'file_id', s.team_file_id, 'file_title', f.title,
                   'author_id', i.created_by, 'author_name', coalesce(nullif(p.display_name, ''), p.username), 'author_username', p.username,
                   'submitted_at', i.rev_submitted_at, 'decided_at', i.rev_decided_at, 'unit', i.rev_unit,
                   'unit_count', case when i.rev_unit is null then 1
                                      else (select count(*) from (select * from public.space_items where file_item_id is null) y where y.space_id = i.space_id and y.rev_unit = i.rev_unit and y.rev_state = i.rev_state) end,
                   'can_decide', public._team_project_role(pr.id, v_uid) = 'lead',
                   'mine', i.created_by is not distinct from v_uid) as j
            from (select * from public.space_items where file_item_id is null) i
            join public.spaces_with_team s on s.id = i.space_id and s.team_project_id is not null
            join public.team_projects pr on pr.id = s.team_project_id and pr.team_id = p_team and pr.archived_at is null
            left join public.team_files f on f.id = s.team_file_id
            left join public.profiles p on p.id = i.created_by
           where public._team_project_role(pr.id, v_uid) is not null
             and (i.rev_state in ('pending', 'changes') or (i.rev_state = 'approved' and i.rev_decided_at >= date_trunc('day', now())))
             and (public._team_project_role(pr.id, v_uid) = 'lead' or i.created_by = v_uid)
           order by coalesce(i.rev_decided_at, i.rev_submitted_at, i.created_at) desc
           limit 300) x), '[]'::jsonb),
    'proposals', coalesce((
      select jsonb_agg(jsonb_build_object(
               'item_id', pp.item_id, 'kind', i.kind, 'space_id', pp.space_id, 'project_id', pr.id, 'project_title', pr.title, 'file_id', s.team_file_id, 'file_title', f.title,
               'current_title', i.title, 'proposed_title', pp.title, 'proposed_body', left(pp.body, 300), 'note', pp.note,
               'proposer_id', pp.proposed_by, 'proposer_name', coalesce(nullif(p.display_name, ''), p.username), 'proposed_at', pp.proposed_at)
             order by pp.proposed_at desc)
        from public.space_item_proposals pp
        join public.space_items i on i.id = pp.item_id
        join public.spaces_with_team s on s.id = pp.space_id and s.team_project_id is not null
        join public.team_projects pr on pr.id = s.team_project_id and pr.team_id = p_team and pr.archived_at is null
        left join public.team_files f on f.id = s.team_file_id
        left join public.profiles p on p.id = pp.proposed_by
       where pp.state = 'pending' and public._team_project_role(pr.id, v_uid) = 'lead'), '[]'::jsonb));
end $function$;

-- team_review_pending(uuid)
CREATE OR REPLACE FUNCTION public.team_review_pending(p_project uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  perform public._team_project_require(p_project, 'lead');
  return jsonb_build_object(
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', i.id, 'kind', i.kind,
               'title', coalesce(nullif(i.title, ''), tp.title, ''), 'body', left(coalesce(nullif(i.body, ''), tp.prompt_text, ''), 600), 'note', i.note,
               'media_url', i.media_url, 'content_type', i.content_type,
               'content_id', i.content_id, 'color', i.color, 'is_draft', i.is_draft,
               'space_id', i.space_id, 'area_title', s.title, 'file_id', s.team_file_id, 'file_title', f.title, 'is_main', s.team_area_main,
               'author_id', i.created_by, 'author_name', coalesce(nullif(p.display_name, ''), p.username), 'author_username', p.username,
               'submitted_at', i.rev_submitted_at, 'unit', i.rev_unit,
               'unit_count', case when i.rev_unit is null then 1 else (select count(*) from public.space_items y where y.space_id = i.space_id and y.rev_unit = i.rev_unit and y.rev_state = 'pending') end)
             order by i.rev_submitted_at desc, i.id)
        from public.space_items i
        join public.spaces_with_team s on s.id = i.space_id and s.team_project_id = p_project
        left join public.team_files f on f.id = s.team_file_id
        left join public.profiles p on p.id = i.created_by
        left join public.prompts tp on tp.id = i.prompt_id and tp.team_file_id is not null and i.kind = 'prompt'
       where i.rev_state = 'pending' and i.file_item_id is null), '[]'::jsonb),
    'proposals', coalesce((
      select jsonb_agg(jsonb_build_object(
               'item_id', pp.item_id, 'kind', i.kind, 'space_id', pp.space_id, 'file_id', s.team_file_id, 'file_title', f.title,
               'current', jsonb_build_object('title', coalesce(nullif(i.title, ''), tp.title, ''), 'body', left(coalesce(nullif(i.body, ''), tp.prompt_text, ''), 600), 'note', i.note),
               'proposed', jsonb_build_object('title', pp.title, 'body', left(pp.body, 600), 'note', pp.note),
               'proposer_id', pp.proposed_by, 'proposer_name', coalesce(nullif(p.display_name, ''), p.username), 'proposed_at', pp.proposed_at)
             order by pp.proposed_at desc)
        from public.space_item_proposals pp
        join public.space_items i on i.id = pp.item_id
        join public.spaces_with_team s on s.id = pp.space_id and s.team_project_id = p_project
        left join public.team_files f on f.id = s.team_file_id
        left join public.profiles p on p.id = pp.proposed_by
        left join public.prompts tp on tp.id = i.prompt_id and tp.team_file_id is not null and i.kind = 'prompt'
       where pp.state = 'pending'), '[]'::jsonb));
end $function$;

-- team_set_space_access(uuid,text,jsonb)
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
  if s.project_space_id is not null then raise exception 'space_project_managed'; end if;
  if not (public._team_can(s.team_id, v_uid, 'manage_members') or s.team_creator_id = v_uid or public._team_space_cap(p_space, v_uid, 'manage')) then
    raise exception 'team_forbidden';
  end if;
  if coalesce(p_mode, '') not in ('all', 'selected', 'admins') or jsonb_typeof(coalesce(p_entries, '[]'::jsonb)) <> 'array'
     or jsonb_array_length(coalesce(p_entries, '[]'::jsonb)) > 100 then
    raise exception 'space_invalid';
  end if;
  if exists (select 1 from public.teams t where t.library_space_id = p_space) and (p_mode <> 'all' or jsonb_array_length(coalesce(p_entries, '[]'::jsonb)) > 0) then
    raise exception 'team_library_locked';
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
  update public.spaces set team_access_mode = p_mode where id = p_space;
  perform set_config('promptly.team_sync', '', true);
  perform public._team_sync_space(p_space);
  perform public._team_audit(s.team_id, 'access', 'access_changed', s.title,
    jsonb_build_object('from', v_old, 'to', p_mode, 'entries', jsonb_array_length(coalesce(p_entries, '[]'::jsonb))));
  if v_old_elev > 0 or v_new_elev > 0 then
    perform public._team_audit(s.team_id, 'access', 'space_level_changed', s.title, jsonb_build_object('elevated_before', v_old_elev, 'elevated_after', v_new_elev));
  end if;
end $function$;

-- team_space_access(uuid)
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
    'is_library', exists (select 1 from public.teams t where t.id = s.team_id and t.library_space_id = s.id),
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

-- team_transfer_items(uuid,uuid,uuid[],boolean,jsonb)
CREATE OR REPLACE FUNCTION public.team_transfer_items(p_from uuid, p_to uuid, p_ids uuid[], p_copy boolean DEFAULT false, p_media jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_project uuid := public._team_area_project(p_from);
  v_role text;
  v_copy boolean := coalesce(p_copy, false);
  sf public.spaces_with_team; st public.spaces_with_team;
  it public.space_items; c public.space_connections;
  v_new uuid;
  v_old_ids uuid[] := '{}'; v_new_ids uuid[] := '{}'; v_moved uuid[] := '{}';
  v_done integer := 0; v_skipped integer := 0;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if v_project is null or p_from = p_to or v_project is distinct from public._team_area_project(p_to) then raise exception 'project_invalid'; end if;
  select * into sf from public.spaces_with_team where id = p_from;
  select * into st from public.spaces_with_team where id = p_to;
  if st.team_area_main or st.team_file_id is distinct from sf.team_file_id then raise exception 'project_invalid'; end if;
  v_role := public._team_project_role(v_project, v_uid);
  if v_role is null then raise exception 'project_not_found'; end if;
  if v_role not in ('edit', 'lead') then raise exception 'team_forbidden'; end if;
  perform public._assert_can_act(true);
  perform public._rate_limit('team_transfer_items', 120, interval '1 hour');
  if p_ids is null or cardinality(p_ids) = 0 or cardinality(p_ids) > 200 then raise exception 'space_invalid'; end if;
  if exists (select 1 from public.team_projects pr where pr.id = v_project and pr.archived_at is not null) then raise exception 'project_archived'; end if;

  for it in select * from public.space_items i where i.space_id = p_from and i.id = any(p_ids) order by i.z, i.created_at loop
    if not public._team_row_visible(it.space_id, it.file_item_id, it.rev_state, it.created_by) then v_skipped := v_skipped + 1; continue; end if;
    begin
      if it.kind in ('frame', 'text', 'shape') then
        -- Çizim nesnesi yalnız panoya aittir: kopyalanır / taşınır.
        insert into public.space_items (space_id, kind, x, y, w, h, z, title, body, color, data, created_by)
        values (p_to, it.kind, it.x, it.y, it.w, it.h, it.z, it.title, it.body, it.color, it.data, v_uid) returning id into v_new;
        if not v_copy then v_moved := v_moved || it.id; end if;
      elsif sf.team_area_main and public._team_file_kind(it.kind, it.attached_item_id) then
        -- Dosyanın asıl öğesi → pano: yerleştir (asıl öğe yerinde kalır).
        insert into public.space_items (space_id, kind, x, y, w, h, z, file_item_id, color, created_by)
        values (p_to, it.kind, it.x, it.y, it.w, it.h, it.z, it.id, it.color, it.created_by) returning id into v_new;
      elsif it.file_item_id is not null then
        -- Yansıma → başka pano: yerleşim taşınır/kopyalanır.
        insert into public.space_items (space_id, kind, x, y, w, h, z, file_item_id, color, group_id, created_by)
        values (p_to, it.kind, it.x, it.y, it.w, it.h, it.z, it.file_item_id, it.color, null, it.created_by) returning id into v_new;
        if not v_copy then v_moved := v_moved || it.id; end if;
      else
        v_skipped := v_skipped + 1;
        continue;
      end if;
      v_old_ids := v_old_ids || it.id;
      v_new_ids := v_new_ids || v_new;
      v_done := v_done + 1;
    exception when unique_violation then
      v_skipped := v_skipped + 1;
    end;
  end loop;

  for c in select * from public.space_connections x where x.space_id = p_from and x.from_item_id = any(v_old_ids) and x.to_item_id = any(v_old_ids) loop
    begin
      insert into public.space_connections (space_id, from_item_id, to_item_id, label, line_style, arrow, route, color, created_by)
      values (p_to, v_new_ids[array_position(v_old_ids, c.from_item_id)], v_new_ids[array_position(v_old_ids, c.to_item_id)], c.label, c.line_style, c.arrow, c.route, c.color, v_uid);
    exception when unique_violation then null;
    end;
  end loop;

  if not v_copy and cardinality(v_moved) > 0 then
    delete from public.space_items where id = any(v_moved);
  end if;
  return jsonb_build_object('done', v_done, 'skipped', v_skipped, 'old_ids', to_jsonb(v_old_ids), 'new_ids', to_jsonb(v_new_ids));
end $function$;

-- team_update_channel(uuid,jsonb)
CREATE OR REPLACE FUNCTION public.team_update_channel(p_channel uuid, p_patch jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  c public.team_channels;
  v_name text;
  v_key text;
  v_mode text;
  v_space uuid;
begin
  c := public._team_channel_manage(p_channel);
  if jsonb_typeof(p_patch) is distinct from 'object' then raise exception 'channel_invalid'; end if;
  for v_key in select jsonb_object_keys(p_patch) loop
    if v_key not in ('name', 'description', 'posting_policy', 'notify_default', 'mode', 'space_id', 'position') then raise exception 'channel_invalid'; end if;
  end loop;
  if c.project_id is not null and (p_patch ? 'mode' or p_patch ? 'space_id') then raise exception 'channel_project_managed'; end if;
  v_name := case when p_patch ? 'name' then public._team_channel_name(p_patch ->> 'name') else c.name end;
  v_mode := coalesce(p_patch ->> 'mode', c.mode);
  v_space := case when p_patch ? 'space_id' then nullif(p_patch ->> 'space_id', '')::uuid when v_mode = 'space' then c.space_id else null end;
  if c.is_default and (v_mode <> 'open' or (p_patch ? 'name' and v_name <> c.name)) then raise exception 'channel_default_locked'; end if;
  if v_name !~ '^[a-z0-9][a-z0-9-]{0,39}$' or v_mode not in ('open', 'private', 'space', 'project') or (v_mode = 'space') <> (v_space is not null) then raise exception 'channel_invalid'; end if;
  if v_mode = 'space' and not exists (select 1 from public.spaces_with_team s where s.id = v_space and s.team_id = c.team_id) then raise exception 'channel_invalid'; end if;
  if exists (select 1 from public.team_channels x where x.team_id = c.team_id and x.project_id is not distinct from c.project_id and lower(x.name) = v_name and x.id <> c.id) then raise exception 'channel_name_taken'; end if;
  begin
    perform set_config('promptly.team_sync', '1', true);
    update public.team_channels set
      name = v_name,
      description = case when p_patch ? 'description' then btrim(coalesce(p_patch ->> 'description', '')) else description end,
      posting_policy = coalesce(p_patch ->> 'posting_policy', posting_policy),
      notify_default = coalesce(p_patch ->> 'notify_default', notify_default),
      mode = v_mode, space_id = v_space,
      position = case when p_patch ? 'position' then (p_patch ->> 'position')::integer else position end
    where id = p_channel;
    perform set_config('promptly.team_sync', '', true);
  exception when check_violation or invalid_text_representation then
    perform set_config('promptly.team_sync', '', true);
    raise exception 'channel_invalid';
  end;
  if v_mode <> 'private' then delete from public.team_access where channel_id = p_channel; end if;
  perform public._team_audit(c.team_id, 'channel', 'channel_updated', v_name);
end $function$;
