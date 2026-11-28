/**
 * Prompt Compare — "son kullanılan" promptlar (docs/history/491-*): karşılaştırmaya alınan son prompt kimlikleri, YALNIZ bu tarayıcıda (kimlik listesi; içerik değil).
 * Saf mantık; depolama dışarıdan verilir.
 */
import { isPromptId } from "./url-state.ts";

export const RECENT_STORAGE_KEY = "promptly-compare-recent";
export const RECENT_MAX = 12;

export function pushRecent(list: readonly string[], ids: readonly string[]): string[] {
  const incoming = ids.filter(isPromptId);
  const rest = list.filter((id) => !incoming.includes(id));
  return [...incoming, ...rest].slice(0, RECENT_MAX);
}

interface RecentStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function readRecent(storage: RecentStorage | null): string[] {
  try {
    const parsed = JSON.parse(storage?.getItem(RECENT_STORAGE_KEY) ?? "[]") as unknown;
    return Array.isArray(parsed) ? parsed.filter(isPromptId).slice(0, RECENT_MAX) : [];
  } catch {
    return [];
  }
}

export function rememberRecent(storage: RecentStorage | null, ids: readonly string[]): void {
  try {
    storage?.setItem(RECENT_STORAGE_KEY, JSON.stringify(pushRecent(readRecent(storage), ids)));
  } catch {
    // Depolama kapalı/dolu: "son kullanılan" listesi yalnız bu oturumda eksik kalır.
  }
}
