-- 523: Ekip dosyası arşivi (docs/history/523-*; proje sayfası satırındaki ⋮ → "Arşivle"). Yalnız ekler (expand): iki yeni RPC.
-- Arşivlenen dosya proje listesinden (`team_project_get`, `archived_at is null` süzer), Gezgin'den ve sayılardan kalkar; içeriği, panoları ve
-- erişimi silinmez. Geri almak = `team_archive_file(dosya, false)` ("Arşivlenenler" bölümü). Yalnız proje LİDERİ arşivler/geri alır.
-- Onay bekleyen/değişiklik istenen öğesi olan dosya arşivlenmez (`file_has_pending`): lider kuyruğu arşivdeki dosyaya bağlanmasın.

create or replace function public.team_archive_file(p_file uuid, p_archived boolean)
returns void language plpgsql security definer set search_path = public as $$
declare f public.team_files; pr public.team_projects;
begin
  select * into f from public.team_files where id = p_file;
  if not found then raise exception 'project_not_found'; end if;
  perform public._team_project_require(f.project_id, 'lead');
  select * into pr from public.team_projects where id = f.project_id;
  if pr.archived_at is not null then raise exception 'project_archived'; end if;
  if p_archived is null then raise exception 'project_invalid'; end if;
  if (f.archived_at is not null) = p_archived then return; end if;
  if p_archived then
    if exists (select 1 from public.space_items i join public.spaces_with_team s on s.id = i.space_id
                where s.team_file_id = p_file and i.file_item_id is null and i.rev_state in ('pending', 'changes')) then
      raise exception 'file_has_pending';
    end if;
  elsif (select count(*) from public.team_files x where x.project_id = f.project_id and x.archived_at is null) >= 30 then
    raise exception 'team_file_limit';
  end if;
  update public.team_files set archived_at = case when p_archived then now() else null end where id = p_file;
  perform public._team_audit(pr.team_id, 'access', case when p_archived then 'file_archived' else 'file_restored' end, f.title, jsonb_build_object('project', pr.title));
end $$;

create or replace function public.team_project_archived_files(p_project uuid)
returns table(id uuid, title text, archived_at timestamptz) language plpgsql stable security definer set search_path = public as $$
begin
  perform public._team_project_require(p_project, 'lead');
  return query select f.id, f.title, f.archived_at from public.team_files f where f.project_id = p_project and f.archived_at is not null order by f.archived_at desc, f.id;
end $$;

revoke execute on function public.team_archive_file(uuid, boolean), public.team_project_archived_files(uuid) from public, anon;
grant execute on function public.team_archive_file(uuid, boolean), public.team_project_archived_files(uuid) to authenticated;
