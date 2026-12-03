# 517 — Üyeler ekranı: Ekip ve Topluluk tek tip (`hub/members-kit`)

**Neden:** Ekip "Üyeler" ve Topluluk "Üyeler" ekranları farklı satır, rozet, süzgeç ve menü diliyle çiziliyordu (ekipte rol seçici + kart ızgarası, toplulukta liste + ⋮). Tuvale mockup çizildi (Ekip/Topluluk × telefon 390 · tablet 820 · masaüstü 1280), kullanıcı onayladı: iki ekran birebir aynı parçalarla çizilir, yalnız VERİ (rol listesi, menü satırları, meta) farklıdır.

## Ortak parçalar — `src/features/hub/members-kit.tsx`
`MembersSections` (segment sekmeleri; tek bölüm varsa çizilmez) · `MembersSearchRow` (arama + "Davet et", telefonda yalnız simge) · `MembersFilterChips` (Tümü · Çevrimiçi · roller) · `MemberList` + `MemberRow` (avatar + çevrimiçi noktası · ad · **rol rozeti HERKESTE, sahip ve normal üye dahil** · "(sen)" · `@kullanıcı · son görülme` · `md`+ meta sütunu · ⋮ `PopoverMenu`) · `MembersLayout`/`MembersAsideCard`/`MembersLinkCard` (`xl`+ yan sütun) · `RolesMatrixTable` (Roller ve yetkiler). Yeni bir kişi listesi (Space üyeleri, koleksiyon ortakları…) ikinci bir satır/araç çubuğu yazmaz.

## Ekip (`teams/team-members-section.tsx`, `team-invites.tsx`)
- Segmentler Üyeler · Konuklar · Davetler (Gruplar artık sekme değil: `xl`+ yan sütunda, altında listenin altında kart).
- Rol seçici (`<select>`) ve ayrı "Çıkar" düğmeleri kalktı: ⋮ menüsü = **Yönetici/Düzenleyici/Üye yap · Proje rolleri · Ekipten çıkar** (rütbe kuralı aynı: yalnız kendinden düşük rol). Meta sütunu = proje rol özeti ("Tüm projelerde lider" sahip/yönetici için).
- Çevrimiçi çipi: **yeni RPC `team_online_members`** (migration `20270101100000_team_online_members.sql`, STABLE; `_presence_can_view` ile kişi başına gizlilik, ziyaretçiye KAPALI, ≤200, `READ_ONLY_RPCS`'te, smoke-test CHECKS'te). Rol çipleri sunucuda süzer (`team_list_members p_role`).
- Davetler satırlarında ⋮ → "Daveti iptal et" (`team_cancel_invitation`); konuk satırlarında "Ekipten çıkar".
- Yan sütun: "Üye davet et" kartı (kullanıcı adı + rol + Davet gönder; bağlantı daveti arama satırındaki "Davet et" penceresinde) · Roller ve yetkiler · Gruplar.

## Topluluk (`communities/members-tab.tsx`, `community-aside.tsx`, `community-roles-dialog.tsx`, `groups/group-members-section.tsx`)
- Aynı parçalar; `GroupMembersSection` kontrollü arama (`query`) ve `showMeta` alır (sohbet bilgi penceresi eskisi gibi kendi aramasını çizer, salt okunur kalır).
- Çip/menü etiketleri rol adlarıyla aynı (Sahip · Yönetici · Moderatör · Üye; "Davetler"). Meta = "Katıldı: …" (sahip, topluluğu kurduğu anda katıldıysa "Kurucu · Ay Yıl").
- "Davet et" yetkilide Davetler bölümünü, sıradan üyede küçük pencereyi açar (`useMemberInvite` ortak kancası — pencere ve yan sütun kartı aynı kuralı kullanır).
- Yan sütun (sayfa düzeyinde, yalnız Üyeler listesi bölümünde): Üye davet et · Roller ve yetkiler (`group.rolePermissions`'tan salt okunur matris) · Çevrimiçi. `xl` altında Roller kartı listenin altındadır. Üyeler sekmesi artık `max-w-4xl` ile daralmaz.

## Tasarım kararları / sınırlar
- Telefonda alt sütun yok; Roller ve Gruplar kartları listenin altında (mockup'taki tablet düzeniyle aynı, Gruplar ek).
- Mockup'taki "Kurucu · Ocak 2026" meta'sı veriden türetilir (yukarıdaki kural); topluluk satırlarında sahip devredildiyse "Katıldı: …" görünür — uydurma bilgi yazılmaz.
- Sunucu tarafı yetki kuralları DEĞİŞMEDİ; istemci yalnız menüyü gizler.

## İngilizce
Tüm yeni metinler `{tr,en}` çiftiyle eklendi (`members.*`, `tm.members.makeRole.*` · `projectRoles` · `allProjectsLead` · `cancelInvite` · `inviteCancelled` · `inviteWaiting` · `invitedOn` · `removeFromTeam`, `communities.roles.*` · `members.joinedOn`/`founder` · `aside.onlineNow`); `node scripts/build-i18n.mjs` çalıştırıldı.

## Test
`supabase/tests/team-membership.sql` (70–72: çevrimiçi üyeler + anon kapalı; yerel PostgreSQL FAILED=0), `tests/messaging-ui/run-team-hub.mjs` (28/29/46 güncellendi, 46b–46d yeni; 56/56), `run-groups.mjs` (19d–19f yeni; 39/39), `run-presence.mjs` 25/25, `run-communities.mjs` 69/69, `run-community-home.mjs` 44/44, `npm test` 1687/1687. Gerçek Supabase'e/cihaza KARŞI DENENMEDİ; migration deploy hattında (`apply-migrations`) uygulanır.
