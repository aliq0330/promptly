"use client";

import { Check } from "@/components/icons/check";
import { X } from "@/components/icons/x";
import { Badge } from "@/components/ui/badge";
import { dnaLabelKey } from "@/features/prompts/dna-section-meta";
import { findTool } from "@/lib/ai-tool-catalog";
import { useTranslation } from "@/lib/i18n/language-provider";
import type { TranslationKey } from "@/lib/i18n/translations";
import { overallCoverage, type DnaAxisId, type DnaAxisRow } from "@/lib/prompt-compare/dna";
import type { Finding, FindingKind } from "@/lib/prompt-compare/findings";
import type { ContentOverlap, MetricKey, MetricRow } from "@/lib/prompt-compare/metrics";
import type { PromptSections, StructureRow, StructureStatus } from "@/lib/prompt-compare/structure";
import { cn } from "@/lib/utils";
import { DnaRadar } from "./dna-radar";

const KIND_VARIANT: Record<FindingKind, "success" | "danger" | "warning"> = { added: "success", removed: "danger", changed: "warning" };
const KIND_LABEL: Record<FindingKind, TranslationKey> = { added: "cmp.kind.added", removed: "cmp.kind.removed", changed: "cmp.kind.changed" };

function toolName(id: string): string {
  return id ? (findTool(id)?.name ?? id) : "";
}

function FindingRow({ finding }: { finding: Finding }) {
  const { t } = useTranslation();
  let title: string;
  let detail: string;
  if (finding.subject === "section" && finding.section) {
    title = t(`cmp.finding.section.${finding.kind}` as TranslationKey, { section: t(dnaLabelKey(finding.section)) });
    detail = finding.kind === "changed" ? `${finding.before} → ${finding.after}` : finding.after || finding.before;
  } else if (finding.subject === "variable") {
    title = t(`cmp.finding.variable.${finding.kind}` as TranslationKey);
    detail = finding.after || finding.before;
  } else if (finding.subject === "tool") {
    title = t(`cmp.finding.tool.${finding.kind}` as TranslationKey);
    detail = finding.kind === "changed" ? `${toolName(finding.before)} → ${toolName(finding.after)}` : toolName(finding.after || finding.before);
  } else {
    title = t(`cmp.finding.text.${finding.kind}` as TranslationKey);
    detail = finding.kind === "changed" ? `${finding.before} → ${finding.after}` : finding.after || finding.before;
  }
  return (
    <li className="flex min-w-0 items-start gap-3 rounded-md border border-border-soft p-3" data-finding={finding.id}>
      <Badge variant={KIND_VARIANT[finding.kind]} className="mt-0.5 shrink-0">
        {t(KIND_LABEL[finding.kind])}
      </Badge>
      <div className="min-w-0 flex-1">
        <p className="text-label font-semibold text-text">{title}</p>
        {detail && <p className="mt-0.5 break-words font-mono text-caption text-text-muted">{detail}</p>}
      </div>
    </li>
  );
}

export function FindingsPanel({ findings, identical }: { findings: Finding[]; identical: boolean }) {
  const { t } = useTranslation();
  return (
    <div className="space-y-3" data-analysis-panel="findings">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-h3 font-bold text-text">{t("cmp.findings.title")}</h3>
        <Badge variant="outline">{t("cmp.badge.computed")}</Badge>
        {findings.length > 0 && <span className="text-small text-text-muted">{t("cmp.findings.found", { count: String(findings.length) })}</span>}
      </div>
      {findings.length === 0 ? (
        <p className="rounded-md bg-surface-soft p-3 text-small text-text-secondary">{identical ? t("cmp.findings.none") : t("cmp.findings.none")}</p>
      ) : (
        <ul className="space-y-2">
          {findings.map((finding) => (
            <FindingRow key={finding.id} finding={finding} />
          ))}
        </ul>
      )}
    </div>
  );
}

const STATUS_KEY: Record<StructureStatus, TranslationKey> = {
  same: "cmp.structure.status.same",
  changed: "cmp.structure.status.changed",
  onlyA: "cmp.structure.status.onlyA",
  onlyB: "cmp.structure.status.onlyB",
  neither: "cmp.structure.status.neither",
};
const STATUS_VARIANT: Record<StructureStatus, "neutral" | "warning" | "success" | "danger"> = { same: "neutral", changed: "warning", onlyA: "danger", onlyB: "success", neither: "neutral" };

function Presence({ present, values, showValues }: { present: boolean; values: string[] | null; showValues: boolean }) {
  const { t } = useTranslation();
  return (
    <div className="flex min-w-0 flex-col items-center gap-0.5 text-center">
      {present ? (
        <span className="inline-flex items-center gap-1 text-small font-semibold text-success">
          <Check size={16} aria-hidden="true" />
          <span>{t("cmp.structure.present")}</span>
        </span>
      ) : (
        <span className="inline-flex items-center gap-1 text-small text-text-muted">
          <X size={16} aria-hidden="true" />
          <span>{t("cmp.structure.absent")}</span>
        </span>
      )}
      {showValues && values && <span className="line-clamp-2 max-w-full break-words text-caption text-text-muted">{values.join(", ")}</span>}
    </div>
  );
}

export function StructurePanel({
  rows,
  sectionsA,
  sectionsB,
  variablesA,
  variablesB,
  showValues = false,
}: {
  rows: StructureRow[];
  sectionsA: PromptSections;
  sectionsB: PromptSections;
  variablesA: string[];
  variablesB: string[];
  showValues?: boolean;
}) {
  const { t } = useTranslation();
  const sourceLabel = (sections: PromptSections) => t(sections.source === "saved" ? "cmp.structure.source.saved" : "cmp.structure.source.detected");
  return (
    <div className="space-y-3" data-analysis-panel="structure">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-h3 font-bold text-text">{t("cmp.structure.title")}</h3>
        <Badge variant="outline">{t("cmp.badge.computed")}</Badge>
      </div>
      <p className="text-small text-text-muted">{t("cmp.structure.hint")}</p>
      <p className="flex flex-wrap gap-x-4 gap-y-1 text-caption text-text-muted">
        <span>{t("cmp.structure.sourceFor", { slot: t("cmp.slot.a"), source: sourceLabel(sectionsA) })}</span>
        <span>{t("cmp.structure.sourceFor", { slot: t("cmp.slot.b"), source: sourceLabel(sectionsB) })}</span>
      </p>
      <div role="table" aria-label={t("cmp.structure.title")} className="overflow-hidden rounded-md border border-border-soft">
        <div role="row" className="grid grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)] gap-2 bg-surface-soft px-3 py-2 text-caption font-semibold text-text-muted sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.2fr)]">
          <span role="columnheader">{t("cmp.structure.section")}</span>
          <span role="columnheader" className="text-center">
            {t("cmp.slot.a")}
          </span>
          <span role="columnheader" className="text-center">
            {t("cmp.slot.b")}
          </span>
          <span role="columnheader" className="hidden sm:block" />
        </div>
        {rows.map((row) => (
          <div key={row.type} role="row" data-structure-row={row.type} data-structure-status={row.status} className="grid grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)] items-start gap-2 border-t border-border-soft px-3 py-2.5 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.2fr)] sm:items-center">
            <div role="cell" className="min-w-0">
              <p className="break-words text-small font-semibold text-text">{t(dnaLabelKey(row.type))}</p>
              <Badge variant={STATUS_VARIANT[row.status]} className="mt-1 sm:hidden">
                {t(STATUS_KEY[row.status])}
              </Badge>
            </div>
            <div role="cell">
              <Presence present={row.a !== null} values={row.a} showValues={showValues} />
            </div>
            <div role="cell">
              <Presence present={row.b !== null} values={row.b} showValues={showValues} />
            </div>
            <div role="cell" className="hidden sm:block">
              <Badge variant={STATUS_VARIANT[row.status]}>{t(STATUS_KEY[row.status])}</Badge>
            </div>
          </div>
        ))}
        <div role="row" className="grid grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)] items-start gap-2 border-t border-border-soft px-3 py-2.5 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.2fr)]" data-structure-row="variables">
          <p role="cell" className="text-small font-semibold text-text">
            {t("cmp.structure.variables")}
          </p>
          <p role="cell" className="break-words text-center text-small text-text">
            <b>{variablesA.length}</b>
            {variablesA.length > 0 && <span className="mt-0.5 block break-words font-mono text-caption text-text-muted">{variablesA.map((name) => `{${name}}`).join(" ")}</span>}
          </p>
          <p role="cell" className="break-words text-center text-small text-text">
            <b>{variablesB.length}</b>
            {variablesB.length > 0 && <span className="mt-0.5 block break-words font-mono text-caption text-text-muted">{variablesB.map((name) => `{${name}}`).join(" ")}</span>}
          </p>
          <div role="cell" className="hidden sm:block" />
        </div>
      </div>
    </div>
  );
}

const AXIS_KEY: Record<DnaAxisId, TranslationKey> = {
  subject: "cmp.dna.axis.subject",
  scene: "cmp.dna.axis.scene",
  style: "cmp.dna.axis.style",
  technical: "cmp.dna.axis.technical",
  control: "cmp.dna.axis.control",
};

function Bar({ percent, tone }: { percent: number; tone: "a" | "b" }) {
  return (
    <div className="h-2 overflow-hidden rounded-full bg-surface-soft" aria-hidden="true">
      <div className={cn("h-full rounded-full", tone === "a" ? "bg-text-secondary" : "bg-primary")} style={{ width: `${percent}%` }} />
    </div>
  );
}

export function DnaPanel({ axes }: { axes: DnaAxisRow[] }) {
  const { t } = useTranslation();
  const label = (id: DnaAxisId) => t(AXIS_KEY[id]);
  const totalA = overallCoverage(axes, "a");
  const totalB = overallCoverage(axes, "b");
  return (
    <div className="space-y-3" data-analysis-panel="dna">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-h3 font-bold text-text">{t("cmp.dna.title")}</h3>
        <Badge variant="outline">{t("cmp.badge.computed")}</Badge>
      </div>
      <p className="text-small text-text-muted">{t("cmp.dna.note")}</p>
      {axes.length === 0 ? (
        <p className="rounded-md bg-surface-soft p-3 text-small text-text-secondary">{t("cmp.dna.empty")}</p>
      ) : (
        <div className="grid items-center gap-5 md:grid-cols-[minmax(0,18rem)_minmax(0,1fr)]">
          <div>
            <DnaRadar rows={axes} labelOf={label} />
            <p className="mt-1 flex justify-center gap-4 text-caption text-text-muted">
              <span>{t("cmp.dna.legendA")}</span>
              <span className="font-semibold text-primary-text">{t("cmp.dna.legendB")}</span>
            </p>
          </div>
          <ul className="space-y-3">
            {axes.map((row) => (
              <li key={row.id} data-dna-axis={row.id}>
                <div className="mb-1 flex items-baseline justify-between gap-2 text-small">
                  <span className="font-semibold text-text">{label(row.id)}</span>
                  <span className="text-text-secondary">
                    <b>{row.a.percent ?? "–"}</b> → <b>{row.b.percent ?? "–"}</b>
                  </span>
                </div>
                <div className="space-y-1">
                  <Bar percent={row.a.percent ?? 0} tone="a" />
                  <Bar percent={row.b.percent ?? 0} tone="b" />
                </div>
                <p className="mt-0.5 text-caption text-text-muted">
                  A {t("cmp.dna.filled", { filled: String(row.a.filled), total: String(row.a.total) })} · B {t("cmp.dna.filled", { filled: String(row.b.filled), total: String(row.b.total) })}
                </p>
              </li>
            ))}
            <li className="border-t border-border-soft pt-2 text-small text-text-secondary" data-dna-total="">
              <b className="text-text">{t("cmp.dna.total")}</b> · A {t("cmp.dna.filled", { filled: String(totalA.filled), total: String(totalA.total) })} · B {t("cmp.dna.filled", { filled: String(totalB.filled), total: String(totalB.total) })}
            </li>
          </ul>
        </div>
      )}
    </div>
  );
}

const METRIC_KEY: Record<MetricKey, TranslationKey> = {
  words: "cmp.metrics.words",
  characters: "cmp.metrics.characters",
  lines: "cmp.metrics.lines",
  variables: "cmp.metrics.variables",
  sections: "cmp.metrics.sections",
};

export function MetricsPanel({ rows, overlap }: { rows: MetricRow[]; overlap: ContentOverlap }) {
  const { t } = useTranslation();
  return (
    <div className="space-y-2" data-analysis-panel="metrics">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-h3 font-bold text-text">{t("cmp.metrics.title")}</h3>
        <Badge variant="outline">{t("cmp.badge.computed")}</Badge>
      </div>
      <dl className="divide-y divide-border-soft text-small">
        {rows.map((row) => (
          <div key={row.key} className="flex items-center justify-between gap-3 py-2.5" data-metric={row.key}>
            <dt className="text-text-secondary">{t(METRIC_KEY[row.key])}</dt>
            <dd className="flex items-center gap-2 text-text">
              <span>
                <b data-metric-a="">{row.a}</b> → <b data-metric-b="">{row.b}</b>
              </span>
              {row.delta !== 0 && (
                <Badge variant={row.delta > 0 ? "success" : "danger"}>
                  {row.delta > 0 ? "+" : "−"}
                  {Math.abs(row.delta)}
                </Badge>
              )}
            </dd>
          </div>
        ))}
        <div className="flex items-center justify-between gap-3 py-2.5" data-metric="common">
          <dt className="text-text-secondary">{t("cmp.metrics.common")}</dt>
          <dd className="text-text">{t("cmp.metrics.commonValue", { count: String(overlap.commonWords), percent: String(overlap.commonPercent) })}</dd>
        </div>
        <div className="flex items-center justify-between gap-3 py-2.5" data-metric="different">
          <dt className="text-text-secondary">{t("cmp.metrics.different")}</dt>
          <dd className="text-text">{t("cmp.metrics.differentValue", { count: String(overlap.differentWords) })}</dd>
        </div>
      </dl>
    </div>
  );
}
