"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { GroupMembersSection } from "@/features/groups/group-members-section";
import { GroupRequestsSection } from "@/features/groups/group-requests-section";
import { MembersFilterChips, MembersLinkCard, MembersSearchRow, MembersSections, type MemberFilterChip } from "@/features/hub/members-kit";
import type { CommunityTabProps } from "./community-page";
import { communityHref, membersSections, type MembersSection } from "@/lib/communities";
import { canInviteMembers } from "@/lib/chat-groups";
import { MemberInviteDialog } from "./member-invite-dialog";
import { CommunityRolesDialog } from "./community-roles-dialog";
import { useTranslation } from "@/lib/i18n/language-provider";
import type { GroupRole } from "@/types";
import { useMediaQuery } from "@/lib/use-media-query";
import { InvitesPage } from "./manage-sx-people";
import type { TabItem } from "@/components/ui/tabs";

/** "online" = şu an çevrimiçi üyeler (docs/history/329-*; kişi başına gizlilik sunucuda). */
type MemberFilter = GroupRole | null | "online";
const FILTERS: MemberFilter[] = [null, "online", "owner", "admin", "moderator", "member"];

/**
 * Üyeler: KİŞİ YÖNETİMİNİN tek yeri. Ekip "Üyeler"iyle AYNI ortak parçalarla (`hub/members-kit`, docs/history/517-*) çizilir: bölüm sekmeleri,
 * arama + "Davet et", rol/çevrimiçi çipleri, tek kartlı satır listesi (⋮ menüsü yetkiye göre) ve yan sütun (sayfa düzeyinde: davet kartı ·
 * Roller ve yetkiler · Çevrimiçi). Katılım istekleri ve Davetler/bağlantılar/yasaklar yetkililere ek bölümdür. Bölümler YETENEĞE göre belirlenir;
 * gerçek yetki her işlemde sunucuda (RPC + RLS) yeniden doğrulanır.
 */
export function MembersTab({ group, role, viewerId, reload, onToast, section }: CommunityTabProps) {
  // Üye listesi yalnız üyelere açıktır (sayfa bu sekmeyi zaten yalnız üyeye gösterir); ziyaretçide hiçbir şey çizilmez.
  const { t } = useTranslation();
  const router = useRouter();
  const [filter, setFilter] = useState<MemberFilter>(null);
  const [search, setSearch] = useState("");
  const [inviteOpen, setInviteOpen] = useState(false);
  const [rolesOpen, setRolesOpen] = useState(false);
  const phone = useMediaQuery("(max-width: 767px)");
  const searchParams = useSearchParams();
  const available = membersSections(role, group.rolePermissions);
  const active: MembersSection = (available.find((key) => key === section) ?? "list") as MembersSection;
  // Davet sayfası yetkililere özeldir; sıradan üye açık/kapalı toplulukta kullanıcı adıyla pencereden davet eder (docs/history/514-*).
  const canInvite = canInviteMembers(role, group.visibility, group.closedAt, group.rolePermissions);
  if (!viewerId) return null;
  const invitesPage = (root: boolean) => (
    <InvitesPage root={root} group={group} onChanged={reload} onToast={onToast} sub={searchParams.get("sub")} setSub={(next) => router.replace(`${communityHref(group.id, "members", "invites")}${next ? `&sub=${next}` : ""}`)} />
  );
  // Telefon: davetler tam ekran sayfa; md+: "Üyeler" sekmesinin altındaki bölüm (aynı gövde, başlık çubuğu yok).
  if (phone && section === "invites" && available.includes("invites")) return invitesPage(false);

  const items: TabItem<MembersSection>[] = available.map((key) => ({
    key,
    label: key === "list" ? t("communities.members.sectionList") : key === "requests" ? t("groups.tab.requests") : t("groups.tab.invites"),
    count: key === "list" ? group.memberCount : key === "requests" ? group.pendingRequestCount || undefined : undefined,
  }));
  const chips: MemberFilterChip<string>[] = FILTERS.map((value) => ({
    key: value ?? "all",
    label: value === "online" ? t("presence.filterOnline") : value ? t(`communities.members.filter.${value}`) : t("communities.filter.all"),
    online: value === "online",
  }));
  // Yönetici davet sayfasını (bağlantılar, bekleyenler) kullanır: "Davet et" onu açar; sıradan üye küçük pencereyi.
  const openInvite = () => {
    if (available.includes("invites")) router.replace(communityHref(group.id, "members", "invites"));
    else setInviteOpen(true);
  };

  return (
    <div className="space-y-3">
      <MembersSections items={items} active={active} onChange={(key) => router.replace(communityHref(group.id, "members", key === "list" ? undefined : key))} ariaLabel={t("communities.members.sectionsAria")} />
      {active === "list" && (
        <>
          <MembersSearchRow value={search} onChange={setSearch} placeholder={t("members.search")} onInvite={canInvite ? openInvite : undefined} inviteLabel={t("members.invite")} />
          <MembersFilterChips
            chips={chips}
            active={filter ?? "all"}
            onChange={(key) => setFilter(key === "all" ? null : (key as MemberFilter))}
            ariaLabel={t("communities.members.filterAria")}
          />
          <GroupMembersSection
            group={group}
            viewerId={viewerId}
            onChanged={reload}
            onToast={onToast}
            roleFilter={filter === "online" ? null : filter}
            onlineOnly={filter === "online"}
            query={search}
            showMeta
          />
          <MembersLinkCard title={t("tm.matrix.title")} subtitle={t("tm.matrix.subtitle")} onClick={() => setRolesOpen(true)} className="xl:hidden" data-roles-open="" />
        </>
      )}
      {active === "requests" && <GroupRequestsSection group={group} onChanged={reload} onToast={onToast} />}
      {active === "invites" && invitesPage(true)}
      {inviteOpen && <MemberInviteDialog group={group} onClose={() => setInviteOpen(false)} onToast={onToast} />}
      {rolesOpen && <CommunityRolesDialog group={group} onClose={() => setRolesOpen(false)} />}
    </div>
  );
}
