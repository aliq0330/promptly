-- ci:allow-destructive (asıl ekip öğelerini `space_items`'tan `team_items`'a taşır; FK'leri yeniden kurar)
-- docs/history/520-* (518 planı Faz 2): ekip dosyasının ASIL öğeleri (`file_item_id is null` + ana alan) artık `public.team_items` tablosunda
-- yaşar. `team_items`, `space_items`'ın MİRAS (INHERITS) alt tablosudur: sütunlar/CHECK'ler aynıdır, bu yüzden `space_items`'ı okuyan her işlev,
-- politika ve görünüm (`space_items_resolved`) DEĞİŞMEDEN asılları da görür; yazma/silme/güncelleme üst tablo adıyla da çalışır (PostgreSQL
-- alt satırları işler, alt tablonun tetikleyicileri çalışır). Fiziksel olarak `only space_items` artık yalnız yerleşim (yansıma) + kişisel Space
-- satırlarını tutar. Kimlikler değişmez (aynı uuid taşınır): `file_item_id`, `prompts.team_file_id`, istemci kimlikleri aynı kalır.
-- Geri alma: 520'den önceki duruma dönmek için `insert into space_items select * from team_items` + FK'leri eski hâle getirmek yeterlidir.

-- 1) Alt tablo + kimlik + biçim kısıtı + dizinler
create table public.team_items () inherits (public.space_items);
alter table public.team_items add constraint team_items_pkey primary key (id);
alter table public.team_items add constraint team_items_canon_shape check (file_item_id is null);
CREATE INDEX team_items_content_idx ON public.team_items USING btree (content_type, content_id) WHERE (kind = 'content'::text);
CREATE INDEX team_items_content_ref_idx ON public.team_items USING btree (content_id) WHERE (content_id IS NOT NULL);
CREATE INDEX team_items_media_path_idx ON public.team_items USING btree ("substring"(media_url, '/storage/v1/object/public/space-media/([^?#]+)'::text)) WHERE (media_url IS NOT NULL);
CREATE INDEX team_items_prompt_idx ON public.team_items USING btree (prompt_id) WHERE (prompt_id IS NOT NULL);
CREATE INDEX team_items_rev_idx ON public.team_items USING btree (space_id, rev_state) WHERE (rev_state <> 'approved'::text);
CREATE INDEX team_items_rev_unit_idx ON public.team_items USING btree (rev_unit) WHERE (rev_unit IS NOT NULL);
CREATE INDEX team_items_source_workflow_idx ON public.team_items USING btree (source_workflow_id) WHERE (source_workflow_id IS NOT NULL);
CREATE INDEX team_items_space_idx ON public.team_items USING btree (space_id, kind, created_at DESC);
CREATE UNIQUE INDEX team_items_unique_content ON public.team_items USING btree (space_id, content_type, content_id) WHERE (kind = 'content'::text);
CREATE UNIQUE INDEX team_items_unique_image ON public.team_items USING btree (space_id, media_url) WHERE (kind = 'image'::text);
CREATE UNIQUE INDEX team_items_unique_palette ON public.team_items USING btree (space_id, palette_id) WHERE (kind = 'palette'::text);
CREATE UNIQUE INDEX team_items_unique_prompt ON public.team_items USING btree (space_id, prompt_id) WHERE ((kind = 'prompt'::text) AND (NOT is_draft) AND (prompt_id IS NOT NULL));

-- 2) Yetki + RLS (üst tablodaki politikaların aynısı; istemci doğrudan yalnız INSERT ... RETURNING için alt tabloya gelir, okuma/güncelleme/silme üst adla da çalışır)
alter table public.team_items enable row level security;
revoke all on public.team_items from anon, authenticated;
grant select, insert, update, delete on public.team_items to authenticated;
grant select on public.team_items to anon;
create policy "Editors add items" on public.team_items for insert to authenticated
  with check (can_edit_space(space_id) and created_by = (select auth.uid()));
create policy "Editors delete items" on public.team_items for delete to authenticated using (can_edit_space(space_id));
create policy "Editors update items" on public.team_items for update to authenticated
  using (can_edit_space(space_id)) with check (can_edit_space(space_id));
create policy "Items follow their space; private notes only for members" on public.team_items for select
  using (space_id in (select a.space_id from public.canvas_my_access a));
create policy "space_items_hide_unapproved_area" on public.team_items as restrictive for select
  using (_team_row_visible(space_id, file_item_id, rev_state, created_by));

-- 3) Asıl öğe yalnız ana alanda team_items'ta, başka hiçbir satır orada değil (üst tabloya asıl öğe eklemek hata verir)
create or replace function public.space_items_canon_guard() returns trigger
language plpgsql security definer set search_path to 'public' as $function$
declare v_main boolean;
begin
  select exists (select 1 from public.team_areas a where a.space_id = new.space_id and a.area_main) into v_main;
  if tg_table_name = 'team_items' then
    if not v_main then raise exception 'team_item_not_main'; end if;
  elsif v_main and new.file_item_id is null then
    raise exception 'team_item_use_team_items';
  end if;
  return new;
end $function$;
revoke execute on function public.space_items_canon_guard() from public, anon, authenticated;
create trigger a0_space_items_canon_guard before insert on public.space_items for each row execute function public.space_items_canon_guard();
create trigger a0_space_items_canon_guard before insert on public.team_items for each row execute function public.space_items_canon_guard();

-- 4) Öğe kimliğine başvuran bağlantı/pin/palet satırları artık iki tabloya (üst + alt) başvurabilir: FK bir tabloya bağlanabildiği için bu üç başvurunun
--    FK'si yerine silme tetikleyicisi kurulur (aynı davranış: ok silinir [CASCADE], pin yorumu ve palet kaynağı boşalır [SET NULL]). Varlık denetimi
--    zaten yazma yolundadır (`space_connections_before_write`, `pin_comment_create`, `space_palettes_before_write` öğeyi üst tablo adıyla okur).
alter table public.space_palettes drop constraint if exists space_palettes_source_item_fkey;
alter table public.space_connections drop constraint if exists space_connections_from_item_id_fkey;
alter table public.space_connections drop constraint if exists space_connections_to_item_id_fkey;
alter table public.space_pin_comments drop constraint if exists space_pin_comments_item_id_fkey;
create index if not exists space_palettes_source_item_idx on public.space_palettes (source_item_id) where source_item_id is not null;
create or replace function public.space_items_clear_refs() returns trigger
language plpgsql security definer set search_path to 'public' as $function$
begin
  delete from public.space_connections where from_item_id = old.id or to_item_id = old.id;
  update public.space_pin_comments set item_id = null where item_id = old.id;
  update public.space_palettes set source_item_id = null where source_item_id = old.id;
  return null;
end $function$;
revoke execute on function public.space_items_clear_refs() from public, anon, authenticated;
create trigger zz_space_items_clear_refs after delete on public.space_items for each row execute function public.space_items_clear_refs();
create trigger zz_space_items_clear_refs after delete on public.team_items for each row execute function public.space_items_clear_refs();

-- 5) Veri taşıma: kimlik koruyarak. Taşıma sırasında yan etkiler (FK kaskadı, tetikleyiciler) kapalıdır.
alter table public.space_items drop constraint if exists space_items_file_item_id_fkey;
alter table public.space_item_proposals drop constraint if exists space_item_proposals_item_id_fkey;
alter table public.space_items disable trigger user;
alter table public.team_items disable trigger user;
do $$
declare v_n bigint;
begin
  insert into public.team_items
    select i.* from only public.space_items i
     where i.file_item_id is null and exists (select 1 from public.team_areas a where a.space_id = i.space_id and a.area_main);
  get diagnostics v_n = row_count;
  delete from only public.space_items i
   where i.file_item_id is null and exists (select 1 from public.team_areas a where a.space_id = i.space_id and a.area_main);
  raise notice 'team_items: % asıl öğe taşındı', v_n;
end $$;
alter table public.team_items enable trigger user;
alter table public.space_items enable trigger user;

-- 6) Alt tablonun dış anahtarları + yansıma → asıl ve öneri → asıl başvuruları team_items'a
alter table public.team_items add constraint team_items_approved_by_fkey FOREIGN KEY (approved_by) REFERENCES profiles(id) ON DELETE SET NULL;
alter table public.team_items add constraint team_items_attached_item_id_fkey FOREIGN KEY (attached_item_id) REFERENCES public.team_items(id) ON DELETE SET NULL;
alter table public.team_items add constraint team_items_created_by_fkey FOREIGN KEY (created_by) REFERENCES profiles(id) ON DELETE SET NULL;
alter table public.team_items add constraint team_items_deprecated_by_fkey FOREIGN KEY (deprecated_by) REFERENCES profiles(id) ON DELETE SET NULL;
alter table public.team_items add constraint team_items_group_id_fkey FOREIGN KEY (group_id) REFERENCES space_groups(id) ON DELETE SET NULL;
alter table public.team_items add constraint team_items_palette_id_fkey FOREIGN KEY (palette_id) REFERENCES space_palettes(id) ON DELETE CASCADE;
alter table public.team_items add constraint team_items_prompt_id_fkey FOREIGN KEY (prompt_id) REFERENCES prompts(id) ON DELETE SET NULL;
alter table public.team_items add constraint team_items_rev_decided_by_fkey FOREIGN KEY (rev_decided_by) REFERENCES profiles(id) ON DELETE SET NULL;
alter table public.team_items add constraint team_items_rev_submitted_by_fkey FOREIGN KEY (rev_submitted_by) REFERENCES profiles(id) ON DELETE SET NULL;
alter table public.team_items add constraint team_items_review_requested_by_fkey FOREIGN KEY (review_requested_by) REFERENCES profiles(id) ON DELETE SET NULL;
alter table public.team_items add constraint team_items_source_prompt_id_fkey FOREIGN KEY (source_prompt_id) REFERENCES prompts(id) ON DELETE SET NULL;
alter table public.team_items add constraint team_items_source_workflow_id_fkey FOREIGN KEY (source_workflow_id) REFERENCES workflows(id) ON DELETE SET NULL;
alter table public.team_items add constraint team_items_space_id_fkey FOREIGN KEY (space_id) REFERENCES spaces(id) ON DELETE CASCADE;
alter table public.team_items add constraint team_items_updated_by_fkey FOREIGN KEY (updated_by) REFERENCES profiles(id) ON DELETE SET NULL;
alter table public.space_items add constraint space_items_file_item_id_fkey foreign key (file_item_id) references public.team_items(id) on delete cascade;
alter table public.space_item_proposals add constraint space_item_proposals_item_id_fkey foreign key (item_id) references public.team_items(id) on delete cascade;

-- 7) Alt tablonun tetikleyicileri (üst tablodakilerle aynı işlevler)
CREATE TRIGGER aa_space_items_file_link BEFORE INSERT ON public.team_items FOR EACH ROW EXECUTE FUNCTION space_items_file_link();
CREATE TRIGGER aa_space_items_mirror_forward BEFORE UPDATE ON public.team_items FOR EACH ROW EXECUTE FUNCTION space_items_mirror_forward();
CREATE TRIGGER space_items_after_change AFTER INSERT OR DELETE OR UPDATE ON public.team_items FOR EACH ROW EXECUTE FUNCTION space_items_after_change();
CREATE TRIGGER space_items_approval_guard BEFORE INSERT OR UPDATE ON public.team_items FOR EACH ROW EXECUTE FUNCTION space_items_approval_guard();
CREATE TRIGGER space_items_area_review_delete BEFORE DELETE ON public.team_items FOR EACH ROW EXECUTE FUNCTION space_items_area_review_delete();
CREATE TRIGGER space_items_area_review_insert BEFORE INSERT ON public.team_items FOR EACH ROW EXECUTE FUNCTION space_items_area_review_insert();
CREATE TRIGGER space_items_area_review_update BEFORE UPDATE ON public.team_items FOR EACH ROW EXECUTE FUNCTION space_items_area_review_update();
CREATE TRIGGER space_items_before_write BEFORE INSERT OR UPDATE ON public.team_items FOR EACH ROW EXECUTE FUNCTION space_items_before_write();
CREATE TRIGGER space_items_enforce_can_post BEFORE INSERT ON public.team_items FOR EACH ROW EXECUTE FUNCTION enforce_can_post('content');
CREATE TRIGGER space_items_lock_guard BEFORE DELETE OR UPDATE ON public.team_items FOR EACH ROW EXECUTE FUNCTION space_items_lock_guard();
CREATE TRIGGER space_items_protect_counters BEFORE INSERT OR UPDATE OF use_count, works_yes, works_no, content_rev ON public.team_items FOR EACH ROW EXECUTE FUNCTION protect_counter_columns('use_count', 'works_yes', 'works_no', 'content_rev');
CREATE TRIGGER space_items_rev_bump BEFORE UPDATE ON public.team_items FOR EACH ROW EXECUTE FUNCTION space_items_rev_bump();
CREATE TRIGGER space_items_review_guard BEFORE INSERT OR UPDATE ON public.team_items FOR EACH ROW EXECUTE FUNCTION space_items_review_guard();
CREATE TRIGGER space_items_review_started BEFORE UPDATE OF review_requested_at ON public.team_items FOR EACH ROW EXECUTE FUNCTION space_items_review_started();
CREATE TRIGGER space_items_source_guard BEFORE INSERT OR UPDATE ON public.team_items FOR EACH ROW EXECUTE FUNCTION space_items_source_guard();
CREATE TRIGGER zz_space_items_file_after_delete AFTER DELETE ON public.team_items FOR EACH ROW EXECUTE FUNCTION space_items_file_after_delete();
CREATE TRIGGER zz_space_items_file_fanout AFTER UPDATE ON public.team_items FOR EACH ROW EXECUTE FUNCTION space_items_file_fanout();

-- 8) Asıl öğe ekleyen işlevler `team_items`'a yazar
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
  new.palette_id := c.palette_id; new.title := c.title; new.body := c.body; new.note := c.note; new.is_private := c.is_private;
  new.source_workflow_id := c.source_workflow_id; new.source_step_id := c.source_step_id; new.source_role := c.source_role; new.source_step_no := c.source_step_no;
  new.created_by := c.created_by;
  return new;
end $function$;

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
    update public.space_items set file_item_id = v_canon where id = r.id;
    v_n := v_n + 1;
  end loop;
  perform set_config('promptly.team_item_sync', '', true);
  perform set_config('promptly.team_review', '', true);
  perform set_config('promptly.team_sync', '', true);
  perform set_config('promptly.team_backfill', '', true);
  return v_n;
end $function$;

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
      insert into public.team_items (space_id, kind, prompt_id, created_by) values (v_main, 'prompt', p_id, v_uid) returning id into v_canon;
    else
      insert into public.team_items (space_id, kind, content_type, content_id, created_by, w, h) values (v_main, 'content', p_type, p_id, v_uid, 280, 160) returning id into v_canon;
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
      -- Hedef bir ekip dosyasının ana alanıysa içerik asıl öğedir: `team_items`'a yazılır (docs/history/520-*).
      if v_to.team_area_main then
        insert into public.team_items (space_id, kind, x, y, w, h, z, group_id, prompt_id, media_url, media_width, media_height, is_draft, source_prompt_id,
                                       content_type, content_id, palette_id, title, body, note, color, data, created_by)
        values (p_to, src.kind, it.x, it.y, it.w, it.h, it.z, v_gid, src.prompt_id, v_url, src.media_width, src.media_height, src.is_draft, src.source_prompt_id,
                src.content_type, src.content_id, v_pid, src.title, src.body, src.note, src.color, src.data, v_uid)
        returning id into v_new;
      else
        insert into public.space_items (space_id, kind, x, y, w, h, z, group_id, prompt_id, media_url, media_width, media_height, is_draft, source_prompt_id,
                                        content_type, content_id, palette_id, title, body, note, color, data, created_by)
        values (p_to, src.kind, it.x, it.y, it.w, it.h, it.z, v_gid, src.prompt_id, v_url, src.media_width, src.media_height, src.is_draft, src.source_prompt_id,
                src.content_type, src.content_id, v_pid, src.title, src.body, src.note, src.color, src.data, v_uid)
        returning id into v_new;
      end if;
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

