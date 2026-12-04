import type { ProjectDetail } from "./supabase/team-projects.ts";

/**
 * Proje ana ekranındaki dosya listesinin saf kuralları (docs/history/523-*): son değişiklik zamanı, sıralama, arama.
 * Arayüz `features/teams/project/project-files-list.tsx`'tedir.
 */
export type ProjectFileSort = "updated" | "name";

/** Dosyanın son değişikliği = ana alanı + panolarının en yeni `updatedAt`'i (sunucu bunu öğe değişikliğini katarak verir); zaman yoksa null. */
export function fileUpdatedAt(detail: Pick<ProjectDetail, "areas">, fileId: string): string | null {
  const times = (detail.areas ?? []).filter((area) => area.fileId === fileId && area.updatedAt).map((area) => area.updatedAt as string);
  return times.length > 0 ? times.reduce((a, b) => (a > b ? a : b)) : null;
}

/** `updated`: en yeni üstte, zamanı olmayan sona; `name`: ada göre (aksan/harf duyarsız). Eşitlikte girdi sırası (sunucu sırası) korunur. */
export function sortProjectFiles<T extends { title: string; updatedAt: string | null }>(rows: T[], sort: ProjectFileSort): T[] {
  const indexed = rows.map((row, index) => ({ row, index }));
  indexed.sort((a, b) => {
    if (sort === "name") return a.row.title.localeCompare(b.row.title, undefined, { sensitivity: "base" }) || a.index - b.index;
    const x = a.row.updatedAt ?? "";
    const y = b.row.updatedAt ?? "";
    if (x === y) return a.index - b.index;
    if (!x) return 1;
    if (!y) return -1;
    return x < y ? 1 : -1;
  });
  return indexed.map((entry) => entry.row);
}

/** Başlıkta büyük/küçük harf ve aksan duyarsız içerir; boş sorgu her şeyi eşler. */
export function matchesFileQuery(title: string, query: string): boolean {
  const norm = (value: string) => value.toLocaleLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  const needle = norm(query.trim());
  return needle === "" || norm(title).includes(needle);
}

/** Onay çubuğu: onaylı / bekleyen paylar (bekleyen yalnız lider için bilinir). */
export function reviewShares(total: number, pending: number): { approved: number; pending: number } {
  const p = Math.min(Math.max(pending, 0), Math.max(total, 0));
  return { approved: Math.max(total - p, 0), pending: p };
}
