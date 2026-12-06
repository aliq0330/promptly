/**
 * «Sen» sayfasındaki kısayol kutularının düzeni (docs/history/528-*) — SAF kurallar: sıra, gizleme, boyut, varsayılana dönme ve saklama biçimi.
 * Tercih cihazda (`localStorage`, kişi başına) tutulur; bilinmeyen kimlik düşer, eksik olan varsayılan sırada sona eklenir (yeni bir kutu eklenince
 * eski tercih bozulmaz).
 */

export const TILE_IDS = ["communities", "teams", "saved", "spaces", "insights", "following", "studio", "compare", "content"] as const;
export type TileId = (typeof TILE_IDS)[number];

/** Büyük = bütün satır (4 sütun), Geniş = 2 sütun, Küçük = 1 sütun. */
export type TileSize = "large" | "wide" | "small";
export const TILE_SIZES: readonly TileSize[] = ["large", "wide", "small"];
export const TILE_SPAN: Record<TileSize, 1 | 2 | 4> = { large: 4, wide: 2, small: 1 };

export const DEFAULT_TILE_SIZES: Record<TileId, TileSize> = {
  communities: "wide",
  teams: "wide",
  saved: "wide",
  spaces: "wide",
  insights: "large",
  following: "small",
  studio: "small",
  compare: "small",
  content: "small",
};

export interface TilePrefs {
  /** Tüm kimlikler, görünen sırada (gizlenenler de içinde). */
  order: TileId[];
  hidden: TileId[];
  sizes: Partial<Record<TileId, TileSize>>;
}

export const DEFAULT_TILE_PREFS: TilePrefs = { order: [...TILE_IDS], hidden: [], sizes: {} };

const isTileId = (value: unknown): value is TileId => typeof value === "string" && (TILE_IDS as readonly string[]).includes(value);
const isTileSize = (value: unknown): value is TileSize => value === "large" || value === "wide" || value === "small";

/** Bozuk/eski tercihi geçerli biçime getirir. */
export function normalizeTilePrefs(value: unknown): TilePrefs {
  const input = (value && typeof value === "object" ? value : {}) as Partial<{ order: unknown; hidden: unknown; sizes: unknown }>;
  const order: TileId[] = [];
  if (Array.isArray(input.order)) for (const id of input.order) if (isTileId(id) && !order.includes(id)) order.push(id);
  for (const id of TILE_IDS) if (!order.includes(id)) order.push(id);
  const hidden: TileId[] = [];
  if (Array.isArray(input.hidden)) for (const id of input.hidden) if (isTileId(id) && !hidden.includes(id)) hidden.push(id);
  const sizes: Partial<Record<TileId, TileSize>> = {};
  if (input.sizes && typeof input.sizes === "object") {
    for (const [id, size] of Object.entries(input.sizes as Record<string, unknown>)) if (isTileId(id) && isTileSize(size)) sizes[id] = size;
  }
  return { order, hidden, sizes };
}

export function parseTilePrefs(raw: string | null | undefined): TilePrefs {
  if (!raw) return { ...DEFAULT_TILE_PREFS, order: [...TILE_IDS], hidden: [], sizes: {} };
  try {
    return normalizeTilePrefs(JSON.parse(raw));
  } catch {
    return normalizeTilePrefs(null);
  }
}

export function serializeTilePrefs(prefs: TilePrefs): string {
  return JSON.stringify({ order: prefs.order, hidden: prefs.hidden, sizes: prefs.sizes });
}

export function tileSize(prefs: TilePrefs, id: TileId): TileSize {
  return prefs.sizes[id] ?? DEFAULT_TILE_SIZES[id];
}

export function visibleTiles(prefs: TilePrefs): TileId[] {
  return prefs.order.filter((id) => !prefs.hidden.includes(id));
}

export function hiddenTiles(prefs: TilePrefs): TileId[] {
  return prefs.order.filter((id) => prefs.hidden.includes(id));
}

/** Görünenler arasında `id`'yi `delta` kadar kaydırır (kenarda durur); gizli kutuların yerine dokunmaz. */
export function moveTile(prefs: TilePrefs, id: TileId, delta: number): TilePrefs {
  const visible = visibleTiles(prefs);
  const from = visible.indexOf(id);
  if (from < 0 || delta === 0) return prefs;
  const to = Math.min(visible.length - 1, Math.max(0, from + delta));
  if (to === from) return prefs;
  const next = [...visible];
  next.splice(from, 1);
  next.splice(to, 0, id);
  return { ...prefs, order: [...next, ...hiddenTiles(prefs)] };
}

/** `id`'yi görünenler arasında `toIndex` konumuna taşır (sürükle-bırak). */
export function moveTileTo(prefs: TilePrefs, id: TileId, toIndex: number): TilePrefs {
  const visible = visibleTiles(prefs);
  const from = visible.indexOf(id);
  return from < 0 ? prefs : moveTile(prefs, id, Math.min(visible.length - 1, Math.max(0, toIndex)) - from);
}

/** Gizler/gösterir; gösterilen kutu görünenlerin sonuna girer. */
export function setTileHidden(prefs: TilePrefs, id: TileId, hide: boolean): TilePrefs {
  const isHidden = prefs.hidden.includes(id);
  if (hide === isHidden) return prefs;
  if (hide) return { ...prefs, order: [...visibleTiles(prefs).filter((x) => x !== id), id, ...hiddenTiles(prefs).filter((x) => x !== id)], hidden: [...prefs.hidden, id] };
  const hidden = prefs.hidden.filter((x) => x !== id);
  const visible = [...visibleTiles(prefs), id];
  return { ...prefs, hidden, order: [...visible, ...hiddenTiles({ ...prefs, hidden })] };
}

export function setTileSize(prefs: TilePrefs, id: TileId, size: TileSize): TilePrefs {
  const sizes = { ...prefs.sizes };
  if (size === DEFAULT_TILE_SIZES[id]) delete sizes[id];
  else sizes[id] = size;
  return { ...prefs, sizes };
}

export function resetTilePrefs(): TilePrefs {
  return { order: [...TILE_IDS], hidden: [], sizes: {} };
}

export function isDefaultTilePrefs(prefs: TilePrefs): boolean {
  return prefs.hidden.length === 0 && Object.keys(prefs.sizes).length === 0 && prefs.order.every((id, i) => id === TILE_IDS[i]);
}

/** Ekranda yazılan saklama anahtarları (kişi başına). */
export const TILE_PREFS_KEY = "promptly-menu-tiles";
export const RECENT_SEARCH_KEY = "promptly-menu-recent";
