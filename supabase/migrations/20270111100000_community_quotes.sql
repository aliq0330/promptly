-- ci:allow-destructive
-- Topluluğu akışta gönderi olarak paylaşma (docs/history/536-*): topluluk, `content_quotes`'un altıncı hedefidir
-- (Prompt, İstek, Workflow, Ayar paketi, Skill, Topluluk).
--
-- Alıntı topluluğun kopyası değil başvurusudur; akışta yalnız not + topluluk kartı görünür. Kendi beğeni/yorum/istatistik/bildirimi
-- alıntıya aittir (217'nin kuralı), topluluğun hiçbir sayacına karışmaz — bu yüzden `chat_groups`'a `quote_count` EKLENMEZ
-- (`handle_quote_count_change` topluluk satırında hiçbir dala girmez). Alıntılanabilen: `public` + `restricted` ("Kapalı") topluluk;
-- "Kapalı"nın KARTI zaten herkese okunur (`community_cards`), içeriği/üye listesi hâlâ üyeye özel. `private` (eski, yeni girişe kapalı)
-- ve silinmiş topluluk alıntılanamaz. Topluluk sonradan `private` olursa alıntı okuma politikasında kendiliğinden gizlenir (geri
-- açılınca geri gelir); topluluk silinirse alıntı CASCADE ile gider. Herkes alıntılayabilir (üye olmak gerekmez); yazma yolu hâlâ TEK
-- `create_quote` RPC'sidir (aynı 24 saatte bir, günde ≤30, not ≤500 kuralları).
--
-- Bildirim: topluluğun sahibi + yöneticileri (`owner`/`admin`) "topluluğunu akışında paylaştı" bildirimi alır (`_community_notify`,
-- sınıf `important`: Sessiz'de gelmez); alıntıyı yazan kendisi yöneticiyse kendine bildirim gitmez.
--
-- `-- ci:allow-destructive`: `content_quotes.target_id` üretilmiş sütunu yeni hedefi kapsayacak biçimde yeniden kurulur (PostgreSQL
-- üretilmiş ifadeyi değiştirmeye izin vermez) ve ona bağlı okuma politikası + dizin aynı işlemde yeniden yazılır; üç CHECK kısıtı da
-- yeni hedefi kapsar. Veri silinmez; sütun aynı satırlardan yeniden hesaplanır (20261201100000 ile aynı kalıp).

-- ============================================================================
-- 1) content_quotes: `community_id` + yeniden kurulan `target_id` + kısıtlar
-- ============================================================================
alter table public.content_quotes
  add column if not exists community_id uuid references public.chat_groups (id) on delete cascade;

drop policy if exists "Quotes are readable while their target is public" on public.content_quotes;
drop index if exists public.content_quotes_author_target_idx;
alter table public.content_quotes drop column target_id;
alter table public.content_quotes
  add column target_id uuid generated always as (coalesce(prompt_id, request_id, workflow_id, preset_id, skill_id, community_id)) stored;

create index content_quotes_author_target_idx on public.content_quotes (author_id, content_type, target_id, created_at desc);
create index if not exists content_quotes_community_idx on public.content_quotes (community_id) where community_id is not null;

create policy "Quotes are readable while their target is public" on public.content_quotes
  for select using (
    public.quote_target_ok(content_type, target_id)
    and not public.is_blocked((select auth.uid()), author_id)
  );

alter table public.content_quotes drop constraint content_quotes_type_check;
alter table public.content_quotes add constraint content_quotes_type_check
  check (content_type in ('prompt', 'request', 'workflow', 'preset', 'skill', 'community'));
alter table public.content_quotes drop constraint content_quotes_exactly_one_target;
alter table public.content_quotes add constraint content_quotes_exactly_one_target check (
  (prompt_id is not null)::integer + (request_id is not null)::integer + (workflow_id is not null)::integer
  + (preset_id is not null)::integer + (skill_id is not null)::integer + (community_id is not null)::integer = 1
);
alter table public.content_quotes drop constraint content_quotes_type_matches_target;
alter table public.content_quotes add constraint content_quotes_type_matches_target check (
  (content_type = 'prompt' and prompt_id is not null)
  or (content_type = 'request' and request_id is not null)
  or (content_type = 'workflow' and workflow_id is not null)
  or (content_type = 'preset' and preset_id is not null)
  or (content_type = 'skill' and skill_id is not null)
  or (content_type = 'community' and community_id is not null)
);

-- ============================================================================
-- 2) Yardımcılar: hedef bilgisi + başlık (Topluluk kolu)
-- ============================================================================
create or replace function public._quote_content_info(p_type text, p_id uuid)
returns table (owner_id uuid, shareable boolean)
language plpgsql
stable
security definer
set search_path = public
as $$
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
  elsif p_type = 'community' then
    -- Kartı herkese açık olan topluluklar: "Herkese açık" ve "Kapalı". Tamamen kapalı (eski `private`) asla.
    return query select x.created_by, (x.visibility in ('public', 'restricted'))
      from public.chat_groups x where x.id = p_id;
  end if;
end;
$$;
revoke all on function public._quote_content_info(text, uuid) from public, anon, authenticated;

create or replace function public._quote_target_title(p_type text, p_id uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(case p_type
    when 'prompt' then (select title from public.prompts where id = p_id)
    when 'request' then (select title from public.prompt_requests where id = p_id)
    when 'workflow' then (select title from public.workflows where id = p_id)
    when 'preset' then (select title from public.presets where id = p_id)
    when 'space' then (select title from public.spaces where id = p_id)
    when 'skill' then (select title from public.skills where id = p_id)
    when 'community' then (select name from public.chat_groups where id = p_id)
  end, '');
$$;
revoke all on function public._quote_target_title(text, uuid) from public, anon, authenticated;

-- ============================================================================
-- 3) create_quote: tek yazma yolu, Topluluk kabul eder (kurallar 217/394'tekiyle aynı)
-- ============================================================================
create or replace function public.create_quote(p_content_type text, p_content_id uuid, p_note text default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_info record;
  v_id uuid := gen_random_uuid();
begin
  if v_actor is null then
    raise exception 'not_authenticated';
  end if;
  if exists (select 1 from public.profiles where id = v_actor and posting_blocked) then
    raise exception 'forbidden';
  end if;
  if p_content_type not in ('prompt', 'request', 'workflow', 'preset', 'skill', 'community') or p_content_id is null then
    raise exception 'invalid_content';
  end if;
  if v_note is not null and char_length(v_note) > 500 then
    raise exception 'invalid_note';
  end if;

  select * into v_info from public._quote_content_info(p_content_type, p_content_id);
  if not found then
    raise exception 'content_not_found';
  end if;
  if not v_info.shareable then
    -- Başkasının özel içeriği için de aynı yanıt: varlığı sızmasın.
    if v_info.owner_id is distinct from v_actor then
      raise exception 'content_not_found';
    end if;
    raise exception 'content_not_public';
  end if;
  if v_info.owner_id <> v_actor and public.is_blocked(v_actor, v_info.owner_id) then
    raise exception 'blocked';
  end if;

  -- Aynı kişinin eşzamanlı iki isteği sınırı aşmasın.
  perform pg_advisory_xact_lock(hashtextextended('quote:' || v_actor::text, 0));
  if exists (
    select 1 from public.content_quotes q
     where q.author_id = v_actor and q.content_type = p_content_type and q.target_id = p_content_id
       and q.created_at > now() - interval '24 hours'
  ) then
    raise exception 'already_quoted';
  end if;
  if (select count(*) from public.content_quotes where author_id = v_actor and created_at > now() - interval '24 hours') >= 30 then
    raise exception 'quote_rate_limit';
  end if;

  insert into public.content_quotes (id, author_id, content_type, prompt_id, request_id, workflow_id, preset_id, skill_id, community_id, note)
  values (
    v_id, v_actor, p_content_type,
    case when p_content_type = 'prompt' then p_content_id end,
    case when p_content_type = 'request' then p_content_id end,
    case when p_content_type = 'workflow' then p_content_id end,
    case when p_content_type = 'preset' then p_content_id end,
    case when p_content_type = 'skill' then p_content_id end,
    case when p_content_type = 'community' then p_content_id end,
    v_note
  );
  return v_id;
end;
$$;
revoke all on function public.create_quote(text, uuid, text) from public, anon;
grant execute on function public.create_quote(text, uuid, text) to authenticated;

-- ============================================================================
-- 4) Bildirim: içerik alıntısında sahibe (değişmedi); topluluk alıntısında sahip + yöneticilere
-- ============================================================================
create or replace function public.notify_quote_created()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner uuid;
  v_name text;
  v_staff record;
begin
  if new.content_type = 'community' then
    select g.name into v_name from public.chat_groups g where g.id = new.community_id;
    -- Sahip + yöneticiler (rolü `owner`/`admin`); moderatörler değil. `important`: Sessiz düzeydeki üye bu bildirimi almaz.
    for v_staff in
      select m.user_id from public.conversation_members m
       where m.conversation_id = new.community_id and m.role in ('owner', 'admin')
    loop
      if v_staff.user_id <> new.author_id and not public.is_blocked(v_staff.user_id, new.author_id) then
        perform public._community_notify(
          v_staff.user_id, new.author_id, new.community_id, 'important',
          '"' || public.truncate_preview(coalesce(v_name, ''), 60) || '" topluluğunu akışında paylaştı.',
          public._quote_href(new.id),
          'cquote:' || new.id || ':' || v_staff.user_id
        );
      end if;
    end loop;
    return new;
  end if;

  select i.owner_id into v_owner from public._quote_content_info(new.content_type, new.target_id) i;
  if v_owner is null or v_owner = new.author_id or public.is_blocked(v_owner, new.author_id) then
    return new;
  end if;
  insert into public.notifications (recipient_id, actor_id, type, message, target_href, dedupe_key)
  values (
    v_owner, new.author_id, 'quote',
    'İçeriğini alıntıladı: "' || public.truncate_preview(public._quote_target_title(new.content_type, new.target_id)) || '"',
    public._quote_href(new.id),
    'quote:' || new.id
  )
  on conflict (dedupe_key) where dedupe_key is not null do nothing;
  return new;
end;
$$;
revoke all on function public.notify_quote_created() from public, anon, authenticated;
