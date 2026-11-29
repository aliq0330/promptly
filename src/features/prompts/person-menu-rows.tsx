"use client";

import { Ban } from "@/components/icons/ban";
import { UserMinus } from "@/components/icons/user-minus";
import { UserPlus } from "@/components/icons/user-plus";
import { Volume2 } from "@/components/icons/volume-2";
import { VolumeX } from "@/components/icons/volume-x";
import type { ActionMenuRow } from "@/components/ui/action-menu";
import { useBlockState } from "@/features/moderation/use-block-state";
import { useMuteToggle } from "@/features/notifications/mute-store";
import { useFollowState } from "@/features/profile/use-follow-state";
import { announceNotice } from "@/lib/app-notice";
import { useTranslation } from "@/lib/i18n/language-provider";
import { POST_MENU_LAYOUT } from "@/lib/post-menu";
import type { UserProfile } from "@/types";

/**
 * "Kişi" satırları (Takip et / Sessize al / Engelle) — `PostMenu`'deki satırlarla AYNI etiket, ton, sıra ve davranış (docs/history/499-*); alıntı menüsü gibi
 * `PostMenu`'ye bağlanamayan gönderi menüleri bunu kullanır. Durum kancaları (takip, sessize alma, engel) yalnız bu bileşen kurulunca — yani menü AÇIKKEN —
 * istek atar. `openBlock`: "Engelle" onay penceresini açar (pencere çağıranda durur, menü kapanınca söner). Takip yalnız kartta (`withFollow`), detayda yazar
 * satırındaki Takip Et düğmesi vardır.
 */
export function usePersonMenuRows(author: UserProfile, options: { enabled: boolean; withFollow: boolean; openBlock: () => void }): (ActionMenuRow & { order: number })[] {
  const { t } = useTranslation();
  const { enabled, withFollow, openBlock } = options;
  const follow = useFollowState(author, { enabled: enabled && withFollow });
  const block = useBlockState(author, { enabled });
  const mute = useMuteToggle("actor", enabled ? author.id : null, author.displayName);
  if (!enabled) return [];

  const rows: (ActionMenuRow & { order: number })[] = [];
  const add = (id: "follow" | "mute" | "block", row: Omit<ActionMenuRow, "group" | "key">) => rows.push({ key: id, group: POST_MENU_LAYOUT[id].group, order: POST_MENU_LAYOUT[id].order, ...row });

  if (withFollow) {
    add("follow", {
      label: follow.isFollowing ? t("postMenu.unfollow") : t("postMenu.follow"),
      icon: follow.isFollowing ? <UserMinus size={16} /> : <UserPlus size={16} />,
      tone: follow.isFollowing ? "danger" : "default",
      disabled: follow.loading,
      onSelect: () => void follow.toggle(),
      attrs: { "data-post-menu-item": "follow" },
    });
  }
  add("mute", {
    label: mute.muted ? t("postMenu.unmute") : t("postMenu.mute"),
    icon: mute.muted ? <Volume2 size={16} /> : <VolumeX size={16} />,
    tone: mute.muted ? "default" : "danger",
    disabled: !mute.loaded,
    attrs: { "data-post-menu-item": "mute" },
    onSelect: () => {
      mute
        .toggle()
        .then((nowMuted) => announceNotice(t(nowMuted ? "nc.mutedPerson" : "nc.unmutedPerson", { name: author.displayName })))
        .catch((err) => {
          console.error("person menu mute", err);
          announceNotice(t("nc.actionFailed"));
        });
    },
  });
  add("block", {
    label: block.isBlocked ? t("postMenu.unblock") : t("postMenu.block"),
    icon: <Ban size={16} />,
    tone: block.isBlocked ? "default" : "danger",
    disabled: block.loading,
    attrs: { "data-post-menu-item": "block" },
    onSelect: () => (block.isBlocked ? void block.toggle() : openBlock()),
  });
  return rows;
}
