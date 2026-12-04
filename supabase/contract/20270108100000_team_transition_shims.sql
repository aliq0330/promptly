-- docs/history/521-*: ekip içeriği geçiş kayrakları kaldırılır (CI TARAFINDAN UYGULANMAZ; yeni istemci yayınlandıktan ve eski sekmeler
-- yenilendikten sonra elle). Önkoşul: 20270104100000_team_mirror_blank + 20270105100000_team_areas_contract uygulanmış olmalı.
--
-- 1) `space_items_mirror_forward`: yansımaya yazılan içeriği asıl öğeye ileten geçiş kolaylığı idi (eski istemci için). Yansıma artık
--    CHECK `space_items_mirror_blank` ile içerik taşıyamaz; eski bir istemci yansımaya içerik yazarsa SESSİZCE iletilmez, CHECK hatası alır
--    (yeni istemci içeriği `updateSpaceItem(…, fileItemId)` ile doğrudan asıl öğeye yazar).
-- 2) `_team_backfill_file_items`: eski veriyi asıl öğe/yansımaya çeviren tek seferlik dönüşümdü; canlıda bağsız satır kalmadı.
-- 3) `promptly.team_item_sync` işlem-yerel bayrağı: yalnız (1) ve (2) ile tek seferlik contract blokları kurardı; iki korumadaki kontrolü kalkar.
drop trigger if exists aa_space_items_mirror_forward on public.space_items;
drop trigger if exists aa_space_items_mirror_forward on public.team_items;
drop function if exists public.space_items_mirror_forward();
drop function if exists public._team_backfill_file_items();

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
  if old.locked and (to_jsonb(new) - v_skip) is distinct from (to_jsonb(old) - v_skip) then
    raise exception 'space_item_locked';
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.space_items_area_review_update()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_project uuid; v_uid uuid := auth.uid();
begin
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
