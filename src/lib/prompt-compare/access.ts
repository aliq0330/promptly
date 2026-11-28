/**
 * Prompt Compare — kim hangi promptu karşılaştırabilir (docs/history/490-*). Kural veritabanındaki `prompt_comparison_items` korumasıyla
 * AYNIDIR (`20261227100000_prompt_comparisons.sql`); istemci tek koruma değildir, bu yalnız erken ve anlaşılır hata içindir.
 *
 *   * herkese açık + yayında + topluluğa/ekibe özgü olmayan → herkes
 *   * kendi promptu (taslak ve "Sadece ben" dahil) → sahibi
 *   * başkasının özel/taslak promptu, topluluğa/ekibe özgü içerik, silinmiş içerik → hayır
 */
export interface ComparablePromptShape {
  authorId: string;
  status: "draft" | "published";
  visibility: "public" | "private" | string;
  deletedAt: string | null;
  communityId?: string | null;
  teamFileId?: string | null;
}

export type CompareDenied = "deleted" | "scoped" | "forbidden";
export type CompareAccess = { ok: true } | { ok: false; reason: CompareDenied };

export function comparePromptAccess(prompt: ComparablePromptShape, userId: string | null): CompareAccess {
  if (prompt.deletedAt) return { ok: false, reason: "deleted" };
  if (prompt.communityId || prompt.teamFileId) return { ok: false, reason: "scoped" };
  if (userId && prompt.authorId === userId) return { ok: true };
  if (prompt.status === "published" && prompt.visibility === "public") return { ok: true };
  return { ok: false, reason: "forbidden" };
}
