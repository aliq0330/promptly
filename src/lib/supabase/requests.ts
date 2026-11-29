import { removeStorageObjectsByUrl } from "./storage-cleanup";
import { normalizeToolRefs } from "@/lib/ai-tool-catalog";
import { supabase } from "./client";
import { fetchAllRows, OWNED_PAGE, type OwnedListFilter, type PagedResult } from "./paged";
import { withoutBlocked } from "./blocked-users";
import { applyKeysetCursor, nextCursorFrom, type KeysetCursor } from "./pagination";
import { resizeImageToBlob } from "@/lib/utils";
import { translateForRuntime } from "@/lib/i18n/runtime";
import { normalizeLegacyContentType, sanitizeTaxonomy } from "@/lib/content-taxonomy";
import { sanitizeSearchText, taxonomyColumns, type ContentSearchFilters } from "./taxonomy-query";
import { orderByIds, searchContentIds, type SearchCursor, type SearchPage } from "./search";
import { mapProfileRow, type ProfileRow } from "./mappers";
import { resolveMediaInputs, type MediaInput } from "./media-input";
import type { ContentVisibility, PromptContentType, PromptMedia, PromptRequest, PromptRequestStatus, Tag } from "@/types";

/**
 * Hand-written mirror of the `public.prompt_requests` row shape — see
 * supabase/migrations/20260919120200_prompts_and_requests.sql. Kept in
 * sync by hand, same as prompts.ts's PromptRow.
 */
export interface RequestRow {
  id: string;
  title: string;
  description: string;
  creative_direction: string | null;
  preferred_tool: string | null;
  tools: string[] | null;
  content_type: string | null;
  category: string | null;
  subcategory: string | null;
  reference_image_url: string | null;
  reference_image_width: number | null;
  reference_image_height: number | null;
  status: PromptRequestStatus;
  selected_response_prompt_id: string | null;
  selection_note?: string | null;
  response_count: number;
  like_count: number;
  quote_count?: number | null;
  comment_count: number;
  created_at: string;
  deleted_at: string | null;
  is_draft: boolean;
  visibility: "public" | "private";
  community_id?: string | null;
  team_file_id?: string | null;
  profiles: ProfileRow;
  prompt_request_tags: { tags: { slug: string; label: string } }[];
  prompt_request_media: { id: string; url: string; width: number; height: number; alt: string | null; position: number }[];
}

export const REQUEST_SELECT = `
  id, title, description, creative_direction, preferred_tool, tools, content_type, category, subcategory,
  reference_image_url, reference_image_width, reference_image_height,
  status, selected_response_prompt_id, selection_note, response_count, like_count, comment_count, quote_count, created_at, deleted_at, is_draft, visibility, community_id, team_file_id,
  profiles:author_id ( id, username, display_name, avatar_url, cover_url, bio, website, follower_count, following_count, created_at, interests, is_demo ),
  prompt_request_tags ( tags ( slug, label ) ),
  prompt_request_media ( id, url, width, height, alt, position )
`;

/**
 * Excludes a soft-deleted request (`deleted_at` set — see
 * 20260919350000_request_safe_delete.sql) from normal listings, mirroring
 * `filterNotDeleted()` in prompts.ts. Deliberately NOT applied to
 * `fetchRequestById` — a direct link must still resolve the row so
 * `LocalRequestView` can render its honest "Bu istek silindi" placeholder
 * instead of a generic "not found".
 */
function filterNotDeleted(requests: PromptRequest[]): PromptRequest[] {
  return requests.filter((request) => !request.deletedAt && !request.isDraft);
}

export function mapRequestRow(row: RequestRow): PromptRequest {
  const tags: Tag[] = (row.prompt_request_tags ?? []).map((rt) => ({ slug: rt.tags.slug, label: rt.tags.label }));
  const media: PromptMedia[] =
    (row.prompt_request_media ?? []).length > 0
      ? row.prompt_request_media
          .slice()
          .sort((a, b) => a.position - b.position)
          .map((m) => ({ id: m.id, url: m.url, width: m.width, height: m.height, alt: m.alt ?? row.title }))
      : row.reference_image_url
        ? [
            {
              id: `${row.id}-reference`,
              url: row.reference_image_url,
              width: row.reference_image_width ?? 0,
              height: row.reference_image_height ?? 0,
              alt: row.title,
            },
          ]
        : [];
  // Rows written before the 4-type taxonomy may still say code/music — read them as their new type.
  const legacy = row.content_type ? normalizeLegacyContentType(row.content_type) : null;
  return {
    id: row.id,
    author: mapProfileRow(row.profiles),
    title: row.title,
    description: row.description,
    creativeDirection: row.creative_direction ?? "",
    preferredTool: row.preferred_tool,
    tools: normalizeToolRefs(row.tools),
    contentType: legacy?.contentType,
    ...(legacy ? sanitizeTaxonomy(legacy.contentType, row.category ?? legacy.category, row.subcategory) : { category: null, subcategory: null }),
    media,
    referenceImage: media[0],
    tags,
    status: row.status,
    responseCount: row.response_count,
    likeCount: row.like_count,
    quoteCount: row.quote_count ?? 0,
    commentCount: row.comment_count,
    createdAt: row.created_at,
    selectedResponsePromptId: row.selected_response_prompt_id ?? undefined,
    selectionNote: row.selection_note ?? undefined,
    deletedAt: row.deleted_at,
    isDraft: row.is_draft ?? false,
    visibility: row.visibility ?? "public",
    communityId: row.community_id ?? null,
    teamFileId: row.team_file_id ?? null,
  };
}

export interface RequestsPage {
  items: PromptRequest[];
  nextCursor: KeysetCursor | null;
}

/**
 * Most recent requests (any status), keyset-paginated by `created_at`/`id` —
 * the real "Daha fazla yükle" source behind `/requests`'s browse view (and
 * the feed/discover pages' initial, unfiltered load). See `prompts.ts`'s
 * `fetchRecentPublishedPrompts` for why `nextCursor` is derived from the raw
 * DB rows rather than from `items.length`.
 */
export async function fetchRecentRequests(limit = 24, cursor?: KeysetCursor): Promise<RequestsPage> {
  try {
    const request = applyKeysetCursor(
      supabase
        .from("prompt_requests")
        .select(REQUEST_SELECT)
        .is("community_id", null)
        .is("team_file_id", null)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(limit),
      "created_at",
      cursor,
    );
    const { data, error } = await request;
    if (error) {
      console.error("fetchRecentRequests", error);
      return { items: [], nextCursor: null };
    }
    const rows = (data ?? []) as unknown as RequestRow[];
    const items = await withoutBlocked(filterNotDeleted(rows.map(mapRequestRow)), (r) => r.author.id);
    return { items, nextCursor: nextCursorFrom(rows, limit, (row) => row.created_at) };
  } catch (err) {
    console.error("fetchRecentRequests", err);
    return { items: [], nextCursor: null };
  }
}

/** Requests by id (any order), for the home feed's server-chosen page. */
export async function fetchRequestsByIds(ids: string[]): Promise<PromptRequest[]> {
  if (ids.length === 0) return [];
  const { data, error } = await supabase.from("prompt_requests").select(REQUEST_SELECT).in("id", ids);
  if (error) throw new Error(error.message);
  return withoutBlocked(filterNotDeleted(((data ?? []) as unknown as RequestRow[]).map(mapRequestRow)), (r) => r.author.id);
}

/** Requests related to `requestId` (`public.related_requests`): shared tags first, then same category; visible requests only. Throws on failure — the caller hides the block. */
export async function fetchRelatedRequests(requestId: string, limit = 4): Promise<PromptRequest[]> {
  const { data, error } = await supabase.rpc("related_requests", { p_request_id: requestId, p_limit: limit });
  if (error) throw new Error(error.message);
  const ids = ((data ?? []) as { id: string }[]).map((row) => row.id);
  return orderByIds(await fetchRequestsByIds(ids), ids);
}

/** Search over real requests — title, description and the creative direction — one keyset page at a time (`public.search_content`). */
export async function searchRequestsPage(query: string, filters: ContentSearchFilters = {}, limit = 40, cursor?: SearchCursor | null): Promise<SearchPage<PromptRequest>> {
  try {
    const page = await searchContentIds("request", query, filters, limit, cursor);
    return { items: orderByIds(await fetchRequestsByIds(page.ids), page.ids), nextCursor: page.nextCursor };
  } catch (err) {
    console.error("searchRequestsPage", err);
    return { items: [], nextCursor: null };
  }
}

/** First page only — for pickers that never page. */
export async function searchRequests(query: string, filters: ContentSearchFilters = {}, limit = 40): Promise<PromptRequest[]> {
  return (await searchRequestsPage(query, filters, limit)).items;
}

/** A single request by id — for a direct link that fell outside the recent-requests batch above. */
export async function fetchRequestById(id: string): Promise<PromptRequest | null> {
  try {
    const { data, error } = await supabase.from("prompt_requests").select(REQUEST_SELECT).eq("id", id).maybeSingle();
    if (error || !data) return null;
    return mapRequestRow(data as unknown as RequestRow);
  } catch (err) {
    console.error("fetchRequestById", err);
    return null;
  }
}

/**
 * One page of a person's requests (profile "İstekler", "İçeriklerim"), newest first by default; sort / visibility / search are query conditions and
 * the total is counted with the first page (docs/history/254-*, 255-*). Throws on failure so the screen can offer a retry.
 */
export async function fetchRequestsByAuthorPage(authorId: string, filter: OwnedListFilter = {}, offset = 0, limit = OWNED_PAGE): Promise<PagedResult<PromptRequest>> {
  const text = sanitizeSearchText(filter.search ?? "");
  let request = supabase
    .from("prompt_requests")
    .select(REQUEST_SELECT, offset === 0 ? { count: "exact" } : undefined)
    .eq("author_id", authorId)
    .is("community_id", null)
    .is("team_file_id", null)
    .is("deleted_at", null)
    .eq("is_draft", false);
  if (filter.visibility && filter.visibility !== "all") request = request.eq("visibility", filter.visibility);
  if (text) request = request.or(`title.ilike.%${text}%,description.ilike.%${text}%,creative_direction.ilike.%${text}%`);
  const sort = filter.sort ?? "newest";
  request = sort === "most-liked" ? request.order("like_count", { ascending: false }).order("created_at", { ascending: false }) : request.order("created_at", { ascending: sort === "oldest" });
  const { data, count, error } = await request.order("id", { ascending: sort === "oldest" }).range(offset, offset + limit - 1);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as unknown as RequestRow[];
  return { items: rows.map(mapRequestRow), total: offset === 0 ? (count ?? null) : null, nextOffset: rows.length === limit ? offset + limit : null };
}

/**
 * Every real request by one author, newest-first — for that profile's
 * own "Prompt İstekleri" section. Requests have no draft/private concept
 * (unlike prompts) — every request is always fully public per Bölüm 19's
 * RLS ("Requests are publicly readable"), so this is safe to call for any
 * profile, not just the viewer's own.
 */
export async function fetchRequestsByAuthor(authorId: string): Promise<PromptRequest[]> {
  try {
    // Every row, a page at a time (PostgREST stops at 1000 per request).
    const { rows } = await fetchAllRows((from, to) =>
      supabase
        .from("prompt_requests")
        .select(REQUEST_SELECT)
        .eq("author_id", authorId)
        .is("community_id", null)
        .is("team_file_id", null)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(from, to),
    );
    return filterNotDeleted((rows as unknown as RequestRow[]).map(mapRequestRow));
  } catch (err) {
    console.error("fetchRequestsByAuthor", err);
    return [];
  }
}

export interface CreateRealRequestInput {
  /** Topluluğa özgü içerik: yalnız YENİ kayıtta gönderilir (`?community=`); sunucu görünürlüğü private'a zorlar, taslağa ve sonradan değiştirmeye izin vermez. */
  communityId?: string | null;
  /** Ekibe özgü içerik: yalnız YENİ kayıtta gönderilir (`?teamFile=`); sunucu görünürlüğü private'a zorlar ve sonradan değiştirmeye izin vermez (`docs/history/376-*`). */
  teamFileId?: string | null;
  title: string;
  description: string;
  creativeDirection: string;
  contentType: PromptContentType;
  category?: string | null;
  subcategory?: string | null;
  preferredTool: string | null;
  tools?: string[];
  tags: Tag[];
  /** Per-tag source (`manual` | `automatic`), keyed by slug — see `CreateRealPromptInput.tagSources` (Bölüm 9.23). */
  tagSources?: Record<string, "manual" | "automatic">;
  /** Zero or more reference images, in the order the requester arranged them (mood-board style). */
  images: MediaInput[];
  /** "Herkese açık" (default) or "Sadece ben" (`prompt_requests.visibility`). */
  visibility?: ContentVisibility;
  /** Saves as a private draft (`is_draft = true`) instead of publishing. */
  isDraft?: boolean;
}

/**
 * Genuinely, permanently publishes a prompt request: a real row in
 * `public.prompt_requests` (plus `prompt_request_tags`), visible to every
 * visitor per Bölüm 19's RLS policies — not a mock array or localStorage.
 */
export async function createRealRequest(
  input: CreateRealRequestInput,
  authorId: string,
  authorProfile: PromptRequest["author"],
): Promise<PromptRequest> {
  // Generated client-side so the per-image storage path (`{requestId}-{n}`)
  // is already known before the row itself exists — same "id first, upload
  // second" pattern `createPromptResult`/`getOrCreateDirectConversation`
  // already use elsewhere in this codebase.
  const requestId = crypto.randomUUID();
  const resolved = await resolveMediaInputs(input.images, input.title, async (file, index) => {
    const resized = await resizeImageToBlob(file, 1000);
    const ext = resized.contentType === "image/png" ? "png" : "jpg";
    const path = `${authorId}/${requestId}-${index}.${ext}`;
    const { error: uploadError } = await supabase.storage
      .from("request-references")
      .upload(path, resized.blob, { contentType: resized.contentType, upsert: true });
    if (uploadError) throw new Error(uploadError.message);
    const { data: publicUrlData } = supabase.storage.from("request-references").getPublicUrl(path);
    return { url: publicUrlData.publicUrl, width: resized.width, height: resized.height };
  });

  const { data: inserted, error: insertError } = await supabase
    .from("prompt_requests")
    .insert({
      id: requestId,
      author_id: authorId,
      title: input.title.trim(),
      description: input.description.trim(),
      creative_direction: input.creativeDirection.trim() || null,
      preferred_tool: input.preferredTool,
      tools: input.tools ?? [],
      content_type: input.contentType,
      ...taxonomyColumns(input.contentType, input.category, input.subcategory),
      reference_image_url: resolved[0]?.url ?? null,
      reference_image_width: resolved[0]?.width ?? null,
      reference_image_height: resolved[0]?.height ?? null,
      is_draft: input.isDraft ?? false,
      visibility: input.visibility ?? "public",
      community_id: input.communityId ?? null,
      team_file_id: input.teamFileId ?? null,
    })
    .select("id, created_at")
    .single();

  if (insertError || !inserted) {
    throw new Error(insertError?.message ?? translateForRuntime("request.saveFailed"));
  }

  if (resolved.length > 0) {
    await supabase.from("prompt_request_media").insert(
      resolved.map((d, index) => ({
        request_id: requestId,
        url: d.url,
        width: d.width,
        height: d.height,
        alt: d.alt,
        position: index,
      })),
    );
  }

  if (input.tags.length > 0) {
    await supabase.from("prompt_request_tags").insert(
      input.tags.map((tag) => ({
        request_id: requestId,
        tag_slug: tag.slug,
        source: input.tagSources?.[tag.slug] ?? "manual",
      })),
    );
  }

  const media: PromptMedia[] = resolved.map((d, index) => ({ id: `${requestId}-media-${index}`, url: d.url, width: d.width, height: d.height, alt: d.alt }));

  return {
    id: requestId,
    author: authorProfile,
    title: input.title.trim(),
    description: input.description.trim(),
    creativeDirection: input.creativeDirection.trim(),
    preferredTool: input.preferredTool,
    tools: input.tools ?? [],
    contentType: input.contentType,
    ...sanitizeTaxonomy(input.contentType, input.category, input.subcategory),
    media,
    referenceImage: media[0],
    tags: input.tags,
    status: "open",
    responseCount: 0,
    likeCount: 0,
    commentCount: 0,
    createdAt: inserted.created_at,
    deletedAt: null,
    isDraft: input.isDraft ?? false,
    visibility: input.visibility ?? "public",
  };
}

export interface UpdateRealRequestInput {
  /** Taxonomy level(s) — `undefined` leaves the columns untouched, `null` clears them. `content_type` itself is never editable. */
  category?: string | null;
  subcategory?: string | null;
  title: string;
  description: string;
  creativeDirection: string;
  preferredTool: string | null;
  tools?: string[];
  tags: Tag[];
  tagSources?: Record<string, "manual" | "automatic">;
  /**
   * The full, final ordered set of reference images if the owner changed
   * anything about them — `undefined` leaves the existing media untouched.
   * Replace-all, same as `updateRealPrompt`'s own `images`.
   */
  images?: MediaInput[];
  /** `undefined` leaves the column untouched. */
  visibility?: ContentVisibility;
  /** Publishes a draft (`is_draft` → false) once everything else is saved; the database then restarts `created_at` and counts its tags. */
  publish?: boolean;
}

/**
 * Genuinely, permanently edits a real request the caller owns — the first
 * "edit an existing request" capability this app has ever had (Bölüm 21 Faz
 * 5/9.2 deliberately left this out; the "Prompt Değişken Sistemi" module
 * adds it for real). Deliberately narrow: `content_type`/`status`/
 * `selected_response_prompt_id` are never touched here — those have their
 * own dedicated, already-working flows (`updateRealRequestStatus`/
 * `selectRealRequestResponse`), and mixing them into a generic "edit" would
 * blur exactly the distinction CLAUDE.md's own `record_request_edit`
 * trigger is built to keep clean. Reference images (`images`) ARE editable
 * here, unlike before this content-type gained its own `prompt_request_
 * media` table. Ownership is verified by re-selecting the row after the
 * UPDATE, same as `updateRealPrompt` — a non-owner's call fails loudly
 * instead of RLS's silent 0-rows-affected.
 */
export async function updateRealRequest(requestId: string, authorId: string, input: UpdateRealRequestInput): Promise<PromptRequest> {
  const { data: updated, error: updateError } = await supabase
    .from("prompt_requests")
    .update({
      title: input.title.trim(),
      description: input.description.trim(),
      creative_direction: input.creativeDirection.trim() || null,
      preferred_tool: input.preferredTool,
      ...(input.tools === undefined ? {} : { tools: input.tools }),
      ...(input.category === undefined ? {} : { category: input.category, subcategory: input.subcategory ?? null }),
      ...(input.visibility === undefined ? {} : { visibility: input.visibility }),
    })
    .eq("id", requestId)
    .select("id")
    .maybeSingle();

  if (updateError) throw new Error(updateError.message);
  if (!updated) throw new Error(translateForRuntime("request.noEditPermission"));

  if (input.images) {
    const { data: oldMedia } = await supabase.from("prompt_request_media").select("url").eq("request_id", requestId);
    const stamp = Date.now();
    const resolved = await resolveMediaInputs(input.images, input.title, async (file, index) => {
      const resized = await resizeImageToBlob(file, 1000);
      const ext = resized.contentType === "image/png" ? "png" : "jpg";
      const path = `${authorId}/${requestId}-${stamp}-${index}.${ext}`;
      const { error: uploadError } = await supabase.storage
        .from("request-references")
        .upload(path, resized.blob, { contentType: resized.contentType, upsert: true });
      if (uploadError) throw new Error(uploadError.message);
      const { data: publicUrlData } = supabase.storage.from("request-references").getPublicUrl(path);
      return { url: publicUrlData.publicUrl, width: resized.width, height: resized.height };
    });
    await supabase.from("prompt_request_media").delete().eq("request_id", requestId);
    if (resolved.length > 0) {
      await supabase.from("prompt_request_media").insert(
        resolved.map((d, index) => ({
          request_id: requestId,
          url: d.url,
          width: d.width,
          height: d.height,
          alt: d.alt,
          position: index,
        })),
      );
    }
    await supabase
      .from("prompt_requests")
      .update({
        reference_image_url: resolved[0]?.url ?? null,
        reference_image_width: resolved[0]?.width ?? null,
        reference_image_height: resolved[0]?.height ?? null,
      })
      .eq("id", requestId);
    const kept = new Set(resolved.map((d) => d.url));
    await removeStorageObjectsByUrl(
      "request-references",
      ((oldMedia ?? []) as Array<{ url: string }>).map((m) => m.url).filter((u) => !kept.has(u)),
    );
  }

  await supabase.from("prompt_request_tags").delete().eq("request_id", requestId);
  if (input.tags.length > 0) {
    await supabase.from("prompt_request_tags").insert(
      input.tags.map((tag) => ({
        request_id: requestId,
        tag_slug: tag.slug,
        source: input.tagSources?.[tag.slug] ?? "manual",
      })),
    );
  }

  if (input.publish) {
    // Last on purpose: the publish trigger counts the tags written above.
    const { error: publishError } = await supabase.from("prompt_requests").update({ is_draft: false }).eq("id", requestId).eq("is_draft", true);
    if (publishError) throw new Error(publishError.message);
  }

  const fresh = await fetchRequestById(requestId);
  if (!fresh) throw new Error(translateForRuntime("request.updatedButReloadFailed"));
  return fresh;
}

/**
 * Genuinely, permanently opens/closes a real request MANUALLY (the
 * "İsteği kapat"/"Açık olarak işaretle" toggle) — distinct from a request
 * auto-closing because a response got selected (`selectRealRequestResponse`
 * below). Only ever called with `"open"`/`"closed"`, never `"answered"` —
 * the UI hides this toggle whenever a response is currently selected (see
 * `RequestDetailView`), and the database's own `prompt_requests_status_
 * shape` CHECK constraint (Bölüm 21 prompt-request hardening) would reject
 * an attempt to set `"closed"`/`"open"` while a selection still exists
 * anyway. `closed_by_owner` records that this was a deliberate manual
 * close, so that later selecting-then-clearing a response doesn't
 * accidentally reopen it (see the RPC below).
 */
export async function updateRealRequestStatus(
  requestId: string,
  status: Extract<PromptRequestStatus, "open" | "closed">,
): Promise<void> {
  // `.select()` so a silent RLS "0 rows affected" surfaces as an error
  // instead of the UI reporting success on an unchanged row.
  const { data, error } = await supabase
    .from("prompt_requests")
    .update({ status, closed_by_owner: status === "closed" })
    .eq("id", requestId)
    .select("id");
  if (error) throw new Error(error.message);
  if (!data || data.length === 0) throw new Error(translateForRuntime("request.noEditPermission"));
}

/** Genuinely, permanently deletes a real request the caller owns. */
export async function deleteRealRequest(requestId: string): Promise<void> {
  const [{ data: media }, { data: reqRow }] = await Promise.all([
    supabase.from("prompt_request_media").select("url").eq("request_id", requestId),
    supabase.from("prompt_requests").select("reference_image_url").eq("id", requestId).maybeSingle(),
  ]);
  const refUrls = [
    ...((media ?? []) as Array<{ url: string }>).map((m) => m.url),
    (reqRow as { reference_image_url: string | null } | null)?.reference_image_url,
  ];
  const { data, error } = await supabase.from("prompt_requests").delete().eq("id", requestId).select("id");
  if (error) throw new Error(error.message);
  if (data && data.length > 0) {
    await removeStorageObjectsByUrl("request-references", refUrls);
    return;
  }
  // A request with real answers is soft-deleted by a BEFORE DELETE trigger
  // (the DELETE itself reports 0 rows) — that's a success. Anything else
  // with 0 rows means RLS silently refused.
  const { data: remaining } = await supabase
    .from("prompt_requests")
    .select("id, deleted_at")
    .eq("id", requestId)
    .maybeSingle();
  if (remaining && !(remaining as { deleted_at: string | null }).deleted_at) {
    throw new Error(translateForRuntime("request.noEditPermission"));
  }
  // Soft-delete: referans görseller artık gösterilmiyor, dosyaları kaldır.
  await removeStorageObjectsByUrl("request-references", refUrls);
}

/**
 * Genuinely, permanently selects, changes, or clears (`promptId = null`)
 * a real request's chosen answer — via the `select_prompt_request_
 * response` RPC (Bölüm 21 prompt-request hardening), not a direct
 * `.update()`. That function does, atomically and server-side, everything
 * a direct update couldn't safely do on its own: verifies the caller
 * actually owns the request (a clear error instead of RLS's silent
 * "0 rows affected"), verifies the chosen prompt is genuinely a real
 * answer to *this* request (never some unrelated prompt), and — the part
 * that matters most — decides the right status to fall back to when
 * clearing a selection: `'open'` normally, but `'closed'` if the owner
 * had manually closed the request before ever selecting a response, so
 * that clearing a selection can never accidentally reopen a request the
 * owner deliberately closed.
 */
export interface SelectResponseResult {
  status: PromptRequestStatus;
  selectedResponsePromptId?: string;
  selectionNote?: string;
}

export async function selectRealRequestResponse(requestId: string, promptId: string | null, note?: string | null): Promise<SelectResponseResult> {
  // `select_request_response` = eski RPC + isteğe bağlı herkese açık not (docs/history/497-*). Durum kuralları aynıdır.
  const { data, error } = await supabase.rpc("select_request_response", {
    p_request_id: requestId,
    p_response_prompt_id: promptId,
    p_note: note ?? null,
  });
  if (error || !data) throw new Error(error?.message ?? translateForRuntime("request.responseSelectFailed"));
  const row = data as { status: PromptRequestStatus; selected_response_prompt_id: string | null; selection_note?: string | null };
  return { status: row.status, selectedResponsePromptId: row.selected_response_prompt_id ?? undefined, selectionNote: row.selection_note ?? undefined };
}
