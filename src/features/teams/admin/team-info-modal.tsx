"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowUpRight } from "@/components/icons/arrow-up-right";
import { Hash } from "@/components/icons/hash";
import { Info } from "@/components/icons/info";
import { Lock } from "@/components/icons/lock";
import { LogOut } from "@/components/icons/log-out";
import { Pin } from "@/components/icons/pin";
import { Search } from "@/components/icons/search";
import { Star } from "@/components/icons/star";
import { InfoCard, InfoFacts, InfoIdentity, InfoPanelShell, InfoRow, InfoTile, InfoTiles } from "@/features/messages/info-panel-kit";
import { InfoPhotosCard } from "@/features/messages/info-photos-card";
import { InfoSharedRows } from "@/features/messages/info-shared-rows";
import { PresenceAvatar } from "@/features/presence/presence-ui";
import { useOnlineIds } from "@/features/presence/use-presence";
import { Users } from "@/components/icons/users";
import { TeamNotifyCard } from "@/features/notify/hub-notify-cards";
import { useTranslation } from "@/lib/i18n/language-provider";
import { archiveTeamChannel, listChannelMembers, listTeamChannels, listTeamMembers, type ChannelMember, type TeamChannel, type TeamMember, type TeamSummary } from "@/lib/supabase/teams";
import { channelLabel } from "@/lib/team-chat";
import { teamLink, teamRoleCan } from "@/lib/teams";
import { MuteChip } from "./mute-card";
import { cn, formatUnread } from "@/lib/utils";
import { RoleChip, TeamMark } from "../team-ui";
import { CountBadge } from "@/components/ui/badge";
import { LeaveTeamDialog } from "./team-members-section";

/**
 * Ekip bilgisi (docs/history/353-*, eşitlendi: docs/history/488-*): ekip sohbetinin ⋮ menüsünden ya da kanal bilgisindeki "Ekip bilgisi" satırından açılan tam sayfa.
 * Topluluk bilgisiyle AYNI bölüm sırası: A kimlik · B erişim ve sayılar · C bildirimler (ortak kart) · D sabit/yıldızlı/ara · E kanallar (+ kanal ekle, arşivlenenler) ·
 * F yönetim kısayolları · G ekipten ayrıl. Yönetimin kendisi (üye, politika, erişim) ekip sayfasındadır; her işlem sunucuda yeniden yetkilendirilir.
 */
export function TeamInfoModal({
  team,
  summary,
  channels,
  currentChannelId,
  onlineCount,
  pinnedCount,
  starredCount,
  onShowPinned,
  onJumpToMessage,
  onClose,
  onSearch,
  onSelectChannel,
  onOpenChannelInfo,
  onChannelsChanged,
  onAddChannel,
  menu,
}: {
  team: { id: string; slug: string; name: string; tone: string; channelName: string };
  /** Sağ üstteki ⋮ menüsü: Topluluk bilgisiyle aynı sohbet eylemleri (docs/history/490-*). */
  menu?: ReactNode;
  summary: TeamSummary | null;
  channels: TeamChannel[];
  currentChannelId: string;
  /** Açık kanalın çevrimiçi üye sayısı (ekip geneli için ayrı sayaç yok). */
  onlineCount: number;
  pinnedCount: number;
  starredCount: number;
  onShowPinned: () => void;
  /** Paylaşılan fotoğraf/bağlantıdan ilgili mesaja atla (pencere kapanır). */
  onJumpToMessage: (messageId: string) => void;
  onClose: () => void;
  onSearch: () => void;
  onSelectChannel: (channelId: string) => void;
  onOpenChannelInfo: (channelId: string) => void;
  onChannelsChanged: () => void;
  /** "Kanal ekle": kanal oluşturma penceresini açar (Sohbet sekmesi kalktığı için pencere sohbet ekranındadır). */
  onAddChannel: () => void;
}) {
  const { t } = useTranslation();
  const [leaveOpen, setLeaveOpen] = useState(false);
  const memberCount = summary?.memberCount ?? 0;
  const myRole = summary?.myRole;
  const canManageChannels = teamRoleCan(myRole, "manage_channels");
  const canManageMembers = teamRoleCan(myRole, "manage_members");
  const canManageTeam = teamRoleCan(myRole, "manage_team");
  const isGuest = myRole === "guest";
  const [archived, setArchived] = useState<TeamChannel[]>([]);
  const [archiveError, setArchiveError] = useState<string | null>(null);
  // Üye avatar yığını (ilk sayfa) ve açık kanalın çevrimiçi üyeleri (Topluluk bilgisiyle aynı iki bölüm).
  const [stack, setStack] = useState<TeamMember[]>([]);
  const [channelMembers, setChannelMembers] = useState<ChannelMember[]>([]);
  useEffect(() => {
    let alive = true;
    void listTeamMembers(team.id, "", null, 0).then(
      (page) => alive && setStack(page.items.slice(0, 5)),
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, [team.id, memberCount]);
  useEffect(() => {
    let alive = true;
    void listChannelMembers(currentChannelId).then(
      (rows) => alive && setChannelMembers(rows),
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, [currentChannelId]);
  const onlineIds = useOnlineIds(channelMembers.map((member) => member.userId));
  const onlineMembers = channelMembers.filter((member) => onlineIds.has(member.userId)).slice(0, 12);
  const extraMembers = Math.max(0, memberCount - stack.length);

  // Arşivlenmiş kanallar yalnız kanal yönetimi yetkisine görünür; listeye tek okumayla gelir.
  useEffect(() => {
    if (!canManageChannels) return;
    let alive = true;
    void listTeamChannels(team.id).then(
      (rows) => alive && setArchived(rows.filter((row) => row.archivedAt)),
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, [team.id, canManageChannels, channels.length]);

  async function unarchive(channelId: string) {
    setArchiveError(null);
    try {
      await archiveTeamChannel(channelId, false);
      setArchived((rows) => rows.filter((row) => row.id !== channelId));
      onChannelsChanged();
    } catch {
      setArchiveError(t("tm.error.generic"));
    }
  }

  return (
    <InfoPanelShell title={t("tm.info.title")} titleId="team-info-title" onClose={onClose} attrs={{ "data-team-info": "" }} menu={menu}>
      <InfoIdentity
        media={<TeamMark name={team.name} tone={team.tone} size={104} className="rounded-xl" />}
        name={team.name}
        nameAttr="data-team-info-name"
        sub={
          <span className="flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 text-small">
            <span>{t("tm.info.subtitle", { access: t("tm.header.inviteOnly"), members: t("tm.chat.memberCount", { count: memberCount }) })}</span>
            {summary && <RoleChip role={summary.myRole} />}
          </span>
        }
        description={summary?.description}
      />

      <InfoTiles>
        <InfoTile icon={<ArrowUpRight size={24} />} label={t("tm.info.teamPage")} href={teamLink(team.slug, "projects")} testId="team-page" attrs={{ "data-info-team-link": "" }} />
        <InfoTile icon={<Search size={24} />} label={t("messages.contact.search")} onClick={onSearch} testId="search" />
      </InfoTiles>

      <InfoFacts
        data-info-facts=""
        facts={[
          [t("tm.chan.whoSees"), t("tm.info.seesMembers")],
          [t("tm.chan.whoPosts"), t("tm.info.postsPerChannel")],
          [t("tm.chan.members"), t("tm.chat.memberCount", { count: memberCount })],
          [t("tm.chan.online"), t("tm.chat.memberCount", { count: onlineCount })],
        ]}
      />

      <InfoCard aria-labelledby="team-info-notify">
        <TeamNotifyCard teamId={team.id} onChanged={onChannelsChanged} />
      </InfoCard>

      <InfoCard aria-labelledby="team-info-channels">
        <div className="flex items-center px-4 pb-1 pt-4">
          <h3 id="team-info-channels" className="min-w-0 flex-1 font-display text-body font-bold text-text">
            {t("tm.info.channels")}
          </h3>
          {canManageChannels && (
            <button type="button" onClick={onAddChannel} data-info-add-channel className="text-small font-semibold text-primary-text hover:underline">
              {t("tm.info.addChannel")}
            </button>
          )}
        </div>
        <div role="list" className="pb-2">
          {channels.map((channel) => {
            const current = channel.id === currentChannelId;
            const unread = !channel.muted && channel.unreadCount > 0 && !current;
            const sub = current
              ? t("tm.info.current")
              : channel.mode === "private"
                ? t("tm.info.privateChannel", { count: channel.memberCount })
                : unread
                  ? t("tm.info.unread", { count: channel.unreadCount })
                  : channel.postingPolicy === "admins"
                    ? t("tm.info.adminsPost")
                    : (channel.description ?? "");
            return (
              <div key={channel.id} role="listitem" className={cn("flex items-center gap-1 pr-2", current && "bg-primary-soft")}>
                <button
                  type="button"
                  onClick={() => onSelectChannel(channel.id)}
                  data-info-channel={channel.name}
                  aria-current={current ? "true" : undefined}
                  className="flex min-h-14 min-w-0 flex-1 items-center gap-3 px-4 py-2 text-left transition-colors hover:bg-surface-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus"
                >
                  <span className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-md", channel.mode === "private" ? "bg-warning-soft text-warning" : "bg-primary-soft text-primary-text")} aria-hidden>
                    {channel.mode === "private" ? <Lock size={16} /> : <Hash size={16} />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5 text-body font-semibold text-text">
                      <span className="truncate">{channelLabel(channel)}</span>
                      <MuteChip scope={channel.muteScope ?? (channel.muted ? "channel" : null)} />
                    </span>
                    {sub && <span className={cn("block truncate text-caption", current ? "font-semibold text-primary-text" : "text-text-muted")}>{sub}</span>}
                  </span>
                  {unread && <CountBadge>{formatUnread(channel.unreadCount)}</CountBadge>}
                </button>
                <button
                  type="button"
                  onClick={() => onOpenChannelInfo(channel.id)}
                  aria-label={`${t("tm.info.channelInfo")}: #${channel.name}`}
                  data-info-channel-info={channel.name}
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-sm text-text-muted transition-colors hover:bg-surface hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                >
                  <Info size={16} aria-hidden />
                </button>
              </div>
            );
          })}
        </div>
        {archived.length > 0 && (
          <details className="border-t border-border-soft px-4 py-3 text-caption text-text-muted" data-info-archived>
            <summary className="cursor-pointer font-semibold">{t("tm.chat.archived", { count: archived.length })}</summary>
            <ul className="mt-2 space-y-1">
              {archived.map((channel) => (
                <li key={channel.id} className="flex items-center justify-between">
                  <span className="truncate">#{channel.name}</span>
                  <button type="button" className="text-primary-text hover:underline" onClick={() => void unarchive(channel.id)} data-info-unarchive={channel.name}>
                    {t("tm.chat.unarchive")}
                  </button>
                </li>
              ))}
            </ul>
            {archiveError && (
              <p role="alert" className="mt-1 text-danger">
                {archiveError}
              </p>
            )}
          </details>
        )}
      </InfoCard>

      <InfoCard aria-labelledby="team-info-members">
        <Link
          href={teamLink(team.slug, "members")}
          data-info-members-link
          className="flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus"
        >
          <span className="flex items-center pl-2" aria-hidden>
            {stack.length === 0 ? (
              <Users size={20} className="text-text-secondary" />
            ) : (
              stack.map((member) => (
                <span key={member.userId} className="-ml-2 rounded-full ring-2 ring-surface">
                  <PresenceAvatar userId={member.userId} src={member.avatarUrl} alt={member.displayName || member.username} size={40} />
                </span>
              ))
            )}
            {stack.length > 0 && extraMembers > 0 && (
              <span className="-ml-2 flex h-9 w-9 items-center justify-center rounded-full bg-surface-soft text-caption font-semibold text-text-secondary ring-2 ring-surface">+{extraMembers}</span>
            )}
          </span>
          <span className="ml-auto flex items-center gap-1.5 text-body font-medium text-text">
            <span id="team-info-members">{t("tm.chan.members")}</span>
            <span className="text-small font-normal text-text-muted">{memberCount}</span>
          </span>
        </Link>
      </InfoCard>

      {onlineMembers.length > 0 && (
        <InfoCard data-info-online="">
          <div className="space-y-2 px-4 py-4">
            <h3 className="font-display text-body font-bold text-text">{t("presence.onlineMembersTitle")}</h3>
            <ul className="flex flex-wrap gap-2">
              {onlineMembers.map((member) => (
                <li key={member.userId} title={member.displayName || member.username}>
                  <PresenceAvatar userId={member.userId} src={member.avatarUrl} alt={member.displayName || member.username} size={36} />
                </li>
              ))}
            </ul>
          </div>
        </InfoCard>
      )}

      <InfoPhotosCard conversationId={currentChannelId} onJumpToMessage={onJumpToMessage} />

      <InfoSharedRows conversationId={currentChannelId} onJumpToMessage={onJumpToMessage} />

      <InfoCard>
        <InfoRow icon={<Pin size={20} />} onClick={pinnedCount > 0 ? onShowPinned : undefined} value={pinnedCount > 0 ? pinnedCount : t("messages.contact.none")} testId="pinned">
          {t("messages.contact.pinned")}
        </InfoRow>
        <InfoRow icon={<Star size={20} />} href="/messages/starred" value={starredCount > 0 ? starredCount : t("messages.contact.none")} testId="starred">
          {t("messages.contact.starred")}
        </InfoRow>
      </InfoCard>

      {!isGuest && (canManageMembers || canManageTeam) && (
        <div className="mx-4 mt-3 flex shrink-0 gap-2" data-info-manage>
          {canManageMembers && (
            <Link href={teamLink(team.slug, "members")} className="flex h-11 flex-1 items-center justify-center rounded-sm border border-border text-small font-semibold text-text hover:bg-surface-soft" data-info-manage-members>
              {t("tm.info.manageMembers")}
            </Link>
          )}
          {(canManageTeam || canManageMembers) && (
            <Link href={teamLink(team.slug, "admin", { section: "overview" })} className="flex h-11 flex-1 items-center justify-center rounded-sm border border-border text-small font-semibold text-text hover:bg-surface-soft" data-info-team-settings>
              {t("tm.info.teamSettings")}
            </Link>
          )}
        </div>
      )}

      {myRole && (
        // G bölümü: Topluluk bilgisindeki `LeaveCommunitySection compact` ile aynı kalıp (docs/history/492-*): üye için tehlike satırı + açıklama, sahip için devretme uyarısı + düğme.
        <InfoCard>
          {myRole === "owner" ? (
            <div className="space-y-2 px-4 py-4" data-info-owner-note>
              <p className="text-small text-text-secondary">{t("tm.info.ownerMustTransfer")}</p>
              <Link href={teamLink(team.slug, "members")} className="inline-flex h-9 items-center rounded-sm border border-border px-3 text-small font-semibold text-text hover:bg-surface-soft">
                {t("groups.about.goTransfer")}
              </Link>
            </div>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setLeaveOpen(true)}
                data-info-leave
                className="flex h-14 w-full items-center gap-4 px-4 text-left text-body text-danger transition-colors hover:bg-surface-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface-soft" aria-hidden>
                  <LogOut size={20} />
                </span>
                {t("tm.members.leave")}
              </button>
              <p className="px-4 pb-4 text-caption leading-relaxed text-text-muted">{t("tm.members.leaveBody")}</p>
            </>
          )}
        </InfoCard>
      )}
      {leaveOpen && <LeaveTeamDialog teamId={team.id} name={team.name} overLayers onClose={() => setLeaveOpen(false)} />}
    </InfoPanelShell>
  );
}
