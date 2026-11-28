"use client";

import { useDeferredValue, useMemo } from "react";
import { comparePrompts, type PromptDiff } from "@/lib/prompt-compare/diff";
import { computeDnaAxes, type DnaAxisRow } from "@/lib/prompt-compare/dna";
import { deriveFindings, type Finding } from "@/lib/prompt-compare/findings";
import { computeMetrics, contentOverlap, metricRows, variableNames, type ContentOverlap, type MetricRow, type PromptMetrics } from "@/lib/prompt-compare/metrics";
import { compareStructure, sectionCount, sectionsOfPrompt, type PromptSections, type StructureRow } from "@/lib/prompt-compare/structure";
import type { ReadySide } from "./use-compare-sides";

export interface ComparisonData {
  diff: PromptDiff;
  sectionsA: PromptSections;
  sectionsB: PromptSections;
  structure: StructureRow[];
  variablesA: string[];
  variablesB: string[];
  metricsA: PromptMetrics;
  metricsB: PromptMetrics;
  metrics: MetricRow[];
  overlap: ContentOverlap;
  axes: DnaAxisRow[];
  findings: Finding[];
}

/** İki yüklü tarafın TÜM deterministik karşılaştırması (AI yok). Saf bir fonksiyondur; ağır olabileceği için kanca onu ertelenmiş değerle çağırır. */
export function computeComparison(a: ReadySide, b: ReadySide): ComparisonData {
  const diff = comparePrompts(a.content.text, b.content.text);
  const sectionsA = sectionsOfPrompt(a.content.text, a.useSavedDna ? a.details.dna : null);
  const sectionsB = sectionsOfPrompt(b.content.text, b.useSavedDna ? b.details.dna : null);
  const structure = compareStructure(sectionsA, sectionsB, a.prompt.contentType, b.prompt.contentType);
  const variablesA = variableNames(a.content.text);
  const variablesB = variableNames(b.content.text);
  const metricsA = computeMetrics(a.content.text, sectionCount(sectionsA));
  const metricsB = computeMetrics(b.content.text, sectionCount(sectionsB));
  return {
    diff,
    sectionsA,
    sectionsB,
    structure,
    variablesA,
    variablesB,
    metricsA,
    metricsB,
    metrics: metricRows(metricsA, metricsB),
    overlap: contentOverlap(diff, metricsA, metricsB),
    axes: computeDnaAxes(sectionsA, sectionsB, a.prompt.contentType, b.prompt.contentType),
    findings: deriveFindings({ diff, structure, variablesA, variablesB, toolA: a.content.tool, toolB: b.content.tool }),
  };
}

/**
 * Karşılaştırma verisi + "hesaplanıyor" bayrağı. Hesap ertelenmiş değer üzerinden yapılır (`useDeferredValue`): uzun metinlerde arayüz donmaz,
 * sonuç hazır olana kadar eski sonuç görünür ve `pending` true olur.
 */
export function useComparisonData(a: ReadySide | null, b: ReadySide | null): { data: ComparisonData | null; pending: boolean } {
  const input = useMemo(() => (a && b ? { a, b } : null), [a, b]);
  const deferred = useDeferredValue(input);
  const data = useMemo(() => (deferred ? computeComparison(deferred.a, deferred.b) : null), [deferred]);
  return { data, pending: deferred !== input };
}
