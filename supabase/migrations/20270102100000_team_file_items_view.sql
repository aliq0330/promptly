-- Ekip dosyası ASIL öğeleri görünümü (docs/history/518-*, Faz 0b). Ekleyicidir; davranış değiştirmez.
--
-- "Yansımayı iki kez sayma" kuralı (376) şimdiye dek her sorguda `file_item_id is null` + ana alan koşuluyla elle yazılıyordu. Bu görünüm kuralı
-- YAPISAL yapar: dosyanın asıl öğeleri = bir dosyanın ana alanındaki, yansıma olmayan satırlar. Yeni bir sayaç/liste/okuma bunu kullanır.
-- `security_invoker`: alttaki tabloların RLS'i (taslak gizleme RESTRICTIVE politikaları dahil) çağıranın yetkisiyle işler; ziyaretçiye KAPALI.
create or replace view public.team_file_items_v with (security_invoker = true) as
select i.id, i.space_id, s.team_project_id as project_id, s.team_file_id as file_id, i.kind,
       i.title, i.body, i.note, i.is_private, i.color, i.group_id,
       i.prompt_id, i.media_url, i.media_width, i.media_height, i.is_draft, i.source_prompt_id,
       i.content_type, i.content_id, i.palette_id,
       i.source_workflow_id, i.source_step_id, i.source_role, i.source_step_no,
       i.rev_state, i.rev_unit, i.rev_note, i.rev_submitted_at, i.rev_submitted_by, i.rev_decided_at, i.rev_decided_by,
       i.created_by, i.created_at, i.updated_by, i.updated_at
  from public.space_items i
  join public.spaces s on s.id = i.space_id
 where i.file_item_id is null and s.team_file_id is not null and s.team_area_main;

revoke all on public.team_file_items_v from public, anon;
grant select on public.team_file_items_v to authenticated;
