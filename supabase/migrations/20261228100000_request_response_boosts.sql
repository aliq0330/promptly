-- İstek yanıtlarında "Üste çıkar" oyu + istek sahibinin seçim notu (docs/history/497-*).
--
-- Yalnızca ekleyicidir (expand): yeni tablo + RPC'ler + bir sütun + bir tetikleyici. Mevcut fonksiyon/sütun değişmez ya da silinmez;
-- eski `select_prompt_request_response` olduğu gibi çalışmaya devam eder (yeni istemci `select_request_response`'u kullanır).
--
--   * `request_response_boosts` — kişi başına YANIT başına tek oy; bir istekte kişi başına en çok `request_boost_limit()` (3) oy.
--     İstemciye kapalı: yazma YALNIZ `set_response_boost`, okuma YALNIZ `request_response_boost_state`.
--     Sayaç sütunu YOK: sayılar istek başına `count(*) … group by` ile okunur (yanıtlar az, `request_id` indeksli) → sıcak `prompts` tablosuna dokunulmaz.
--   * `prompt_requests.selection_note` — istek sahibinin seçtiği yanıta bıraktığı kısa herkese açık not (≤ 300).
--     Seçim kalkınca ya da başka yanıta geçince kendiliğinden temizlenir (tetikleyici); yazma yolu `select_request_response`.
--
-- Kötüye kullanma önlemleri (sunucuda; istemci tek koruma değildir): yalnız yayında + herkese açık + topluluğa/ekibe ait olmayan istek yanıtı,
-- yazar kendi yanıtını yükseltemez, istek sahibi yükseltemez (onun aracı "seç"), engelleme iki yönlü, askı (`enforce_can_post`), saatte 60 oy
-- (`enforce_rate_limit`), hak sınırı danışma kilidiyle (aynı kişinin eşzamanlı iki isteği sınırı aşamaz).
-- Kısa kodlar: `not_authenticated`, `not_found`, `self_boost_not_allowed`, `request_owner_cannot_boost`, `interaction_blocked`, `boost_limit`, `note_too_long`.

-- Hak sınırı tek yerde (istemci aynası `src/lib/request-responses.ts` MAX_BOOSTS_PER_REQUEST; birim test migration metniyle karşılaştırır).
create or replace function public.request_boost_limit()
returns integer language sql immutable as $$ select 3 $$;
revoke all on function public.request_boost_limit() from public, anon;
grant execute on function public.request_boost_limit() to authenticated;

create table if not exists public.request_response_boosts (
  prompt_id uuid not null references public.prompts (id) on delete cascade,
  request_id uuid not null references public.prompt_requests (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (prompt_id, user_id)
);
alter table public.request_response_boosts enable row level security;
revoke all on public.request_response_boosts from public, anon, authenticated;
create index if not exists request_response_boosts_request_idx on public.request_response_boosts (request_id, user_id);
create index if not exists request_response_boosts_user_idx on public.request_response_boosts (user_id);

-- Güvenlik/sosyal kurallar (docs/history/224-*): askı/paylaşım engeli ve hız sınırı yazma yolunda da geçerli.
drop trigger if exists request_response_boosts_can_post on public.request_response_boosts;
create trigger request_response_boosts_can_post before insert on public.request_response_boosts
  for each row execute function public.enforce_can_post('all');
drop trigger if exists request_response_boosts_rate_limit on public.request_response_boosts;
create trigger request_response_boosts_rate_limit before insert on public.request_response_boosts
  for each row execute function public.enforce_rate_limit('response_boost', '60', '3600');

-- Oy ver / geri al. Dönüş: o yanıtın güncel sayısı + benim oyum + kalan hakkım.
create or replace function public.set_response_boost(p_prompt_id uuid, p_on boolean)
returns table (boost_count integer, my_boost boolean, rights_left integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me uuid := auth.uid();
  v_request uuid;
  v_author uuid;
  v_request_author uuid;
  v_limit integer := public.request_boost_limit();
  v_used integer;
begin
  if v_me is null then raise exception 'not_authenticated'; end if;

  select p.request_id, p.author_id into v_request, v_author
  from public.prompts p
  where p.id = p_prompt_id and p.origin_type = 'request_response' and p.status = 'published' and p.visibility = 'public'
    and p.deleted_at is null and p.community_id is null and p.team_file_id is null and p.request_id is not null;
  if not found then raise exception 'not_found'; end if;

  select r.author_id into v_request_author
  from public.prompt_requests r
  where r.id = v_request and r.deleted_at is null and not r.is_draft and r.visibility = 'public'
    and r.community_id is null and r.team_file_id is null;
  if not found then raise exception 'not_found'; end if;

  if v_author = v_me then raise exception 'self_boost_not_allowed'; end if;
  if v_request_author = v_me then raise exception 'request_owner_cannot_boost'; end if;
  if public.is_blocked(v_me, v_author) or public.is_blocked(v_me, v_request_author) then raise exception 'interaction_blocked'; end if;

  -- Aynı kişinin aynı istekteki eşzamanlı iki çağrısı sınırı birlikte aşamasın.
  perform pg_advisory_xact_lock(hashtextextended(v_me::text || ':' || v_request::text, 0));

  if coalesce(p_on, false) then
    if not exists (select 1 from public.request_response_boosts b where b.prompt_id = p_prompt_id and b.user_id = v_me) then
      select count(*) into v_used from public.request_response_boosts b where b.request_id = v_request and b.user_id = v_me;
      if v_used >= v_limit then raise exception 'boost_limit'; end if;
      insert into public.request_response_boosts (prompt_id, request_id, user_id) values (p_prompt_id, v_request, v_me);
    end if;
  else
    delete from public.request_response_boosts b where b.prompt_id = p_prompt_id and b.user_id = v_me;
  end if;

  select count(*) into v_used from public.request_response_boosts b where b.request_id = v_request and b.user_id = v_me;
  return query
  select (select count(*)::integer from public.request_response_boosts b where b.prompt_id = p_prompt_id),
         exists (select 1 from public.request_response_boosts b where b.prompt_id = p_prompt_id and b.user_id = v_me),
         greatest(v_limit - v_used, 0);
end $$;
revoke all on function public.set_response_boost(uuid, boolean) from public, anon;
grant execute on function public.set_response_boost(uuid, boolean) to authenticated;

-- İstek sayfasının tek çağrısı: her görünür yanıt için oy sayısı + benim oyum. Ziyaretçiye de açıktır (sayılar herkese açık istekte herkese görünür;
-- ziyaretçide my_boost false). Kim oy verdi ASLA dönmez. Okunamayan istek (özel/taslak/topluluk/yok) boş döner — varlığı sızmaz.
create or replace function public.request_response_boost_state(p_request_id uuid)
returns table (prompt_id uuid, boost_count integer, my_boost boolean)
language sql
stable
security definer
set search_path = public
as $$
  select p.id,
         (select count(*)::integer from public.request_response_boosts b where b.prompt_id = p.id),
         coalesce(auth.uid() is not null and exists (select 1 from public.request_response_boosts b where b.prompt_id = p.id and b.user_id = auth.uid()), false)
  from public.prompts p
  join public.prompt_requests r on r.id = p.request_id
  where p.request_id = p_request_id and p.origin_type = 'request_response' and p.status = 'published' and p.visibility = 'public'
    and p.deleted_at is null and p.community_id is null and p.team_file_id is null
    and r.deleted_at is null and not r.is_draft and r.visibility = 'public' and r.community_id is null and r.team_file_id is null
$$;
revoke all on function public.request_response_boost_state(uuid) from public;
grant execute on function public.request_response_boost_state(uuid) to anon, authenticated;

-- === İstek sahibinin seçim notu ===========================================

alter table public.prompt_requests add column if not exists selection_note text;
alter table public.prompt_requests drop constraint if exists prompt_requests_selection_note_len;
alter table public.prompt_requests add constraint prompt_requests_selection_note_len
  check (selection_note is null or char_length(selection_note) <= 300);

-- Seçim kalkınca ya da başka yanıta geçince eski not kalmasın. `select_request_response` notu kendisi yazar ve işlem-yerel işaret koyar;
-- eski RPC'yi (not bilmeyen) ya da doğrudan güncellemeyi kullanan istemci bayat not bırakamaz.
create or replace function public.prompt_requests_selection_note_guard()
returns trigger language plpgsql as $$
begin
  if new.selected_response_prompt_id is null then
    new.selection_note := null;
  elsif new.selected_response_prompt_id is distinct from old.selected_response_prompt_id
        and coalesce(current_setting('promptly.selection_note_set', true), '') <> 'on' then
    new.selection_note := null;
  end if;
  return new;
end $$;
revoke all on function public.prompt_requests_selection_note_guard() from public, anon, authenticated;

drop trigger if exists prompt_requests_selection_note_guard on public.prompt_requests;
create trigger prompt_requests_selection_note_guard before update on public.prompt_requests
  for each row execute function public.prompt_requests_selection_note_guard();

-- Seç / değiştir / kaldır (`p_response_prompt_id` null) + isteğe bağlı not. Aynı yanıt yeniden verilirse yalnız not güncellenir.
-- Durum kuralları eski RPC ile aynıdır (seçim = `answered`; kaldırınca manuel kapatılmışsa `closed`, değilse `open`).
create or replace function public.select_request_response(
  p_request_id uuid,
  p_response_prompt_id uuid default null,
  p_note text default null
)
returns public.prompt_requests
language plpgsql
set search_path = public
as $$
declare
  v_request public.prompt_requests;
  v_new_status text;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  select * into v_request from public.prompt_requests where id = p_request_id;
  if not found then raise exception 'İstek bulunamadı.'; end if;
  if v_request.author_id <> auth.uid() then raise exception 'Yalnızca isteğin sahibi bir yanıt seçebilir.'; end if;
  if v_note is not null and char_length(v_note) > 300 then raise exception 'note_too_long'; end if;

  if p_response_prompt_id is not null then
    if not exists (
      select 1 from public.prompts
      where id = p_response_prompt_id and request_id = p_request_id and origin_type = 'request_response' and deleted_at is null
    ) then
      raise exception 'Seçilen yanıt bu isteğe ait değil.';
    end if;
    v_new_status := 'answered';
  else
    v_new_status := case when v_request.closed_by_owner then 'closed' else 'open' end;
    v_note := null;
  end if;

  perform set_config('promptly.selection_note_set', 'on', true);
  update public.prompt_requests
  set selected_response_prompt_id = p_response_prompt_id, status = v_new_status, selection_note = v_note
  where id = p_request_id
  returning * into v_request;
  perform set_config('promptly.selection_note_set', 'off', true);

  return v_request;
end $$;
revoke all on function public.select_request_response(uuid, uuid, text) from public, anon;
grant execute on function public.select_request_response(uuid, uuid, text) to authenticated;
