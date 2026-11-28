/**
 * Prompt Compare — "En önemli değişiklikler" (docs/history/491-*). Tamamı deterministiktir: yapısal analiz satırlarından, değişken
 * farkından, araç farkından ve (bir bölümle açıklanamayan) ham metin bloklarından türetilir; AI kullanılmaz.
 */
import type { DnaSectionType } from "../prompt-dna/types.ts";
import { countWords, type PromptDiff } from "./diff.ts";
import type { StructureRow } from "./structure.ts";

export type FindingKind = "added" | "removed" | "changed";
export type FindingSubject = "section" | "variable" | "tool" | "text";

export interface Finding {
  id: string;
  kind: FindingKind;
  subject: FindingSubject;
  /** subject = section ise bölüm türü (çeviri anahtarı için). */
  section?: DnaSectionType;
  before: string;
  after: string;
  /** Sıralama ağırlığı: büyük = daha önemli. */
  weight: number;
}

export const MAX_FINDINGS = 8;
const MAX_VALUE_CHARS = 90;

function clip(value: string): string {
  const flat = value.replace(/\s+/g, " ").trim();
  return flat.length > MAX_VALUE_CHARS ? `${flat.slice(0, MAX_VALUE_CHARS - 1)}…` : flat;
}

function normalize(value: string): string {
  return value.toLowerCase().replace(/[\s,.;:]+/g, " ").trim();
}

export interface FindingInput {
  diff: PromptDiff;
  structure: readonly StructureRow[];
  variablesA: readonly string[];
  variablesB: readonly string[];
  toolA?: string | null;
  toolB?: string | null;
}

export function deriveFindings(input: FindingInput): Finding[] {
  const out: Finding[] = [];
  const sectionValues: string[] = [];

  for (const row of input.structure) {
    for (const value of [...(row.a ?? []), ...(row.b ?? [])]) sectionValues.push(normalize(value));
    if (row.status === "same" || row.status === "neither") continue;
    out.push({
      id: `section:${row.type}`,
      kind: row.status === "onlyB" ? "added" : row.status === "onlyA" ? "removed" : "changed",
      subject: "section",
      section: row.type,
      before: clip((row.a ?? []).join(", ")),
      after: clip((row.b ?? []).join(", ")),
      weight: row.status === "changed" ? 70 : 80,
    });
  }

  const setA = new Set(input.variablesA);
  const setB = new Set(input.variablesB);
  for (const name of input.variablesB) {
    if (!setA.has(name)) out.push({ id: `variable:+${name}`, kind: "added", subject: "variable", before: "", after: `{${name}}`, weight: 60 });
  }
  for (const name of input.variablesA) {
    if (!setB.has(name)) out.push({ id: `variable:-${name}`, kind: "removed", subject: "variable", before: `{${name}}`, after: "", weight: 60 });
  }

  const toolA = input.toolA ?? "";
  const toolB = input.toolB ?? "";
  if (toolA !== toolB) {
    out.push({ id: "tool", kind: toolA && toolB ? "changed" : toolB ? "added" : "removed", subject: "tool", before: toolA, after: toolB, weight: 65 });
  }

  // Hiçbir bölümün değerinde geçmeyen metin blokları: ham metin bulgusu.
  input.diff.segments.forEach((segment, index) => {
    if (segment.type === "same") return;
    const probes = [segment.a, segment.b].map(normalize).filter((value) => value !== "");
    const explained = probes.every((probe) => sectionValues.some((value) => value.includes(probe) || probe.includes(value)));
    if (explained) return;
    out.push({
      id: `text:${index}`,
      kind: segment.type,
      subject: "text",
      before: clip(segment.a),
      after: clip(segment.b),
      weight: Math.min(50, 10 + countWords(segment.a) + countWords(segment.b)),
    });
  });

  return out.sort((x, y) => y.weight - x.weight || x.id.localeCompare(y.id)).slice(0, MAX_FINDINGS);
}
