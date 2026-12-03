import { announceNotice } from "@/lib/app-notice";
import type { TranslationKey } from "@/lib/i18n/translations";
import { translateForRuntime } from "@/lib/i18n/runtime";

/**
 * Veritabanının bilerek fırlattığı kısa kodlar (`raise exception 'rate_limit'` vb., docs/history/224-*) kullanıcıya ham kod olarak
 * değil, o anki dilde okunur bir cümleyle görünür. Tek yerde yapılır: her istemci çağrısı `error.message`'ı olduğu gibi gösterse de
 * (ya da yutsa da) kullanıcı doğru cümleyi görür.
 */
const SERVER_ERROR_KEYS: Record<string, TranslationKey> = {
  rate_limit: "error.rateLimit",
  interaction_blocked: "error.interactionBlocked",
  self_like_not_allowed: "error.selfLike",
  report_duplicate: "error.reportDuplicate",
  // "Çalıştı mı?" oyu (docs/history/296-*)
  self_vote_not_allowed: "error.selfVote",
  copy_required: "error.copyRequired",
  use_required: "error.useRequired",
  // Yorum eki (docs/history/308-*): içerik artık herkese açık/yayında değil
  attachment_not_public: "error.attachmentNotPublic",
  // Kişisel API anahtarları (docs/history/314-*)
  token_limit: "error.apiTokenLimit",
  invalid_name: "error.apiTokenName",
  invalid_scope: "error.apiTokenScope",
  invalid_expiry: "error.apiTokenExpiry",
  // Telegram botu (docs/history/323-*)
  link_limit: "error.telegramLinkLimit",
  // Ekibe özgü içerik (docs/history/376-*)
  team_content_not_shareable: "error.teamContentNotShareable",
  team_content_immutable: "error.teamContentImmutable",
  // Yorum sabitleme (docs/history/385-*)
  pin_not_allowed: "error.pinNotAllowed",
  pin_top_level_only: "error.pinTopLevelOnly",
  // Ortak koleksiyon (docs/history/386-*)
  collection_not_found: "error.collectionNotFound",
  collection_system: "error.collectionSystem",
  collection_has_unshareable_items: "error.collectionHasUnshareable",
  collection_not_shared: "error.collectionNotShared",
  collection_user_not_found: "error.collectionUserNotFound",
  collection_self_invite: "error.collectionSelfInvite",
  collection_already_member: "error.collectionAlreadyMember",
  collection_invite_exists: "error.collectionInviteExists",
  collection_invite_not_found: "error.collectionInviteNotFound",
  collection_member_limit: "error.collectionMemberLimit",
  collection_joined_limit: "error.collectionJoinedLimit",
  collection_owner_cannot_leave: "error.collectionOwnerCannotLeave",
  collection_item_not_shareable: "error.collectionItemNotShareable",
  collection_follow_member: "error.collectionFollowMember",
  // Skill paketi (docs/history/389-*)
  skill_too_many_files: "error.skillTooManyFiles",
  skill_files_too_large: "error.skillFilesTooLarge",
  skill_quota_exceeded: "error.skillQuotaExceeded",
  skill_too_many_tags: "error.skillTooManyTags",
  skill_too_many_relations: "error.skillTooManyRelations",
  skill_relation_not_public: "error.skillRelationNotPublic",
  skill_version_invalid: "error.skillVersionInvalid",
  skill_version_exists: "error.skillVersionExists",
  skill_version_not_newer: "error.skillVersionNotNewer",
  skill_changelog_required: "error.skillChangelogRequired",
  skill_publish_rate_limit: "error.skillPublishRateLimit",
  skill_not_found: "error.skillNotFound",
  skill_version_immutable: "error.skillVersionImmutable",
  skill_publish_via_edge: "error.skillPublishViaEdge",
  skill_secret_found: "error.skillSecretFound",
  // İstek yanıtlarında Üste çıkar + seçim notu (docs/history/497-*)
  boost_limit: "error.boostLimit",
  self_boost_not_allowed: "error.selfBoost",
  request_owner_cannot_boost: "error.requestOwnerBoost",
  note_too_long: "error.selectionNoteTooLong",
  // Profilde sabitle (docs/history/480-*)
  pin_limit: "error.profilePinLimit",
  // Prompt Compare (docs/history/491-*)
  compare_forbidden: "error.compareForbidden",
  compare_version_not_found: "error.compareVersionNotFound",
  compare_merge_not_owned: "error.compareMergeNotOwned",
  comparison_limit: "error.comparisonLimit",
};

/** Hata zaten kendi ekranında (ör. şikâyet penceresi) gösterildiğinden ayrıca toast çıkmayan kodlar. */
const INLINE_ONLY = new Set(["report_duplicate", "self_vote_not_allowed", "boost_limit", "self_boost_not_allowed", "request_owner_cannot_boost", "note_too_long", "copy_required", "use_required", "attachment_not_public", "token_limit", "link_limit", "invalid_name", "invalid_scope", "invalid_expiry", "pin_not_allowed", "pin_top_level_only", ...Object.keys(SERVER_ERROR_KEYS).filter((code) => code.startsWith("collection_") || code.startsWith("skill_") || code.startsWith("compar"))]);

export function friendlyServerMessage(code: unknown): string | null {
  if (typeof code !== "string") return null;
  const key = SERVER_ERROR_KEYS[code];
  return key ? translateForRuntime(key) : null;
}

/** `createClient({ global: { fetch } })` için: yalnız PostgREST (`/rest/v1/`) hata gövdelerindeki bilinen kodları çevirir. */
export function friendlyServerErrors(baseFetch: typeof fetch): typeof fetch {
  return async (input, init) => {
    const response = await baseFetch(input, init);
    if (response.ok || response.status < 400 || response.status >= 500) return response;
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (!url.includes("/rest/v1/")) return response;
    try {
      const body = (await response.clone().json()) as { message?: unknown } | null;
      const friendly = friendlyServerMessage(body?.message);
      if (!friendly) return response;
      if (!INLINE_ONLY.has(String(body?.message)) && !url.includes("/rest/v1/reports") && !url.includes("/rpc/submit_report")) announceNotice(friendly);
      const headers = new Headers(response.headers);
      headers.delete("content-length");
      return new Response(JSON.stringify({ ...body, message: friendly }), { status: response.status, statusText: response.statusText, headers });
    } catch {
      return response;
    }
  };
}

/**
 * Yeni eklenen, İSTEĞE BAĞLI sütunlar (docs/history/226-*): istemci bunları seçer ama sütun henüz canlıda yoksa (migration gecikti ya da
 * geri alındı) PostgREST tüm isteği 400 (`42703`) ile reddeder ve site açılmaz. Bu sütunlar için istek, sütun çıkarılarak BİR kez
 * yeniden denenir; sütun o oturumda bir daha seçilmez. Yalnız burada listelenen, yokluğu işlevi bozmayan (rozet gibi) sütunlar için —
 * zorunlu bir sütunu listeye ekleme, sessizce `undefined` döner. Yeni bir isteğe bağlı sütun eklenince buraya da ekle.
 */
const OPTIONAL_COLUMNS = [
  "is_demo", "flow_show_io", "flow_show_links", "flow_show_relations", "source_workflow_id", "source_step_id", "source_role", "source_step_no", "locked", "data", "reaction", "approved_at", "approved_by", "review_requested_at", "review_requested_by", "community_id", "team_id", "team_project_id", "team_file_id", "rev_state", "rev_note", "rev_submitted_at", "rev_decided_at", "rev_unit", "file_item_id",
  // Yorum medyası/eki (docs/history/308-*): sütunlar yoksa yorumlar yine açılır, yalnız ek görünmez.
  "media_kind", "media_ref", "media_width", "media_height", "attach_type", "attach_id",
  // Yorum sabitleme (docs/history/385-*): sütun yoksa yorumlar yine açılır (sıralamadaki `pinned_at` da düşer), yalnız sabit yorum görünmez.
  "pinned_at",
  // Ortak koleksiyon (docs/history/386-*): sütunlar yoksa koleksiyonlar yine açılır, yalnız "Ortak" etiketi ve ekleyen görünmez.
  "is_shared", "member_count", "added_by",
  // Skill kapak görseli (docs/history/399-*): sütun yoksa Skill yine açılır, yalnız kapak görünmez.
  "cover_path",
  // Topluluk alanı (docs/history/426-*): sütun yoksa topluluk yine açılır, yalnız konu etiketi görünmez.
  "domain",
  // Üye daveti (docs/history/514-*): sütun yoksa davetler yine okunur, yalnız "kabul = istek" ipucu görünmez.
  "requires_approval",
  // Bildirim standardı Faz 2 (docs/history/486-*): sütun yoksa üyelik yine okunur, yalnız "Bahsetmeler/Tüm mesajlar" düzeyi varsayılan görünür.
  "chat_notify_level",
  // İstek sahibinin seçim notu (docs/history/497-*): sütun yoksa istek yine açılır, yalnız not görünmez.
  "selection_note",
] as const;
const missingOptional = new Set<string>();

function stripColumn(select: string, column: string): string {
  return select.replace(new RegExp(`\\s*,\\s*${column}\\b`, "g"), "").replace(new RegExp(`\\b${column}\\s*,\\s*`, "g"), "");
}

function withoutMissingColumns(url: string): string {
  if (missingOptional.size === 0 || !url.includes("/rest/v1/")) return url;
  const parsed = new URL(url);
  const select = parsed.searchParams.get("select");
  if (!select) return url;
  let next = select;
  for (const column of missingOptional) next = stripColumn(next, column);
  // Sıralama listesindeki eksik sütun da düşer (`order=pinned_at.desc.nullslast,created_at.desc`).
  const order = parsed.searchParams.get("order");
  let nextOrder = order;
  if (order) {
    const kept = order.split(",").filter((part) => ![...missingOptional].some((column) => part.startsWith(`${column}.`)));
    nextOrder = kept.join(",");
  }
  if (next === select && nextOrder === order) return url;
  parsed.searchParams.set("select", next);
  if (order) {
    if (nextOrder) parsed.searchParams.set("order", nextOrder);
    else parsed.searchParams.delete("order");
  }
  return parsed.toString();
}

function requestUrl(input: RequestInfo | URL): string {
  return typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
}

export function tolerateMissingOptionalColumns(baseFetch: typeof fetch): typeof fetch {
  return async (input, init) => {
    const url = requestUrl(input);
    const method = (init?.method ?? (typeof input === "object" && "method" in input ? input.method : "GET")).toUpperCase();
    const adjusted = withoutMissingColumns(url);
    const send = (target: string) => baseFetch(typeof input === "string" || input instanceof URL ? target : new Request(target, input), init);
    const response = await send(adjusted);
    if (response.status !== 400 || method !== "GET" || !adjusted.includes("/rest/v1/")) return response;
    try {
      const body = (await response.clone().json()) as { code?: string; message?: string } | null;
      if (body?.code !== "42703") return response;
      const column = OPTIONAL_COLUMNS.find((c) => new RegExp(`\\b${c}\\b`).test(body.message ?? ""));
      if (!column) return response;
      missingOptional.add(column);
      const retry = withoutMissingColumns(adjusted);
      return retry === adjusted ? response : await send(retry);
    } catch {
      return response;
    }
  };
}
