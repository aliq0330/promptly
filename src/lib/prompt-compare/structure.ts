/**
 * Prompt Compare — yapısal analiz (docs/history/491-*). Yeni bir bölüm tespiti YOK: mevcut Prompt DNA motoru (`prompt-dna/analyzer`, yerel ve
 * deterministik) kullanılır; yazarın kabul ettiği kayıtlı DNA bölümleri varsa (yalnız promptun GÜNCEL hâli için) onlar esas alınır.
 */
import { analyzePromptDna } from "../prompt-dna/analyzer.ts";
import { relevantSections } from "../prompt-dna/sections.ts";
import { DNA_SECTION_TYPES, type DnaSection, type DnaSectionType } from "../prompt-dna/types.ts";

export interface PromptSections {
  /** `saved`: yazarın kabul ettiği DNA; `detected`: metinden yerelde çıkarılan. */
  source: "saved" | "detected";
  byType: Partial<Record<DnaSectionType, string[]>>;
}

/** `saved` verilirse (ve boş değilse) esas alınır; verilmezse metin analiz edilir. */
export function sectionsOfPrompt(text: string, saved?: readonly DnaSection[] | null): PromptSections {
  if (saved && saved.length > 0) {
    const byType: Partial<Record<DnaSectionType, string[]>> = {};
    for (const section of saved) {
      const value = section.content.trim();
      if (value === "") continue;
      (byType[section.type] ??= []).push(value);
    }
    if (Object.keys(byType).length > 0) return { source: "saved", byType };
  }
  const byType: Partial<Record<DnaSectionType, string[]>> = {};
  for (const section of analyzePromptDna(text).sections) {
    const values = section.items.map((item) => item.value.trim()).filter((value) => value !== "");
    if (values.length > 0) byType[section.type] = values;
  }
  return { source: "detected", byType };
}

export function sectionCount(sections: PromptSections): number {
  return Object.keys(sections.byType).length;
}

export type StructureStatus = "same" | "changed" | "onlyA" | "onlyB" | "neither";

export interface StructureRow {
  type: DnaSectionType;
  a: string[] | null;
  b: string[] | null;
  status: StructureStatus;
}

function normalize(values: string[]): string {
  return values
    .map((value) => value.toLowerCase().replace(/\s+/g, " ").trim())
    .sort()
    .join("|");
}

/**
 * Bölüm bölüm karşılaştırma. Satırlar: iki promptun içerik türüne uygun bölümler (iki tarafta da yoksa `neither` = iki promptta da eksik)
 * + herhangi birinde tespit edilen diğer bölümler. Sıra: kanonik DNA sırası.
 */
export function compareStructure(a: PromptSections, b: PromptSections, contentTypeA: string, contentTypeB: string = contentTypeA): StructureRow[] {
  const wanted = new Set<DnaSectionType>([...relevantSections(contentTypeA), ...relevantSections(contentTypeB)]);
  for (const type of Object.keys(a.byType) as DnaSectionType[]) wanted.add(type);
  for (const type of Object.keys(b.byType) as DnaSectionType[]) wanted.add(type);
  const rows: StructureRow[] = [];
  for (const type of DNA_SECTION_TYPES) {
    if (!wanted.has(type) || type === "custom") continue;
    const va = a.byType[type] ?? null;
    const vb = b.byType[type] ?? null;
    const status: StructureStatus = va && vb ? (normalize(va) === normalize(vb) ? "same" : "changed") : va ? "onlyA" : vb ? "onlyB" : "neither";
    rows.push({ type, a: va, b: vb, status });
  }
  return rows;
}
