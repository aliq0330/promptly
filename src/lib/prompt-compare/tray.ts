/**
 * Prompt Compare — "Karşılaştırmaya ekle" bekleme kutusu (docs/history/490-*). Kullanıcı bir prompt sayfasında "Karşılaştırmaya ekle" der,
 * başka bir prompta gider, aynısını yapar: iki prompt hazır olunca karşılaştırma açılır. Seçim sayfa değişince kaybolmasın diye tarayıcıda
 * kısa süre tutulur (yalnız prompt KİMLİĞİ). Saf mantıktır; depolama dışarıdan verilir.
 */
import { compareHref, isPromptId, MAX_SLOTS } from "./url-state.ts";

export const TRAY_TTL_MS = 24 * 60 * 60 * 1000;

export interface TrayState {
  ids: string[];
  at: number;
}

export type StageResult =
  /** İlk prompt bekleme kutusuna kondu: başka bir prompt seçilmesi bekleniyor. */
  | { kind: "first"; state: TrayState; href: string }
  /** İkinci prompt kondu: karşılaştırma açılabilir. */
  | { kind: "ready"; state: TrayState; href: string }
  /** Aynı prompt zaten kutuda. */
  | { kind: "same"; state: TrayState; href: string };

export function cleanTray(raw: unknown, now: number): TrayState | null {
  if (!raw || typeof raw !== "object") return null;
  const { ids, at } = raw as { ids?: unknown; at?: unknown };
  if (!Array.isArray(ids) || typeof at !== "number" || now - at > TRAY_TTL_MS || at > now + 60_000) return null;
  const clean = ids.filter(isPromptId).slice(0, MAX_SLOTS);
  return clean.length > 0 ? { ids: clean, at } : null;
}

export function stagePrompt(current: TrayState | null, promptId: string, now: number): StageResult {
  const base = current && now - current.at <= TRAY_TTL_MS ? current : null;
  const slotsOf = (ids: string[]) => ids.map((id) => ({ promptId: id, version: null }));
  if (!base || base.ids.length >= MAX_SLOTS) {
    const state = { ids: [promptId], at: now };
    return { kind: "first", state, href: compareHref({ slots: slotsOf(state.ids) }) };
  }
  if (base.ids.includes(promptId)) return { kind: "same", state: base, href: compareHref({ slots: slotsOf(base.ids) }) };
  const state = { ids: [...base.ids, promptId], at: now };
  return { kind: "ready", state, href: compareHref({ slots: slotsOf(state.ids) }) };
}

export const TRAY_STORAGE_KEY = "promptly-compare-tray";

interface TrayStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function readTray(storage: TrayStorage | null, now: number): TrayState | null {
  try {
    const raw = storage?.getItem(TRAY_STORAGE_KEY);
    return raw ? cleanTray(JSON.parse(raw), now) : null;
  } catch {
    return null;
  }
}

export function writeTray(storage: TrayStorage | null, state: TrayState | null): void {
  try {
    if (!storage) return;
    if (state) storage.setItem(TRAY_STORAGE_KEY, JSON.stringify(state));
    else storage.removeItem(TRAY_STORAGE_KEY);
  } catch {
    // Depolama kapalı/dolu: bekleme kutusu bu oturumda çalışmaz, karşılaştırma yine de adresle açılır.
  }
}
