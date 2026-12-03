-- 518 Faz 4 (expand): `canvas_access` — "bu kişi bu tuvali okuyabilir/düzenleyebilir mi?" kararının DÜZ, tek-satır-tek-karar tablosu.
-- Neden: 500 öğeli bir panoyu açmak RLS yüzünden 260–400 ms sürüyordu (RLS'siz 0,4 ms); maliyetin neredeyse tamamı her satırda ayrı çağrılan
-- `can_read_space` + `space_role` SECURITY DEFINER işlevlerindeydi (satır başına ~0,2 ms ×2, canon birleşimiyle ×2 daha). Okuma politikaları artık
-- `space_id in (select space_id from canvas_my_access)` yazar: sorgu başına BİR kez kurulan karma alt sorgu (satır başına işlev çağrısı yok).
-- Tek yazıcı: `space_members` (+ `team_members` rol/konuk süresi + `team_areas` ekip/yaratıcı) üzerindeki tetikleyiciler `canvas_access_refresh`'i çağırır;
-- karar formülü `_canvas_access_expected`'te TEK yerdedir ve eski `can_read_space/space_role/can_edit_space` tanımlarının birebir karşılığıdır.
-- Güvenlik: satır YOKSA erişim YOK (fail-closed); konuk süresi satırda `expires_at` olarak durur ve okumada `> now()` ile süzülür (zamanla bayatlamaz);
-- `canvas_access_reconcile()` kaynakla tablo arasındaki her farkı döndürür (testler 0 bekler), `canvas_access_repair()` onarır. İstemci tabloya HİÇ dokunmaz.
-- ci:allow-destructive  (yalnız `drop policy … ; create policy …` yeniden kurulumu ve `create or replace function` gövde değişimi; veri silinmez)
-- Geri alma: aşağıdaki "ESKİ TANIMLAR" bloğundaki işlev gövdeleri + politikalar yeniden kurulur (tablo/tetikleyiciler zararsız kalabilir).

create table if not exists public.canvas_access (
  space_id    uuid not null references public.spaces(id) on delete cascade,
  user_id     uuid not null references public.profiles(id) on delete cascade,
  member_role text not null check (member_role in ('owner', 'editor', 'viewer')),   -- space_members.role (can_edit_space bunu okur)
  role        text not null check (role in ('owner', 'editor', 'viewer')),          -- ETKİN rol (space_role): ekip sahibi/yöneticisi/alan yaratıcısı → 'owner'
  expires_at  timestamptz,                                                           -- konuk üyelik bitişi; null = süresiz
  primary key (space_id, user_id)
);
create index if not exists canvas_access_user_idx on public.canvas_access (user_id) include (space_id);
alter table public.canvas_access enable row level security;
-- İstemci tabloyu okumaz/yazmaz: politikasız RLS = kapalı. Okuma yalnız aşağıdaki görünümden (sahibi çalıştırır, kimlik `auth.uid()`ten gelir).
revoke all on public.canvas_access from public, anon, authenticated;

-- Çağıranın süresi dolmamış erişimleri. Politikalar bunu `space_id in (select space_id from public.canvas_my_access …)` biçiminde kullanır.
create or replace view public.canvas_my_access as
  select ca.space_id, ca.member_role, ca.role
    from public.canvas_access ca
   where ca.user_id = auth.uid()
     and (ca.expires_at is null or ca.expires_at > now());
revoke all on public.canvas_my_access from public;
grant select on public.canvas_my_access to anon, authenticated;

-- Karar formülü (TEK yer): eski `space_role` / `_space_member_expired` ile aynı.
create or replace function public._canvas_access_expected(p_space uuid, p_user uuid)
returns table (member_role text, role text, expires_at timestamptz)
language sql stable security definer set search_path = public as $$
  select m.role,
         case when m.role = 'owner' then 'owner'
              when s.team_id is not null and (public._team_role(s.team_id, p_user) in ('owner', 'admin') or s.team_creator_id = p_user) then 'owner'
              else m.role end,
         (select tm.guest_until from public.team_members tm where tm.team_id = s.team_id and tm.user_id = p_user and tm.role = 'guest')
    from public.space_members m
    join public.spaces_with_team s on s.id = m.space_id
   where m.space_id = p_space and m.user_id = p_user
$$;

create or replace function public.canvas_access_refresh(p_space uuid, p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
declare e record;
begin
  select * into e from public._canvas_access_expected(p_space, p_user);
  if not found then
    delete from public.canvas_access where space_id = p_space and user_id = p_user;
    return;
  end if;
  insert into public.canvas_access (space_id, user_id, member_role, role, expires_at)
  values (p_space, p_user, e.member_role, e.role, e.expires_at)
  on conflict (space_id, user_id) do update
    set member_role = excluded.member_role, role = excluded.role, expires_at = excluded.expires_at;
end $$;

-- Yazıcılar --------------------------------------------------------------------------------------------------------------------------------
create or replace function public.canvas_access_on_member() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    perform public.canvas_access_refresh(old.space_id, old.user_id);
    return old;
  end if;
  if tg_op = 'UPDATE' and (old.space_id, old.user_id) is distinct from (new.space_id, new.user_id) then
    perform public.canvas_access_refresh(old.space_id, old.user_id);
  end if;
  perform public.canvas_access_refresh(new.space_id, new.user_id);
  return new;
end $$;
drop trigger if exists canvas_access_on_member on public.space_members;
create trigger canvas_access_on_member after insert or update or delete on public.space_members
  for each row execute function public.canvas_access_on_member();

-- Ekip rolü / konuk süresi değişince o ekibin alanlarındaki etkin rol ya da süre değişir.
create or replace function public.canvas_access_on_team_member() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_team uuid := coalesce(new.team_id, old.team_id); v_user uuid := coalesce(new.user_id, old.user_id); v_space uuid;
begin
  for v_space in select s.id from public.spaces_with_team s where s.team_id = v_team loop
    perform public.canvas_access_refresh(v_space, v_user);
  end loop;
  return coalesce(new, old);
end $$;
drop trigger if exists canvas_access_on_team_member on public.team_members;
create trigger canvas_access_on_team_member after insert or update of role, guest_until or delete on public.team_members
  for each row execute function public.canvas_access_on_team_member();

-- Alanın ekibi / yaratıcısı değişince (ya da alan ekibe bağlanınca) üyelerinin etkin rolü yeniden hesaplanır.
create or replace function public.canvas_access_on_area() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_user uuid;
begin
  for v_user in select m.user_id from public.space_members m where m.space_id = new.space_id loop
    perform public.canvas_access_refresh(new.space_id, v_user);
  end loop;
  return new;
end $$;
drop trigger if exists canvas_access_on_area on public.team_areas;
create trigger canvas_access_on_area after insert or update of team_id, creator_id on public.team_areas
  for each row execute function public.canvas_access_on_area();

-- Dolgu: bugünkü tüm üyelikler.
insert into public.canvas_access (space_id, user_id, member_role, role, expires_at)
select m.space_id, m.user_id, e.member_role, e.role, e.expires_at
  from public.space_members m
  cross join lateral public._canvas_access_expected(m.space_id, m.user_id) e
on conflict (space_id, user_id) do update
  set member_role = excluded.member_role, role = excluded.role, expires_at = excluded.expires_at;

-- Sağlama: kaynakla tablo arasındaki farklar (boş dönmeli). `missing` = satır yok (erişim kaybı), `stale` = fazla satır (yetkisiz erişim riski), `differs` = değer farkı.
create or replace function public.canvas_access_reconcile()
returns table (space_id uuid, user_id uuid, problem text)
language sql stable security definer set search_path = public as $$
  with want as (
    select m.space_id, m.user_id, e.member_role, e.role, e.expires_at
      from public.space_members m
      cross join lateral public._canvas_access_expected(m.space_id, m.user_id) e)
  select coalesce(w.space_id, a.space_id), coalesce(w.user_id, a.user_id),
         case when a.space_id is null then 'missing' when w.space_id is null then 'stale' else 'differs' end
    from want w full join public.canvas_access a on a.space_id = w.space_id and a.user_id = w.user_id
   where a.space_id is null or w.space_id is null
      or (a.member_role, a.role, a.expires_at) is distinct from (w.member_role, w.role, w.expires_at)
$$;

create or replace function public.canvas_access_repair() returns integer
language plpgsql security definer set search_path = public as $$
declare r record; n integer := 0;
begin
  for r in select * from public.canvas_access_reconcile() loop
    perform public.canvas_access_refresh(r.space_id, r.user_id);
    n := n + 1;
  end loop;
  return n;
end $$;

-- Yalnız sahip rol çağırır (istemci/anon/authenticated değil): yönetim/CI/sağlama.
revoke execute on function public._canvas_access_expected(uuid, uuid), public.canvas_access_refresh(uuid, uuid), public.canvas_access_on_member(),
  public.canvas_access_on_team_member(), public.canvas_access_on_area(), public.canvas_access_reconcile(), public.canvas_access_repair()
  from public, anon, authenticated;

-- ESKİ TANIMLAR (geri alma için; bu migration'dan ÖNCEKİ gövdeler):
--   can_read_space(p)  : exists (select 1 from spaces s where s.id = p and exists (select 1 from space_members m where m.space_id = s.id and m.user_id = auth.uid())
--                                and not _space_member_expired(s.id, auth.uid()))
--   can_edit_space(p)  : exists (select 1 from spaces s join space_members m on m.space_id = s.id and m.user_id = auth.uid()
--                                where s.id = p and s.archived_at is null and m.role in ('owner','editor') and not _space_member_expired(s.id, auth.uid()))
--   space_role(p)      : case when _space_member_expired(s.id, auth.uid()) then null when m.role='owner' then 'owner'
--                             when s.team_id is not null and (_team_role(s.team_id, auth.uid()) in ('owner','admin') or s.team_creator_id = auth.uid()) then 'owner'
--                             else m.role end   (space_members m ⋈ spaces_with_team s where m.space_id = p and m.user_id = auth.uid())
--   Politikalar: SELECT `can_read_space(space_id) AND (space_role(space_id) IS NOT NULL OR NOT <özel not koşulu>)`.

create or replace function public.can_read_space(p_space uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.canvas_access ca
                  where ca.space_id = p_space and ca.user_id = auth.uid() and (ca.expires_at is null or ca.expires_at > now()))
$$;

create or replace function public.can_edit_space(p_space uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.canvas_access ca
                   join public.spaces s on s.id = ca.space_id
                  where ca.space_id = p_space and ca.user_id = auth.uid() and s.archived_at is null
                    and ca.member_role in ('owner', 'editor') and (ca.expires_at is null or ca.expires_at > now()))
$$;

create or replace function public.space_role(p_space uuid) returns text
language sql stable security definer set search_path = public as $$
  select ca.role from public.canvas_access ca
   where ca.space_id = p_space and ca.user_id = auth.uid() and (ca.expires_at is null or ca.expires_at > now())
$$;

-- Okuma politikaları: satır başına işlev yerine sorgu başına tek karma alt sorgu.
-- "özel not yalnız üyeye" koşulu (`space_role(...) is not null or not özel`) kalktı: okumak zaten üyelik ister, yani her okuyucu üyedir (koşul hep doğruydu).
drop policy if exists "Items follow their space; private notes only for members" on public.space_items;
create policy "Items follow their space; private notes only for members" on public.space_items for select
  using (space_id in (select a.space_id from public.canvas_my_access a));

drop policy if exists "Connections follow their space; private notes only for members" on public.space_connections;
create policy "Connections follow their space; private notes only for members" on public.space_connections for select to anon, authenticated
  using (space_id in (select a.space_id from public.canvas_my_access a));

drop policy if exists "Groups follow their space" on public.space_groups;
create policy "Groups follow their space" on public.space_groups for select to anon, authenticated
  using (space_id in (select a.space_id from public.canvas_my_access a));

drop policy if exists "Palettes follow their space" on public.space_palettes;
create policy "Palettes follow their space" on public.space_palettes for select to anon, authenticated
  using (space_id in (select a.space_id from public.canvas_my_access a));

drop policy if exists "space_pin_comments_select" on public.space_pin_comments;
create policy "space_pin_comments_select" on public.space_pin_comments for select to authenticated
  using (space_id in (select a.space_id from public.canvas_my_access a));

drop policy if exists "team_areas readable with the space" on public.team_areas;
create policy "team_areas readable with the space" on public.team_areas for select
  using (space_id in (select a.space_id from public.canvas_my_access a));

drop policy if exists "Members see the member list, everyone sees their own row" on public.space_members;
create policy "Members see the member list, everyone sees their own row" on public.space_members for select to authenticated
  using (user_id = (select auth.uid()) or space_id in (select a.space_id from public.canvas_my_access a));

drop policy if exists "Invitee and owner see invitations" on public.space_invitations;
create policy "Invitee and owner see invitations" on public.space_invitations for select to authenticated
  using (invitee_id = (select auth.uid()) or space_id in (select a.space_id from public.canvas_my_access a where a.role = 'owner'));

do $$
declare v_name text;
begin
  select policyname into v_name from pg_policies where schemaname = 'public' and tablename = 'spaces' and cmd = 'SELECT';
  execute format('drop policy %I on public.spaces', v_name);
  execute format('create policy %I on public.spaces for select to anon, authenticated using (id in (select a.space_id from public.canvas_my_access a))', v_name);
end $$;

drop policy if exists "Owners update their spaces" on public.spaces;
create policy "Owners update their spaces" on public.spaces for update to authenticated
  using (id in (select a.space_id from public.canvas_my_access a where a.role = 'owner'))
  with check (id in (select a.space_id from public.canvas_my_access a where a.role = 'owner'));

drop policy if exists "Owners delete their spaces" on public.spaces;
create policy "Owners delete their spaces" on public.spaces for delete to authenticated
  using (id in (select a.space_id from public.canvas_my_access a where a.role = 'owner'));

drop policy if exists "Space media is readable while its space is" on storage.objects;
create policy "Space media is readable while its space is" on storage.objects for select to anon, authenticated
  using (bucket_id = 'space-media' and public._space_media_space_id(name) in (select a.space_id from public.canvas_my_access a));
