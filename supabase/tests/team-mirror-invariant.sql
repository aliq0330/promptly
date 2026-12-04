-- Ekip dosyası öğesi değişmezi (docs/history/518-*, Faz 0a): bir yansımanın içerik + onay + başvuru sütunları HER ZAMAN asıl öğeyle aynıdır.
-- Bugün bunu iki yönlü tetikleyiciler (`space_items_mirror_forward`, `space_items_file_fanout`) sağlar; contract'tan sonra (yansıma içerik taşımaz)
-- AYNI değişmez görünüm üzerinden sağlanır — `_mirror_diff` görünümden okuduğu için test iki durumda da geçer.
-- Çalıştırma: supabase/tests/run-local.sh supabase/tests/team-mirror-invariant.sql ("FAILED=0" beklenir).
\pset pager off
\set ON_ERROR_STOP off
\set alice '''11111111-1111-4111-8111-111111111111'''
\set carol '''33333333-3333-4333-8333-333333333333'''
\set dave  '''44444444-4444-4444-8444-444444444444'''

insert into auth.users (id, email, raw_user_meta_data)
select u.id::uuid, u.name || '@test.dev', jsonb_build_object('username', u.name, 'display_name', initcap(u.name))
from (values (:alice,'alice'),(:carol,'carol'),(:dave,'dave')) as u(id, name);

create table public._results (n int, name text, ok boolean, detail text);
create table public._ctx (k text primary key, v text);
grant all on public._results, public._ctx to public;
create or replace function public._check(n int, name text, ok boolean, detail text default '') returns void language sql as
  $$ insert into public._results values (n, name, coalesce(ok,false), detail) $$;
create or replace function public._as_user(uid text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', uid, false);
  perform set_config('request.jwt.claim.role', case when uid = '' then 'anon' else 'authenticated' end, false);
end $$;
create or replace function public._try(q text) returns text language plpgsql as $$
begin execute q; return 'ok'; exception when others then return sqlerrm; end $$;
create or replace function public._g(key text) returns uuid language sql stable as $$ select v::uuid from public._ctx where k = key $$;
-- Asıl öğesinden farklı yansıma sayısı (içerik, onay ve başvuru sütunları; `updated_at` karşılaştırılmaz: yazan saati tetikleyici koyar).
-- Yansıma `space_items_resolved` görünümünden okunur: yansımanın kendi sütunları dolu da (bugün) boşaltılmış da (contract sonrası) değişmez AYNI kalır.
create or replace function public._mirror_diff() returns integer language sql security definer as $$
  select count(*)::integer
    from public.space_items_resolved m join public.space_items c on c.id = m.file_item_id
   where (m.kind, m.title, m.body, m.note, m.is_private, m.rev_state, m.rev_unit, m.rev_note,
          m.prompt_id, m.media_url, m.content_type, m.content_id, m.palette_id, m.is_draft, m.source_prompt_id,
          m.source_workflow_id, m.source_step_id, m.source_role, m.source_step_no, m.created_by)
         is distinct from
         (c.kind, c.title, c.body, c.note, c.is_private, c.rev_state, c.rev_unit, c.rev_note,
          c.prompt_id, c.media_url, c.content_type, c.content_id, c.palette_id, c.is_draft, c.source_prompt_id,
          c.source_workflow_id, c.source_step_id, c.source_role, c.source_step_no, c.created_by)
$$;
grant execute on function public._try(text) to public;
grant execute on function public._check(int, text, boolean, text), public._as_user(text), public._g(text), public._mirror_diff() to public;

-- Kurulum: alice ekip sahibi, carol projeyi açar (lider), dave düzenleyici.
set role authenticated;
select public._as_user(:alice);
select public.team_create('Atölye', '', 'primary') as v \gset t_
reset role;
insert into public._ctx values ('T', :'t_v');
insert into public.team_members (team_id, user_id, role) values (public._g('T'), :carol, 'editor'), (public._g('T'), :dave, 'member');
set role authenticated;
select public._as_user(:carol);
select public.team_create_project(public._g('T'), 'Villa', '', 'selected', 'view', jsonb_build_array(
  jsonb_build_object('type','member','id',:dave,'role','edit'))) as v \gset p_
select public.team_create_file(:'p_v'::uuid, 'Mutfak') as v \gset f_
select public.team_create_board(:'p_v'::uuid, 'Pano A', :'f_v'::uuid) as v \gset b1_
select public.team_create_board(:'p_v'::uuid, 'Pano B', :'f_v'::uuid) as v \gset b2_
reset role;
insert into public._ctx values ('P', :'p_v'), ('F', :'f_v'), ('B1', :'b1_v'), ('B2', :'b2_v');
insert into public.prompts (id, author_id, title, description, prompt_text, content_type, status, visibility) values
  ('aaaaaaaa-0000-4000-8000-000000000001', :alice, 'Genel prompt', '', 'merhaba {isim}', 'text', 'published', 'public');

select public._check(1, 'başlangıçta yansıma yok, değişmez doğru', public._mirror_diff() = 0);

-- 2) Lider panoya not ekler → asıl öğe + yansıma aynı; iki panoya yerleştirilir
set role authenticated;
select public._as_user(:carol);
insert into public.space_items (space_id, kind, title, body, x, y, created_by) values (public._g('B1'), 'note', 'Dolap', 'mat beyaz', 10, 20, :carol::uuid) returning id as v \gset n1_
insert into public.space_items (space_id, kind, prompt_id, created_by) values (public._g('B1'), 'prompt', 'aaaaaaaa-0000-4000-8000-000000000001', :carol::uuid) returning id as v \gset p1_
reset role;
insert into public._ctx values ('N1', :'n1_v'), ('PR1', :'p1_v');
insert into public._ctx select 'C1', file_item_id::text from public.space_items where id = :'n1_v'::uuid;
set role authenticated;
select public._as_user(:carol);
select public.team_board_place_items(public._g('B2'), array[public._g('C1')], 5, 5);
reset role;
select public._check(2, 'ekleme + yerleştirme sonrası yansımalar asıl öğeyle aynı', public._mirror_diff() = 0 and (select count(*) from public.space_items_resolved where file_item_id = public._g('C1')) = 2);

-- 3) İçerik düzenleme: yansıma kimliğiyle → asıl + öteki yansıma
set role authenticated;
select public._as_user(:carol);
-- `space_items_mirror_forward` contract 20270108'de kalkar: o durumda yansıma kimliğine içerik yazmak CHECK ile reddedilir, içerik asıl öğeye yazılır.
select to_regprocedure('public.space_items_mirror_forward()') is not null as has_fwd \gset
\if :has_fwd
update public.space_items set title = 'Dolap v2', body = 'koyu gri', note = 'not', is_private = true where id = public._g('N1');
\else
select public._try(format($$update public.space_items set title = 'Dolap v2' where id = %L$$, public._g('N1'))) as v \gset rej_
update public.space_items set title = 'Dolap v2', body = 'koyu gri', note = 'not', is_private = true where id = public._g('C1');
\endif
reset role;
\if :has_fwd
\else
select public._check(103, 'contract sonrası: yansıma kimliğine içerik yazmak reddedilir (iletilmez)', :'rej_v' <> 'ok');
\endif
select public._check(3, 'yansımadan düzenleme asıla ve öteki yansımaya iner',
  (select count(*) from public.space_items_resolved where (id = public._g('C1') or file_item_id = public._g('C1')) and title = 'Dolap v2' and body = 'koyu gri' and note = 'not' and is_private) = 3
  and public._mirror_diff() = 0);

-- 4) İçerik düzenleme: asıl öğe kimliğiyle → bütün yansımalar
set role authenticated;
select public._as_user(:carol);
update public.space_items set title = 'Dolap v3', is_private = false where id = public._g('C1');
reset role;
select public._check(4, 'asıl öğeden düzenleme bütün yansımalara iner',
  (select count(*) from public.space_items_resolved where (id = public._g('C1') or file_item_id = public._g('C1')) and title = 'Dolap v3' and not is_private) = 3
  and public._mirror_diff() = 0);

-- 5) Onay akışı: düzenleyici ekler (taslak), gönderir, lider onaylar; her adımda aynı
set role authenticated;
select public._as_user(:dave);
insert into public.space_items (space_id, kind, title, body, created_by) values (public._g('B1'), 'note', 'Dave notu', 'taslak', :dave::uuid) returning id as v \gset dn_
reset role;
insert into public._ctx values ('DN', :'dn_v');
select public._check(5, 'taslak: yansıma ve asıl aynı (rev_state dahil)', public._mirror_diff() = 0
  and (select rev_state from public.space_items_resolved where id = public._g('DN')) = 'draft');
set role authenticated;
select public._as_user(:dave);
select public.team_review_submit(array[public._g('DN')]);
reset role;
select public._check(6, 'onaya gönderildi: ikisi pending ve aynı', public._mirror_diff() = 0
  and (select rev_state from public.space_items_resolved where id = public._g('DN')) = 'pending');
set role authenticated;
select public._as_user(:carol);
select public.team_review_decide(array[public._g('DN')], 'changes', 'düzelt');
reset role;
select public._check(7, 'değişiklik istendi: ikisi changes, not aynı', public._mirror_diff() = 0
  and (select rev_state from public.space_items_resolved where id = public._g('DN')) = 'changes');
set role authenticated;
select public._as_user(:dave);
\if :has_fwd
update public.space_items set body = 'düzeltildi' where id = public._g('DN');
\else
update public.space_items set body = 'düzeltildi' where id = coalesce((select file_item_id from public.space_items where id = public._g('DN')), public._g('DN'));
\endif
select public.team_review_submit(array[public._g('DN')]);
select public._as_user(:carol);
select public.team_review_decide(array[public._g('DN')], 'approve');
reset role;
select public._check(8, 'onaylandı: ikisi approved ve içerik aynı', public._mirror_diff() = 0
  and (select rev_state from public.space_items_resolved where id = public._g('DN')) = 'approved'
  and (select body from public.space_items_resolved where id = public._g('DN')) = 'düzeltildi');

-- 6) Yansımayı panodan kaldırmak asılı etkilemez; asıl silinince yansımalar gider
set role authenticated;
select public._as_user(:carol);
delete from public.space_items where id = public._g('N1');
reset role;
select public._check(9, 'yansıma silinince asıl durur, değişmez doğru', (select count(*) from public.space_items_resolved where id = public._g('C1')) = 1 and public._mirror_diff() = 0);
set role authenticated;
select public._as_user(:carol);
select public.team_item_delete(public._g('C1'));
reset role;
select public._check(10, 'asıl silinince yansımaları da gider', (select count(*) from public.space_items_resolved where id = public._g('C1') or file_item_id = public._g('C1')) = 0 and public._mirror_diff() = 0);

-- 7) Başvuru (prompt) sütunları yansımada asıldan kopyalanır
select public._check(11, 'prompt yansımasının başvuru sütunları asılla aynı', public._mirror_diff() = 0
  and (select count(*) from public.space_items where kind = 'prompt' and prompt_id = 'aaaaaaaa-0000-4000-8000-000000000001') = 2);

-- 8) Asıl öğe görünümü (518 Faz 0b): yalnız ana alandaki asıl öğeler, yansıma yok, ziyaretçiye kapalı
select public._check(12, 'team_file_items_v yansıma içermez ve ana alandaki asıl öğeleri verir',
  (select count(*) from public.team_file_items_v) = (select count(*) from public.space_items i join public.spaces_with_team s on s.id = i.space_id where i.file_item_id is null and s.team_area_main and s.team_file_id is not null)
  and (select count(*) from public.team_file_items_v v join public.space_items i on i.id = v.id where i.file_item_id is not null) = 0);
set role anon;
select public._check(13, 'team_file_items_v ziyaretçiye kapalı', not has_table_privilege('anon', 'public.team_file_items_v', 'select'));
reset role;

select n, name, detail from public._results where not ok order by n;
select 'FAILED=' || count(*) from public._results where not ok;
select 'TOTAL=' || count(*) from public._results;
