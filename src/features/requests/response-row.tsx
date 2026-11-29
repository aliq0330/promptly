"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowUp } from "@/components/icons/arrow-up";
import { CircleCheck } from "@/components/icons/circle-check";
import { Check } from "@/components/icons/check";
import { Scale } from "@/components/icons/scale";
import { SquareTerminal } from "@/components/icons/square-terminal";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { StorageImage } from "@/components/ui/storage-media";
import { findTool } from "@/lib/ai-tool-catalog";
import { useTranslation } from "@/lib/i18n/language-provider";
import type { BoostEntry } from "@/lib/request-responses";
import { cn, formatCount, formatRelativeTime, profileHref, promptHref } from "@/lib/utils";
import type { Prompt } from "@/types";

/** Yanıtın küçük görseli: ilk görsel, yoksa prompt metninin ilk satırı (metin/ses yanıtlarında da satır boş kalmasın). */
export function ResponseThumb({ prompt, className }: { prompt: Prompt; className?: string }) {
  const { t } = useTranslation();
  const cover = prompt.media[0];
  return (
    <span className={cn("relative block shrink-0 overflow-hidden rounded-md bg-surface-soft", className)} style={cover?.color ? { backgroundColor: cover.color } : undefined}>
      {cover ? (
        <StorageImage src={cover.url} alt="" fill sizes="(min-width: 640px) 148px, 104px" className="object-cover" />
      ) : (
        <span className="absolute inset-0 flex flex-col gap-1 overflow-hidden p-2.5 text-caption text-text-secondary">
          <SquareTerminal size={16} aria-hidden className="shrink-0 text-text-muted" />
          <span className="prompt-text line-clamp-4 break-words">{prompt.promptText.trim() || t("rr.row.noPreview")}</span>
        </span>
      )}
    </span>
  );
}

/**
 * "Üste çıkar" düğmesi (docs/history/497-*). `column` = satırın solunda dikey sütun (`sm`+), `inline` = telefonda satır altı düğme çifti.
 * Oy vermişsem dolu turuncu; hak bittiyse (ve bu yanıta oy vermediysem) pasif — kesin karar sunucuda, burada yalnız yön gösterilir.
 */
export function BoostButton({
  entry,
  allowed,
  busy,
  onToggle,
  variant,
  className,
}: {
  entry: BoostEntry | undefined;
  allowed: boolean;
  busy: boolean;
  onToggle: () => void;
  variant: "column" | "inline";
  className?: string;
}) {
  const { t } = useTranslation();
  const count = entry?.count ?? 0;
  const mine = entry?.mine === true;
  const disabled = busy || (!mine && !allowed);
  return (
    <button
      type="button"
      onClick={onToggle}
      disabled={disabled}
      aria-pressed={mine}
      aria-label={mine ? t("rr.boost.ariaOn", { count: String(count) }) : t("rr.boost.aria", { count: String(count) })}
      title={!mine && !allowed ? t("rr.boost.noRights") : t("rr.boost.label")}
      data-boost-btn=""
      data-boost-on={mine ? "true" : "false"}
      className={cn(
        "flex shrink-0 items-center justify-center rounded-sm border text-label font-semibold tabular-nums transition-colors duration-200 ease-soft",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        "disabled:cursor-not-allowed disabled:opacity-50",
        mine ? "border-primary bg-primary-soft text-primary-text" : "border-control-border bg-background text-text hover:bg-surface-soft",
        variant === "column" ? "h-16 w-13 flex-col gap-0.5" : "h-9 min-w-14 gap-1 px-2.5",
        className,
      )}
    >
      <ArrowUp size={variant === "column" ? 20 : 16} aria-hidden />
      <span>{formatCount(count)}</span>
    </button>
  );
}

/** İstek sahibi oy vermez: yalnız sayıyı görür (sütunun yerinde sönük bilgi). */
export function BoostCount({ entry }: { entry: BoostEntry | undefined }) {
  const { t } = useTranslation();
  const count = entry?.count ?? 0;
  return (
    <span className="flex w-13 shrink-0 flex-col items-center gap-0.5 pt-1 text-label font-semibold tabular-nums text-text-muted" title={t("rr.boost.votes", { count: String(count) })}>
      <ArrowUp size={16} aria-hidden />
      <span aria-label={t("rr.boost.votes", { count: String(count) })}>{formatCount(count)}</span>
    </span>
  );
}

/** "Karşılaştırmaya ekle": her satırda görünür; eklenince "Karşılaştırmada ✓". `short` telefonda kısa etiket. */
export function CompareToggle({ selected, onToggle, short }: { selected: boolean; onToggle: () => void; short?: boolean }) {
  const { t } = useTranslation();
  const label = selected ? (short ? t("rr.compare.addedShort") : t("rr.compare.added")) : short ? t("rr.compare.addShort") : t("rr.compare.add");
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={selected}
      data-compare-toggle=""
      data-compare-on={selected ? "true" : "false"}
      className={cn(
        "inline-flex h-9 min-w-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-sm border px-3 text-label font-semibold transition-colors duration-200 ease-soft",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        selected ? "border-primary bg-primary-soft text-primary-text" : "border-control-border bg-background text-text hover:bg-surface-soft",
      )}
    >
      {selected ? <Check size={16} aria-hidden /> : <Scale size={16} aria-hidden />}
      <span className="truncate">{label}</span>
    </button>
  );
}

/** İstek sahibinin "Bunu seç" / "Bununla değiştir" düğmesi: turuncu çerçeveli, ikonlu. */
export function PickButton({ onPick, change }: { onPick: () => void; change: boolean }) {
  const { t } = useTranslation();
  return (
    <Button type="button" size="sm" variant={change ? "outline" : "secondary"} onClick={onPick} data-pick-btn="" className={cn(!change && "border border-primary")}>
      <CircleCheck size={16} aria-hidden />
      {change ? t("rr.pick.change") : t("rr.pick.button")}
    </Button>
  );
}

export interface ResponseRowProps {
  prompt: Prompt;
  isOwner: boolean;
  /** İstek sahibi: zaten bir yanıt seçili mi ("Bununla değiştir"). */
  hasSelection: boolean;
  boostsAvailable: boolean;
  boostEntry: BoostEntry | undefined;
  boostAllowed: boolean;
  boostBusy: boolean;
  onToggleBoost: () => void;
  compareSelected: boolean;
  onToggleCompare: () => void;
  onPick: () => void;
  flashed?: boolean;
  /** Seçilen yanıtın satırı değil, yalnız normal satırlar için; seçilen kart `SelectedResponseCard`'dır. */
  extra?: ReactNode;
}

/**
 * Bir yanıt satırı (E düzeni; docs/history/497-*): solda Üste çıkar sütunu (istek sahibinde yalnız sayı), küçük görsel, başlık, yazar · araç · zaman,
 * tek satır prompt metni ve eylemler (Karşılaştırmaya ekle, istek sahibine Bunu seç). Telefonda sütun yerine satır altı düğme çifti çizilir.
 * Kutu yok: ince üst çizgiyle ayrılan düz satır (Threads düzeni).
 */
export function ResponseRow({ prompt, isOwner, hasSelection, boostsAvailable, boostEntry, boostAllowed, boostBusy, onToggleBoost, compareSelected, onToggleCompare, onPick, flashed, extra }: ResponseRowProps) {
  const { t, language } = useTranslation();
  const tool = prompt.tool ? (findTool(prompt.tool)?.name ?? prompt.tool) : null;
  const firstLine = prompt.promptText.trim().split("\n")[0] ?? "";
  const stats = [
    prompt.likeCount > 0 ? t("rr.row.likes", { count: formatCount(prompt.likeCount) }) : null,
    prompt.copyCount > 0 ? t("rr.row.copies", { count: formatCount(prompt.copyCount) }) : null,
  ].filter(Boolean);

  return (
    <article
      data-response-row={prompt.id}
      className={cn("flex gap-3 border-t border-border-soft py-4 transition-colors duration-700 first:border-t-0 sm:gap-4", flashed && "-mx-2 rounded-md bg-primary-soft px-2")}
    >
      {boostsAvailable && (
        <div className="hidden sm:block">
          {isOwner ? <BoostCount entry={boostEntry} /> : <BoostButton variant="column" entry={boostEntry} allowed={boostAllowed} busy={boostBusy} onToggle={onToggleBoost} />}
        </div>
      )}
      <Link href={promptHref(prompt)} className="shrink-0 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus" aria-label={prompt.title} tabIndex={-1}>
        <ResponseThumb prompt={prompt} className="h-26 w-26 sm:h-28 sm:w-37" />
      </Link>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <h3 className="text-h3 font-bold leading-snug text-text">
          <Link href={promptHref(prompt)} className="break-words hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus">
            {prompt.title}
          </Link>
        </h3>
        <p className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-label text-text-muted">
          <Link href={profileHref(prompt.author)} className="inline-flex min-w-0 items-center gap-1.5 hover:text-text">
            <Avatar src={prompt.author.avatarUrl} alt="" size={20} />
            <span className="truncate">{prompt.author.username}</span>
          </Link>
          {tool && <Badge variant="neutral">{tool}</Badge>}
          <span>{formatRelativeTime(prompt.createdAt, language)}</span>
        </p>
        {firstLine && <p className="prompt-text hidden truncate rounded-sm bg-surface-soft px-2.5 py-1.5 text-caption text-text sm:block">{firstLine}</p>}
        {stats.length > 0 && <p className="text-caption text-text-muted">{stats.join(" · ")}</p>}
        <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
          {boostsAvailable && !isOwner && (
            <span className="sm:hidden">
              <BoostButton variant="inline" entry={boostEntry} allowed={boostAllowed} busy={boostBusy} onToggle={onToggleBoost} />
            </span>
          )}
          {boostsAvailable && isOwner && (
            <span className="text-label font-semibold tabular-nums text-text-muted sm:hidden">
              <ArrowUp size={16} aria-hidden className="mr-1 inline" />
              {formatCount(boostEntry?.count ?? 0)}
            </span>
          )}
          <CompareToggle selected={compareSelected} onToggle={onToggleCompare} />
          {isOwner && <PickButton onPick={onPick} change={hasSelection} />}
          {extra}
        </div>
      </div>
    </article>
  );
}
