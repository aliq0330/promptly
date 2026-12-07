"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight } from "@/components/icons/arrow-up-right";
import { buttonClassName } from "@/components/ui/button";
import { CommunityGlyph } from "@/components/icons/community-glyph";
import { useAuth } from "@/features/auth/auth-provider";
import { CommunityCover } from "@/features/communities/community-cover";
import { CommunityJoinButton, type JoinState } from "@/features/communities/community-join-button";
import { GroupAvatar } from "@/features/groups/group-avatar";
import { useToast } from "@/features/groups/use-toast";
import { ContentTypePill } from "@/features/content/content-type-label";
import { communityHref, VISIBILITY_LABEL_KEYS } from "@/lib/communities";
import { cn } from "@/lib/utils";
import { memberCountText } from "@/lib/group-labels";
import { useTranslation } from "@/lib/i18n/language-provider";
import { fetchMyJoinStatus } from "@/lib/supabase/communities";
import type { CommunityCard } from "@/lib/supabase/chat-groups";
import type { GroupRole } from "@/types";

/**
 * Alıntılanan TOPLULUĞUN kart parçaları (docs/history/537-*): akıştaki `QuoteCard`, alıntı sayfası ve sohbet mesajı AYNI kapağı, "Herkese açık · N üye"
 * satırını ve tek üyelik düğmesini (`CommunityJoinButton`: Katıl · İstek gönder · İstek gönderildi · Katıldın) çizer — ikinci bir topluluk kartı yazma.
 */

/** Önizleme için yeterli alanlar: topluluk sayfasındaki tam satır da (üyeyken okunan) bu biçime uyar. */
export type CommunityPreview = Pick<CommunityCard, "id" | "name" | "avatarUrl" | "coverUrl" | "coverColor" | "visibility" | "memberCount">;

/** Kartın görseli: topluluğun kapağı + ortada avatarı (Hub kartıyla aynı). */
export function QuotedCommunityArt({ card, compact }: { card: Pick<CommunityPreview, "name" | "avatarUrl" | "coverUrl" | "coverColor">; compact?: boolean }) {
  return (
    <div data-quote-community-art="" className={cn("relative w-full", compact ? "aspect-[3/1]" : "aspect-[16/9]")}>
      <CommunityCover coverUrl={card.coverUrl} coverColor={card.coverColor} avatarUrl={card.avatarUrl} className="absolute inset-0 h-full sm:h-full" />
      <span className="absolute inset-0 grid place-items-center">
        <span className="inline-flex rounded-lg border-[3px] border-surface bg-surface shadow-card">
          <GroupAvatar name={card.name} avatarUrl={card.avatarUrl} size={56} className="[&>span:first-child]:rounded-lg" />
        </span>
      </span>
    </div>
  );
}

/** Kartın üstündeki tür etiketi: "Topluluk". */
export function QuotedCommunityKicker() {
  const { t } = useTranslation();
  return <ContentTypePill icon={CommunityGlyph} label={t("groups.page.eyebrow")} detail={null} />;
}

/** "Herkese açık · 1.284 üye" / "Kapalı · 12 üye". */
export function communityFactsLine(t: ReturnType<typeof useTranslation>["t"], card: Pick<CommunityPreview, "visibility" | "memberCount">): string {
  return `${t(VISIBILITY_LABEL_KEYS[card.visibility])} · ${memberCountText(t, card.memberCount)}`;
}

/** Benim üyelik durumum (oturum yoksa "üye değil"); düğme değişince yerelde güncellenir. */
export function useMyJoinState(groupId: string): { status: JoinState; role: GroupRole | null; setStatus: (next: JoinState) => void } {
  const { user } = useAuth();
  const [state, setState] = useState<{ key: string; status: JoinState; role: GroupRole | null } | null>(null);
  const key = `${user?.id ?? ""}:${groupId}`;
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    fetchMyJoinStatus(groupId, user.id)
      .then((result) => {
        if (!cancelled) setState({ key, status: result.status, role: result.role });
      })
      .catch((err) => console.error("join status", err));
    return () => {
      cancelled = true;
    };
  }, [user, groupId, key]);
  const current = state && state.key === key ? state : null;
  return {
    status: current?.status ?? "none",
    role: current?.role ?? null,
    setStatus: (next) => setState({ key, status: next, role: next === "member" ? (current?.role ?? "member") : null }),
  };
}

/** Kartın tek üyelik düğmesi + kısa bildirimi. Kapatılmış/dolu topluluk ve "tamamen kapalı" kuralları düğmenin kendisindedir. */
export function QuotedCommunityJoin({ card, size = "sm", className }: { card: CommunityCard; size?: "sm" | "md"; className?: string }) {
  const { status, role, setStatus } = useMyJoinState(card.id);
  const { node, show } = useToast();
  return (
    <div data-quote-community-join="" className={className}>
      <CommunityJoinButton
        target={{ id: card.id, name: card.name, visibility: card.visibility, rulesRequired: card.rulesRequired, memberCount: card.memberCount, memberLimit: card.memberLimit, closed: Boolean(card.closedAt) }}
        status={status}
        role={role}
        rules={card.rules}
        onChange={setStatus}
        onToast={show}
        size={size}
      />
      {node}
    </div>
  );
}

/** Alıntı sayfasındaki topluluk kartı: kapak, ad, "Herkese açık · N üye", açıklama (serif), üyelik düğmesi + "Topluluğu aç". */
export function QuotedCommunityCard({ card }: { card: CommunityCard }) {
  const { t } = useTranslation();
  const href = communityHref(card.id);
  return (
    <div data-quoted-card="" data-quoted-community={card.id} className="max-w-md overflow-hidden rounded-lg card-flat shadow-card">
      <QuotedCommunityArt card={card} />
      <div className="space-y-2 p-4">
        <Link href={href} className="block text-h3 font-bold text-text hover:text-primary-text">
          {card.name}
        </Link>
        <p className="text-small font-semibold text-text-secondary">{communityFactsLine(t, card)}</p>
        {card.description && <p className="line-clamp-3 whitespace-pre-wrap break-words font-serif text-body leading-[1.45] text-text-secondary">{card.description}</p>}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {!card.closedAt && <QuotedCommunityJoin card={card} />}
          <Link href={href} data-open-original className={buttonClassName({ size: "sm", variant: "outline", className: "gap-1.5" })}>
            {t("quotes.page.openCommunity")}
            <ArrowUpRight size={16} aria-hidden />
          </Link>
        </div>
      </div>
    </div>
  );
}
