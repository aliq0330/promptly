-- 522: Ekip dosyasında "Panoya ekle" kalkar — dosyadaki her öğe dosyanın İLK panosunda kendiliğinden vardır (docs/history/522-*).
-- Pano bir yer değil görünümdür: öğe dosyaya girince (asıl öğe `team_items`'a yazılınca) ilk panoda bir yansıma satırı açılır; dosyanın ilk panosu
-- oluşunca dosyadaki bütün öğeler o panoya yerleşir. Kullanıcı bir yansımayı "Panodan kaldırırsa" öğe dosyada kalır ve kendiliğinden geri GELMEZ
-- (yerleşim yalnız ekleme/ilk pano anında yapılır; açılışta eşitleme yok). Ek panolara kendiliğinden yerleşim YOKTUR.
-- Yalnız ekler (expand): yeni işlevler + tetikleyiciler; `space_items_file_link` aynı gövdeyle bir koşul genişler; `team_reorder_boards` grup şartını bırakır.

-- 1) `space_items_file_link`: otomatik yerleşim kendi işlem-yerel işaretini koyar; başkasının taslağı da yansıtılabilir (yansımanın görünürlüğü asıl öğeden çözülür).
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
     or (v_uid is not null and coalesce(current_setting('promptly.team_autoplace', true), '') <> '1'
         and not (c.rev_state = 'approved' or public._team_item_visible(c.space_id, c.rev_state, c.created_by))) then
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

-- 2) Yerleşim yardımcısı: verilen asıl öğeleri panoda (henüz yansıması yoksa) alta doğru 4 sütunlu ızgarayla yerleştirir. Hata ASLA asıl öğeyi bozmaz.
create or replace function public._team_board_autoplace(p_board uuid, p_canon uuid[])
returns integer language plpgsql security definer set search_path = public as $$
declare
  c public.space_items;
  v_base real;
  v_z integer;
  v_i integer := 0;
  v_n integer := 0;
begin
  if p_canon is null or cardinality(p_canon) = 0 then return 0; end if;
  select coalesce(max(y + h) + 24, 0), coalesce(max(z), 0) into v_base, v_z from public.space_items where space_id = p_board;
  perform set_config('promptly.team_autoplace', '1', true);
  for c in
    select i.* from public.space_items i
     where i.id = any(p_canon) and i.file_item_id is null and public._team_file_kind(i.kind, i.attached_item_id)
       and not exists (select 1 from public.space_items m where m.space_id = p_board and m.file_item_id = i.id)
     order by i.created_at, i.id
     limit 200
  loop
    begin
      v_z := v_z + 1;
      insert into public.space_items (space_id, kind, x, y, w, h, z, file_item_id, color, created_by)
      values (p_board, c.kind, (v_i % 4) * (c.w + 24), v_base + (v_i / 4) * (c.h + 24), c.w, c.h, v_z, c.id, c.color, c.created_by);
      v_i := v_i + 1;
      v_n := v_n + 1;
    exception when others then
      -- Yer yok (panoda öğe sınırı) ya da yetki: bu öğe panoda gösterilmez, dosyada durur.
      null;
    end;
  end loop;
  perform set_config('promptly.team_autoplace', '', true);
  return v_n;
end $$;
revoke execute on function public._team_board_autoplace(uuid, uuid[]) from public, anon, authenticated;

-- 3) Yeni asıl öğe → dosyanın ilk panosu. İŞLEM SONUNDA (ertelenmiş kısıt tetikleyicisi) bakılır: öğe o işlemde başka yolla (panodan açıldı, "Dosyaya ekle",
--    taşı/kopyala…) zaten bir panoya yerleştiyse hiçbir şey eklenmez; hiçbir panoda yoksa ilk panoya düşer. Böylece öğeyi ve kendi yansımasını yazan RPC'lerle çakışmaz.
create or replace function public.team_items_autoplace()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_file uuid; v_board uuid;
begin
  if not public._team_file_kind(new.kind, new.attached_item_id) then return null; end if;
  if exists (select 1 from public.space_items m where m.file_item_id = new.id) then return null; end if;
  select a.file_id into v_file from public.team_areas a where a.space_id = new.space_id and a.area_main and a.file_id is not null;
  if v_file is null then return null; end if;
  -- "İlk pano" = istemcinin gördüğü sıranın ilki: konum, sonra oluşturulma anı (`team_project_get` aynı sıralamayı verir).
  select a.space_id into v_board from public.team_areas a join public.spaces sp on sp.id = a.space_id
   where a.file_id = v_file and not a.area_main order by a.board_position, sp.created_at, a.space_id limit 1;
  if v_board is null then return null; end if;
  begin
    perform public._team_board_autoplace(v_board, array[new.id]);
  exception when others then null;
  end;
  return null;
end $$;
revoke execute on function public.team_items_autoplace() from public, anon, authenticated;
drop trigger if exists zz_team_items_autoplace on public.team_items;
create constraint trigger zz_team_items_autoplace after insert on public.team_items deferrable initially deferred for each row execute function public.team_items_autoplace();

-- 4) Dosyanın İLK panosu oluşunca dosyadaki bütün öğeler o panoya yerleşir.
create or replace function public.team_areas_autoplace()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_main uuid;
begin
  if new.area_main or new.file_id is null then return null; end if;
  if exists (select 1 from public.team_areas a where a.file_id = new.file_id and not a.area_main and a.space_id <> new.space_id) then return null; end if;
  v_main := public._team_file_main_area(new.file_id);
  if v_main is null then return null; end if;
  begin
    perform public._team_board_autoplace(new.space_id, array(select i.id from public.space_items i where i.space_id = v_main and i.file_item_id is null order by i.created_at, i.id));
  exception when others then null;
  end;
  return null;
end $$;
revoke execute on function public.team_areas_autoplace() from public, anon, authenticated;
drop trigger if exists zz_team_areas_autoplace on public.team_areas;
create trigger zz_team_areas_autoplace after insert on public.team_areas for each row execute function public.team_areas_autoplace();

-- 5) Pano sırası: artık "pano grubu" arayüzü yok; dosyanın panoları tek düz listedir. Sıralama aynı dosyanın panolarını kapsar (grup şartı kalktı).
create or replace function public.team_reorder_boards(p_project uuid, p_file uuid, p_ids uuid[])
returns void language plpgsql security definer set search_path = public as $$
declare v_uid uuid := public._team_project_require(p_project, 'edit'); n integer;
begin
  perform public._assert_can_act(true);
  if exists (select 1 from public.team_projects pr where pr.id = p_project and pr.archived_at is not null) then raise exception 'project_archived'; end if;
  if p_ids is null or cardinality(p_ids) = 0 or cardinality(p_ids) > 40 then raise exception 'project_invalid'; end if;
  if (select count(distinct x) from unnest(p_ids) x) <> cardinality(p_ids) then raise exception 'project_invalid'; end if;
  select count(*) into n from public.spaces_with_team s
   where s.id = any(p_ids) and s.team_project_id = p_project and s.team_file_id is not distinct from p_file and not s.team_area_main;
  if n <> cardinality(p_ids) then raise exception 'project_invalid'; end if;
  update public.spaces s set team_board_position = o.ord - 1 from unnest(p_ids) with ordinality as o(id, ord) where s.id = o.id;
end $$;
