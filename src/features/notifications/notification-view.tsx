"use client";

import { useEffect, useMemo, useState } from "react";
import type { IconComponent } from "@/components/icons/icon";
import { BellOff } from "@/components/icons/bell-off";
import { Clock } from "@/components/icons/clock";
import { Info } from "@/components/icons/info";
import { LayoutGrid } from "@/components/icons/layout-grid";
import { MailOpen } from "@/components/icons/mail-open";
import { MessagesSquare } from "@/components/icons/messages-square";
import { RequestGlyph } from "@/components/icons/request-glyph";
import { PromptGlyph } from "@/components/icons/prompt-glyph";
import { UserPlus } from "@/components/icons/user-plus";
import { CommunityGlyph } from "@/components/icons/community-glyph";
import { TeamGlyph } from "@/components/icons/team-glyph";
import { useNotifications } from "./notifications-provider";
import type { SectionMenuItem } from "@/features/content/section-menu";
import type { NotificationCardsQuery } from "@/lib/supabase/notifications";
import type { NotificationCategoryName } from "@/lib/notification-mirror";
import { useTranslation } from "@/lib/i18n/language-provider";
import type { TranslationKey } from "@/lib/i18n/translations";

/** "Tümü ▾" menüsünün seçenekleri: tümü, okunmamış, kategoriler, ertelenenler (docs/history/326-*; eski `/notifications` kategori menüsü + iki yeni öğe). */
export type NotificationView = "all" | "unread" | NotificationCategoryName | "snoozed";

const CATEGORY_ORDER: NotificationCategoryName[] = ["posts", "requests", "follow", "messages", "community", "teams", "system"];

const CATEGORY_LABEL: Record<NotificationCategoryName, TranslationKey> = {
  posts: "notifications.categoryPosts",
  requests: "nav.requestsShort",
  follow: "notifications.categoryFollow",
  messages: "header.messagesAriaLabel",
  community: "nav.communities",
  teams: "nav.teams",
  system: "notifications.categorySystem",
};

const CATEGORY_ICONS: Record<NotificationCategoryName, IconComponent> = {
  posts: PromptGlyph,
  requests: RequestGlyph,
  follow: UserPlus,
  messages: MessagesSquare,
  community: CommunityGlyph,
  teams: TeamGlyph,
  system: Info,
};

export function viewToQuery(view: NotificationView): NotificationCardsQuery {
  if (view === "all") return {};
  if (view === "unread") return { unreadOnly: true };
  if (view === "snoozed") return { snoozedOnly: true };
  return { category: view };
}

/** Menü öğeleri + sayılar: okunmamış kart sayısı sağlayıcıdan, kategori sayıları (tek RPC) menü açıkken/sayaç değişince, ertelenenler sağlayıcıdan. */
export function useNotificationViewMenu(): SectionMenuItem<NotificationView>[] {
  const { t } = useTranslation();
  const { unreadCount, snoozedCount, loadCategoryCounts, countsEpoch, subscribe } = useNotifications();
  const [byCategory, setByCategory] = useState<Partial<Record<NotificationCategoryName, number>>>({});

  useEffect(() => {
    let cancelled = false;
    void loadCategoryCounts().then((counts) => {
      if (!cancelled) setByCategory(counts);
    });
    return () => {
      cancelled = true;
    };
  }, [loadCategoryCounts, unreadCount, countsEpoch]);

  // Hepsi okundu / temizlendi: sayılar sunucu yanıtını beklemeden hemen sıfırlanır (kalan eski sayı yanlış görünürdü).
  useEffect(
    () =>
      subscribe((event) => {
        if (event.type === "readAll" || event.type === "clear") setByCategory({});
      }),
    [subscribe],
  );

  return useMemo(
    () => [
      { key: "all" as const, label: t("common.all"), icon: LayoutGrid },
      { key: "unread" as const, label: t("nc.view.unread"), icon: MailOpen, count: unreadCount || undefined },
      ...CATEGORY_ORDER.map((key, index) => ({
        key,
        label: t(CATEGORY_LABEL[key]),
        icon: CATEGORY_ICONS[key],
        count: byCategory[key] || undefined,
        dividerBefore: index === 0,
      })),
      { key: "snoozed" as const, label: t("nc.view.snoozed"), icon: snoozedCount > 0 ? Clock : BellOff, meta: snoozedCount || undefined, dividerBefore: true },
    ],
    [t, unreadCount, snoozedCount, byCategory],
  );
}
