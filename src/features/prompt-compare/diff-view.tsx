"use client";

import { useMemo } from "react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { ChoiceGroup } from "@/components/ui/choice-group";
import { InlineAlert } from "@/components/ui/inline-alert";
import { Skeleton } from "@/components/ui/skeleton";
import { useTranslation } from "@/lib/i18n/language-provider";
import type { TranslationKey } from "@/lib/i18n/translations";
import { buildInline, buildRows, type DiffFragment, type DiffRow, type PromptDiff } from "@/lib/prompt-compare/diff";
import { DIFF_MODES, type DiffMode } from "@/lib/prompt-compare/url-state";
import { cn } from "@/lib/utils";

/**
 * Fark parçası: renk TEK başına anlam taşımaz — silinen üstü çizili + "−", eklenen "+", değişen kesikli alt çizgi + "~" (ekran okuyucu için görünmez önek).
 * Ortak metin düz kalır.
 */
function Fragment({ fragment }: { fragment: DiffFragment }) {
  const { t } = useTranslation();
  if (fragment.type === "same") return <span>{fragment.text}</span>;
  const base = "rounded-xs px-0.5";
  if (fragment.type === "added") {
    return (
      <ins className={cn(base, "bg-success-soft font-semibold text-success no-underline")} data-diff="added">
        <span className="sr-only">{t("cmp.diff.addedMark")}</span>
        <span aria-hidden="true">+ </span>
        {fragment.text}
      </ins>
    );
  }
  if (fragment.type === "removed") {
    return (
      <del className={cn(base, "bg-danger-soft text-danger line-through decoration-danger/70")} data-diff="removed">
        <span className="sr-only">{t("cmp.diff.removedMark")}</span>
        <span aria-hidden="true">− </span>
        {fragment.text}
      </del>
    );
  }
  return (
    <mark className={cn(base, "border-b-2 border-dashed border-warning bg-warning-soft font-semibold text-warning")} data-diff="changed">
      <span className="sr-only">{t("cmp.diff.changedMark")}</span>
      <span aria-hidden="true">~ </span>
      {fragment.text}
    </mark>
  );
}

function Fragments({ list }: { list: DiffFragment[] }) {
  return (
    <>
      {list.map((fragment, index) => (
        <Fragment key={index} fragment={fragment} />
      ))}
    </>
  );
}

const TEXT_BOX = "prompt-text max-h-96 overflow-auto whitespace-pre-wrap break-words rounded-md bg-surface-soft p-3 text-small leading-relaxed";

function SideBySide({ rows, labelA, labelB }: { rows: DiffRow[]; labelA: string; labelB: string }) {
  const { t } = useTranslation();
  return (
    <div className="grid gap-3 md:grid-cols-2" data-diff-view="side">
      <div className="min-w-0">
        <p className="mb-1.5 text-caption font-semibold text-text-muted">{labelA}</p>
        <div className={TEXT_BOX} tabIndex={0} role="region" aria-label={t("cmp.diff.textOf", { slot: labelA })} data-diff-side="a">
          {rows.map((row, index) => (
            <span key={index} className="block min-h-[1.5em]">
              <Fragments list={row.a} />
            </span>
          ))}
        </div>
      </div>
      <div className="min-w-0">
        <p className="mb-1.5 text-caption font-semibold text-text-muted">{labelB}</p>
        <div className={TEXT_BOX} tabIndex={0} role="region" aria-label={t("cmp.diff.textOf", { slot: labelB })} data-diff-side="b">
          {rows.map((row, index) => (
            <span key={index} className="block min-h-[1.5em]">
              <Fragments list={row.b} />
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Birleşik görünüm: git benzeri − / + satırları; farksız satır bir kez, bağlam olarak. */
function Unified({ rows }: { rows: DiffRow[] }) {
  const { t } = useTranslation();
  return (
    <div className={cn(TEXT_BOX, "space-y-0.5 p-0")} tabIndex={0} role="region" aria-label={t("cmp.diff.mode.unified")} data-diff-view="unified">
      {rows.map((row, index) => {
        if (!row.changed) {
          return (
            <div key={index} className="px-3 py-0.5">
              <span aria-hidden="true" className="mr-2 text-text-muted">
                &nbsp;
              </span>
              <Fragments list={row.a} />
            </div>
          );
        }
        return (
          <div key={index}>
            {row.a.length > 0 && (
              <div className="bg-danger-soft px-3 py-0.5" data-unified-line="removed">
                <span aria-hidden="true" className="mr-2 font-semibold text-danger">
                  −
                </span>
                <Fragments list={row.a} />
              </div>
            )}
            {row.b.length > 0 && (
              <div className="bg-success-soft px-3 py-0.5" data-unified-line="added">
                <span aria-hidden="true" className="mr-2 font-semibold text-success">
                  +
                </span>
                <Fragments list={row.b} />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function Inline({ fragments }: { fragments: DiffFragment[] }) {
  const { t } = useTranslation();
  return (
    <div className={TEXT_BOX} tabIndex={0} role="region" aria-label={t("cmp.diff.mode.inline")} data-diff-view="inline">
      <Fragments list={fragments} />
    </div>
  );
}

const MODE_KEYS: Record<DiffMode, TranslationKey> = { side: "cmp.diff.mode.side", unified: "cmp.diff.mode.unified", inline: "cmp.diff.mode.inline" };

/** Metin farkı kartı: özet çipleri, görünüm seçici (yan yana / birleşik / satır içi), açıklama ve uzun metin uyarısı. */
export function DiffView({
  diff,
  pending,
  mode,
  onModeChange,
  labelA,
  labelB,
}: {
  diff: PromptDiff | null;
  pending: boolean;
  mode: DiffMode;
  onModeChange: (mode: DiffMode) => void;
  labelA: string;
  labelB: string;
}) {
  const { t } = useTranslation();
  const rows = useMemo(() => (diff ? buildRows(diff) : []), [diff]);
  const inline = useMemo(() => (diff && mode === "inline" ? buildInline(diff) : []), [diff, mode]);

  return (
    <Card padding="md" className="space-y-4" aria-busy={pending} data-compare-section="diff">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-h3 font-bold text-text">{t("cmp.diff.title")}</h2>
        {diff && !diff.identical && (
          <>
            <Badge variant="neutral" data-diff-count="blocks">
              {t("cmp.diff.blocks", { count: String(diff.summary.blocks) })}
            </Badge>
            <Badge variant="success">{t("cmp.diff.added", { count: String(diff.summary.added) })}</Badge>
            <Badge variant="warning">{t("cmp.diff.changed", { count: String(diff.summary.changed) })}</Badge>
            <Badge variant="danger">{t("cmp.diff.removed", { count: String(diff.summary.removed) })}</Badge>
          </>
        )}
        <Badge variant="outline" title={t("cmp.badge.computedHint")}>
          {t("cmp.badge.computed")}
        </Badge>
        <div className="ml-auto">
          <ChoiceGroup
            variant="segmented"
            ariaLabel={t("cmp.diff.modeAria")}
            value={mode}
            onChange={onModeChange}
            options={DIFF_MODES.map((key) => ({ key, label: t(MODE_KEYS[key]), attrs: { "data-diff-mode": key } }))}
          />
        </div>
      </div>

      {!diff || pending ? (
        <div className="space-y-2" role="status">
          <Skeleton className="h-32 w-full" />
          <span className="sr-only">{t("cmp.diff.calculating")}</span>
        </div>
      ) : diff.segments.length === 0 ? (
        <InlineAlert tone="info">{t("cmp.diff.bothEmpty")}</InlineAlert>
      ) : (
        <>
          {diff.identical && <InlineAlert tone="success">{t("cmp.diff.identical")}</InlineAlert>}
          {diff.coarse && <InlineAlert tone="warning">{t("cmp.diff.coarse")}</InlineAlert>}
          {mode === "side" && <SideBySide rows={rows} labelA={labelA} labelB={labelB} />}
          {mode === "unified" && <Unified rows={rows} />}
          {mode === "inline" && <Inline fragments={inline} />}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-caption text-text-muted">
            <span className="inline-flex items-center gap-1">
              <ins className="rounded-xs bg-success-soft px-1 font-semibold text-success no-underline">+ {t("cmp.diff.legend.added")}</ins>
            </span>
            <span className="inline-flex items-center gap-1">
              <del className="rounded-xs bg-danger-soft px-1 text-danger">− {t("cmp.diff.legend.removed")}</del>
            </span>
            <span className="inline-flex items-center gap-1">
              <mark className="rounded-xs border-b-2 border-dashed border-warning bg-warning-soft px-1 font-semibold text-warning">~ {t("cmp.diff.legend.changed")}</mark>
            </span>
            <span>{t("cmp.diff.legend.same")}</span>
            <span className="sm:ml-auto">{t("cmp.diff.legendNote")}</span>
          </div>
        </>
      )}
    </Card>
  );
}
