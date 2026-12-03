-- ci:allow-destructive (yalnız `create or replace`, görünüm ve iki politikanın yeniden kurulması; veri değişmez, hiçbir sütun/tablo düşmez)
-- Ekip içeriği: yansıma satırının DEĞİŞKEN içeriği asıl öğeden çözülür (docs/history/518-*, Faz 1.1–1.3). EKLEYİCİ / DAVRANIŞ KORUYUCU.
--
-- Bugün yansımanın başlık/metin/not/gizli/onay sütunları iki yönlü tetikleyicilerle asıl öğeyle eşit tutuluyor. Bu migration okuyucuları (RLS politikaları,
-- yardımcılar, RPC'ler, raporlar) o sütunlardan ayırır: hepsi ASIL öğeden çözer. Sütunlar hâlâ dolu ve eşit olduğundan sonuç aynıdır; fark yalnız şudur ki
-- içerik yansımadan boşaltıldığında (supabase/contract/518-*, ayrı ve sonra) hiçbir okuyucu bozulmaz. Raporlar (team_insights, team_recent_activity,
-- team_review_board) yansımaları ikinci kez saymaz (eskiden sayardı: yalnız asıl öğe + panoya özgü nesneler).
-- Taslak gizleme FAIL-CLOSED: asıl öğe okunamıyor/yoksa yansıma da görünmez.

-- ============================================================================
-- 1. Çözümlenmiş görünüm: bir YANSIMANIN değişken içeriği (başlık/metin/not/gizli/onay) asıl öğeden okunur
-- ============================================================================
-- Şimdilik yansımanın kendi sütunları da dolu ve eşittir (tetikleyicilerle); görünüm HER İKİ durumda doğru sonucu verir, bu yüzden okuyucular önce
-- buna geçer, içerik yansımadan sonra boşaltılabilir (contract: supabase/contract/518-*). `security_invoker`: alttaki RLS çağıranın yetkisiyle işler.
create or replace view public.space_items_resolved with (security_invoker = true) as
select i.id, i.space_id, i.kind, i.x, i.y, i.w, i.h, i.z, i.group_id,
       i.prompt_id, i.media_url, i.media_width, i.media_height, i.is_draft, i.source_prompt_id,
       i.content_type, i.content_id, i.palette_id,
       case when i.file_item_id is null then i.title else c.title end as title,
       case when i.file_item_id is null then i.body else c.body end as body,
       case when i.file_item_id is null then i.note else c.note end as note,
       i.color, i.attached_item_id,
       case when i.file_item_id is null then i.is_private else coalesce(c.is_private, false) end as is_private,
       case when i.file_item_id is null then i.created_by else c.created_by end as created_by,
       case when i.file_item_id is null then i.updated_by else c.updated_by end as updated_by,
       i.created_at,
       case when i.file_item_id is null then i.updated_at else c.updated_at end as updated_at,
       i.flow_show_io, i.flow_show_links, i.flow_show_relations,
       i.source_workflow_id, i.source_step_id, i.source_role, i.source_step_no, i.locked,
       case when i.file_item_id is null then i.rev_state else coalesce(c.rev_state, 'draft') end as rev_state,
       case when i.file_item_id is null then i.rev_submitted_at else c.rev_submitted_at end as rev_submitted_at,
       case when i.file_item_id is null then i.rev_submitted_by else c.rev_submitted_by end as rev_submitted_by,
       case when i.file_item_id is null then i.rev_decided_at else c.rev_decided_at end as rev_decided_at,
       case when i.file_item_id is null then i.rev_decided_by else c.rev_decided_by end as rev_decided_by,
       case when i.file_item_id is null then i.rev_note else c.rev_note end as rev_note,
       case when i.file_item_id is null then i.rev_unit else c.rev_unit end as rev_unit,
       i.data, i.file_item_id
  from public.space_items i
  left join public.space_items c on c.id = i.file_item_id;
-- Ziyaretçiye de açık (alttaki tablo gibi): INVOKER işlevler (workflow_space_links) görünümü ziyaretçi adına okur; RLS ona BOŞ döndürür.
revoke all on public.space_items_resolved from public;
grant select on public.space_items_resolved to anon, authenticated;

-- Satırın görünürlük kararı: yansıma için ASIL öğenin durumu (asıl öğe okunamıyor/yoksa kapalı: fail-closed). SECURITY DEFINER: asıl öğeyi
-- RLS'siz okur (politika içinden özyineleme olmasın). `_team_item_visible` karar işlevi DEĞİŞMEDİ.
-- VOLATILE bilerek: yansıma eklenirken asıl öğe AYNI komutta tetikleyiciyle açılır; STABLE işlev komut başlangıç anlığını kullanır, asıl öğeyi göremez ve
-- INSERT … RETURNING yeni satırı gizler (RLS ihlali). Volatile işlev komut içinde tamamlanmış alt komutları görür.
create or replace function public._team_row_visible(p_space uuid, p_file_item uuid, p_state text, p_author uuid)
returns boolean language sql volatile security definer set search_path = public as $$
  select case
    when p_file_item is null then (p_state = 'approved' or public._team_item_visible(p_space, p_state, p_author))
    else coalesce((select c.rev_state = 'approved' or public._team_item_visible(p_space, c.rev_state, c.created_by)
                     from public.space_items c where c.id = p_file_item), false)
  end
$$;
-- RLS politikaları çağıranın yetkisiyle işlev çağırır: ziyaretçi sorgusu yetki hatası değil BOŞ dönmeli (mevcut politika yardımcılarıyla aynı yetki).
revoke execute on function public._team_row_visible(uuid, uuid, text, uuid) from public;
grant execute on function public._team_row_visible(uuid, uuid, text, uuid) to anon, authenticated;

-- Satırın "gizli not" bayrağı: yansımada asıl öğeninki.
create or replace function public._space_row_private(p_file_item uuid, p_is_private boolean)
returns boolean language sql volatile security definer set search_path = public as $$
  select case when p_file_item is null then p_is_private
              else coalesce((select c.is_private from public.space_items c where c.id = p_file_item), true) end
$$;
revoke execute on function public._space_row_private(uuid, boolean) from public;
grant execute on function public._space_row_private(uuid, boolean) to anon, authenticated;

-- ============================================================================
-- 2. RLS: karar asıl öğeden (RESTRICTIVE taslak gizleme + gizli not)
-- ============================================================================
drop policy if exists space_items_hide_unapproved_area on public.space_items;
create policy space_items_hide_unapproved_area on public.space_items as restrictive for select
  using (public._team_row_visible(space_id, file_item_id, rev_state, created_by));

drop policy if exists "Items follow their space; private notes only for members" on public.space_items;
create policy "Items follow their space; private notes only for members" on public.space_items for select
  using (public.can_read_space(space_id) and (public.space_role(space_id) is not null or not public._space_row_private(file_item_id, is_private)));

-- ============================================================================
-- 3. Yardımcılar
-- ============================================================================
create or replace function public._team_connection_hidden(p_from uuid, p_to uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.space_items i
                  where i.id in (p_from, p_to) and not public._team_row_visible(i.space_id, i.file_item_id, i.rev_state, i.created_by))
$$;

create or replace function public._space_connection_touches_private(p_from uuid, p_to uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.space_items_resolved i where i.id in (p_from, p_to) and i.is_private)
$$;

create or replace function public._team_area_item_count(p_space uuid, p_state text default null)
returns integer language sql stable security definer set search_path = public as $$
  select count(*)::integer from public.space_items_resolved i
   where i.space_id = p_space
     and i.kind not in ('frame', 'text', 'shape')
     and (p_state is null or i.rev_state = p_state)
     and (i.rev_state = 'approved' or public._team_item_visible(i.space_id, i.rev_state, i.created_by))
$$;

-- ============================================================================
-- 4. Okuyucular: yansıma satırının içeriği/onayı asıl öğeden çözülür
-- ============================================================================

-- _space_media_item_readable
CREATE OR REPLACE FUNCTION public._space_media_item_readable(p_name text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (
    select 1 from public.space_items_resolved i
     where substring(i.media_url from '/storage/v1/object/public/space-media/([^?#]+)') = p_name
       and public.can_read_space(i.space_id)
       and (i.rev_state = 'approved' or public._team_item_visible(i.space_id, i.rev_state, i.created_by)))
$function$;

-- _team_media_hidden
CREATE OR REPLACE FUNCTION public._team_media_hidden(p_name text)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_space uuid := public._space_media_space_id(p_name);
begin
  if v_space is null then return false; end if;
  if not exists (select 1 from public.space_items_resolved i join public.spaces s on s.id = i.space_id
                  where s.team_project_id is not null and i.rev_state <> 'approved'
                    and substring(i.media_url from '/storage/v1/object/public/space-media/([^?#]+)') = p_name
                    and not public._team_item_visible(i.space_id, i.rev_state, i.created_by)) then
    return false;
  end if;
  return not exists (select 1 from public.space_items_resolved i
                      where substring(i.media_url from '/storage/v1/object/public/space-media/([^?#]+)') = p_name
                        and (i.rev_state = 'approved' or public._team_item_visible(i.space_id, i.rev_state, i.created_by)));
end $function$;

-- pin_comment_create
CREATE OR REPLACE FUNCTION public.pin_comment_create(p_space uuid, p_body text, p_x real DEFAULT NULL::real, p_y real DEFAULT NULL::real, p_item uuid DEFAULT NULL::uuid, p_off_x real DEFAULT NULL::real, p_off_y real DEFAULT NULL::real, p_parent uuid DEFAULT NULL::uuid, p_id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_uid uuid := public._pin_comment_require(p_space);
  v_body text := btrim(coalesce(p_body, ''));
  s public.spaces; pr public.team_projects; par public.space_pin_comments; v_item public.space_items;
  v_id uuid := coalesce(p_id, gen_random_uuid());
  v_actor text; v_href text; v_team boolean; v_msg text; m record; v_rcp uuid; v_notified uuid[] := '{}';
begin
  perform public._assert_can_act(true);
  perform public._rate_limit('pin_comment_create', 60, interval '1 hour');
  if char_length(v_body) not between 1 and 2000 then raise exception 'space_invalid'; end if;
  select * into s from public.spaces where id = p_space;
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

-- space_copy_pin_comments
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
  if exists (select 1 from public.spaces s where s.id = p_to and s.team_area_main) then raise exception 'space_invalid'; end if;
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

-- team_transfer_items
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
  sf public.spaces; st public.spaces;
  it public.space_items; c public.space_connections;
  v_new uuid;
  v_old_ids uuid[] := '{}'; v_new_ids uuid[] := '{}'; v_moved uuid[] := '{}';
  v_done integer := 0; v_skipped integer := 0;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if v_project is null or p_from = p_to or v_project is distinct from public._team_area_project(p_to) then raise exception 'project_invalid'; end if;
  select * into sf from public.spaces where id = p_from;
  select * into st from public.spaces where id = p_to;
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

-- team_project_get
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
    'main_area_id', (select s.id from public.spaces s where s.team_project_id = p_project and s.team_file_id is null and s.team_area_main),
    'channel_id', (select tc.id from public.team_channels tc where tc.project_id = p_project and tc.project_main),
    'item_count', (select coalesce(sum(public._team_area_item_count(s.id)), 0)::integer from public.spaces s where s.team_project_id = p_project and s.team_file_id is null),
    'pending_count', case when v_role = 'lead' then (select coalesce(sum(public._team_area_item_count(s.id, 'pending')), 0)::integer from public.spaces s
                                                      where s.team_project_id = p_project and (s.team_area_main or s.team_file_id is null)) end,
    'files', coalesce((select jsonb_agg(jsonb_build_object(
                         'id', f.id, 'title', f.title, 'position', f.position, 'review_required', f.review_required,
                         'main_area_id', (select s.id from public.spaces s where s.team_file_id = f.id and s.team_area_main),
                         'item_count', (select coalesce(sum(public._team_area_item_count(s.id)), 0)::integer from public.spaces s where s.team_file_id = f.id and s.team_area_main),
                         'board_count', (select count(*)::integer from public.spaces s where s.team_file_id = f.id and not s.team_area_main),
                         'pending_count', case when v_role = 'lead' then (select coalesce(sum(public._team_area_item_count(s.id, 'pending')), 0)::integer from public.spaces s where s.team_file_id = f.id and s.team_area_main) end)
                       order by f.position, f.created_at)
                       from public.team_files f where f.project_id = p_project and f.archived_at is null), '[]'::jsonb),
    'boards', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'title', s.title, 'file_id', s.team_file_id, 'item_count', public._team_area_item_count(s.id), 'position', s.team_board_position, 'group_id', s.team_board_group_id) order by s.team_board_position, s.created_at)
                          from public.spaces s where s.team_project_id = p_project and not s.team_area_main), '[]'::jsonb),
    'areas', coalesce((select jsonb_agg(jsonb_build_object(
                         'id', s.id, 'title', s.title, 'file_id', s.team_file_id, 'is_main', s.team_area_main, 'position', s.team_board_position, 'group_id', s.team_board_group_id,
                         'item_count', public._team_area_item_count(s.id),
                         'updated_at', greatest(s.updated_at, coalesce((select max(i.updated_at) from public.space_items i where i.space_id = s.id), s.updated_at)),
                         'pending_count', case when v_role = 'lead' and (s.team_area_main or s.team_file_id is null) then public._team_area_item_count(s.id, 'pending') end,
                         'open_comments', (select count(*)::integer from public.space_pin_comments c
                                            where c.space_id = s.id and c.parent_id is null and c.resolved_at is null
                                              and (c.item_id is null or exists (select 1 from public.space_items ci where ci.id = c.item_id and public._team_row_visible(ci.space_id, ci.file_item_id, ci.rev_state, ci.created_by)))))
                       order by s.team_area_main desc, s.team_board_position, s.created_at)
                         from public.spaces s where s.team_project_id = p_project), '[]'::jsonb),
    'groups', coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'title', g.title, 'file_id', g.file_id,
                          'board_count', (select count(*)::integer from public.spaces s where s.team_board_group_id = g.id))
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

-- workflow_space_links
CREATE OR REPLACE FUNCTION public.workflow_space_links(p_workflow_id uuid)
 RETURNS TABLE(space_id uuid, item_id uuid, objects boolean, flow_show_io boolean, flow_show_links boolean, flow_show_relations boolean, title text, visibility text, archived boolean, updated_at timestamp with time zone)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  select * from (
    select distinct on (i.space_id)
           i.space_id,
           i.id as item_id,
           (i.source_workflow_id is not null) as objects,
           i.flow_show_io,
           i.flow_show_links,
           i.flow_show_relations,
           s.title,
           s.visibility::text,
           (s.archived_at is not null) as archived,
           s.updated_at
      from public.space_items_resolved i
      join public.spaces s on s.id = i.space_id
     where not i.is_private
       and (i.source_workflow_id = p_workflow_id
            or (i.kind = 'content' and i.content_type = 'workflow' and i.content_id = p_workflow_id))
     -- Önizlemenin odaklanacağı öğe: önce adım kartı, sonra başka workflow nesnesi, en son eski çerçeve.
     order by i.space_id, (i.source_role = 'step') desc nulls last, (i.source_workflow_id is not null) desc, i.source_step_no nulls last, i.created_at
  ) t
  limit 24;
$function$;

-- team_insights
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
  select coalesce(array_agg(s.id), '{}') into v_areas from public.spaces s where s.team_id = p_team and s.kind = 'team_area';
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
                     (select count(*)::integer from (select * from public.space_items where file_item_id is null) i join public.spaces s on s.id = i.space_id
                       where s.team_project_id = p.id and i.created_at::date >= v_from) as added,
                     (select count(*)::integer from (select * from public.space_items where file_item_id is null) i join public.spaces s on s.id = i.space_id
                       where s.team_project_id = p.id and i.rev_state = 'pending') as pending
                from public.team_projects p where p.team_id = p_team and p.archived_at is null order by 3 desc, p.title limit 8) x
       where x.added > 0 or x.pending > 0), '[]'::jsonb));
end $function$;

-- team_recent_activity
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
              join public.spaces s on s.id = i.space_id and s.team_project_id is not null
              join public.team_projects pr on pr.id = s.team_project_id and pr.team_id = p_team and pr.archived_at is null
              left join public.team_files f on f.id = s.team_file_id
             where public._team_project_role(pr.id, v_uid) is not null and i.rev_state <> 'draft'
               and public._team_item_visible(i.space_id, i.rev_state, i.created_by) and i.created_at > now() - interval '30 days'
            union all
            select i.rev_decided_at, 'approved', i.rev_decided_by, i.title, i.kind, pr.id, pr.title, f.title
              from (select * from public.space_items where file_item_id is null) i
              join public.spaces s on s.id = i.space_id and s.team_project_id is not null
              join public.team_projects pr on pr.id = s.team_project_id and pr.team_id = p_team and pr.archived_at is null
              left join public.team_files f on f.id = s.team_file_id
             where public._team_project_role(pr.id, v_uid) is not null and i.rev_state = 'approved' and i.rev_decided_at is not null
               and i.rev_decided_by is not null and i.rev_decided_at > now() - interval '30 days'
            union all
            select i.rev_decided_at, 'changes', i.rev_decided_by, i.title, i.kind, pr.id, pr.title, f.title
              from (select * from public.space_items where file_item_id is null) i
              join public.spaces s on s.id = i.space_id and s.team_project_id is not null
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

-- team_review_board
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
            join public.spaces s on s.id = i.space_id and s.team_project_id is not null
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
        join public.spaces s on s.id = pp.space_id and s.team_project_id is not null
        join public.team_projects pr on pr.id = s.team_project_id and pr.team_id = p_team and pr.archived_at is null
        left join public.team_files f on f.id = s.team_file_id
        left join public.profiles p on p.id = pp.proposed_by
       where pp.state = 'pending' and public._team_project_role(pr.id, v_uid) = 'lead'), '[]'::jsonb));
end $function$;
