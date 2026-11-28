"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronDown } from "@/components/icons/chevron-down";
import { Info } from "@/components/icons/info";
import { Lock } from "@/components/icons/lock";
import { Pin } from "@/components/icons/pin";
import { Search } from "@/components/icons/search";
import { Star } from "@/components/icons/star";
import { UserCog } from "@/components/icons/user-cog";
import { Users } from "@/components/icons/users";
import { ArrowUpRight } from "@/components/icons/arrow-up-right";
import { Settings } from "@/components/icons/settings";
import { PresenceAvatar } from "@/features/presence/presence-ui";
import { OnlineMembersStrip } from "@/features/presence/online-members";
import { useCommunityPresenceCount } from "@/features/presence/community-presence";
import { Collapsible } from "@/components/ui/collapsible";
import { useAuth } from "@/features/auth/auth-provider";
import { ChatActionItems, type ChatConfirmKind } from "@/features/messages/chat-actions";
import { InfoCard, InfoFacts, InfoIdentity, InfoPanelShell, InfoRow, InfoTile, InfoTiles } from "@/features/messages/info-panel-kit";
import { CommunityNotifyCard } from "@/features/notify/hub-notify-cards";
import { InfoPhotosCard } from "@/features/messages/info-photos-card";
import { InfoSharedRows } from "@/features/messages/info-shared-rows";
import { ChatHeaderMenu } from "./chat-header-menu";
import { GroupAvatar } from "./group-avatar";
import { VisibilityLabel } from "@/features/communities/visibility-label";
import { ChatSettingsSection } from "./chat-settings-section";
import { GroupMembersSection } from "./group-members-section";
import { LeaveCommunitySection } from "./personal-prefs";
import { RoleBadge } from "./role-badge";
import { useToast } from "./use-toast";
import { can, canSeeChatSettings } from "@/lib/chat-groups";
import { communityHref, manageSections, membersSections } from "@/lib/communities";
import { fetchCommunityMembers, type CommunityMember } from "@/lib/supabase/communities";
import { memberCountText } from "@/lib/group-labels";
import { useTranslation } from "@/lib/i18n/language-provider";
import { cn, formatUnread } from "@/lib/utils";
import type { CommunityRoom, Conversation } from "@/types";
import { RoomIconTile } from "@/features/messages/rooms/room-icon";
import { refreshCommunityRooms } from "@/features/messages/rooms/use-community-rooms";
import { archiveCommunityRoom } from "@/lib/supabase/community-rooms";
import { CountBadge } from "@/components/ui/badge";

/** Pencerenin hangi bölümü açık başlayacağı (bildirimden `?panel=` ile gelince). */
export type GroupInfoFocus = "overview" | "members" | "settings";

/**
 * Sohbet başlığına dokununca açılan TOPLULUK BİLGİSİ sayfası (docs/history/270-*): birebir sohbetteki Kişi bilgisiyle AYNI iskelet
 * (`InfoPanelShell`; telefonda tam ekran, geniş ekranda sağdan panel). Büyük topluluk avatarı + ad + görünürlük/üye sayısı + açıklama,
 * Topluluk sayfası · Ara · Sessize al karoları, üye avatarları (dokununca salt-okunur liste), paylaşılan fotoğraflar, sabit/yıldızlı
 * mesajlar, sohbet ayarları (yetkililere: kim yazar / geçmiş / sabitleme) ve topluluktan ayrılma.
 * Topluluğun kendisine ait işler — kurallar, akış, katılım istekleri, davetler, rol/çıkarma, ad-görsel-görünürlük ayarları, silme —
 * BURADA DEĞİL, topluluk sayfasındadır; yetkili kişiye oraya kısa yol (bekleyen istek sayısıyla) gösterilir. Yönetim kontrollerini
 * yalnızca gizlemek yetmez: her işlem sunucuda yeniden yetkilendirilir (RPC + RLS).
 */
export function GroupInfoModal({
  conversation,
  focus = "overview",
  starredCount,
  pinnedCount,
  busy,
  onClose,
  onGroupChanged,
  onMutedChange,
  onGone,
  onSearch,
  onJumpToMessage,
  onShowPinned,
  onToggleArchive,
  onAsk,
  rooms = [],
  activeRoomId = null,
  canManageRooms = false,
  onSelectRoom,
  onOpenRoomInfo,
  onAddRoom,
}: {
  conversation: Conversation;
  focus?: GroupInfoFocus;
  starredCount: number;
  pinnedCount: number;
  /** Sohbet eylemi sürerken ⋮ menüsü pasif. */
  busy: boolean;
  onClose: () => void;
  /** Ayar / sayaç / rol değişti: üst bileşen grubu yeniden okur (liste + açık sohbet). */
  onGroupChanged: () => void | Promise<void>;
  onMutedChange: (mutedAt: string | null) => void;
  /** Kullanıcı artık üye değil (ayrıldı) ya da topluluk silindi. */
  onGone: (reason: "left" | "deleted") => void;
  /** "Sohbette ara": pencereyi kapatır ve sohbet içi aramayı açar. */
  onSearch: () => void;
  onJumpToMessage: (messageId: string) => void;
  onShowPinned: () => void;
  onToggleArchive: () => void;
  onAsk: (kind: ChatConfirmKind) => void;
  /** Topluluğun sohbet odaları (Yön A, docs/history/353-*): tek bilgi sayfasında "Odalar" bölümü; oda merkezi ayrı bir ekran değildir. */
  rooms?: readonly CommunityRoom[];
  activeRoomId?: string | null;
  canManageRooms?: boolean;
  onSelectRoom?: (roomId: string) => void;
  onOpenRoomInfo?: (roomId: string) => void;
  onAddRoom?: () => void;
}) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const router = useRouter();
  const { node: toastNode, show } = useToast();
  const group = conversation.group;
  const [membersOpen, setMembersOpen] = useState(focus === "members");
  const [settingsOpen, setSettingsOpen] = useState(focus === "settings");
  const [stack, setStack] = useState<CommunityMember[]>([]);
  const groupId = group?.id ?? "";
  const onlineCount = useCommunityPresenceCount(groupId || null);

  // Avatar yığını için ilk sayfa (aynı `community_members` RPC'si; liste açıldığında kendi okumasını yapar).
  useEffect(() => {
    if (!groupId) return;
    let alive = true;
    fetchCommunityMembers(groupId, { search: "", role: null, offset: 0 })
      .then((page) => {
        if (alive) setStack(page.members.slice(0, 5));
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [groupId, group?.memberCount]);

  if (!group || !user) return null;
  const role = group.myRole;
  const perms = group.rolePermissions;
  const memberSections = membersSections(role, perms);
  const pendingRequests = can(role, "manage_requests", perms) ? group.pendingRequestCount : 0;
  const canManagePeople = memberSections.length > 1 || can(role, "remove_members", perms) || can(role, "manage_roles", perms) || can(role, "ban_members", perms);
  const canManageCommunity = manageSections(role, perms).includes("settings");
  const showChatSettings = canSeeChatSettings(role, perms);
  const extraMembers = Math.max(0, group.memberCount - stack.length);

  return (
    <InfoPanelShell
      title={t("groups.info.title")}
      titleId="group-info-title"
      onClose={onClose}
      attrs={{ "data-community-info": "" }}
      menu={
        conversation.myStatus === "accepted" ? (
          <ChatHeaderMenu>
            {(close) => <ChatActionItems conversation={conversation} busy={busy} close={close} onToggleArchive={onToggleArchive} onAsk={onAsk} />}
          </ChatHeaderMenu>
        ) : undefined
      }
    >
      <InfoIdentity
        media={<GroupAvatar name={group.name} avatarUrl={group.avatarUrl} size={104} />}
        name={group.name}
        nameAttr="data-community-info-name"
        sub={
          <span className="flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5">
            <VisibilityLabel visibility={group.visibility} className="flex items-center gap-1" />
            <span aria-hidden>·</span>
            <span>{memberCountText(t, group.memberCount)}</span>
            {onlineCount ? (
              <>
                <span aria-hidden>·</span>
                <span className="inline-flex items-center gap-1" data-online-count={onlineCount}>
                  <span aria-hidden className="h-2 w-2 rounded-full bg-success" />
                  {t("presence.onlineCount", { count: onlineCount })}
                </span>
              </>
            ) : null}
            <RoleBadge role={role} />
          </span>
        }
        description={group.description}
      />

      <InfoTiles>
        <InfoTile icon={<ArrowUpRight size={24} />} label={t("groups.info.communityPageTile")} href={communityHref(group.id)} badge={pendingRequests} testId="community" attrs={{ "data-info-community-link": "" }} />
        <InfoTile icon={<Search size={24} />} label={t("messages.contact.search")} onClick={onSearch} testId="search" />
      </InfoTiles>
      <InfoFacts
        data-info-facts=""
        facts={[
          [t("tm.chan.whoSees"), <VisibilityLabel key="v" visibility={group.visibility} className="flex items-center justify-end gap-1" />],
          [t("groups.settings.postingLabel"), group.postingPolicy === "admins" ? t("groups.settings.postingAdmins") : t("groups.settings.postingMembers")],
          [t("tm.chan.members"), memberCountText(t, group.memberCount)],
          [t("tm.chan.online"), t("tm.chat.memberCount", { count: onlineCount ?? 0 })],
        ]}
      />

      <InfoCard aria-labelledby="community-info-notify">
        <CommunityNotifyCard
          groupId={group.id}
          userId={user.id}
          chatMuted={Boolean(conversation.mutedAt)}
          onChatMutedChange={onMutedChange}
        />
      </InfoCard>

      {pendingRequests > 0 && (
        <Link
          href={communityHref(group.id, "members", "requests")}
          data-info-requests-link
          className="mx-4 mt-3 flex shrink-0 items-center gap-3 rounded-xl bg-primary-soft px-4 py-3 text-small text-text transition-colors hover:bg-surface-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          <UserCog size={20} className="shrink-0 text-primary-text" aria-hidden />
          <span className="min-w-0 flex-1">
            <span className="font-medium">{t("groups.info.pendingRequests", { count: pendingRequests })}</span>
            <span className="block text-caption text-text-muted">{t("groups.info.pendingRequestsHelp")}</span>
          </span>
        </Link>
      )}

      {rooms.length > 0 && (
        <InfoCard aria-labelledby="info-rooms-title" data-info-rooms="">
          <div className="flex items-center px-4 pb-1 pt-4">
            <h3 id="info-rooms-title" className="min-w-0 flex-1 font-display text-body font-bold text-text">
              {t("rooms.info.rooms")}
            </h3>
            {canManageRooms && onAddRoom && (
              <button type="button" onClick={onAddRoom} data-info-add-room className="text-small font-semibold text-primary-text hover:underline">
                {t("rooms.info.addRoom")}
              </button>
            )}
          </div>
          <div role="list" className="pb-2">
            {rooms
              .filter((room) => !room.archivedAt)
              .map((room) => {
                const current = room.id === activeRoomId;
                const unread = !room.muted && room.unreadCount > 0 && !current;
                const sub = current
                  ? t("rooms.row.current")
                  : room.readPolicy === "staff"
                    ? t("rooms.row.privateStaff")
                    : room.muted
                      ? t("rooms.row.muted")
                      : !room.isDefault && room.postingPolicy === "admins"
                        ? t("rooms.row.readOnlyStaff")
                        : (room.description ?? "");
                return (
                  <div key={room.id} role="listitem" className={cn("flex items-center gap-1 pr-2", current && "bg-success-soft")}>
                    <button
                      type="button"
                      onClick={() => onSelectRoom?.(room.id)}
                      data-info-room={room.name}
                      aria-current={current ? "true" : undefined}
                      className="flex min-h-14 min-w-0 flex-1 items-center gap-3 px-4 py-2 text-left transition-colors hover:bg-surface-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus"
                    >
                      <RoomIconTile icon={room.icon} size={36} />
                      <span className="min-w-0 flex-1">
                        <span className={cn("block truncate text-body", current || unread ? "font-semibold text-text" : "font-semibold text-text")}>{room.name}</span>
                        {sub && <span className={cn("block truncate text-caption", current ? "font-semibold text-success" : "text-text-muted")}>{sub}</span>}
                      </span>
                      {room.readPolicy === "staff" && <Lock size={16} className="shrink-0 text-text-muted" aria-hidden />}
                      {unread && <CountBadge>{formatUnread(room.unreadCount)}</CountBadge>}
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenRoomInfo?.(room.id)}
                      aria-label={t("rooms.info.roomInfoAria", { name: room.name })}
                      data-info-room-info={room.name}
                      className="grid h-9 w-9 shrink-0 place-items-center rounded-sm text-text-muted transition-colors hover:bg-surface hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                    >
                      <Info size={16} aria-hidden />
                    </button>
                  </div>
                );
              })}
          </div>
          {canManageRooms && rooms.some((room) => room.archivedAt) && (
            <details className="border-t border-border-soft px-4 py-3 text-caption text-text-muted" data-info-archived-rooms>
              <summary className="cursor-pointer font-semibold">{t("rooms.manage.archived")}</summary>
              <ul className="mt-2 space-y-1">
                {rooms
                  .filter((room) => room.archivedAt)
                  .map((room) => (
                    <li key={room.id} className="flex items-center justify-between">
                      <span className="truncate">#{room.name}</span>
                      <button
                        type="button"
                        className="text-primary-text hover:underline"
                        data-info-unarchive-room={room.name}
                        onClick={() => void archiveCommunityRoom(room.id, false).then(() => refreshCommunityRooms(group.id), () => show(t("rooms.info.failed")))}
                      >
                        {t("rooms.manage.unarchive")}
                      </button>
                    </li>
                  ))}
              </ul>
            </details>
          )}
        </InfoCard>
      )}

      <InfoCard aria-labelledby="info-members-title">
        <button
          type="button"
          onClick={() => setMembersOpen((open) => !open)}
          aria-expanded={membersOpen}
          aria-controls="info-members-panel"
          data-info-members-toggle
          className="flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus"
        >
          <span className="flex items-center pl-2" aria-hidden>
            {stack.length === 0 ? (
              <Users size={20} className="text-text-secondary" />
            ) : (
              stack.map((member) => (
                <span key={member.userId} className="-ml-2 rounded-full ring-2 ring-surface">
                  <PresenceAvatar userId={member.userId} src={member.avatarUrl} alt={member.displayName} size={40} />
                </span>
              ))
            )}
            {stack.length > 0 && extraMembers > 0 && (
              <span className="-ml-2 flex h-9 w-9 items-center justify-center rounded-full bg-surface-soft text-caption font-semibold text-text-secondary ring-2 ring-surface">+{extraMembers}</span>
            )}
          </span>
          <span className="ml-auto flex items-center gap-1.5 text-body font-medium text-text">
            <span id="info-members-title">{t("groups.tab.members")}</span>
            <span className="text-small font-normal text-text-muted">{group.memberCount}</span>
            <ChevronDown size={16} aria-hidden className={cn("text-text-muted transition-transform", membersOpen && "rotate-180")} />
          </span>
        </button>
        <Collapsible open={membersOpen} id="info-members-panel">
          <div className="px-3 pb-3 pt-1">
            <GroupMembersSection group={group} viewerId={user.id} onChanged={onGroupChanged} onToast={show} manage={false} />
            {canManagePeople && (
              <Link href={communityHref(group.id, "members")} className="mt-3 inline-block text-caption font-medium text-primary-text hover:underline">
                {t("groups.info.manageMembers")}
              </Link>
            )}
          </div>
        </Collapsible>
      </InfoCard>

      {/* Şu an çevrimiçi üyeler (docs/history/329-*): kişi başına gizlilik sunucuda; kendi durumunu gizleyene hiç çizilmez. */}
      <OnlineMembersStrip
        groupId={group.id}
        title={t("presence.onlineMembersTitle")}
        emptyText={t("presence.onlineMembersEmpty")}
        moreHref={communityHref(group.id, "members")}
        className="px-4 py-4"
        frame={(content) => <InfoCard>{content}</InfoCard>}
      />

      <InfoPhotosCard conversationId={conversation.id} onJumpToMessage={onJumpToMessage} />

      <InfoSharedRows conversationId={conversation.id} onJumpToMessage={onJumpToMessage} />

      <InfoCard>
        <InfoRow icon={<Pin size={20} />} onClick={pinnedCount > 0 ? onShowPinned : undefined} value={pinnedCount > 0 ? pinnedCount : t("messages.contact.none")} testId="pinned">
          {t("messages.contact.pinned")}
        </InfoRow>
        <InfoRow icon={<Star size={20} />} href="/messages/starred" value={starredCount > 0 ? starredCount : t("messages.contact.none")} testId="starred">
          {t("messages.contact.starred")}
        </InfoRow>
      </InfoCard>

      <InfoCard aria-labelledby="info-chat-title">
        <h3 id="info-chat-title" className="px-4 pb-1 pt-4 text-label font-semibold text-text">
          {t("groups.info.chatTitle")}
        </h3>
        <dl className="px-4 pb-4 text-small">
          <Fact label={t("groups.about.history")}>{group.historyVisible ? t("groups.about.historyVisibleValue") : t("groups.about.historyHiddenValue")}</Fact>
        </dl>
        {showChatSettings && (
          <>
            <button
              type="button"
              onClick={() => setSettingsOpen((open) => !open)}
              aria-expanded={settingsOpen}
              aria-controls="info-settings-panel"
              className="flex h-14 w-full items-center gap-4 px-4 text-left text-body text-text transition-colors hover:bg-surface-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface-soft text-text-secondary" aria-hidden>
                <Settings size={20} />
              </span>
              <span id="info-settings-title" className="min-w-0 flex-1">
                {t("groups.info.chatSettings")}
              </span>
              <ChevronDown size={16} aria-hidden className={cn("shrink-0 text-text-muted transition-transform", settingsOpen && "rotate-180")} />
            </button>
            <Collapsible open={settingsOpen} id="info-settings-panel">
              <div className="px-4 pb-4 pt-2">
                <ChatSettingsSection
                  key={`${group.postingPolicy}|${group.historyVisible}|${group.membersCanPin}`}
                  group={group}
                  onChanged={onGroupChanged}
                  onToast={show}
                />
              </div>
            </Collapsible>
          </>
        )}
      </InfoCard>

      {canManageCommunity && (
        <p className="mx-6 mt-3 shrink-0 text-caption text-text-muted">
          {t("groups.info.communitySettingsHint")}{" "}
          <Link href={communityHref(group.id, "manage", "settings")} className="font-medium text-primary-text hover:underline">
            {t("groups.info.communitySettingsLink")}
          </Link>
        </p>
      )}

      <InfoCard>
        <LeaveCommunitySection compact group={group} onLeft={() => onGone("left")} onGoToMembers={() => router.push(communityHref(group.id, "members"))} />
      </InfoCard>
      {toastNode}
    </InfoPanelShell>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1">
      <dt className="text-text-muted">{label}</dt>
      <dd className="text-right font-medium text-text">{children}</dd>
    </div>
  );
}
