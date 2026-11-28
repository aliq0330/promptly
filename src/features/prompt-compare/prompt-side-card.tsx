"use client";

import Link from "next/link";
import { ArrowLeftRight } from "@/components/icons/arrow-left-right";
import { Plus } from "@/components/icons/plus";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { InlineAlert } from "@/components/ui/inline-alert";
import { Select, fieldLabelClassName } from "@/components/ui/field";
import { Skeleton } from "@/components/ui/skeleton";
import { useTranslation } from "@/lib/i18n/language-provider";
import { findTool } from "@/lib/ai-tool-catalog";
import { formatRelativeTime, promptHref } from "@/lib/utils";
import type { VersionOption } from "@/lib/prompt-compare/versions";
import type { SlotRef } from "@/lib/prompt-compare/url-state";
import { variableNames } from "@/lib/prompt-compare/metrics";
import { countWords } from "@/lib/prompt-compare/diff";
import { PromptTextWithVariables } from "./prompt-text";
import type { SideState } from "./use-compare-sides";

export type SlotName = "a" | "b";

function versionOptionLabel(option: VersionOption, t: ReturnType<typeof useTranslation>["t"]): string {
  if (option.number === null) return t("cmp.current");
  return option.isCurrent ? t("cmp.versionCurrent", { n: String(option.number) }) : t("cmp.versionLabel", { n: String(option.number) });
}

/**
 * Prompt A / B kartı: başlık, yazar, tarih, araç, seçili sürüm, prompt metni (`{değişken}` çipli, kontrollü kaydırma) ve Değiştir/Kaldır.
 * Boş yuva "Prompt seç" çağrısı, yükleniyor iskelet, hata (izin/yüklenemedi/sürüm yok) yeniden dene ile çizilir.
 */
export function PromptSideCard({
  slot,
  state,
  onPick,
  onRemove,
  onRetry,
  onVersionChange,
  showVersionPicker = true,
  emptyHint,
}: {
  slot: SlotName;
  state: SideState;
  onPick: () => void;
  onRemove?: () => void;
  onRetry?: (promptId: string) => void;
  onVersionChange?: (version: SlotRef["version"]) => void;
  showVersionPicker?: boolean;
  emptyHint?: string;
}) {
  const { t, language } = useTranslation();
  const slotLabel = t(slot === "a" ? "cmp.slot.a" : "cmp.slot.b");
  const badge = (
    <span aria-hidden="true" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xs bg-primary-soft text-label font-semibold text-primary-text">
      {slot.toUpperCase()}
    </span>
  );

  if (state.status === "empty") {
    return (
      <Card padding="md" className="flex min-h-48 flex-col items-center justify-center gap-3 border-dashed text-center" data-compare-slot={slot} data-slot-state="empty">
        <div className="flex items-center gap-2">
          {badge}
          <p className="text-label font-semibold text-text">{slotLabel}</p>
        </div>
        <p className="max-w-xs text-small text-text-muted">{emptyHint ?? t("cmp.slot.waiting")}</p>
        <Button type="button" onClick={onPick} data-compare-pick={slot}>
          <Plus size={16} aria-hidden="true" />
          {t("cmp.pick")}
        </Button>
      </Card>
    );
  }

  if (state.status === "loading") {
    return (
      <Card padding="md" className="space-y-3" data-compare-slot={slot} data-slot-state="loading" aria-busy="true">
        <div className="flex items-center gap-2">
          {badge}
          <Skeleton className="h-5 w-40" />
        </div>
        <Skeleton className="h-4 w-56" />
        <Skeleton className="h-36 w-full" />
        <span className="sr-only">{t("cmp.loading")}</span>
      </Card>
    );
  }

  if (state.status === "error") {
    const message =
      state.kind === "denied" ? t("cmp.noPermission") : state.kind === "scoped" ? t("cmp.scoped") : state.kind === "deleted" ? t("cmp.deleted") : state.kind === "version" ? t("cmp.versionMissing") : t("cmp.loadFailed");
    return (
      <Card padding="md" className="space-y-3" data-compare-slot={slot} data-slot-state="error" data-error-kind={state.kind}>
        <div className="flex items-center gap-2">
          {badge}
          <p className="text-label font-semibold text-text">{slotLabel}</p>
        </div>
        <InlineAlert>{message}</InlineAlert>
        <div className="flex flex-wrap gap-2">
          {state.kind === "failed" && onRetry && (
            <Button type="button" variant="outline" onClick={() => onRetry(state.ref.promptId)}>
              {t("cmp.retry")}
            </Button>
          )}
          <Button type="button" variant="outline" onClick={onPick}>
            {t("cmp.change")}
          </Button>
          {onRemove && (
            <Button type="button" variant="ghost" onClick={onRemove}>
              {t("cmp.remove")}
            </Button>
          )}
        </div>
      </Card>
    );
  }

  const { prompt, content, version, versionOptions } = state;
  const tool = content.tool ? (findTool(content.tool)?.name ?? content.tool) : null;
  const dateIso = version?.createdAt ?? prompt.createdAt;
  const words = countWords(content.text);
  const variables = variableNames(content.text).length;
  const selectId = `compare-version-${slot}`;
  const selectedValue = state.ref.version === null ? "current" : String(state.ref.version);

  return (
    <Card padding="md" className="flex min-w-0 flex-col gap-3" data-compare-slot={slot} data-slot-state="ready" data-prompt-id={prompt.id}>
      <div className="flex min-w-0 items-start gap-2">
        {badge}
        <div className="min-w-0 flex-1">
          <h3 className="line-clamp-2 break-words text-h3 font-bold text-text">
            <Link href={promptHref(prompt)} className="hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus">
              {content.title || prompt.title}
            </Link>
          </h3>
          <p className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-caption text-text-muted">
            <span className="inline-flex items-center gap-1.5">
              <Avatar src={prompt.author.avatarUrl} alt="" size={20} />
              <span className="truncate">{t("cmp.byAuthor", { name: prompt.author.username })}</span>
            </span>
            <span>{formatRelativeTime(dateIso, language)}</span>
          </p>
        </div>
        <Badge variant="neutral" data-slot-version={slot}>
          {state.ref.version === null ? t("cmp.current") : t("cmp.versionLabel", { n: String(state.ref.version) })}
        </Badge>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {tool && <Badge variant="outline">{tool}</Badge>}
        <Badge variant="outline">{prompt.visibility === "private" ? t("cmp.visibility.private") : t("cmp.visibility.public")}</Badge>
        {prompt.status === "draft" && <Badge variant="warning">{t("cmp.status.draft")}</Badge>}
      </div>

      {showVersionPicker && versionOptions.length > 1 && onVersionChange && (
        <div>
          <label htmlFor={selectId} className={fieldLabelClassName}>
            {t("cmp.version.select")}
          </label>
          <Select
            id={selectId}
            dense
            value={selectedValue}
            onChange={(event) => onVersionChange(event.target.value === "current" ? null : Number(event.target.value))}
          >
            {versionOptions.map((option) => (
              <option key={option.version ?? "current"} value={option.version === null ? "current" : String(option.version)}>
                {versionOptionLabel(option, t)}
              </option>
            ))}
          </Select>
        </div>
      )}

      <div className="max-h-48 min-h-20 overflow-auto rounded-md bg-surface-soft p-3" tabIndex={0} role="region" aria-label={`${slotLabel} · ${t("cmp.promptText")}`}>
        {content.text.trim() === "" ? <p className="text-small text-text-muted">{t("cmp.emptyText")}</p> : <PromptTextWithVariables text={content.text} />}
      </div>

      <div className="flex flex-wrap items-center gap-1.5 text-caption text-text-muted">
        <Badge variant="neutral">{t("cmp.words", { count: String(words) })}</Badge>
        <Badge variant="neutral">{t("cmp.variablesCount", { count: String(variables) })}</Badge>
        <div className="ml-auto flex gap-2">
          <Button type="button" size="sm" variant="outline" onClick={onPick} data-compare-change={slot}>
            <ArrowLeftRight size={16} aria-hidden="true" />
            {t("cmp.change")}
          </Button>
          {onRemove && (
            <Button type="button" size="sm" variant="ghost" onClick={onRemove} data-compare-remove={slot}>
              {t("cmp.remove")}
            </Button>
          )}
        </div>
      </div>
    </Card>
  );
}
