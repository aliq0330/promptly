"use client";

import { useTranslation } from "@/lib/i18n/language-provider";
import { teamLink } from "@/lib/teams";
import type { Message } from "@/types";
import { usePresenceEnabled } from "@/features/presence/community-presence";
import type { PinnedItem } from "@/features/messages/use-pinned-messages";
import { ChannelSidePanel, type SidePanelLink } from "@/features/messages/rooms/room-side-panel";
import type { ChannelMember } from "@/lib/supabase/teams";
import { RoleChip } from "./team-ui";

/**
 * Ekip kanalının sağ paneli "Bu kanal" (docs/history/493-*): Topluluk odasındaki panelle AYNI iskelet (`ChannelSidePanel`) — kanalın sabit mesajı, kanalın çevrimiçi üyeleri,
 * Ekip sayfası ve (yetkiliye) Kanal ayarları. Yalnız `lg`+ ve başlıktaki üye düğmesiyle açılıp kapanır, 2xl'de kendiliğinden açıktır.
 */
export function TeamChannelSidePanel({
  team,
  pinned,
  onlineMembers,
  canManage,
  senderLabel,
  onJump,
  onOpenSettings,
  className,
}: {
  team: { slug: string };
  pinned: readonly PinnedItem[];
  /** Kanalın üyeleri arasında şu an çevrimiçi görünenler. */
  onlineMembers: readonly ChannelMember[];
  canManage: boolean;
  senderLabel: (senderId: string) => string;
  onJump: (message: Message) => void;
  onOpenSettings: () => void;
  className?: string;
}) {
  const { t } = useTranslation();
  const enabled = usePresenceEnabled();
  const links: SidePanelLink[] = [{ label: t("tm.info.teamPage"), href: teamLink(team.slug, "projects"), attrs: { "data-team-panel-team-link": "" } }];
  if (canManage) links.push({ label: t("tm.sidePanel.channelSettings"), onClick: onOpenSettings, attrs: { "data-team-panel-settings": "" } });
  return (
    <ChannelSidePanel
      title={t("tm.sidePanel.title")}
      pinnedNone={t("tm.sidePanel.pinnedNone")}
      pinned={pinned}
      senderLabel={senderLabel}
      onJump={onJump}
      online={{
        enabled,
        allHref: teamLink(team.slug, "members"),
        members: onlineMembers.slice(0, 6).map((member) => ({
          userId: member.userId,
          username: member.username,
          displayName: member.displayName || member.username,
          avatarUrl: member.avatarUrl,
          badge: member.teamRole !== "member" ? <RoleChip role={member.teamRole} /> : undefined,
        })),
        count: onlineMembers.length,
      }}
      links={links}
      className={className}
      attrs={{ "data-team-channel-panel": "" }}
    />
  );
}
