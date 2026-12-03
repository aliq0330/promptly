# 514 — Üye daveti, bildirim detayında Kabul/Reddet, kapalı toplulukta kabul = katılma isteği

## İstek
- Bildirim Ayrıntı ekranında topluluk davetine **Kabul / Reddet** düğmeleri gelsin.
- **Sıradan üye** açık ve kapalı toplulukta davet gönderebilsin.
- Davetli kabul edince: açık toplulukta doğrudan üye olur; kapalı toplulukta **katılma isteği** gider; Reddet daveti reddeder.

## Kurallar (sunucu — `20261230100000_member_invites.sql`, expand-only)
- `chat_group_invitations.requires_approval` (varsayılan `false`): davetin kapalı toplulukta **yetkisiz üye** tarafından gönderildiğini işaretler (`visibility='restricted'` ve gönderen `manage_invites` yeteneğine sahip değil).
- `invite_to_chat_group`: `manage_invites` olmayan gönderen üye olmalı, topluluk `public`/`restricted` ve kapatılmamış olmalı (tamamen kapalıda yalnız yetkili davet eder). Sıradan üye için sınırlar: en çok 10 bekleyen davet, grup + davet eden başına 24 saatte 30 (`invite_rate_limit`). Yetkililer eskisi gibi (50).
- `respond_chat_group_invitation`: `requires_approval` davetin kabulü üyelik YAZMAZ → `request_join_community` çağrılır, sonuç `outcome='requested'`; davet edene "Davetini kabul etti" bildirimi gider. Diğer durumlarda eski doğrudan üyelik yolu.
- `request_join_community`: "bekleyen davet varsa doğrudan katıl" kestirmesi `requires_approval` davette **çalışmaz** (aksi hâlde üye daveti kapalı topluluğa onaysız giriş yolu olurdu).
- Davet bildirimi adresi `…?tab=invites&hl=invitation:<id>` oldu; eski bildirimler `dedupe_key='grpinv:<id>'` ile geri doldurulur.

## İstemci
- `communityInvitationId(card)` / `quickActionKind` → `communityInvite` (`lib/notification-actions.ts`).
- `features/notifications/notification-invite.tsx` (`CommunityInviteActions`): davetin güncel durumunu `fetchInvitationById` ile okur; bekleyen davette Kabul (kapalı + üye daveti ise "İstek gönder") / Reddet, kuralı kabul zorunluysa önce `RulesAcceptModal`; sonuç satırı + "Topluluğu aç".
- `features/communities/member-invite-dialog.tsx`: sıradan üyenin kullanıcı adıyla davet penceresi; girişleri topluluk ⋮ menüsü ve Üyeler listesi üstündeki düğme (yalnız `manage_invites` olmayan üyeye; yetkililerin tam davet sayfası değişmedi).
- `canInviteMembers` (`lib/chat-groups.ts`) SQL kuralının aynasıdır.
- `home-invites-tab.tsx`: kapalı topluluk davetinde ipucu + "İstek gönder", `requested` sonucunda toast.

## Dil
TR + EN karşılıkları eklendi (`communities.invite.*`, `communities.memberInvite.*`, `nc.invite.*`, `groups.error.invite_rate_limit`); `node scripts/build-i18n.mjs` çalıştırıldı.

## Testler
- `supabase/tests/member-invites.sql` (20 kontrol), `community-privacy.sql` 400/401 güncellendi (artık tamamen kapalı toplulukta sınanır), `chat-groups.test.ts`, `notification-actions.test.ts`.
- Denenmeyenler: gerçek Supabase'e uygulanmadı (migration canlıya UYGULANMADI), tarayıcıda/Playwright ile arayüz denenmedi.

## Bilinen sınırlar
- Üye, gönderdiği daveti kendisi iptal edemez (yalnız `manage_invites`).
- Tamamen kapalı (`private`/ekip) topluluklarda davet yine yalnız yetkilidir.
- Yetkili davetleri kapalı toplulukta eskisi gibi doğrudan üyelik verir.
