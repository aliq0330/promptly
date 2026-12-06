/**
 * «Sen» menüsünün arama dizini (docs/history/529-*) — SAF kurallar (React/Supabase yok, `node --test` ile sınanır).
 * Dizin iki türdür: «Gidilecek yerler» (`go`) ve «Ayarlar» (`set`). Bir giriş görünen metnini çeviri anahtarlarından alır; burada yalnız
 * kimlik, anahtar, hedef ve satır içi denetim tanımı durur. Eşleme `label + path + kw` üzerinde, büyük/küçük harfe duyarsız, `tr` yerel ayarıyla
 * ("İ/ı" doğru küçülür) ve çok sözcüklü sorguda HER sözcük aranır (VE).
 */

export type MenuEntryKind = "go" | "set";

/** Aramada satır içinden çalışan denetimler: menüden çıkmadan değiştirilir. */
export type MenuControl =
  | { t: "switch"; key: "presence" | "dnd" | "liveToast" }
  | { t: "seg"; key: "theme" | "language" }
  | { t: "value"; key: "callPrivacy" }
  | { t: "chevron" }
  | { t: "danger" };

export interface MenuEntryDef {
  id: string;
  kind: MenuEntryKind;
  /** Simge kimliği (arayüz katmanı bileşene çevirir; burada saf kalır). */
  icon: string;
  href: string;
  control: MenuControl;
  /** Masaüstü açılır panelinde de aranır mı (yalnız ayarlar + İçeriklerim + Profilim; sayfalar kenar çubuğunda zaten var). */
  desktop: boolean;
}

const chevron: MenuControl = { t: "chevron" };

export const MENU_ENTRIES: readonly MenuEntryDef[] = [
  { id: "saved", kind: "go", icon: "bookmark", href: "/saved", control: chevron, desktop: false },
  { id: "spaces", kind: "go", icon: "shapes", href: "/spaces", control: chevron, desktop: false },
  { id: "communities", kind: "go", icon: "users", href: "/communities", control: chevron, desktop: false },
  { id: "teams", kind: "go", icon: "briefcase", href: "/teams", control: chevron, desktop: false },
  { id: "following", kind: "go", icon: "users-round", href: "/following", control: chevron, desktop: false },
  { id: "insights", kind: "go", icon: "bar-chart-3", href: "/insights", control: chevron, desktop: false },
  { id: "studio", kind: "go", icon: "wand-sparkles", href: "/studio", control: chevron, desktop: false },
  { id: "compare", kind: "go", icon: "arrow-left-right", href: "/prompts/compare", control: chevron, desktop: false },
  { id: "content", kind: "go", icon: "library", href: "/my-content", control: chevron, desktop: true },
  { id: "profile", kind: "go", icon: "user", href: "/profile", control: chevron, desktop: true },
  { id: "notifications", kind: "go", icon: "bell", href: "/notifications", control: chevron, desktop: false },
  { id: "account", kind: "set", icon: "user-cog", href: "/settings/account", control: chevron, desktop: true },
  { id: "privacy", kind: "set", icon: "lock", href: "/settings/privacy", control: chevron, desktop: true },
  { id: "presence", kind: "set", icon: "eye", href: "/settings/privacy#presence", control: { t: "switch", key: "presence" }, desktop: true },
  { id: "blocked", kind: "set", icon: "ban", href: "/settings/blocked", control: chevron, desktop: true },
  { id: "notifSettings", kind: "set", icon: "bell", href: "/settings/notifications", control: chevron, desktop: true },
  { id: "dnd", kind: "set", icon: "moon", href: "/settings/notifications", control: { t: "switch", key: "dnd" }, desktop: true },
  { id: "liveToast", kind: "set", icon: "bell", href: "/settings/notifications", control: { t: "switch", key: "liveToast" }, desktop: true },
  { id: "muted", kind: "set", icon: "bell-off", href: "/settings/notifications", control: chevron, desktop: true },
  { id: "snoozed", kind: "set", icon: "clock", href: "/settings/notifications", control: chevron, desktop: true },
  { id: "callPrivacy", kind: "set", icon: "phone", href: "/settings/calls", control: { t: "value", key: "callPrivacy" }, desktop: true },
  { id: "theme", kind: "set", icon: "palette", href: "/settings/preferences", control: { t: "seg", key: "theme" }, desktop: true },
  { id: "language", kind: "set", icon: "languages", href: "/settings/preferences", control: { t: "seg", key: "language" }, desktop: true },
  { id: "apiKeys", kind: "set", icon: "key-round", href: "/settings/developer/api", control: chevron, desktop: true },
  { id: "telegram", kind: "set", icon: "send", href: "/settings/developer/telegram", control: chevron, desktop: true },
  { id: "extension", kind: "set", icon: "plug", href: "/settings/developer/extension", control: chevron, desktop: true },
  { id: "aiTools", kind: "set", icon: "bot", href: "/settings/developer/ai", control: chevron, desktop: true },
  { id: "terms", kind: "set", icon: "file-text", href: "/terms", control: chevron, desktop: true },
  { id: "privacyPolicy", kind: "set", icon: "shield-check", href: "/privacy", control: chevron, desktop: true },
  { id: "deleteAccount", kind: "set", icon: "trash-2", href: "/settings/danger", control: { t: "danger" }, desktop: true },
];

/** «Sık kullanılan ayarlar» (arama kutusu odaktayken, boşken). */
export const FREQUENT_SETTING_IDS: readonly string[] = ["presence", "dnd", "theme", "language"];

/** Odaktaki boş görünümdeki «Neleri arayabilirsin» karoları: kimlik → örnek sorgu. */
export const SEARCHABLE_HINTS: readonly { id: string; icon: string; query: string }[] = [
  { id: "notifications", icon: "bell", query: "bildirim" },
  { id: "privacy", icon: "lock", query: "gizlilik" },
  { id: "developer", icon: "key-round", query: "api" },
  { id: "appearance", icon: "palette", query: "tema" },
];

/** Küçük harfe `tr` yerel ayarıyla çevirir ve çevresindeki boşluğu atar. */
export function normalizeQuery(query: string): string {
  return query.toLocaleLowerCase("tr").trim().replace(/\s+/g, " ");
}

/** Sorgudaki sözcükler (boşsa boş dizi). */
export function queryWords(query: string): string[] {
  const q = normalizeQuery(query);
  return q ? q.split(" ") : [];
}

export interface Searchable {
  label: string;
  path: string;
  kw: string;
}

/** Her sorgu sözcüğü `label + path + kw` içinde geçiyor mu. */
export function matchesQuery(item: Searchable, query: string): boolean {
  const words = queryWords(query);
  if (words.length === 0) return false;
  const hay = `${item.label} ${item.path} ${item.kw}`.toLocaleLowerCase("tr");
  return words.every((word) => hay.includes(word));
}

/** Eşleşenleri verilen sırada döndürür (sıra: önce başlığı eşleşenler, kendi içinde dizin sırası). */
export function searchItems<T extends Searchable>(items: readonly T[], query: string): T[] {
  const words = queryWords(query);
  if (words.length === 0) return [];
  const matched = items.filter((item) => matchesQuery(item, query));
  const inLabel = (item: T) => {
    const label = item.label.toLocaleLowerCase("tr");
    return words.every((word) => label.includes(word));
  };
  return [...matched.filter(inLabel), ...matched.filter((item) => !inLabel(item))];
}

export interface HighlightPart {
  text: string;
  match: boolean;
}

/** Metni sorgu sözcüklerinin geçtiği yerlerden böler (örtüşenler birleştirilir). Uzunluk değişirse (nadir yerel ayar farkı) tek parça döner. */
export function highlightParts(text: string, query: string): HighlightPart[] {
  const words = queryWords(query);
  if (words.length === 0 || !text) return [{ text, match: false }];
  const lower = text.toLocaleLowerCase("tr");
  if (lower.length !== text.length) return [{ text, match: false }];
  const marks: [number, number][] = [];
  for (const word of words) {
    let from = 0;
    for (;;) {
      const at = lower.indexOf(word, from);
      if (at < 0) break;
      marks.push([at, at + word.length]);
      from = at + word.length;
    }
  }
  if (marks.length === 0) return [{ text, match: false }];
  marks.sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const mark of marks) {
    const last = merged[merged.length - 1];
    if (last && mark[0] <= last[1]) last[1] = Math.max(last[1], mark[1]);
    else merged.push([mark[0], mark[1]]);
  }
  const parts: HighlightPart[] = [];
  let cursor = 0;
  for (const [start, end] of merged) {
    if (start > cursor) parts.push({ text: text.slice(cursor, start), match: false });
    parts.push({ text: text.slice(start, end), match: true });
    cursor = end;
  }
  if (cursor < text.length) parts.push({ text: text.slice(cursor), match: false });
  return parts;
}

// ---------------------------------------------------------------------------------------------------------------------------------------------
// Son aramalar
// ---------------------------------------------------------------------------------------------------------------------------------------------

export const RECENT_SEARCH_LIMIT = 5;
export const RECENT_SEARCH_MAX_LENGTH = 40;

/** `localStorage` metnini okur; bozuksa boş liste. */
export function parseRecentSearches(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return [];
    const out: string[] = [];
    for (const item of value) {
      if (typeof item !== "string") continue;
      const clean = item.trim().slice(0, RECENT_SEARCH_MAX_LENGTH);
      if (clean && !out.some((existing) => normalizeQuery(existing) === normalizeQuery(clean))) out.push(clean);
      if (out.length === RECENT_SEARCH_LIMIT) break;
    }
    return out;
  } catch {
    return [];
  }
}

/** Yeni sorguyu başa ekler; aynısı (harf farkıyla) yeniden eklenmez ama başa taşınır; en çok 5. Çok kısa sorgu (<2) kaydedilmez. */
export function pushRecentSearch(list: readonly string[], query: string): string[] {
  const clean = query.trim().replace(/\s+/g, " ").slice(0, RECENT_SEARCH_MAX_LENGTH);
  if (clean.length < 2) return [...list];
  const key = normalizeQuery(clean);
  return [clean, ...list.filter((item) => normalizeQuery(item) !== key)].slice(0, RECENT_SEARCH_LIMIT);
}
