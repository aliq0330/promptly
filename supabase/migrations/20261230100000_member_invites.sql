-- Üye daveti + kapalı toplulukta davet kabulü = katılma isteği (docs/history/514-*).
-- Yalnızca ekleyici: yeni sütun + aynı imzalı `create or replace` (hiçbir şey düşürülmez).
--
--   * Açık (public) ve kapalı (restricted) toplulukta SIRADAN ÜYE de davet gönderebilir (kapatılmamış topluluk; üye başına 24 saatte ≤ 30,
--     çağrı başına ≤ 10 kişi). Tamamen kapalı (private) toplulukta davet yine yalnız `manage_invites` yeteneğiyle.
--   * Davetli kabul edince: açık toplulukta doğrudan üye olur; kapalı toplulukta davet yönetici/yetkili tarafından gönderildiyse doğrudan
--     üye olur (eski davranış), SIRADAN ÜYE tarafından gönderildiyse kabul = KATILMA İSTEĞİ (yöneticiler karar verir). Karar daveti
--     gönderirken yazılan `requires_approval` bayrağıyla verilir; sonradan rol değişse de değişmez.
--   * Davet bildiriminin adresi davetin kimliğini taşır (`hl=invitation:<id>`): bildirim ayrıntısı Kabul/Reddet düğmelerini oradan çizer.

alter table public.chat_group_invitations
  add column if not exists requires_approval boolean not null default false;

-- Tek davet. Başarıda null, atlanırsa neden kodu döner. (`requires_approval` + adreste davet kimliği eklendi.)
create or replace function public._group_invite_one(p_group_id uuid, p_group_name text, p_actor uuid, p_invitee uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_visibility text;
  v_needs_approval boolean;
begin
  if p_invitee = p_actor then
    return 'self';
  end if;
  if not exists (select 1 from public.profiles where id = p_invitee) then
    return 'not_found';
  end if;
  if public.is_blocked(p_actor, p_invitee) then
    return 'blocked';
  end if;
  if exists (select 1 from public.conversation_members where conversation_id = p_group_id and user_id = p_invitee) then
    return 'already_member';
  end if;
  if exists (select 1 from public.chat_group_bans where group_id = p_group_id and user_id = p_invitee) then
    return 'banned';
  end if;

  update public.chat_group_invitations
     set status = 'expired', responded_at = now()
   where group_id = p_group_id and invitee_id = p_invitee and status = 'pending' and expires_at <= now();
  if exists (select 1 from public.chat_group_invitations where group_id = p_group_id and invitee_id = p_invitee and status = 'pending') then
    return 'already_invited';
  end if;
  if (select count(*) from public.chat_group_invitations where group_id = p_group_id and status = 'pending' and expires_at > now()) >= 100 then
    return 'invite_limit_reached';
  end if;

  -- Kapalı toplulukta, davet yetkisi OLMAYAN üyenin daveti doğrudan üyelik vermez (kabul = katılma isteği).
  select visibility into v_visibility from public.chat_groups where id = p_group_id;
  v_needs_approval := v_visibility = 'restricted' and not coalesce(public._group_can(p_group_id, p_actor, 'manage_invites'), false);

  insert into public.chat_group_invitations (group_id, invitee_id, inviter_id, requires_approval)
  values (p_group_id, p_invitee, p_actor, v_needs_approval)
  returning id into v_id;

  perform public._group_audit(p_group_id, p_group_name, p_actor, p_invitee, 'invitation_sent',
    jsonb_build_object('invitation_id', v_id, 'requires_approval', v_needs_approval));
  perform public._group_notify(
    p_invitee, p_actor, p_group_id,
    'Seni "' || public.truncate_preview(p_group_name, 60) || '" grubuna davet etti.',
    '/communities?tab=invites&hl=invitation:' || v_id,
    'grpinv:' || v_id
  );
  return null;
end;
$$;

revoke execute on function public._group_invite_one(uuid, text, uuid, uuid) from public, anon, authenticated;

create or replace function public.invite_to_chat_group(p_group_id uuid, p_user_ids uuid[])
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := public._group_actor();
  g public.chat_groups;
  v_staff boolean;
  v_cap integer;
  v_invitee uuid;
  v_reason text;
  v_invited integer := 0;
  v_skipped jsonb := '[]'::jsonb;
begin
  g := public._group_lock(p_group_id);
  v_staff := coalesce(public._group_can(p_group_id, v_actor, 'manage_invites'), false);
  if not v_staff then
    -- Sıradan üye: yalnız açık / kapalı ve kapatılmamış toplulukta davet edebilir (tamamen kapalıda yalnız yetkililer).
    if public._group_member_role(p_group_id, v_actor) is null
       or g.visibility not in ('public', 'restricted')
       or g.closed_at is not null then
      raise exception 'forbidden';
    end if;
  end if;
  if p_user_ids is null or array_length(p_user_ids, 1) is null then
    raise exception 'no_users';
  end if;
  v_cap := case when v_staff then 50 else 10 end;
  if not v_staff and (
    select count(*) from public.chat_group_invitations
     where group_id = p_group_id and inviter_id = v_actor and created_at > now() - interval '24 hours'
  ) >= 30 then
    raise exception 'invite_rate_limit';
  end if;
  for v_invitee in select distinct u from unnest(p_user_ids) as u limit v_cap loop
    v_reason := public._group_invite_one(p_group_id, g.name, v_actor, v_invitee);
    if v_reason is null then
      v_invited := v_invited + 1;
    else
      v_skipped := v_skipped || jsonb_build_array(jsonb_build_object('user_id', v_invitee, 'reason', v_reason));
    end if;
  end loop;
  return jsonb_build_object('invited_count', v_invited, 'skipped', v_skipped);
end;
$$;

-- Davete yalnızca davetli kişi yanıt verebilir; iptal edilmiş / kullanılmış / süresi dolmuş davet yeniden kullanılamaz.
-- Kapalı toplulukta üye davetinin kabulü katılma isteğine döner (`outcome = 'requested'`); aksi hâlde eskisi gibi üyelik.
create or replace function public.respond_chat_group_invitation(p_invitation_id uuid, p_accept boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := public._group_actor();
  v_group_id uuid;
  g public.chat_groups;
  i public.chat_group_invitations;
  v_staff record;
  v_request jsonb;
begin
  select group_id into v_group_id from public.chat_group_invitations where id = p_invitation_id and invitee_id = v_actor;
  if not found then
    raise exception 'invitation_not_found';
  end if;
  g := public._group_lock(v_group_id);
  select * into i from public.chat_group_invitations where id = p_invitation_id for update;
  if i.status <> 'pending' then
    raise exception 'invalid_state';
  end if;
  if i.expires_at <= now() then
    update public.chat_group_invitations set status = 'expired', responded_at = now() where id = p_invitation_id;
    return jsonb_build_object('outcome', 'expired');
  end if;

  if not p_accept then
    update public.chat_group_invitations set status = 'declined', responded_at = now() where id = p_invitation_id;
    perform public._group_audit(v_group_id, g.name, v_actor, v_actor, 'invitation_declined', jsonb_build_object('invitation_id', p_invitation_id));
    return jsonb_build_object('outcome', 'declined');
  end if;

  if public._group_member_role(v_group_id, v_actor) is not null then
    update public.chat_group_invitations set status = 'accepted', responded_at = now() where id = p_invitation_id;
    return jsonb_build_object('outcome', 'already_member', 'group_id', v_group_id);
  end if;
  if exists (select 1 from public.chat_group_bans where group_id = v_group_id and user_id = v_actor) then
    raise exception 'cannot_join';
  end if;
  if i.inviter_id is not null and public.is_blocked(v_actor, i.inviter_id) then
    raise exception 'blocked';
  end if;

  update public.chat_group_invitations set status = 'accepted', responded_at = now() where id = p_invitation_id;

  -- Kapalı topluluk + yetkisiz üyenin daveti: kabul = katılma isteği. Davet artık 'accepted' olduğundan `request_join_community`
  -- "bekleyen davet = doğrudan katılım" kısayoluna girmez; istek satırı açılır ve yetkililere haber verilir.
  if g.visibility = 'restricted' and i.requires_approval then
    perform public._group_audit(v_group_id, g.name, v_actor, v_actor, 'invitation_accepted',
      jsonb_build_object('invitation_id', p_invitation_id, 'as_request', true));
    v_request := public.request_join_community(v_group_id, null, false);
    perform public._group_notify(
      i.inviter_id, v_actor, v_group_id,
      'Davetini kabul etti: "' || public.truncate_preview(g.name, 60) || '"',
      '/messages/local?id=' || v_group_id,
      'grpinv:' || p_invitation_id || ':accepted',
      true
    );
    return jsonb_build_object('outcome', 'requested', 'group_id', null, 'request_id', v_request -> 'request_id');
  end if;

  perform public._group_add_member(v_group_id, v_actor, 'member');
  perform public._group_audit(v_group_id, g.name, v_actor, v_actor, 'invitation_accepted', jsonb_build_object('invitation_id', p_invitation_id));

  -- Daveti gönderen ve sahip/yöneticiler haberdar edilir (küçük gruplarda yeni üye bildirimi ayrıca gitmez).
  perform public._group_notify(
    i.inviter_id, v_actor, v_group_id,
    'Davetini kabul etti: "' || public.truncate_preview(g.name, 60) || '"',
    '/messages/local?id=' || v_group_id,
    'grpinv:' || p_invitation_id || ':accepted',
    true
  );
  if g.member_count + 1 <= 50 then
    for v_staff in
      select user_id from public.conversation_members
       where conversation_id = v_group_id and role in ('owner', 'admin') and user_id is distinct from i.inviter_id
    loop
      perform public._group_notify(
        v_staff.user_id, v_actor, v_group_id,
        '"' || public.truncate_preview(g.name, 60) || '" grubuna katıldı.',
        '/messages/local?id=' || v_group_id,
        'grpjoin:' || v_group_id || ':' || v_actor || ':' || extract(epoch from clock_timestamp())::bigint,
        true
      );
    end loop;
  end if;
  return jsonb_build_object('outcome', 'accepted', 'group_id', v_group_id);
end;
$$;

-- Aramadan / öneriden katılma BAŞVURUSU (`20260920070000_community_visibility.sql` ile aynı). Tek fark: "bekleyen davetim varsa doğrudan
-- katıl" kısayolu YALNIZ yetkili davetler için geçerlidir (`not requires_approval`); üye davetiyle onay atlanamaz.
create or replace function public.request_join_community(p_group_id uuid, p_message text default null, p_accept_rules boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := public._group_actor();
  g public.chat_groups;
  v_message text := nullif(btrim(coalesce(p_message, '')), '');
  v_request_id uuid;
  v_staff record;
begin
  if v_message is not null and char_length(v_message) > 300 then
    raise exception 'invalid_message';
  end if;
  g := public._group_lock(p_group_id);

  if public._group_member_role(p_group_id, v_actor) is not null then
    return jsonb_build_object('outcome', 'already_member', 'group_id', p_group_id);
  end if;
  if g.visibility = 'public' then
    return public.join_community(p_group_id, p_accept_rules);
  end if;
  if g.visibility <> 'restricted' then
    raise exception 'group_not_found';
  end if;
  if exists (select 1 from public.chat_group_bans where group_id = p_group_id and user_id = v_actor)
     or public._group_user_blocked(p_group_id, v_actor) then
    raise exception 'cannot_join';
  end if;
  if g.closed_at is not null then
    raise exception 'community_closed';
  end if;

  -- Yetkili birinden bekleyen bir davetim varsa başvuru yerine davet kabul sayılır.
  if exists (
    select 1 from public.chat_group_invitations
     where group_id = p_group_id and invitee_id = v_actor and status = 'pending' and expires_at > now() and not requires_approval
  ) then
    if coalesce(p_accept_rules, false) then
      perform public._community_record_acceptance(p_group_id, v_actor);
    end if;
    perform public._group_add_member(p_group_id, v_actor, 'member');
    perform public._group_audit(p_group_id, g.name, v_actor, v_actor, 'member_joined', jsonb_build_object('via', 'invitation'));
    return jsonb_build_object('outcome', 'joined', 'group_id', p_group_id);
  end if;

  if exists (select 1 from public.chat_group_join_requests where group_id = p_group_id and user_id = v_actor and status = 'pending') then
    return jsonb_build_object('outcome', 'already_requested', 'group_id', null);
  end if;
  if g.member_count >= g.member_limit then
    raise exception 'member_limit_reached';
  end if;
  -- Reddedilen kişi 24 saat sonra yeniden başvurabilir (geçmiş silinmez, yeni satır açılır).
  if exists (
    select 1 from public.chat_group_join_requests
     where group_id = p_group_id and user_id = v_actor and status = 'rejected' and decided_at > now() - interval '24 hours'
  ) then
    raise exception 'request_cooldown';
  end if;
  if g.pending_request_count >= 200
     or (select count(*) from public.chat_group_join_requests where user_id = v_actor and status = 'pending') >= 20 then
    raise exception 'request_limit_reached';
  end if;

  if coalesce(p_accept_rules, false) then
    perform public._community_record_acceptance(p_group_id, v_actor);
  end if;
  insert into public.chat_group_join_requests (group_id, user_id, message)
  values (p_group_id, v_actor, v_message)
  returning id into v_request_id;
  perform public._group_audit(p_group_id, g.name, v_actor, v_actor, 'request_created', jsonb_build_object('request_id', v_request_id, 'via', 'search'));

  -- Başvuruları yönetebilen (yetenek: manage_requests) herkese haber verilir.
  for v_staff in
    select user_id from public.conversation_members
     where conversation_id = p_group_id and role in ('owner', 'admin', 'moderator')
  loop
    if public._group_can(p_group_id, v_staff.user_id, 'manage_requests') then
      perform public._group_notify(
        v_staff.user_id, v_actor, p_group_id,
        '"' || public.truncate_preview(g.name, 60) || '" grubuna katılma isteği gönderdi.',
        '/messages/local?id=' || p_group_id || '&panel=requests',
        'grpreq:' || v_request_id || ':new:' || v_staff.user_id,
        true
      );
    end if;
  end loop;
  return jsonb_build_object('outcome', 'requested', 'group_id', null, 'request_id', v_request_id);
end;
$$;

-- Eski davet bildirimleri (`dedupe_key = grpinv:<davet>`) adreste davet kimliği taşımıyordu; ayrıntıda Kabul/Reddet çizilebilsin diye eklenir.
update public.notifications
   set target_href = '/communities?tab=invites&hl=invitation:' || substring(dedupe_key from 8)
 where dedupe_key ~ '^grpinv:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
   and target_href not like '%hl=invitation:%';
