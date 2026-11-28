-- Prompt Compare — kaydedilen karşılaştırma oturumları (docs/history/491-*).
--
-- YALNIZCA EKLEYİCİ: iki yeni tablo + tetikleyici; mevcut hiçbir nesneye dokunmaz, `drop` yok.
--
--   * `prompt_comparisons`: kişinin kendi karşılaştırması (başlık, tür, isteğe bağlı AI analiz sonucu + önbellek anahtarı, birleştirme sonucunun
--     prompt kimliği). Prompt METNİ KOPYALANMAZ: tek doğruluk kaynağı `prompts` / `prompt_versions`.
--   * `prompt_comparison_items`: referans satırları (karşılaştırma, konum 0–2, prompt, isteğe bağlı sürüm numarası). En çok 3 prompt.
--
-- Güvenlik: iki tablo da YALNIZ sahibine görünür/yazılır (RLS). Bir satır eklenirken prompt, ÇAĞIRANIN RLS'i altında okunabilir olmalı ve
-- topluluğa/ekibe özgü, silinmiş olmamalı (`prompt_comparison_items_guard`, SECURITY INVOKER): başkasının özel promptu eklenemez.
-- Sahibi sonradan promptu özele çekerse eski referans kalır ama başkası zaten okuyamaz; sahibin kendi listesi `prompts` RLS'iyle süzülür.

create table if not exists public.prompt_comparisons (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  title text not null default '' check (char_length(title) <= 120),
  kind text not null default 'difference' check (kind in ('difference', 'versions', 'outputs', 'dna')),
  analysis jsonb,
  analysis_key text check (analysis_key is null or char_length(analysis_key) <= 200),
  merge_prompt_id uuid references public.prompts (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint prompt_comparisons_analysis_size check (analysis is null or pg_column_size(analysis) <= 65536)
);

create index if not exists prompt_comparisons_owner_idx on public.prompt_comparisons (owner_id, updated_at desc);
create index if not exists prompt_comparisons_merge_prompt_idx on public.prompt_comparisons (merge_prompt_id) where merge_prompt_id is not null;

create table if not exists public.prompt_comparison_items (
  comparison_id uuid not null references public.prompt_comparisons (id) on delete cascade,
  position smallint not null check (position between 0 and 2),
  prompt_id uuid not null references public.prompts (id) on delete cascade,
  version_number integer check (version_number is null or version_number > 0),
  created_at timestamptz not null default now(),
  primary key (comparison_id, position)
);

create index if not exists prompt_comparison_items_prompt_idx on public.prompt_comparison_items (prompt_id);

alter table public.prompt_comparisons enable row level security;
alter table public.prompt_comparison_items enable row level security;

revoke all on public.prompt_comparisons from public, anon, authenticated;
revoke all on public.prompt_comparison_items from public, anon, authenticated;
grant select, insert, update, delete on public.prompt_comparisons to authenticated;
grant select, insert, update, delete on public.prompt_comparison_items to authenticated;

drop policy if exists "prompt_comparisons owner select" on public.prompt_comparisons;
create policy "prompt_comparisons owner select" on public.prompt_comparisons for select to authenticated using (owner_id = (select auth.uid()));
drop policy if exists "prompt_comparisons owner insert" on public.prompt_comparisons;
create policy "prompt_comparisons owner insert" on public.prompt_comparisons for insert to authenticated with check (owner_id = (select auth.uid()));
drop policy if exists "prompt_comparisons owner update" on public.prompt_comparisons;
create policy "prompt_comparisons owner update" on public.prompt_comparisons for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
drop policy if exists "prompt_comparisons owner delete" on public.prompt_comparisons;
create policy "prompt_comparisons owner delete" on public.prompt_comparisons for delete to authenticated using (owner_id = (select auth.uid()));

drop policy if exists "prompt_comparison_items owner select" on public.prompt_comparison_items;
create policy "prompt_comparison_items owner select" on public.prompt_comparison_items for select to authenticated
  using (exists (select 1 from public.prompt_comparisons c where c.id = comparison_id and c.owner_id = (select auth.uid())));
drop policy if exists "prompt_comparison_items owner insert" on public.prompt_comparison_items;
create policy "prompt_comparison_items owner insert" on public.prompt_comparison_items for insert to authenticated
  with check (exists (select 1 from public.prompt_comparisons c where c.id = comparison_id and c.owner_id = (select auth.uid())));
drop policy if exists "prompt_comparison_items owner update" on public.prompt_comparison_items;
create policy "prompt_comparison_items owner update" on public.prompt_comparison_items for update to authenticated
  using (exists (select 1 from public.prompt_comparisons c where c.id = comparison_id and c.owner_id = (select auth.uid())))
  with check (exists (select 1 from public.prompt_comparisons c where c.id = comparison_id and c.owner_id = (select auth.uid())));
drop policy if exists "prompt_comparison_items owner delete" on public.prompt_comparison_items;
create policy "prompt_comparison_items owner delete" on public.prompt_comparison_items for delete to authenticated
  using (exists (select 1 from public.prompt_comparisons c where c.id = comparison_id and c.owner_id = (select auth.uid())));

-- === Koruma: karşılaştırılabilir prompt ==================================================================================================
-- SECURITY INVOKER: `prompts` okuması çağıranın RLS'inden geçer (başkasının özel promptu burada görünmez). Kural `lib/prompt-compare/access.ts` ile aynıdır.
create or replace function public.prompt_comparison_items_guard()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  if not exists (
    select 1 from public.prompts p
    where p.id = new.prompt_id
      and p.deleted_at is null
      and p.community_id is null
      and p.team_file_id is null
      and (p.author_id = (select auth.uid()) or (p.status = 'published' and p.visibility = 'public'))
  ) then
    raise exception 'compare_forbidden';
  end if;
  if new.version_number is not null and not exists (
    select 1 from public.prompt_versions v where v.prompt_id = new.prompt_id and v.version_number = new.version_number
  ) then
    raise exception 'compare_version_not_found';
  end if;
  return new;
end $$;

revoke all on function public.prompt_comparison_items_guard() from public, anon, authenticated;
drop trigger if exists prompt_comparison_items_guard on public.prompt_comparison_items;
create trigger prompt_comparison_items_guard before insert or update of prompt_id, version_number on public.prompt_comparison_items
  for each row execute function public.prompt_comparison_items_guard();

-- === Koruma: karşılaştırma sınırları ve birleştirme sonucu ================================================================================
-- Kişi başına en çok 50 karşılaştırma; birleştirme sonucu YALNIZ kişinin kendi promptu olabilir. SECURITY DEFINER sayım için (RLS satırları kişinin kendisi zaten görür,
-- ama tetikleyici sahibin hesabıyla çalışmasın diye sabit search_path ile).
create or replace function public.prompt_comparisons_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    if (select count(*) from public.prompt_comparisons c where c.owner_id = new.owner_id) >= 50 then
      raise exception 'comparison_limit';
    end if;
  else
    new.owner_id := old.owner_id;
    new.created_at := old.created_at;
  end if;
  new.updated_at := now();
  if new.merge_prompt_id is not null and not exists (
    select 1 from public.prompts p where p.id = new.merge_prompt_id and p.author_id = new.owner_id
  ) then
    raise exception 'compare_merge_not_owned';
  end if;
  return new;
end $$;

revoke all on function public.prompt_comparisons_guard() from public, anon, authenticated;
drop trigger if exists prompt_comparisons_guard on public.prompt_comparisons;
create trigger prompt_comparisons_guard before insert or update on public.prompt_comparisons
  for each row execute function public.prompt_comparisons_guard();

drop trigger if exists prompt_comparisons_enforce_can_post on public.prompt_comparisons;
create trigger prompt_comparisons_enforce_can_post before insert on public.prompt_comparisons
  for each row execute function public.enforce_can_post('all');
drop trigger if exists prompt_comparisons_rate_limit on public.prompt_comparisons;
create trigger prompt_comparisons_rate_limit before insert on public.prompt_comparisons
  for each row execute function public.enforce_rate_limit('comparison', '30', '3600');
