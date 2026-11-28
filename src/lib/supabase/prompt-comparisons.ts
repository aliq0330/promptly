import { supabase } from "./client";
import { fetchPromptById } from "./prompts";
import { fetchVersionsForPrompt } from "./prompt-versions";
import { fetchDnaSections } from "./prompt-dna";
import { fetchVariablesForPrompt } from "./prompt-variables";
import { comparePromptAccess, type CompareDenied } from "@/lib/prompt-compare/access";
import type { DnaSection } from "@/lib/prompt-dna/types";
import type { Prompt, PromptVariable, PromptVersion } from "@/types";

/**
 * Prompt Compare veri katmanı (docs/history/491-*). Yeni bir prompt/sürüm/DNA okuması YOK: mevcut `fetchPromptById`, `fetchVersionsForPrompt`,
 * `fetchDnaSections` ve `fetchVariablesForPrompt` birleştirilir. Kayıtlı oturum yalnız REFERANS tutar (`prompt_comparisons` + `prompt_comparison_items`);
 * prompt metni hiçbir yerde kopyalanmaz.
 */

export type ComparableResult =
  | { status: "ok"; prompt: Prompt }
  /** RLS satırı göstermedi (başkasının özel promptu) ya da prompt yok: ikisi dışarıdan ayırt edilemez, aynı hata gösterilir. */
  | { status: "unavailable" }
  | { status: "denied"; reason: CompareDenied };

/** Bir promptu karşılaştırma için okur; erişim kuralı `comparePromptAccess` (veritabanındaki korumayla aynı). */
export async function fetchComparablePrompt(id: string, userId: string | null): Promise<ComparableResult> {
  const prompt = await fetchPromptById(id);
  if (!prompt) return { status: "unavailable" };
  const access = comparePromptAccess(
    { authorId: prompt.author.id, status: prompt.status, visibility: prompt.visibility, deletedAt: prompt.deletedAt, communityId: prompt.communityId, teamFileId: prompt.teamFileId },
    userId,
  );
  return access.ok ? { status: "ok", prompt } : { status: "denied", reason: access.reason };
}

export interface PromptCompareDetails {
  versions: PromptVersion[];
  dna: DnaSection[];
  variables: PromptVariable[];
}

/** Karşılaştırmanın ihtiyaç duyduğu ek veriler (hepsi yumuşak başarısız: eksikse boş liste). */
export async function fetchCompareDetails(promptId: string): Promise<PromptCompareDetails> {
  const [versions, dna, variables] = await Promise.all([fetchVersionsForPrompt(promptId), fetchDnaSections(promptId), fetchVariablesForPrompt(promptId)]);
  return { versions, dna, variables };
}

// ----------------------------------------------------------------- oturumlar ----

export type ComparisonKind = "difference" | "versions" | "outputs" | "dna";

export interface ComparisonItemRef {
  promptId: string;
  /** null = promptun güncel hâli. */
  versionNumber: number | null;
}

export interface SavedComparison {
  id: string;
  title: string;
  kind: ComparisonKind;
  items: ComparisonItemRef[];
  analysisKey: string | null;
  analysis: unknown | null;
  mergePromptId: string | null;
  createdAt: string;
  updatedAt: string;
}

interface ComparisonRow {
  id: string;
  title: string;
  kind: ComparisonKind;
  analysis: unknown | null;
  analysis_key: string | null;
  merge_prompt_id: string | null;
  created_at: string;
  updated_at: string;
  prompt_comparison_items?: { position: number; prompt_id: string; version_number: number | null }[] | null;
}

const COMPARISON_SELECT = "id, title, kind, analysis, analysis_key, merge_prompt_id, created_at, updated_at, prompt_comparison_items(position, prompt_id, version_number)";

function mapComparison(row: ComparisonRow): SavedComparison {
  const items = [...(row.prompt_comparison_items ?? [])].sort((a, b) => a.position - b.position).map((item) => ({ promptId: item.prompt_id, versionNumber: item.version_number }));
  return {
    id: row.id,
    title: row.title,
    kind: row.kind,
    items,
    analysisKey: row.analysis_key,
    analysis: row.analysis ?? null,
    mergePromptId: row.merge_prompt_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** Kişinin kendi kaydettiği karşılaştırmalar, en son güncellenen önce (RLS: yalnız kendi satırları; en çok 50). */
export async function fetchMyComparisons(): Promise<SavedComparison[]> {
  const { data, error } = await supabase.from("prompt_comparisons").select(COMPARISON_SELECT).order("updated_at", { ascending: false }).limit(50);
  if (error) throw new Error(error.message);
  return ((data ?? []) as unknown as ComparisonRow[]).map(mapComparison);
}

export async function fetchComparison(id: string): Promise<SavedComparison | null> {
  const { data, error } = await supabase.from("prompt_comparisons").select(COMPARISON_SELECT).eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  return data ? mapComparison(data as unknown as ComparisonRow) : null;
}

export interface SaveComparisonInput {
  /** Verilirse o karşılaştırma güncellenir, yoksa yenisi açılır. */
  id?: string | null;
  title: string;
  kind: ComparisonKind;
  items: ComparisonItemRef[];
  analysis?: unknown | null;
  analysisKey?: string | null;
  mergePromptId?: string | null;
}

/**
 * Karşılaştırmayı kaydeder: satır + (silip yeniden yazılan) en çok 3 referans. Kimlik istemcide üretilir (`INSERT … RETURNING` ile öğe
 * politikasının henüz görmediği satıra bağlanma tuzağı yok). Sunucu her öğede erişimi `prompt_comparison_items_guard` ile doğrular.
 */
export async function saveComparison(input: SaveComparisonInput): Promise<string> {
  const items = input.items.slice(0, 3);
  const id = input.id ?? crypto.randomUUID();
  const row = {
    title: input.title.trim().slice(0, 120),
    kind: input.kind,
    analysis: input.analysis ?? null,
    analysis_key: input.analysisKey ?? null,
    merge_prompt_id: input.mergePromptId ?? null,
  };
  if (input.id) {
    const { data, error } = await supabase.from("prompt_comparisons").update(row).eq("id", id).select("id").maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) throw new Error("comparison_not_found");
    const { error: clearError } = await supabase.from("prompt_comparison_items").delete().eq("comparison_id", id);
    if (clearError) throw new Error(clearError.message);
  } else {
    const { error } = await supabase.from("prompt_comparisons").insert({ id, ...row });
    if (error) throw new Error(error.message);
  }
  if (items.length > 0) {
    const { error } = await supabase
      .from("prompt_comparison_items")
      .insert(items.map((item, position) => ({ comparison_id: id, position, prompt_id: item.promptId, version_number: item.versionNumber })));
    if (error) {
      // Yarım kalan yeni karşılaştırma bırakılmaz (güncellemede eski satır korunur, öğeleri boş kalır ve kullanıcı tekrar kaydeder).
      if (!input.id) await supabase.from("prompt_comparisons").delete().eq("id", id);
      throw new Error(error.message);
    }
  }
  return id;
}

export async function deleteComparison(id: string): Promise<void> {
  const { error } = await supabase.from("prompt_comparisons").delete().eq("id", id);
  if (error) throw new Error(error.message);
}
