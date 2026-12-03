"use client";

import { useState, type ReactNode } from "react";
import { ChartNoAxesColumn } from "@/components/icons/chart-no-axes-column";
import { ActionMenu, ActionMenuRows, type ActionMenuRow } from "@/components/ui/action-menu";
import { useAuth } from "@/features/auth/auth-provider";
import { usePersonMenuRows } from "@/features/prompts/person-menu-rows";
import { BlockDialog } from "@/features/prompts/post-menu";
import type { PostMenuExtra } from "@/features/prompts/post-menu-extras";
import { StatisticsModal } from "@/features/statistics/statistics-modal";
import { useTranslation } from "@/lib/i18n/language-provider";
import { compareLayout, type PostMenuGroup } from "@/lib/post-menu";
import type { CommunityPost } from "@/lib/supabase/communities";
import type { UserProfile } from "@/types";

type Dialog = "stats" | "block";

type Row = ActionMenuRow & { order: number };

/** Gönderinin kendi satırları: İstatistik + gönderi işleri (`extras`). */
function baseRows(t: ReturnType<typeof useTranslation>["t"], extras: PostMenuExtra[], open: (dialog: Dialog) => void): Row[] {
  const rows: Row[] = [
    {
      key: "stats",
      group: "content",
      order: 10,
      label: t("postMenu.stats"),
      icon: <ChartNoAxesColumn size={16} />,
      onSelect: () => open("stats"),
      attrs: { "data-post-menu-item": "stats" },
    },
  ];
  for (const item of extras) {
    rows.push({
      key: item.key,
      group: item.group ?? "content",
      order: item.order ?? 1000,
      label: item.label,
      icon: item.icon,
      tone: item.tone ?? (item.danger ? "danger" : "default"),
      selected: item.selected,
      onSelect: item.onSelect,
      attrs: { "data-post-menu-extra": item.key },
    });
  }
  return rows;
}

function sortRows(rows: Row[]): Row[] {
  return rows.sort((a, b) => compareLayout({ group: a.group as PostMenuGroup, order: a.order }, { group: b.group as PostMenuGroup, order: b.order }));
}

/** Yazarı bilinen gönderi: kişi satırlarının (Sessize al / Engelle) durum kancaları yalnız menü AÇIKKEN kurulan bu bileşende çalışır. */
function RowsWithPerson({ author, extras, close, sheet, open }: { author: UserProfile; extras: PostMenuExtra[]; close: () => void; sheet: boolean; open: (dialog: Dialog) => void }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const mine = user?.id === author.id;
  const person = usePersonMenuRows(author, { enabled: Boolean(user) && !mine, withFollow: false, openBlock: () => open("block") });
  return <ActionMenuRows rows={sortRows([...baseRows(t, extras, open), ...person])} close={close} sheet={sheet} />;
}

function RowsWithoutPerson({ extras, close, sheet, open }: { extras: PostMenuExtra[]; close: () => void; sheet: boolean; open: (dialog: Dialog) => void }) {
  const { t } = useTranslation();
  return <ActionMenuRows rows={sortRows(baseRows(t, extras, open))} close={close} sheet={sheet} />;
}

/**
 * Başvuru gönderisi sayfasının ⋮ menüsü (docs/history/513-*): alıntı sayfasındaki `QuoteMenu` ile AYNI kabuk ve aynı düzen — İstatistik (gönderinin KENDİ
 * sayaçları) · gönderi işleri (notu düzenle, şikâyet, yönetici olarak kaldır, sil: `extras`) · başkasının gönderisinde Sessize al / Engelle. Başvurulan
 * içeriğin kendi yönetimi orijinalin sayfasında kalır.
 */
export function CommunityPostMenu({ post, extras }: { post: CommunityPost; extras: PostMenuExtra[] }) {
  const { t } = useTranslation();
  const [dialog, setDialog] = useState<Dialog | null>(null);

  // Portal'daki pencerenin olayları React ağacında kabarmasın.
  const stop = (node: ReactNode) => (
    <div onClick={(event) => event.stopPropagation()} onPointerDown={(event) => event.stopPropagation()}>
      {node}
    </div>
  );

  return (
    <>
      <ActionMenu label={t("communities.feed.postMenu")} title={t("communities.feed.postMenu")} surface="detail" dataAttrs={{ "data-post-menu": "detail", "data-community-post-menu": post.id }}>
        {(close, { sheet }) =>
          post.author ? (
            <RowsWithPerson author={post.author} extras={extras} close={close} sheet={sheet} open={setDialog} />
          ) : (
            <RowsWithoutPerson extras={extras} close={close} sheet={sheet} open={setDialog} />
          )
        }
      </ActionMenu>
      {dialog === "stats" &&
        stop(
          <StatisticsModal
            target={{
              contentType: "community_post",
              contentId: post.id,
              likeCount: post.likeCount,
              commentCount: post.commentCount,
              saveCount: post.saveCount,
              savable: post.contentType !== "request" && post.kind !== "native",
            }}
            onClose={() => setDialog(null)}
          />,
        )}
      {dialog === "block" && post.author && stop(<BlockDialog author={post.author} onClose={() => setDialog(null)} />)}
    </>
  );
}
