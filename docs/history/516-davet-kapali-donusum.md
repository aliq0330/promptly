# 516 — Topluluk sonradan kapatılınca bekleyen üye daveti "istek gönder"e döner

## Sorun (514'ün açığı)
`chat_group_invitations.requires_approval` davet GÖNDERİLİRKEN topluluğun görünürlüğüne göre yazılıyordu. Açık toplulukta bir üyenin
gönderdiği davetin bayrağı `false` kalıyordu; topluluk sonra kapatılınca (`restricted`) davetli kabul edince `respond_chat_group_invitation`
yalnız bayrağa baktığı için onay beklemeden doğrudan üye oluyordu — üye daveti kapalı topluluğa onaysız giriş yolu olmuştu.

## Çözüm (`20261231100000_member_invite_visibility_flip.sql`, expand-only)
- `chat_groups_visibility_invites_flip` (AFTER UPDATE OF visibility, yalnız `→ restricted` geçişinde) tetikleyicisi, topluluğun BEKLEYEN
  davetlerinden gönderen o an `manage_invites` yeteneğine sahip olmayanları `requires_approval = true` yapar. Karar tek tetikleyicidedir;
  `set_chat_group_visibility` ya da başka bir yol fark etmez.
- Yetkili (sahip/yönetici) davetleri değişmez: kapalıda kabul yine doğrudan üyelik verir.
- Daveti gönderen artık üye değilse ya da hesabı silindiyse (`inviter_id` null) yetkisi yok sayılır → onay istenir.
- Kapalıdan açığa dönüşte bayrağa dokunulmaz (`respond_chat_group_invitation` bayrağı yalnız `restricted` iken uygular; açıkta kabul = üyelik).
- Bir kerelik veri düzeltmesi: şu an kapalı toplulukta bekleyen yetkisiz davetler de aynı şekilde işaretlenir.

## İstemci
Değişmedi. "İstek gönder" etiketi zaten `requiresApproval && group.visibility === "restricted"` bayrağından gelir
(`home-invites-tab.tsx`, `notification-invite.tsx`); davet listesi/bildirim ayrıntısı yeniden okununca etiket kendiliğinden döner.
Yeni metin yok → İngilizce karşılık eklenmedi (gerek yok).

## Testler
`supabase/tests/member-invites.sql` 60–66: kapatmadan önce bayrak `false`; kapatınca üye daveti `true`, yetkili daveti `false`, davet edeni
üyelikten ayrılmış davet `true`; üye davetinin kabulü `requested` (üye olmaz), yetkili davetinin kabulü `accepted`; kapalı → açık
dönüşte kabul doğrudan üyelik. Yerel PostgreSQL 16'da `member-invites` (27/27), `community-privacy`, `chat-groups`, `communities`,
`chat-group-permissions` tek tek `FAILED=0`.

## Denenmeyenler
Gerçek Supabase'e uygulanmadı (deploy hattı main'e itilince uygular); arayüz tarayıcıda denenmedi.
