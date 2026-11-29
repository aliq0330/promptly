/**
 * Prompt Compare — adres durumu (docs/history/491-*). Sekme, seçili promptlar/sürümler ve diff görünümü adreste yaşar: bağlantı paylaşılabilir,
 * geri tuşu çalışır, "Karşılaştırmaya ekle" derin bağlantısı (`?prompt=<id>`) aynı yoldan açılır. Saf ve bağımlılıksızdır.
 */
export const COMPARE_TABS = ["difference", "versions", "outputs", "dna"] as const;
export type CompareTab = (typeof COMPARE_TABS)[number];

export const DIFF_MODES = ["side", "unified", "inline"] as const;
export type DiffMode = (typeof DIFF_MODES)[number];

/** Arayüzde aynı anda karşılaştırılan prompt sayısı (veri modeli ve veritabanı 3'e kadar hazırdır). */
export const MAX_SLOTS = 2;

export interface SlotRef {
  promptId: string;
  /** null = promptun güncel hâli. */
  version: number | null;
}

export interface CompareUrlState {
  tab: CompareTab;
  mode: DiffMode;
  /** Her zaman `MAX_SLOTS` uzunlukta; boş yuva null. */
  slots: (SlotRef | null)[];
  /** Kayıtlı bir karşılaştırma açıksa kimliği. */
  comparisonId: string | null;
  /**
   * Karşılaştırma bir istek sayfasından açıldıysa o isteğin kimliği (docs/history/497-*): sayfa "İsteğe dön" bağlantısı gösterir, istek sahibi
   * iki yanıttan birini doğrudan seçebilir. Yalnız adreste yaşar; yoksa alan hiç bulunmaz (eski durum nesneleri değişmez).
   */
  requestId?: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isPromptId(value: string | null | undefined): value is string {
  return typeof value === "string" && UUID.test(value);
}

function versionOf(value: string | null): number | null {
  if (!value || !/^[1-9][0-9]{0,6}$/.test(value)) return null;
  return Number(value);
}

export function emptySlots(): (SlotRef | null)[] {
  return Array.from({ length: MAX_SLOTS }, () => null);
}

export function parseCompareParams(get: (name: string) => string | null): CompareUrlState {
  const rawTab = get("tab");
  const tab = (COMPARE_TABS as readonly string[]).includes(rawTab ?? "") ? (rawTab as CompareTab) : "difference";
  const rawMode = get("mode");
  const mode = (DIFF_MODES as readonly string[]).includes(rawMode ?? "") ? (rawMode as DiffMode) : "side";
  const idA = [get("a"), get("prompt")].find(isPromptId) ?? null;
  let idB = [get("b")].find(isPromptId) ?? null;
  // Sürüm sekmesinde iki yuva aynı promptun iki sürümüdür: B verilmediyse A ile aynı prompt.
  if (tab === "versions" && !idB && idA) idB = idA;
  const slots = emptySlots();
  if (idA) slots[0] = { promptId: idA, version: versionOf(get("av")) };
  if (idB) slots[1] = { promptId: idB, version: versionOf(get("bv")) };
  const rawComparison = get("c");
  const rawRequest = get("req");
  return {
    tab,
    mode,
    slots,
    comparisonId: isPromptId(rawComparison) ? rawComparison : null,
    ...(isPromptId(rawRequest) ? { requestId: rawRequest } : {}),
  };
}

/** Durumu sorgu dizgisine çevirir (varsayılanlar yazılmaz; sıra sabit). */
export function serializeCompareState(state: CompareUrlState): string {
  const params = new URLSearchParams();
  if (state.tab !== "difference") params.set("tab", state.tab);
  const [a, b] = state.slots;
  if (a) {
    params.set("a", a.promptId);
    if (a.version !== null) params.set("av", String(a.version));
  }
  if (b) {
    // Sürüm sekmesinde B çoğunlukla A ile aynı prompttur: adreste yinelenmez (`parseCompareParams` geri kurar).
    const impliedByA = state.tab === "versions" && a?.promptId === b.promptId;
    if (!impliedByA) params.set("b", b.promptId);
    if (b.version !== null) params.set("bv", String(b.version));
  }
  if (state.mode !== "side") params.set("mode", state.mode);
  if (state.comparisonId) params.set("c", state.comparisonId);
  if (state.requestId) params.set("req", state.requestId);
  return params.toString();
}

export const COMPARE_PATH = "/prompts/compare";

export function compareHref(state: Partial<CompareUrlState> & { slots?: (SlotRef | null)[] }): string {
  const full: CompareUrlState = { tab: "difference", mode: "side", slots: emptySlots(), comparisonId: null, ...state };
  const query = serializeCompareState({ ...full, slots: [...full.slots, ...emptySlots()].slice(0, MAX_SLOTS) });
  return query ? `${COMPARE_PATH}?${query}` : COMPARE_PATH;
}
