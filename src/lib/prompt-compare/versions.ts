/**
 * Prompt Compare — sürüm seçenekleri ve sürüm özeti (docs/history/490-*). Yeni bir sürüm sistemi YOK: `prompt_versions` (mevcut sürüm geçmişi)
 * okunur. Bir sürümün "değişiklik özeti" kayıtlı bir alan değil, bir önceki sürümle metin farkından hesaplanır (kelime ekleme/silme + değişen alanlar).
 */
import { comparePrompts } from "./diff.ts";

export interface VersionSnapshot {
  id: string;
  versionNumber: number;
  title: string;
  description: string;
  promptText: string;
  tool: string | null;
  source: "initial" | "owner_edit" | "edit_suggestion_accepted";
  createdBy: string;
  createdAt: string;
}

export interface LivePrompt {
  title: string;
  description: string;
  promptText: string;
  tool: string | null;
}

export type ChangedField = "title" | "description" | "promptText" | "tool";

export interface VersionChange {
  fields: ChangedField[];
  addedWords: number;
  removedWords: number;
}

export function describeChange(before: LivePrompt | null, after: LivePrompt): VersionChange {
  if (!before) return { fields: [], addedWords: 0, removedWords: 0 };
  const fields: ChangedField[] = [];
  if (before.title !== after.title) fields.push("title");
  if (before.description !== after.description) fields.push("description");
  if (before.promptText !== after.promptText) fields.push("promptText");
  if ((before.tool ?? "") !== (after.tool ?? "")) fields.push("tool");
  const { summary } = comparePrompts(before.promptText, after.promptText);
  return { fields, addedWords: summary.addedWords, removedWords: summary.removedWords };
}

export interface VersionOption {
  /** null = promptun güncel hâli (adreste sürüm yazılmaz). */
  version: number | null;
  /** Gösterilecek sürüm numarası (güncel hâl, en son sürümle aynıysa onun numarası; hiç sürüm yoksa null). */
  number: number | null;
  isCurrent: boolean;
  snapshot: VersionSnapshot | null;
  change: VersionChange;
}

const sameContent = (a: LivePrompt, b: LivePrompt) => a.title === b.title && a.description === b.description && a.promptText === b.promptText && (a.tool ?? "") === (b.tool ?? "");

/**
 * Zaman çizelgesi: en yeni üstte. Güncel hâl, en son kayıtlı sürümle birebir aynıysa o sürümün KENDİSİdir ("v3 · güncel"); farklıysa (ya da hiç sürüm
 * yoksa) ayrı bir "güncel" girişi eklenir. Geçmişi olmayan bir prompt tek girişli (güncel) bir çizelge verir.
 */
export function buildVersionOptions(live: LivePrompt, snapshots: readonly VersionSnapshot[]): VersionOption[] {
  const ordered = [...snapshots].sort((a, b) => b.versionNumber - a.versionNumber);
  const options: VersionOption[] = [];
  const latest = ordered[0];
  const latestIsCurrent = latest ? sameContent(latest, live) : false;
  if (!latestIsCurrent) {
    options.push({ version: null, number: null, isCurrent: true, snapshot: null, change: describeChange(latest ?? null, live) });
  }
  ordered.forEach((snapshot, index) => {
    const isCurrent = index === 0 && latestIsCurrent;
    options.push({
      version: isCurrent ? null : snapshot.versionNumber,
      number: snapshot.versionNumber,
      isCurrent,
      snapshot,
      change: describeChange(ordered[index + 1] ?? null, snapshot),
    });
  });
  return options;
}

/** Bir sürüm seçiminin (null = güncel) içeriği; olmayan sürüm numarası null döner. */
export function contentOfVersion(live: LivePrompt, snapshots: readonly VersionSnapshot[], version: number | null): LivePrompt | null {
  if (version === null) return live;
  const found = snapshots.find((snapshot) => snapshot.versionNumber === version);
  return found ? { title: found.title, description: found.description, promptText: found.promptText, tool: found.tool } : null;
}
