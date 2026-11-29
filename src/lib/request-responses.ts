/**
 * İstek yanıtlarının saf kuralları (docs/history/497-*): sıralama, "Üste çıkar" hakkı ve karşılaştırma seçimi.
 * Oyu kimin verebileceği SUNUCU kuralıdır (`set_response_boost`: yazar/istek sahibi veremez, engel yok, hak sınırı);
 * burada yalnız gösterim, sıra ve iyimser güncelleme var. Depolama/ağ yok.
 */

/** Bir istekte kişi başına üste çıkarma hakkı. `request_boost_limit()` ile AYNI olmalı (`request-responses.test.ts` migration metniyle karşılaştırır). */
export const MAX_BOOSTS_PER_REQUEST = 3;
/** Karşılaştırmaya aynı anda eklenebilecek yanıt sayısı (`prompt-compare/url-state` `MAX_SLOTS` ile aynı). */
export const MAX_COMPARE_RESPONSES = 2;
/** İstek sahibinin seçim notu üst sınırı (`prompt_requests_selection_note_len` ile aynı). */
export const MAX_SELECTION_NOTE = 300;

export type ResponseSort = "community" | "newest" | "copied";

export interface BoostEntry {
  count: number;
  mine: boolean;
}

/** `promptId → oy durumu`. Listede olmayan yanıt = 0 oy. */
export type BoostMap = ReadonlyMap<string, BoostEntry>;

export interface SortableResponse {
  id: string;
  createdAt: string;
  copyCount?: number;
}

/** Kullandığım hak sayısı (benim oyum olan yanıtlar). */
export function boostsUsed(boosts: BoostMap): number {
  let used = 0;
  for (const entry of boosts.values()) if (entry.mine) used += 1;
  return used;
}

export function boostsLeft(boosts: BoostMap, limit: number = MAX_BOOSTS_PER_REQUEST): number {
  return Math.max(limit - boostsUsed(boosts), 0);
}

/** Oy VERİLEBİLİR mi (arayüz kararı; kesin karar sunucuda): zaten verdiysem geri alınabilir, vermediysem hak kalmış olmalı. */
export function canBoost(boosts: BoostMap, promptId: string, limit: number = MAX_BOOSTS_PER_REQUEST): boolean {
  return boosts.get(promptId)?.mine === true || boostsLeft(boosts, limit) > 0;
}

/** İyimser güncelleme: oyu ekle/kaldır, sayıyı ±1. Aynı değere verilirse hiçbir şey değişmez (idempotent). */
export function applyBoost(boosts: BoostMap, promptId: string, on: boolean): Map<string, BoostEntry> {
  const next = new Map(boosts);
  const current = next.get(promptId) ?? { count: 0, mine: false };
  if (current.mine === on) return next;
  next.set(promptId, { count: Math.max(current.count + (on ? 1 : -1), 0), mine: on });
  return next;
}

/** Sunucunun döndürdüğü kesin sayıyı iyimser durumun üstüne yazar. */
export function reconcileBoost(boosts: BoostMap, promptId: string, entry: BoostEntry): Map<string, BoostEntry> {
  const next = new Map(boosts);
  next.set(promptId, entry);
  return next;
}

/**
 * Yanıt sırası. Seçilen yanıt HER ZAMAN ilk. Sonra seçilen sıralamaya göre:
 *  - `community`: üste çıkarma oyu çok olan önce; eşitse daha çok kopyalanan; sonra yeni olan.
 *  - `newest`: yeni olan önce.
 *  - `copied`: çok kopyalanan önce; eşitse yeni olan.
 * Eşitlik kopyasız sabit bir kimlik karşılaştırmasıyla bozulur → sıra kararlıdır.
 */
export function sortResponses<T extends SortableResponse>(
  items: readonly T[],
  boosts: BoostMap,
  sort: ResponseSort,
  selectedId?: string | null,
): T[] {
  const copy = (item: T) => item.copyCount ?? 0;
  const boost = (item: T) => boosts.get(item.id)?.count ?? 0;
  const byNewest = (a: T, b: T) => (a.createdAt === b.createdAt ? 0 : a.createdAt < b.createdAt ? 1 : -1);
  const compare = (a: T, b: T): number => {
    if (selectedId) {
      if (a.id === selectedId) return -1;
      if (b.id === selectedId) return 1;
    }
    let order = 0;
    if (sort === "community") order = boost(b) - boost(a) || copy(b) - copy(a) || byNewest(a, b);
    else if (sort === "copied") order = copy(b) - copy(a) || byNewest(a, b);
    else order = byNewest(a, b);
    return order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  };
  return [...items].sort(compare);
}

/** Karşılaştırma seçimini aç/kapa. Dolu iken yenisi eklenmez (arayüz "önce birini çıkar" der); `full` bunu söyler. */
export function toggleCompare(selection: readonly string[], promptId: string, max: number = MAX_COMPARE_RESPONSES): { ids: string[]; full: boolean } {
  if (selection.includes(promptId)) return { ids: selection.filter((id) => id !== promptId), full: false };
  if (selection.length >= max) return { ids: [...selection], full: true };
  return { ids: [...selection, promptId], full: false };
}

/** Silinen/gizlenen yanıtlar karşılaştırma çubuğunda hayalet kalmasın. */
export function pruneCompare(selection: readonly string[], validIds: ReadonlySet<string>): string[] {
  return selection.filter((id) => validIds.has(id));
}

/** Karşılaştırma sayfası adresi için kimlikler: tam `MAX_COMPARE_RESPONSES` doluysa karşılaştırılabilir. */
export function canCompare(selection: readonly string[]): boolean {
  return selection.length >= 2;
}

/** Seçim notunu kaydetmeden önce: kırp, boşsa null, uzunsa `null` yerine kesme (kullanıcıya hata göstermek için uzunluk dışarıdan denetlenir). */
export function normalizeSelectionNote(raw: string): string | null {
  const value = raw.trim();
  return value ? value : null;
}

export function selectionNoteTooLong(raw: string): boolean {
  return raw.trim().length > MAX_SELECTION_NOTE;
}
