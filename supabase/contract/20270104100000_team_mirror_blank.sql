-- ci:allow-destructive (yansıma içerik/onay sütunlarını boşaltır; iki yönlü yayma tetikleyicisini ve işlevini düşürür)
-- CONTRACT (docs/history/518-*, Faz 1.7 + 1.8). ⚠ CI'ın otomatik uyguladığı `supabase/migrations/` altında DEĞİLDİR: yeni istemci (yansımayı
-- `space_items_resolved`tan okuyan, içeriği asıl öğeye yazan) yayınlandıktan SONRA elle uygulanır (`docs/history/518-*` → "Contract sırası").
-- Beklenen sonuç: yansıma satırlarında başlık/gövde/not/gizlilik/onay sütunları nötr; içerik her okumada asıl öğeden gelir; değişmez testi
-- (`team-mirror-invariant.sql`) ve `team-mirror-blanked.sql` önceki ve sonraki durumda AYNI geçer.

-- 1.7a) Bundan sonra eklenen yansımalar boş doğar.
CREATE OR REPLACE FUNCTION public.space_items_file_link()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  s public.spaces;
  v_main uuid;
  v_scope uuid;
  v_canon uuid;
  c public.space_items;
  v_uid uuid := auth.uid();
begin
  select * into s from public.spaces where id = new.space_id;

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
     or (v_uid is not null and coalesce(current_setting('promptly.team_autoplace', true), '') <> '1'
         and not (c.rev_state = 'approved' or public._team_item_visible(c.space_id, c.rev_state, c.created_by))) then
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

CREATE OR REPLACE FUNCTION public.space_items_area_review_insert()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_project uuid; v_uid uuid := auth.uid();
begin
  select s.team_project_id into v_project from public.spaces s where s.id = new.space_id;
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

-- 1.8) Asıl → yansıma yayma artık anlamsız (yansımada saklanan içerik yok): tetikleyici ve işlev düşer. Yansıma → asıl yönü yalnız kayrak olarak kalır.
drop trigger if exists zz_space_items_file_fanout on public.space_items;
drop trigger if exists zz_space_items_file_fanout on public.team_items;
drop function if exists public.space_items_file_fanout();

create or replace function public.space_items_mirror_forward() returns trigger
language plpgsql security definer set search_path to 'public' as $function$
begin
  -- 518 contract (geçiş kolaylığı): yansıma artık içerik tutmaz. Eski bir istemci yansıma kimliğine içerik yazarsa değişiklik asıl öğeye
  -- iletilir ve yansıma boş kalır (sessiz kayıp yok). Yeni istemci içeriği doğrudan asıl öğeye yazar. Sonraki bir contract bu kayrağı kaldırır.
  if new.file_item_id is null or coalesce(current_setting('promptly.team_item_sync', true), '') = '1' then return new; end if;
  if (new.title, new.body, new.note, new.is_private) is distinct from (old.title, old.body, old.note, old.is_private) then
    update public.space_items set title = new.title, body = new.body, note = new.note, is_private = new.is_private where id = new.file_item_id;
    new.title := old.title; new.body := old.body; new.note := old.note; new.is_private := old.is_private;
  end if;
  return new;
end $function$;

-- Eski veriyi yansımaya çeviren tek seferlik dönüşüm de boşaltarak bağlar (CHECK ile uyumlu).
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
      from public.space_items i join public.spaces s on s.id = i.space_id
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

-- 1.7b) Var olan yansımaları boşalt. `promptly.team_item_sync` kayrağı, kilit/onay korumalarını ve iletmeyi atlar (içerik asıl öğede durur).
do $$
begin
  perform set_config('promptly.team_item_sync', '1', true);
  update public.space_items
     set title = '', body = '', note = '', is_private = false, rev_state = 'approved', rev_unit = null, rev_note = null,
         rev_submitted_at = null, rev_submitted_by = null, rev_decided_at = null, rev_decided_by = null
   where file_item_id is not null
     and (title <> '' or body <> '' or note <> '' or is_private or rev_state <> 'approved' or rev_unit is not null or rev_note is not null
          or rev_submitted_at is not null or rev_submitted_by is not null or rev_decided_at is not null or rev_decided_by is not null);
  perform set_config('promptly.team_item_sync', '', true);
end $$;

-- Boşaltmanın DB düzeyinde sigortası: yansımada içerik/onay sütunu dolu olamaz (yazımı kayrak/tetikleyici boş tutar; CHECK ihlalde fırlatır).
alter table public.space_items drop constraint if exists space_items_mirror_blank;
alter table public.space_items add constraint space_items_mirror_blank check (
  file_item_id is null
  or (title = '' and body = '' and note = '' and not is_private and rev_state = 'approved' and rev_unit is null and rev_note is null
      and rev_submitted_at is null and rev_submitted_by is null and rev_decided_at is null and rev_decided_by is null));
