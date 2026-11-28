-- ci:allow-destructive
-- Ekip şikâyeti (docs/history/489-*): ekibin KENDİSİ (özel ekip dahil) site moderatörlerine bildirilebilir. Yalnız ekibin adı ve sebep iletilir;
-- moderatör ekibin içeriğine/üyelerine bu yoldan ulaşamaz (kuyruk satırında bağlantı ve yazar YOK, "kaldır" eylemi bu türde yoktur).
-- Ekip KANALI mesajı şikâyeti eskisi gibi ekip yönetimine gider (`team_report_message`, 20261111110000), değişmedi.
--
-- `-- ci:allow-destructive` işareti YALNIZCA CHECK kısıtının yeniden kurulumu içindir (reports_target_type_check: 'team' eklenir); hiçbir veri silinmez,
-- kısıt yalnız genişler (20261128100000 aynı kalıbı kullanmıştı).

alter table public.reports drop constraint reports_target_type_check;
alter table public.reports add constraint reports_target_type_check check (target_type = any (array[
  'prompt', 'comment', 'request', 'user', 'message', 'workflow', 'preset', 'story', 'space', 'quote', 'community', 'skill', 'team'
]));

create or replace function public._report_reasons_for(p_target_type text)
returns text[]
language sql
immutable
set search_path = public
as $$
  select case
    when p_target_type in ('prompt', 'request', 'workflow', 'preset', 'space', 'quote', 'story', 'skill')
      then array['spam', 'copyright', 'sexual', 'hate', 'harassment', 'violence', 'privacy', 'fraud', 'wrongcat', 'platform', 'other']
    when p_target_type = 'user'
      then array['impersonation', 'harassment', 'spam', 'hate', 'sexual', 'violence', 'privacy', 'fraud', 'other']
    when p_target_type in ('comment', 'message', 'chat_message')
      then array['harassment', 'spam', 'hate', 'sexual', 'violence', 'privacy', 'fraud', 'other']
    when p_target_type = 'community_post'
      then array['spam', 'harassment', 'hate', 'sexual', 'violence', 'wrongcat', 'copyright', 'privacy', 'fraud', 'platform', 'other']
    when p_target_type = 'community'
      then array['wrongcat', 'spam', 'hate', 'harassment', 'violence', 'fraud', 'impersonation', 'sexual', 'other']
    when p_target_type = 'team'
      then array['spam', 'hate', 'harassment', 'violence', 'fraud', 'impersonation', 'sexual', 'other']
    else array[]::text[]
  end
$$;

create or replace function public.submit_report(p_target_type text, p_target_id uuid, p_reason_code text, p_details text default null)
returns uuid
language plpgsql
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_details text := nullif(btrim(coalesce(p_details, '')), '');
  v_label text;
  v_reason text;
  v_group uuid;
  v_ok boolean := false;
  v_id uuid := gen_random_uuid();
begin
  if v_actor is null then
    raise exception 'not_authenticated';
  end if;
  if p_target_type is null or p_target_id is null or coalesce(array_length(public._report_reasons_for(p_target_type), 1), 0) = 0 then
    raise exception 'report_target_not_found';
  end if;
  if p_reason_code is null or not (p_reason_code = any (public._report_reasons_for(p_target_type))) then
    raise exception 'invalid_report_reason';
  end if;
  if v_details is not null and char_length(v_details) > 1000 then
    raise exception 'details_too_long';
  end if;
  if p_reason_code = 'other' and (v_details is null or char_length(v_details) < 3) then
    raise exception 'details_required';
  end if;
  v_label := public._report_reason_label(p_reason_code);

  -- Hedef: çağıranın kendi RLS'i altında okunabilir olmalı (göremediğin içeriği şikâyet edemezsin; varlığı da sızmaz).
  if p_target_type = 'community_post' then
    select community_id into v_group from public.community_posts where id = p_target_id;
    if v_group is null then raise exception 'report_target_not_found'; end if;
    return public.report_community_content(v_group, 'post', p_target_id, v_label, p_reason_code, v_details);
  elsif p_target_type = 'chat_message' then
    select conversation_id into v_group from public.messages where id = p_target_id;
    if v_group is null then raise exception 'report_target_not_found'; end if;
    -- Ekip kanalı mesajı: site moderatörlerine DEĞİL ekip yönetimine gider (özel kanal içeriği ekip dışına çıkmaz).
    if exists (select 1 from public.conversations c where c.id = v_group and c.kind = 'team_channel') then
      return public.team_report_message(p_target_id, p_reason_code, v_details);
    end if;
    return public.report_community_content(v_group, 'message', p_target_id, v_label, p_reason_code, v_details);
  end if;

  v_ok := case p_target_type
    when 'prompt' then exists (select 1 from public.prompts where id = p_target_id)
    when 'request' then exists (select 1 from public.prompt_requests where id = p_target_id)
    when 'workflow' then exists (select 1 from public.workflows where id = p_target_id)
    when 'preset' then exists (select 1 from public.presets where id = p_target_id)
    when 'skill' then exists (select 1 from public.skills where id = p_target_id)
    when 'comment' then exists (select 1 from public.prompt_comments where id = p_target_id)
    when 'user' then exists (select 1 from public.profiles where id = p_target_id)
    when 'message' then exists (select 1 from public.messages where id = p_target_id)
    when 'story' then exists (select 1 from public.stories where id = p_target_id)
    when 'space' then exists (select 1 from public.spaces where id = p_target_id)
    when 'quote' then exists (select 1 from public.content_quotes where id = p_target_id)
    when 'community' then exists (select 1 from public.community_cards(array[p_target_id]))
    -- Ekip: yalnız ekibin ÜYESİ (sahip hariç: kendi ekibini şikâyet edemez) şikâyet edebilir; üyelik satırı çağıranın kendi RLS'inden okunur
    -- (`_team_role` istemciye kapalıdır); üye olmayan için ekibin varlığı sızmaz.
    when 'team' then exists (select 1 from public.team_members tm where tm.team_id = p_target_id and tm.user_id = v_actor and tm.role <> 'owner')
    else false
  end;
  if not v_ok then
    raise exception 'report_target_not_found';
  end if;

  v_reason := v_label || case when v_details is not null then E'\n' || v_details else '' end;
  -- Yazma kapısı: `reports` INSERT politikası bu işlem-yerel işareti ister; istemci tabloya doğrudan yazarsa işaret yoktur ve reddedilir.
  perform set_config('promptly.submit_report', '1', true);
  begin
    insert into public.reports (id, reporter_id, target_type, target_id, reason, reason_code, details)
    values (v_id, v_actor, p_target_type, p_target_id, v_reason, p_reason_code, v_details);
  exception when unique_violation then
    perform set_config('promptly.submit_report', '', true);
    raise exception 'report_duplicate';
  end;
  perform set_config('promptly.submit_report', '', true);
  return v_id;
end;
$$;

create or replace function public.moderation_report_queue(p_status text, p_reason text)
returns table (id uuid, status text, reason text, created_at timestamptz, reviewed_at timestamptz, resolution_note text, target_type text, target_id uuid,
               reporter_id uuid, reporter_username text, target_exists boolean, target_title text, target_author_id uuid, target_author_username text,
               target_href text, reason_code text, details text)
language plpgsql
stable security definer
set search_path = public
as $$
begin
  if not public.is_moderator() then raise exception 'Yetkisiz.'; end if;
  return query
  select r.id, r.status, r.reason, r.created_at, r.reviewed_at, r.resolution_note, r.target_type, r.target_id,
    r.reporter_id, rp.username,
    (x.exists_), x.title, x.author_id, ap.username, x.href, r.reason_code, r.details
  from public.reports r
  join public.profiles rp on rp.id = r.reporter_id
  left join lateral (
    select true as exists_, p.title as title, p.author_id as author_id, '/prompts/local?id=' || p.id as href
      from public.prompts p where r.target_type = 'prompt' and p.id = r.target_id
    union all
    select true, q.title, q.author_id, '/requests/local?id=' || q.id
      from public.prompt_requests q where r.target_type = 'request' and q.id = r.target_id
    union all
    select true, w.title, w.creator_id, '/workflows/local?id=' || w.id
      from public.workflows w where r.target_type = 'workflow' and w.id = r.target_id
    union all
    select true, s.title, s.creator_id, '/presets/local?id=' || s.id
      from public.presets s where r.target_type = 'preset' and s.id = r.target_id
    union all
    select true, k.title, k.author_id, '/skills/local?id=' || k.id
      from public.skills k where r.target_type = 'skill' and k.id = r.target_id
    union all
    select true, left(c.body, 300), c.author_id, null::text
      from public.prompt_comments c where r.target_type = 'comment' and c.id = r.target_id
    union all
    select true, left(coalesce(m.body, ''), 300), m.sender_id, null::text
      from public.messages m where r.target_type = 'message' and m.id = r.target_id
    union all
    select true, u.display_name, u.id, '/profile/real?username=' || u.username
      from public.profiles u where r.target_type = 'user' and u.id = r.target_id
    union all
    select true, left(coalesce(st.layout -> 'layers' -> 0 ->> 'text', st.sticker_question, st.kind), 300), st.author_id, '/stories?id=' || st.id
      from public.stories st where r.target_type = 'story' and st.id = r.target_id
    union all
    select true, sp.title, sp.owner_id, '/spaces/local?id=' || sp.id
      from public.spaces sp where r.target_type = 'space' and sp.id = r.target_id
    union all
    select true, left(coalesce(qq.note, public._quote_target_title(qq.content_type, qq.target_id)), 300), qq.author_id, '/quotes/local?id=' || qq.id
      from public.content_quotes qq where r.target_type = 'quote' and qq.id = r.target_id
    union all
    select true, cg.name, cg.created_by, '/communities/local?id=' || cg.id
      from public.chat_groups cg where r.target_type = 'community' and cg.id = r.target_id
    union all
    -- Ekip: yalnız AD. Bağlantı ve yazar bilerek boş (özel ekibin içeriği/üyeleri moderatöre bu yoldan açılmaz).
    select true, tm.name, null::uuid, null::text
      from public.teams tm where r.target_type = 'team' and tm.id = r.target_id
  ) x on true
  left join public.profiles ap on ap.id = x.author_id
  where (p_status = 'all' or r.status = p_status)
    and (p_reason is null or p_reason = 'all'
         or (p_reason = 'legacy' and r.reason_code is null)
         or r.reason_code = p_reason)
  order by r.created_at desc
  limit 200;
end $$;
