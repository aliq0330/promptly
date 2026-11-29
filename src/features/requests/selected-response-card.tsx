"use client";

import Link from "next/link";
import { ArrowUp } from "@/components/icons/arrow-up";
import { Check } from "@/components/icons/check";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { PopoverMenu, type PopoverMenuItem } from "@/components/ui/popover-menu";
import { findTool } from "@/lib/ai-tool-catalog";
import { useTranslation } from "@/lib/i18n/language-provider";
import type { BoostEntry } from "@/lib/request-responses";
import { formatCount, formatRelativeTime, profileHref, promptHref } from "@/lib/utils";
import type { Prompt } from "@/types";
import { CompareToggle, ResponseThumb } from "./response-row";

/**
 * İstek sahibinin seçtiği yanıt (J düzeni; docs/history/497-*): sayfanın en üstünde, soft turuncu zeminli büyük kart. Görsel, başlık, yazar,
 * istek sahibinin herkese açık notu ve (istek sahibine) ⋮ menüsü: notu düzenle · seçimi kaldır.
 */
export function SelectedResponseCard({
  prompt,
  note,
  isOwner,
  boostEntry,
  compareSelected,
  onToggleCompare,
  onEditNote,
  onRemove,
  flashed,
}: {
  prompt: Prompt;
  note?: string;
  isOwner: boolean;
  boostEntry: BoostEntry | undefined;
  compareSelected: boolean;
  onToggleCompare: () => void;
  onEditNote: () => void;
  onRemove: () => void;
  flashed?: boolean;
}) {
  const { t, language } = useTranslation();
  const tool = prompt.tool ? (findTool(prompt.tool)?.name ?? prompt.tool) : null;
  const items: PopoverMenuItem[] = [
    { key: "note", label: t("rr.selected.editNote"), onSelect: onEditNote, hidden: !isOwner },
    { key: "remove", label: t("rr.selected.remove"), onSelect: onRemove, danger: true, hidden: !isOwner },
  ];
  return (
    <section
      data-selected-response={prompt.id}
      aria-label={t("rr.selected.title")}
      className={`flex flex-col gap-3 rounded-xl bg-primary-soft p-4 transition-shadow duration-700 sm:flex-row sm:gap-4 ${flashed ? "ring-2 ring-primary" : ""}`}
    >
      <Link href={promptHref(prompt)} tabIndex={-1} aria-label={prompt.title} className="relative block rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus">
        <ResponseThumb prompt={prompt} className="aspect-4/3 w-full sm:h-44 sm:w-58" />
        <Badge variant="secondary" className="absolute bottom-2 right-2 gap-1">
          <Check size={12} aria-hidden />
          {isOwner ? t("rr.selected.badgeOwner") : t("rr.selected.badge")}
        </Badge>
      </Link>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <p className="text-caption font-semibold text-primary-text">{t("rr.selected.title")}</p>
            <h3 className="font-display text-h3 font-bold leading-tight text-text">
              <Link href={promptHref(prompt)} className="break-words hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus">
                {prompt.title}
              </Link>
            </h3>
          </div>
          {isOwner && <PopoverMenu items={items} label={t("rr.selected.menu")} />}
        </div>
        <p className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-label text-text-secondary">
          <Link href={profileHref(prompt.author)} className="inline-flex min-w-0 items-center gap-1.5 hover:text-text">
            <Avatar src={prompt.author.avatarUrl} alt="" size={20} />
            <span className="truncate">{prompt.author.username}</span>
          </Link>
          {tool && <Badge variant="neutral">{tool}</Badge>}
          <span>{formatRelativeTime(prompt.createdAt, language)}</span>
          {boostEntry && boostEntry.count > 0 && (
            <span className="inline-flex items-center gap-1 tabular-nums">
              <ArrowUp size={16} aria-hidden />
              {formatCount(boostEntry.count)}
            </span>
          )}
        </p>
        {note && (
          <blockquote className="m-0 rounded-md bg-background px-3 py-2 font-serif text-body leading-relaxed text-text" data-selection-note-text="">
            <span className="mb-0.5 block font-sans text-caption font-semibold text-text-muted">{t("rr.selected.note")}</span>
            <span className="whitespace-pre-line break-words">{note}</span>
          </blockquote>
        )}
        <div className="mt-auto pt-1">
          <CompareToggle selected={compareSelected} onToggle={onToggleCompare} />
        </div>
      </div>
    </section>
  );
}
