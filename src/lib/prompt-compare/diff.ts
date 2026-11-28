/**
 * Prompt Compare — iki prompt metninin farkı (docs/history/491-*). Saf ve bağımlılıksızdır (yalnız mevcut `prompt-diff.ts`'in kelime LCS'ini kullanır):
 * yeni bir diff motoru yazılmadı, mevcut olan uzun metinde çökmesin diye (ortak baş/son kırpma + hücre sınırı) ve blok düzeyinde
 * (eklendi / silindi / değişti) okunabilsin diye sarıldı.
 */
import { diffWords } from "../prompt-diff.ts";

export type SegmentType = "same" | "added" | "removed" | "changed";

/** Bir fark parçası: `a` = A tarafındaki metin, `b` = B tarafındaki metin (same'de ikisi aynı; added'da `a` boş; removed'da `b` boş). */
export interface DiffSegment {
  type: SegmentType;
  a: string;
  b: string;
}

export interface DiffSummary {
  /** Yalnız B'de olan blok sayısı. */
  added: number;
  /** Yalnız A'da olan blok sayısı. */
  removed: number;
  /** A'daki bir metnin B'de başka bir metinle değiştiği blok sayısı. */
  changed: number;
  /** added + removed + changed. */
  blocks: number;
  addedWords: number;
  removedWords: number;
  /** İki metinde de aynı olan kelime sayısı. */
  commonWords: number;
  /** removedWords + addedWords: iki taraftan birinde yalnız olan kelimeler. */
  differentWords: number;
}

export interface PromptDiff {
  segments: DiffSegment[];
  summary: DiffSummary;
  identical: boolean;
  /** Metin LCS için çok büyüktü: ortak baş/sondan sonra kalan orta kısım tek "değişti" bloğu sayıldı. */
  coarse: boolean;
}

/** LCS tablosu (n × m) bu hücre sayısını aşarsa kelime düzeyinde karşılaştırılmaz (≈16 MB). */
export const MAX_LCS_CELLS = 4_000_000;

function tokenize(text: string): string[] {
  return text.match(/\s+|\S+/g) ?? [];
}

export function countWords(text: string): number {
  return (text.match(/\S+/g) ?? []).length;
}

const WHITESPACE_ONLY = /^\s+$/;

function segmentOf(a: string, b: string): DiffSegment {
  const type: SegmentType = a !== "" && b !== "" ? "changed" : a !== "" ? "removed" : "added";
  return { type, a, b };
}

/** Ham kelime farkını (same/added/removed) bloklara toplar: aralarında yalnız boşluk olan farklar tek bloktur. */
function toSegments(raw: { type: "same" | "added" | "removed"; text: string }[]): DiffSegment[] {
  const out: DiffSegment[] = [];
  let block: { a: string; b: string } | null = null;
  const flush = () => {
    if (block) out.push(segmentOf(block.a, block.b));
    block = null;
  };
  for (let i = 0; i < raw.length; i += 1) {
    const token = raw[i];
    if (token.type === "same") {
      const next = raw[i + 1];
      if (block && WHITESPACE_ONLY.test(token.text) && next && next.type !== "same") {
        block.a += token.text;
        block.b += token.text;
        continue;
      }
      flush();
      const last = out[out.length - 1];
      if (last && last.type === "same") {
        last.a += token.text;
        last.b += token.text;
      } else {
        out.push({ type: "same", a: token.text, b: token.text });
      }
      continue;
    }
    if (!block) block = { a: "", b: "" };
    if (token.type === "removed") block.a += token.text;
    else block.b += token.text;
  }
  flush();
  return out;
}

function summarize(segments: DiffSegment[]): DiffSummary {
  const summary: DiffSummary = { added: 0, removed: 0, changed: 0, blocks: 0, addedWords: 0, removedWords: 0, commonWords: 0, differentWords: 0 };
  for (const segment of segments) {
    if (segment.type === "same") {
      summary.commonWords += countWords(segment.a);
      continue;
    }
    summary.blocks += 1;
    summary[segment.type] += 1;
    summary.removedWords += countWords(segment.a);
    summary.addedWords += countWords(segment.b);
  }
  summary.differentWords = summary.removedWords + summary.addedWords;
  return summary;
}

/** İki prompt metnini karşılaştırır. Aynı metin → tek `same` parçası; ikisi de boş → parça yok. */
export function comparePrompts(a: string, b: string): PromptDiff {
  if (a === b) {
    const segments: DiffSegment[] = a === "" ? [] : [{ type: "same", a, b }];
    return { segments, summary: summarize(segments), identical: true, coarse: false };
  }
  const ta = tokenize(a);
  const tb = tokenize(b);
  let prefix = 0;
  while (prefix < ta.length && prefix < tb.length && ta[prefix] === tb[prefix]) prefix += 1;
  let suffix = 0;
  while (suffix < ta.length - prefix && suffix < tb.length - prefix && ta[ta.length - 1 - suffix] === tb[tb.length - 1 - suffix]) suffix += 1;

  const head = ta.slice(0, prefix).join("");
  const tail = ta.slice(ta.length - suffix).join("");
  const midA = ta.slice(prefix, ta.length - suffix).join("");
  const midB = tb.slice(prefix, tb.length - suffix).join("");

  let coarse = false;
  let middle: DiffSegment[];
  if (midA === "" && midB === "") {
    middle = [];
  } else if ((ta.length - prefix - suffix) * (tb.length - prefix - suffix) > MAX_LCS_CELLS) {
    coarse = true;
    middle = [segmentOf(midA, midB)];
  } else {
    middle = toSegments(diffWords(midA, midB));
  }

  const segments: DiffSegment[] = [];
  if (head) segments.push({ type: "same", a: head, b: head });
  for (const segment of middle) {
    const last = segments[segments.length - 1];
    if (segment.type === "same" && last && last.type === "same") {
      last.a += segment.a;
      last.b += segment.b;
    } else {
      segments.push(segment);
    }
  }
  if (tail) {
    const last = segments[segments.length - 1];
    if (last && last.type === "same") {
      last.a += tail;
      last.b += tail;
    } else {
      segments.push({ type: "same", a: tail, b: tail });
    }
  }
  return { segments, summary: summarize(segments), identical: false, coarse };
}

// ---------------------------------------------------------------- görünümler ----

export interface DiffFragment {
  type: "same" | "added" | "removed" | "changed";
  text: string;
}

/** Yan yana / birleşik görünümün satırı: A ve B tarafının parçaları; `changed` = satırda en az bir fark var. */
export interface DiffRow {
  a: DiffFragment[];
  b: DiffFragment[];
  changed: boolean;
}

/**
 * Parçaları satırlara böler. Ortak (`same`) metindeki satır sonu iki tarafta da vardır, bu yüzden satırlar iki tarafta hizalı kalır;
 * fark parçalarının içindeki satır sonları parçayla birlikte satırın içinde kalır (metin `pre-wrap` ile çizilir).
 */
export function buildRows(diff: PromptDiff): DiffRow[] {
  const rows: DiffRow[] = [];
  let current: DiffRow = { a: [], b: [], changed: false };
  const push = () => {
    rows.push(current);
    current = { a: [], b: [], changed: false };
  };
  for (const segment of diff.segments) {
    if (segment.type === "same") {
      const lines = segment.a.split("\n");
      lines.forEach((line, index) => {
        if (line !== "") {
          current.a.push({ type: "same", text: line });
          current.b.push({ type: "same", text: line });
        }
        if (index < lines.length - 1) push();
      });
      continue;
    }
    current.changed = true;
    if (segment.a !== "") current.a.push({ type: segment.type === "changed" ? "changed" : "removed", text: segment.a });
    if (segment.b !== "") current.b.push({ type: segment.type === "changed" ? "changed" : "added", text: segment.b });
  }
  if (current.a.length > 0 || current.b.length > 0 || rows.length === 0) push();
  return rows;
}

/** Satır içi görünüm: tek metin akışı — silinen, eklenen ve değişen (önce eski, sonra yeni) yerinde. */
export function buildInline(diff: PromptDiff): DiffFragment[] {
  const out: DiffFragment[] = [];
  for (const segment of diff.segments) {
    if (segment.type === "same") out.push({ type: "same", text: segment.a });
    else if (segment.type === "added") out.push({ type: "added", text: segment.b });
    else if (segment.type === "removed") out.push({ type: "removed", text: segment.a });
    else {
      out.push({ type: "removed", text: segment.a });
      out.push({ type: "added", text: segment.b });
    }
  }
  return out;
}
