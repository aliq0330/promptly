-- Topluluk SONRADAN kapalıya çevrilirse bekleyen üye davetleri de "istek gönder"e döner (docs/history/516-*).
-- Yalnızca ekleyici: yeni tetikleyici + bir kerelik veri düzeltmesi (hiçbir şey düşürülmez).
--
-- Sorun (514'ün açığı): `requires_approval` davet GÖNDERİLİRKEN topluluğun görünürlüğüne göre yazılır. Açık toplulukta bir üyenin
-- gönderdiği davetin bayrağı `false` kalıyordu; topluluk sonra kapatılınca davetli kabul edince onay beklemeden doğrudan üye oluyordu
-- (`respond_chat_group_invitation` yalnız bayrağa bakar). Çözüm: görünürlük 'restricted'e her geçtiğinde, davet gönderenin o an
-- `manage_invites` yeteneği yoksa bekleyen daveti de `requires_approval = true` yapılır; kabul artık katılma isteğine döner.
--   * Yetkili (sahip/yöneticiler) davetleri değişmez: kabul yine doğrudan üyelik verir.
--   * Daveti gönderen artık üye değilse ya da hesabı silindiyse (inviter_id null) yetkisi yok sayılır → onay istenir.
--   * Kapalıdan açığa dönüşte bayrağa dokunulmaz: `respond_chat_group_invitation` yalnız `restricted` iken bayrağı uygular.
--   * Karar tek tetikleyicidedir (set_chat_group_visibility ya da başka bir yol fark etmez).

create or replace function public._group_visibility_invites_flip()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.chat_group_invitations i
     set requires_approval = true
   where i.group_id = new.id
     and i.status = 'pending'
     and not i.requires_approval
     and not coalesce(public._group_can(new.id, i.inviter_id, 'manage_invites'), false);
  return null;
end;
$$;

revoke execute on function public._group_visibility_invites_flip() from public, anon, authenticated;

drop trigger if exists chat_groups_visibility_invites_flip on public.chat_groups;
create trigger chat_groups_visibility_invites_flip
  after update of visibility on public.chat_groups
  for each row
  when (old.visibility is distinct from new.visibility and new.visibility = 'restricted')
  execute function public._group_visibility_invites_flip();

-- Bir kerelik düzeltme: 514'ten sonra, topluluk kapatılmadan önce gönderilip hâlâ bekleyen ve şu an kapalı toplulukta duran yetkisiz
-- davetler (aynı açıktan doğrudan üyelik verirdi).
update public.chat_group_invitations i
   set requires_approval = true
  from public.chat_groups g
 where g.id = i.group_id
   and g.visibility = 'restricted'
   and i.status = 'pending'
   and not i.requires_approval
   and not coalesce(public._group_can(i.group_id, i.inviter_id, 'manage_invites'), false);
