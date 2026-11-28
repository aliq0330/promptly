/** Prompt Compare — deterministik metrikler (docs/history/491-*): kelime, karakter, satır, değişken, bölüm; tümü metinden hesaplanır. */
import { extractVariableTokenNames, isDefinableTokenName } from "../prompt-variables.ts";
import { countWords, type PromptDiff } from "./diff.ts";

export interface PromptMetrics {
  words: number;
  characters: number;
  lines: number;
  variables: number;
  /** Tespit edilen / kayıtlı DNA bölümü sayısı (`structure.ts`). */
  sections: number;
}

/** Metindeki gerçek `{değişken}` adları (JSON/kod parantezi ve `{1}` değişken sayılmaz). */
export function variableNames(text: string): string[] {
  return extractVariableTokenNames(text).filter(isDefinableTokenName);
}

export function computeMetrics(text: string, sections: number): PromptMetrics {
  return {
    words: countWords(text),
    characters: Array.from(text).length,
    lines: text === "" ? 0 : text.split(/\r\n|\r|\n/).length,
    variables: variableNames(text).length,
    sections,
  };
}

export type MetricKey = keyof PromptMetrics;

export interface MetricRow {
  key: MetricKey;
  a: number;
  b: number;
  delta: number;
}

const ORDER: MetricKey[] = ["words", "characters", "lines", "variables", "sections"];

export function metricRows(a: PromptMetrics, b: PromptMetrics): MetricRow[] {
  return ORDER.map((key) => ({ key, a: a[key], b: b[key], delta: b[key] - a[key] }));
}

export interface ContentOverlap {
  commonWords: number;
  differentWords: number;
  /** Ortak kelimenin uzun metne oranı, 0–100 tam sayı (iki metin de boşsa 100). */
  commonPercent: number;
}

export function contentOverlap(diff: PromptDiff, a: PromptMetrics, b: PromptMetrics): ContentOverlap {
  const longest = Math.max(a.words, b.words);
  return {
    commonWords: diff.summary.commonWords,
    differentWords: diff.summary.differentWords,
    commonPercent: longest === 0 ? 100 : Math.round((diff.summary.commonWords / longest) * 100),
  };
}
