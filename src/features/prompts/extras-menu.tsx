"use client";

import { useMemo } from "react";
import { ActionMenu, ActionMenuRows, type ActionMenuRow } from "@/components/ui/action-menu";
import { useTranslation } from "@/lib/i18n/language-provider";
import { compareLayout } from "@/lib/post-menu";
import type { PostMenuExtra } from "./post-menu-extras";

/**
 * Normal içerik kartı olmayan gönderilerin ⋮ menüsü (docs/history/498-*): alıntı (`QuoteMenu`), topluluk başvuru gönderisi ve kaydedilmiş başvuru kartı.
 * `PostMenu` ile AYNI kabuktur (`ActionMenu`): yatay üç nokta, masaüstünde düğmenin altında açılır panel, telefonda alttan açılan kart (aşağı sürükleyince
 * kapanır); satırlar `PostMenuExtra` biçimindedir ve `POST_MENU_LAYOUT`'un grup sırasına göre dizilir (gruplar arası ince çizgi). Yeni bir "kendi
 * menüsü olan" gönderi türü `DropdownMenu` yazmaz, bunu kullanır — aksi hâlde normal gönderilerden farklı görünür/davranır.
 */
export function ExtrasMenu({
  items,
  label,
  title,
  surface = "card",
  dataAttrs,
}: {
  items: PostMenuExtra[];
  /** Düğmenin erişilebilir adı (verilmezse "Gönderi seçenekleri"). */
  label?: string;
  /** Telefondaki alt kartın başlığı. */
  title?: string;
  surface?: "card" | "detail";
  dataAttrs?: Record<`data-${string}`, string>;
}) {
  const { t } = useTranslation();
  const rows = useMemo<ActionMenuRow[]>(
    () =>
      items
        .map((item) => ({
          key: item.key,
          label: item.label,
          icon: item.icon,
          group: item.group ?? "content",
          order: item.order ?? 1000,
          tone: item.tone ?? (item.danger ? ("danger" as const) : ("default" as const)),
          selected: item.selected,
          onSelect: item.onSelect,
          attrs: { "data-post-menu-extra": item.key } as Record<`data-${string}`, string>,
        }))
        .sort((a, b) => compareLayout({ group: a.group, order: a.order }, { group: b.group, order: b.order })),
    [items],
  );
  if (rows.length === 0) return null;
  const name = label ?? t("common.postOptions");
  return (
    <ActionMenu label={name} title={title ?? name} surface={surface} dataAttrs={{ "data-post-menu": surface, ...dataAttrs }}>
      {(close, { sheet }) => <ActionMenuRows rows={rows} close={close} sheet={sheet} />}
    </ActionMenu>
  );
}
