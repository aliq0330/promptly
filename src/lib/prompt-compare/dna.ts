/**
 * Prompt Compare — DNA karşılaştırması (docs/history/491-*). Mevcut DNA sisteminde PUAN yoktur (yalnız bölümler ve "N / M bölüm" kapsamı);
 * bu yüzden burada uydurma skor üretilmez: eksen değeri = o eksene ait ve içerik türüne uygun DNA bölümlerinin kaçının promptta DOLU olduğu
 * (`completeness` ile aynı mantık, eksen eksen). Değer bir kalite puanı değil KAPSAMDIR; arayüz de öyle adlandırır.
 */
import { relevantSections } from "../prompt-dna/sections.ts";
import type { DnaSectionType } from "../prompt-dna/types.ts";
import type { PromptSections } from "./structure.ts";

export const DNA_AXES = [
  { id: "subject", types: ["subject", "character", "task", "role", "audience"] },
  { id: "scene", types: ["location", "time", "weather", "atmosphere", "tone", "platform"] },
  { id: "style", types: ["style", "color", "composition"] },
  { id: "technical", types: ["lighting", "camera", "motion", "audio", "technology", "format", "language"] },
  { id: "control", types: ["output", "constraints", "negative"] },
] as const satisfies readonly { id: string; types: readonly DnaSectionType[] }[];

export type DnaAxisId = (typeof DNA_AXES)[number]["id"];

export interface DnaAxisValue {
  filled: number;
  total: number;
  /** 0–100 kapsam; eksen bu içerik türünde hiç uygulanmıyorsa null. */
  percent: number | null;
  /** Dolu bölümler (gösterim için). */
  types: DnaSectionType[];
}

export interface DnaAxisRow {
  id: DnaAxisId;
  a: DnaAxisValue;
  b: DnaAxisValue;
}

function axisValue(sections: PromptSections, contentType: string, axisTypes: readonly DnaSectionType[]): DnaAxisValue {
  const relevant = new Set(relevantSections(contentType));
  const applicable = axisTypes.filter((type) => relevant.has(type));
  const filledTypes = applicable.filter((type) => (sections.byType[type]?.length ?? 0) > 0);
  return {
    filled: filledTypes.length,
    total: applicable.length,
    percent: applicable.length === 0 ? null : Math.round((filledTypes.length / applicable.length) * 100),
    types: filledTypes,
  };
}

/** Eksen satırları; iki prompt için de uygulanmayan eksen listelenmez. */
export function computeDnaAxes(a: PromptSections, b: PromptSections, contentTypeA: string, contentTypeB: string = contentTypeA): DnaAxisRow[] {
  return DNA_AXES.map((axis) => ({ id: axis.id, a: axisValue(a, contentTypeA, axis.types), b: axisValue(b, contentTypeB, axis.types) })).filter(
    (row) => row.a.percent !== null || row.b.percent !== null,
  );
}

/** Radar için: bir tarafın eksen değerleri (uygulanmayan eksen 0 çizilir). */
export function radarValues(rows: readonly DnaAxisRow[], side: "a" | "b"): number[] {
  return rows.map((row) => row[side].percent ?? 0);
}

/** Toplam kapsam: uygulanabilir bölümlerin kaçı dolu. */
export function overallCoverage(rows: readonly DnaAxisRow[], side: "a" | "b"): { filled: number; total: number } {
  return rows.reduce((sum, row) => ({ filled: sum.filled + row[side].filled, total: sum.total + row[side].total }), { filled: 0, total: 0 });
}
