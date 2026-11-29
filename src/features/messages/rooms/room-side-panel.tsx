"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { ChevronRight } from "@/components/icons/chevron-right";
import { useCommunityOnlineMembers } from "@/features/presence/community-presence";
import { PresenceAvatar } from "@/features/presence/presence-ui";
import { RoleBadge } from "@/features/groups/role-badge";
import { useTranslation } from "@/lib/i18n/language-provider";
import { communityHref } from "@/lib/communities";
import { cn, profileHref } from "@/lib/utils";
import type { ChatGroup, CommunityRoom, Message } from "@/types";
import { messagePreviewText } from "../message-preview";
import type { PinnedItem } from "../use-pinned-messages";

export interface SidePanelMember {
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  /** Adın yanındaki rol rozeti (yoksa çizilmez). */
  badge?: ReactNode;
}

export interface SidePanelLink {
  label: string;
  /** `href` ya da `onClick`: ayar penceresi gibi sayfa olmayan hedefler düğme olur. */
  href?: string;
  onClick?: () => void;
  attrs?: Record<string, string>;
}

/**
 * Masaüstü sağ paneli (docs/history/352-*, mockup 7; ortak iskelet docs/history/493-*): Topluluk odası ("Bu oda") ve Ekip kanalı ("Bu kanal") AYNI paneli kullanır —
 * sabit mesaj, çevrimiçi üyeler, altta bağlantılar. Yalnız `lg`+ ve başlıktaki üye düğmesiyle açılıp kapanır (2xl'de kendiliğinden açık); telefonda/tablette yoktur.
 */
export function ChannelSidePanel({
  title,
  pinnedNone,
  pinned,
  senderLabel,
  onJump,
  online,
  links,
  className,
  attrs,
}: {
  title: string;
  /** Sabit mesaj yokken yazılan cümle (oda / kanal sözcüğüyle). */
  pinnedNone: string;
  pinned: readonly PinnedItem[];
  senderLabel: (senderId: string) => string;
  onJump: (message: Message) => void;
  /** `enabled` false ise (çevrimiçi durumu kapalı) bölüm hiç çizilmez. */
  online: { enabled: boolean; members: readonly SidePanelMember[]; allHref: string; count?: number };
  links: readonly SidePanelLink[];
  className?: string;
  attrs?: Record<string, string>;
}) {
  const { t } = useTranslation();
  const firstPin = pinned[0];
  const onlineCount = online.count ?? online.members.length;
  const link = "flex min-h-11 w-full items-center justify-between gap-2 rounded-sm border border-border-soft px-3 text-left text-small font-semibold text-text transition-colors hover:border-border-strong hover:bg-surface-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus";
  return (
    <aside data-room-panel {...attrs} aria-label={title} className={cn("w-[300px] shrink-0 flex-col gap-5 overflow-y-auto border-l border-border-soft bg-surface px-4 py-5", className)}>
      <h2 className="font-display text-h3 font-bold text-text">{title}</h2>

      <section aria-label={t("rooms.panel.pinned")}>
        <h3 className="mb-2 text-caption font-semibold text-text-muted">{t("rooms.panel.pinned")}</h3>
        {firstPin ? (
          <button
            type="button"
            onClick={() => onJump(firstPin.message)}
            className="w-full rounded-xl bg-surface-soft px-3 py-3 text-left text-small leading-relaxed text-text transition-colors hover:bg-border-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            {messagePreviewText(firstPin.message, (key, params) => t(key as never, params as never))}
            <span className="text-text-muted"> · {senderLabel(firstPin.message.senderId)}</span>
          </button>
        ) : (
          <p className="text-small text-text-muted">{pinnedNone}</p>
        )}
      </section>

      {online.enabled && (
        <section aria-label={t("rooms.panel.online", { count: onlineCount })} data-room-panel-online>
          <h3 className="mb-2 flex items-center justify-between text-caption font-semibold text-text-muted">
            <span>{t("rooms.panel.online", { count: onlineCount })}</span>
            <Link href={online.allHref} className="text-small font-semibold text-primary-text hover:underline">{t("rooms.panel.all")}</Link>
          </h3>
          {online.members.length === 0 ? (
            <p className="text-small text-text-muted">{t("rooms.panel.onlineNone")}</p>
          ) : (
            <ul className="space-y-1">
              {online.members.map((member) => (
                <li key={member.userId}>
                  <Link href={profileHref({ username: member.username })} className="flex items-center gap-3 rounded-lg px-1 py-1.5 transition-colors hover:bg-surface-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus">
                    <PresenceAvatar userId={member.userId} src={member.avatarUrl} alt={member.displayName} size={40} />
                    <span className="min-w-0 flex-1 truncate text-small font-semibold text-text">{member.displayName}</span>
                    {member.badge}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <div className="mt-auto flex flex-col gap-1.5">
        {links.map((item) =>
          item.href ? (
            <Link key={item.label} href={item.href} className={link} {...item.attrs}>
              {item.label}
              <ChevronRight size={20} aria-hidden />
            </Link>
          ) : (
            <button key={item.label} type="button" onClick={item.onClick} className={link} {...item.attrs}>
              {item.label}
              <ChevronRight size={20} aria-hidden />
            </button>
          ),
        )}
      </div>
    </aside>
  );
}

/** Topluluk odasının paneli: sabit mesaj, çevrimiçi üyeler, Topluluk sayfası ve (yetkiliye) Oda ayarları. */
export function RoomSidePanel({
  group,
  pinned,
  canManage,
  senderLabel,
  onJump,
  className,
}: {
  group: ChatGroup;
  room: CommunityRoom;
  pinned: readonly PinnedItem[];
  canManage: boolean;
  senderLabel: (senderId: string) => string;
  onJump: (message: Message) => void;
  className?: string;
}) {
  const { t } = useTranslation();
  const { enabled, members } = useCommunityOnlineMembers(group.id, { limit: 6 });
  const links: SidePanelLink[] = [{ label: t("rooms.panel.communityPage"), href: communityHref(group.id) }];
  if (canManage) links.push({ label: t("rooms.panel.roomSettings"), href: communityHref(group.id, "manage", "rooms"), attrs: { "data-room-panel-settings": "" } });
  return (
    <ChannelSidePanel
      title={t("rooms.panel.title")}
      pinnedNone={t("rooms.panel.pinnedNone")}
      pinned={pinned}
      senderLabel={senderLabel}
      onJump={onJump}
      online={{ enabled, allHref: communityHref(group.id, "members"), members: members.map((member) => ({ userId: member.userId, username: member.username, displayName: member.displayName, avatarUrl: member.avatarUrl, badge: member.role !== "member" ? <RoleBadge role={member.role} /> : undefined })) }}
      links={links}
      className={className}
    />
  );
}
