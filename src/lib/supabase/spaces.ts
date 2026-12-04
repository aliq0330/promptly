import { supabase } from "./client";
import { PROMPT_SELECT, mapPromptRow, type PromptRow } from "./prompts";
import { fetchRequestsByIds } from "./requests";
import { fetchWorkflowsByIds } from "./workflows";
import { fetchPresetsByIds } from "./presets";
import { fetchSkillsByIds } from "./skills";
import type { TranslationKey } from "@/lib/i18n/translations";
import { translateForRuntime } from "@/lib/i18n/runtime";
import { resizeImageToBlob } from "@/lib/utils";
import { isReviewState, type ReviewState } from "@/lib/team-projects";
import {
  extractSpaceErrorCode,
  SPACE_PAGE_SIZE,
  type SpaceColor,
  type SpaceContentType,
  type SpaceErrorCode,
  type SpaceFilter,
  type SpaceItemKind,
  type SpaceKind,
  type SpaceRole,
  type SpaceSort,
} from "@/lib/spaces";
import type { ConnectorArrow, ConnectorRoute, ConnectorStyle } from "@/lib/space-connectors";
import type { Preset, Prompt, PromptRequest, Skill, Workflow } from "@/types";

/**
 * Promptly Spaces veri katmanı (docs/history/213-*). Okuma RLS'e dayanır (`can_read_space`: üye · herkese açık · açılmış bağlantı);
 * yazma RLS (düzenleyici/sahip) ya da SECURITY DEFINER RPC'lerden geçer. Sahiplik/rol istemciden GÖNDERİLMEZ, sunucu `auth.uid()`
 * ile karar verir. Her yazma gerçekten etkilenen satırı geri okur: "0 satır" sessiz başarı sayılmaz (`SpaceError`).
 */

export const SPACE_MEDIA_BUCKET = "space-media";

const SPACE_ERROR_KEYS: Record<SpaceErrorCode, TranslationKey> = {
  not_authenticated: "spaces.error.notAuthenticated",
  space_not_found: "spaces.error.notFound",
  space_forbidden: "spaces.error.forbidden",
  space_limit: "spaces.error.limit",
  space_title_required: "spaces.error.titleRequired",
  space_invalid: "spaces.error.invalid",
  space_user_not_found: "spaces.error.userNotFound",
  space_already_member: "spaces.error.alreadyMember",
  space_invite_exists: "spaces.error.inviteExists",
  space_invite_not_found: "spaces.error.inviteNotFound",
  space_self_invite: "spaces.error.selfInvite",
  space_member_limit: "spaces.error.memberLimit",
  space_member_not_found: "spaces.error.memberNotFound",
  space_archived: "spaces.error.archived",
  space_item_limit: "spaces.error.itemLimit",
  space_connection_limit: "spaces.error.connectionLimit",
  space_group_limit: "spaces.error.groupLimit",
  space_palette_limit: "spaces.error.paletteLimit",
  space_source_unavailable: "spaces.error.sourceUnavailable",
  space_duplicate: "spaces.error.duplicate",
  space_item_locked: "spaces.error.itemLocked",
  space_team_managed: "spaces.error.teamManaged",
  team_space_limit: "spaces.error.teamSpaceLimit",
  review_content_locked: "tm.error.review_content_locked",
  review_delete_forbidden: "tm.error.review_delete_forbidden",
  project_archived: "tm.error.project_archived",
  project_invalid: "tm.error.project_invalid",
  project_not_found: "tm.error.project_not_found",
  team_forbidden: "tm.error.team_forbidden",
  team_content_not_shareable: "error.teamContentNotShareable",
};

export class SpaceError extends Error {
  readonly code: SpaceErrorCode | "generic";
  constructor(code: SpaceErrorCode | "generic", message: string) {
    super(message);
    this.name = "SpaceError";
    this.code = code;
  }
}

export function toSpaceError(error: { message?: string; code?: string } | null | undefined): SpaceError {
  const code = extractSpaceErrorCode(error);
  // RLS reddi (ör. görüntüleyici ekleme denedi) yetki hatasıdır; ham SQL metni gösterilmez.
  if (!code && /row-level security|permission denied/i.test(error?.message ?? "")) {
    return new SpaceError("space_forbidden", translateForRuntime("spaces.error.forbidden"));
  }
  return new SpaceError(code ?? "generic", translateForRuntime(code ? SPACE_ERROR_KEYS[code] : "spaces.error.generic"));
}

async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw toSpaceError(error);
  return data as T;
}

// ---------------------------------------------------------------------------------------------
// Modeller
// ---------------------------------------------------------------------------------------------

export interface SpacePerson {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
}

export interface SpaceSummary {
  id: string;
  ownerId: string;
  owner: SpacePerson | null;
  title: string;
  description: string;
  kind: SpaceKind;
  coverUrl: string | null;
  coverItemId: string | null;
  coverItemUrl: string | null;
  previewUrls: string[];
  imageCount: number;
  promptCount: number;
  noteCount: number;
  /** Yalnız üyeye (üye olmayan için `null`). */
  memberCount: number | null;
  myRole: SpaceRole | null;
  lastOpenedAt: string | null;
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
  /** Ekibe bağlıysa ekip kimliği (`spaces.team_id`, docs/history/353-*); `listSpaces` ayrı bir okumayla doldurur (liste RPC'si değişmedi). */
  teamId?: string | null;
}

export interface Space {
  id: string;
  ownerId: string;
  title: string;
  description: string;
  kind: SpaceKind;
  coverUrl: string | null;
  coverItemId: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  updatedBy: string | null;
  /** Ekibe bağlıysa ekip kimliği (docs/history/353-*); kişisel Space'te `null`. */
  teamId: string | null;
  /** Ekip projesinin alanıysa proje/dosya kimliği (docs/history/362-*); kişisel Space'te `null`. */
  teamProjectId: string | null;
  teamFileId: string | null;
}

export interface SpaceItem {
  id: string;
  spaceId: string;
  kind: SpaceItemKind;
  x: number;
  y: number;
  w: number;
  h: number;
  z: number;
  groupId: string | null;
  promptId: string | null;
  mediaUrl: string | null;
  mediaWidth: number | null;
  mediaHeight: number | null;
  isDraft: boolean;
  sourcePromptId: string | null;
  contentType: SpaceContentType | null;
  contentId: string | null;
  paletteId: string | null;
  title: string;
  body: string;
  note: string;
  color: SpaceColor;
  attachedItemId: string | null;
  isPrivate: boolean;
  /** Workflow çerçevesinde hangi katmanlar çizilir (docs/history/261-*; yalnız `contentType === "workflow"` öğesinde anlamlı). */
  flowShowIo: boolean;
  flowShowLinks: boolean;
  flowShowRelations: boolean;
  /** Bir workflow'dan aktarılan nesnenin kaynağı (docs/history/262-*): workflow, adım ve rol (adım kartı / prompt / görsel). Elle eklenen öğede boş. */
  sourceWorkflowId: string | null;
  sourceStepId: string | null;
  sourceRole: "step" | "prompt" | "image" | null;
  sourceStepNo: number | null;
  /** Kilitli nesne taşınamaz, boyutlanamaz, düzenlenemez, silinemez (docs/history/307-*; sunucu tetikleyicisi de uygular). */
  locked?: boolean;
  /** Çizim öğelerinin (çerçeve/metin/şekil) ayrıntısı (docs/history/367-*): şekil türü, noktalar, kalınlık, metin boyutu. Diğer türlerde boş. */
  data?: Record<string, unknown>;
  /** Ekip projesi onay durumu (docs/history/362-*): kişisel Space ve eski ekip Space'inde hep `approved`. Yalnız `team_review_*` RPC'leri değiştirir. */
  revState: ReviewState;
  revNote?: string | null;
  revSubmittedAt?: string | null;
  revDecidedAt?: string | null;
  /** Birlikte karar verilen paket (aynı workflow'un nesneleri). */
  revUnit?: string | null;
  /** Ekip panosundaki YANSIMA: dosyadaki asıl öğenin kimliği (docs/history/376-*). Asıl öğede / çizim nesnesinde / kişisel Space'te null. */
  fileItemId?: string | null;
  createdBy: string | null;
  updatedBy: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Panodaki iki öğe arasındaki ok / bağlantı (docs/history/262-*). Konum saklanmaz: uçlar öğelerin konumundan hesaplanır. */
export interface SpaceConnection {
  id: string;
  spaceId: string;
  fromItemId: string;
  toItemId: string;
  label: string;
  lineStyle: ConnectorStyle;
  arrow: ConnectorArrow;
  route: ConnectorRoute;
  color: SpaceColor;
  sourceWorkflowId: string | null;
  sourceRole: "flow" | "link" | "relation" | null;
  createdBy: string | null;
  createdAt: string;
}

export interface SpaceGroup {
  id: string;
  spaceId: string;
  name: string;
  color: SpaceColor;
  position: number;
  createdAt: string;
}

export interface SpacePalette {
  id: string;
  spaceId: string;
  name: string;
  description: string;
  colors: string[];
  source: "manual" | "image";
  sourceItemId: string | null;
  position: number;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SpaceMember {
  userId: string;
  role: SpaceRole;
  createdAt: string;
  profile: SpacePerson | null;
}

export interface SpaceInvitation {
  id: string;
  inviteeId: string;
  role: Exclude<SpaceRole, "owner">;
  createdAt: string;
  invitee: SpacePerson | null;
}

export interface MySpaceInvitation {
  id: string;
  spaceId: string;
  role: Exclude<SpaceRole, "owner">;
  createdAt: string;
  spaceTitle: string;
  spaceKind: SpaceKind;
  inviter: Omit<SpacePerson, "id"> | null;
}

interface PersonRow {
  id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
}

const PERSON_COLS = "id, username, display_name, avatar_url";

function mapPerson(row: PersonRow | null | undefined): SpacePerson | null {
  return row ? { id: row.id, username: row.username, displayName: row.display_name, avatarUrl: row.avatar_url } : null;
}

interface SpaceRow {
  id: string;
  owner_id: string;
  title: string;
  description: string;
  kind: SpaceKind;
  cover_url: string | null;
  cover_item_id: string | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
  updated_by: string | null;
  team_id?: string | null;
  team_project_id?: string | null;
  team_file_id?: string | null;
  team_area_main?: boolean | null;
}

const SPACE_COLS =
  "id, owner_id, title, description, kind, cover_url, cover_item_id, archived_at, created_at, updated_at, updated_by, team_id, team_project_id, team_file_id, team_area_main";

function mapSpace(row: SpaceRow): Space {
  return {
    id: row.id,
    ownerId: row.owner_id,
    title: row.title,
    description: row.description ?? "",
    kind: row.kind,
    coverUrl: row.cover_url,
    coverItemId: row.cover_item_id,
    archivedAt: row.archived_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    updatedBy: row.updated_by,
    teamId: row.team_id ?? null,
    teamProjectId: row.team_project_id ?? null,
    teamFileId: row.team_file_id ?? null,
  };
}

export interface SpaceItemRow {
  id: string;
  space_id: string;
  kind: SpaceItemKind;
  x: number;
  y: number;
  w: number;
  h: number;
  z: number;
  group_id: string | null;
  prompt_id: string | null;
  media_url: string | null;
  media_width: number | null;
  media_height: number | null;
  is_draft: boolean;
  source_prompt_id: string | null;
  content_type: SpaceContentType | null;
  content_id: string | null;
  palette_id: string | null;
  title: string;
  body: string;
  note: string;
  color: SpaceColor;
  attached_item_id: string | null;
  is_private: boolean;
  flow_show_io?: boolean;
  flow_show_links?: boolean;
  flow_show_relations?: boolean;
  source_workflow_id?: string | null;
  source_step_id?: string | null;
  source_role?: "step" | "prompt" | "image" | null;
  source_step_no?: number | null;
  locked?: boolean;
  data?: Record<string, unknown> | null;
  rev_state?: string | null;
  rev_note?: string | null;
  rev_submitted_at?: string | null;
  rev_decided_at?: string | null;
  rev_unit?: string | null;
  file_item_id?: string | null;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

// `flow_show_*` (docs/history/261-*) yoksa istek sütunsuz yeniden denenir (server-errors.ts OPTIONAL_COLUMNS) — Space'ler migration'dan önce de açılır.
const ITEM_COLS =
  "id, space_id, kind, x, y, w, h, z, group_id, prompt_id, media_url, media_width, media_height, is_draft, source_prompt_id, content_type, content_id, palette_id, title, body, note, color, attached_item_id, is_private, flow_show_io, flow_show_links, flow_show_relations, source_workflow_id, source_step_id, source_role, source_step_no, locked, data, rev_state, rev_note, rev_submitted_at, rev_decided_at, rev_unit, file_item_id, created_by, updated_by, created_at, updated_at";

export function mapSpaceItem(row: SpaceItemRow): SpaceItem {
  return {
    id: row.id,
    spaceId: row.space_id,
    kind: row.kind,
    x: Number(row.x),
    y: Number(row.y),
    w: Number(row.w),
    h: Number(row.h),
    z: Number(row.z),
    groupId: row.group_id,
    promptId: row.prompt_id,
    mediaUrl: row.media_url,
    mediaWidth: row.media_width,
    mediaHeight: row.media_height,
    isDraft: Boolean(row.is_draft),
    sourcePromptId: row.source_prompt_id,
    contentType: row.content_type,
    contentId: row.content_id,
    paletteId: row.palette_id,
    title: row.title ?? "",
    body: row.body ?? "",
    note: row.note ?? "",
    color: row.color ?? "neutral",
    attachedItemId: row.attached_item_id,
    isPrivate: Boolean(row.is_private),
    flowShowIo: row.flow_show_io ?? true,
    flowShowLinks: row.flow_show_links ?? true,
    flowShowRelations: row.flow_show_relations ?? true,
    sourceWorkflowId: row.source_workflow_id ?? null,
    sourceStepId: row.source_step_id ?? null,
    sourceRole: row.source_role ?? null,
    sourceStepNo: row.source_step_no ?? null,
    locked: Boolean(row.locked),
    data: row.data && typeof row.data === "object" ? row.data : {},
    revState: isReviewState(row.rev_state) ? row.rev_state : "approved",
    revNote: row.rev_note ?? null,
    revSubmittedAt: row.rev_submitted_at ?? null,
    revDecidedAt: row.rev_decided_at ?? null,
    revUnit: row.rev_unit ?? null,
    fileItemId: row.file_item_id ?? null,
    createdBy: row.created_by,
    updatedBy: row.updated_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

interface GroupRow {
  id: string;
  space_id: string;
  name: string;
  color: SpaceColor;
  position: number;
  created_at: string;
}

const GROUP_COLS = "id, space_id, name, color, position, created_at";

function mapGroup(row: GroupRow): SpaceGroup {
  return { id: row.id, spaceId: row.space_id, name: row.name, color: row.color, position: row.position, createdAt: row.created_at };
}

interface PaletteRow {
  id: string;
  space_id: string;
  name: string;
  description: string;
  colors: string[] | null;
  source: "manual" | "image";
  source_item_id: string | null;
  position: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

const PALETTE_COLS = "id, space_id, name, description, colors, source, source_item_id, position, created_by, created_at, updated_at";

function mapPalette(row: PaletteRow): SpacePalette {
  return {
    id: row.id,
    spaceId: row.space_id,
    name: row.name,
    description: row.description ?? "",
    colors: row.colors ?? [],
    source: row.source,
    sourceItemId: row.source_item_id,
    position: row.position,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

// ---------------------------------------------------------------------------------------------
// Liste + Space
// ---------------------------------------------------------------------------------------------

interface SummaryRow {
  id: string;
  owner_id: string;
  owner_username: string | null;
  owner_display_name: string | null;
  owner_avatar_url: string | null;
  title: string;
  description: string;
  kind: SpaceKind;
  cover_url: string | null;
  cover_item_id: string | null;
  cover_item_url: string | null;
  preview_urls: string[] | null;
  image_count: number;
  prompt_count: number;
  note_count: number;
  member_count: number | null;
  my_role: SpaceRole | null;
  last_opened_at: string | null;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
}

export function mapSpaceSummary(row: SummaryRow): SpaceSummary {
  return {
    id: row.id,
    ownerId: row.owner_id,
    owner: row.owner_username
      ? { id: row.owner_id, username: row.owner_username, displayName: row.owner_display_name ?? row.owner_username, avatarUrl: row.owner_avatar_url }
      : null,
    title: row.title,
    description: row.description ?? "",
    kind: row.kind,
    coverUrl: row.cover_url,
    coverItemId: row.cover_item_id ?? null,
    coverItemUrl: row.cover_item_url,
    previewUrls: row.preview_urls ?? [],
    imageCount: row.image_count ?? 0,
    promptCount: row.prompt_count ?? 0,
    noteCount: row.note_count ?? 0,
    memberCount: row.member_count,
    myRole: row.my_role,
    lastOpenedAt: row.last_opened_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    archivedAt: row.archived_at,
  };
}

/** Kapak sanatı: seçilen kapak (yüklenen › seçilen görsel öğe) tek başına; yoksa son dört görselin kolajı (Space sayfasıyla aynı). */
export function summaryArt(summary: Pick<SpaceSummary, "coverUrl" | "coverItemUrl" | "previewUrls">): string[] {
  const chosen = summary.coverUrl ?? summary.coverItemUrl;
  return chosen ? [chosen] : summary.previewUrls;
}

/** Kapak: yüklenen kapak › seçilen görsel öğe › en yeni görsel. */
export function summaryCover(summary: Pick<SpaceSummary, "coverUrl" | "coverItemUrl" | "previewUrls">): string | null {
  return summary.coverUrl ?? summary.coverItemUrl ?? summary.previewUrls[0] ?? null;
}

export async function listSpaces({
  filter,
  query = "",
  sort = "updated",
  limit = SPACE_PAGE_SIZE,
  offset = 0,
}: {
  filter: SpaceFilter | "recent";
  query?: string;
  /** `recommended` yalnız Keşfet → Spaces'te (alıntı sayısı + en az 3 puan olan Space'te puan; docs/history/242-*). */
  sort?: SpaceSort | "recommended";
  limit?: number;
  offset?: number;
}): Promise<SpaceSummary[]> {
  const rows = await rpc<SummaryRow[]>("list_spaces", {
    p_filter: filter,
    p_query: query.trim() || null,
    p_sort: sort,
    p_limit: limit,
    p_offset: offset,
  });
  return withTeamIds((rows ?? []).map(mapSpaceSummary));
}

/** Liste satırlarına `teamId` ekler (ekibe bağlı Space'in kartında üyelik/paylaşım eylemleri gizlensin diye). Tek, sınırlı okuma; yoksa/başarısızsa kişisel sayılır. */
async function withTeamIds(list: SpaceSummary[]): Promise<SpaceSummary[]> {
  if (list.length === 0) return list;
  try {
    const { data } = await supabase.from("spaces_with_team").select("id, team_id").in("id", list.map((s) => s.id)).limit(list.length);
    const map = new Map<string, string | null>(((data ?? []) as { id: string; team_id: string | null }[]).map((r) => [r.id, r.team_id ?? null]));
    return list.map((s) => ({ ...s, teamId: map.get(s.id) ?? null }));
  } catch {
    return list;
  }
}

/** Her Space'in ilk paletinin renkleri (kartın palet çizgisi). Okunamayan Space'in paleti RLS ile hiç gelmez. */
export async function fetchLeadPalettes(spaceIds: string[]): Promise<Map<string, string[]>> {
  const result = new Map<string, string[]>();
  if (spaceIds.length === 0) return result;
  const { data, error } = await supabase.from("space_palettes").select("space_id, colors").in("space_id", spaceIds).order("position").order("created_at");
  if (error) throw toSpaceError(error);
  for (const row of (data ?? []) as { space_id: string; colors: string[] | null }[]) {
    if (!result.has(row.space_id) && row.colors && row.colors.length > 0) result.set(row.space_id, row.colors);
  }
  return result;
}

export async function createSpace(input: {
  title: string;
  description: string;
  kind: SpaceKind;
  groups: string[];
}): Promise<string> {
  return rpc<string>("create_space", {
    p_title: input.title.trim(),
    p_description: input.description.trim(),
    p_kind: input.kind,
    p_visibility: "private", // Space'ler her zaman özel (docs/history/459-*); RPC imzası eski istemciler için durur
    p_groups: input.groups,
  });
}

/** Okunamayan (yok, özel, iptal edilmiş bağlantı…) Space için `null` — varlığı sızmaz. */
export async function fetchSpace(id: string): Promise<Space | null> {
  const { data, error } = await supabase.from("spaces_with_team").select(SPACE_COLS).eq("id", id).maybeSingle();
  if (error) throw toSpaceError(error);
  if (data) mainAreaBySpace.set((data as SpaceRow).id, (data as SpaceRow).team_area_main === true);
  return data ? mapSpace(data as SpaceRow) : null;
}

export async function fetchMyRole(spaceId: string, userId: string | null): Promise<SpaceRole | null> {
  if (!userId) return null;
  // `space_role` GEÇERLİ rolü verir: ekibe bağlı Space'te `create_spaces` yetkisi olan, doğrudan satırı "düzenleyici" olsa da "sahip"tir.
  const { data, error } = await supabase.rpc("space_role", { p_space: spaceId });
  if (error) throw toSpaceError(error);
  return (data as SpaceRole | null) ?? null;
}

/**
 * Pano öğeleri `space_items_resolved` görünümünden okunur (docs/history/518-*): ekip dosyasındaki bir YANSIMANIN başlık/metin/not/onay bilgisi asıl öğeden
 * çözülür (yansımanın kendi sütunları boş olabilir). Kişisel Space satırları için görünüm tabloyla aynı satırı verir.
 */
export async function fetchSpaceItems(spaceId: string): Promise<SpaceItem[]> {
  const { data, error } = await supabase.from("space_items_resolved").select(ITEM_COLS).eq("space_id", spaceId).order("z", { ascending: true }).limit(1000);
  if (error) throw toSpaceError(error);
  return (data ?? []).map((row) => mapSpaceItem(row as SpaceItemRow));
}

/** Yazma yanıtındaki yansıma satırlarının içeriğini çözümlenmiş görünümden yeniden okur (tablo satırı yansımada içerik taşımayabilir). */
async function resolveMirrorRows(rows: SpaceItemRow[]): Promise<SpaceItemRow[]> {
  const mirrorIds = rows.filter((row) => row.file_item_id).map((row) => row.id);
  if (mirrorIds.length === 0) return rows;
  const { data, error } = await supabase.from("space_items_resolved").select(ITEM_COLS).in("id", mirrorIds);
  if (error) throw toSpaceError(error);
  const resolved = new Map((data ?? []).map((row) => [(row as SpaceItemRow).id, row as SpaceItemRow]));
  return rows.map((row) => resolved.get(row.id) ?? row);
}

export async function fetchSpaceGroups(spaceId: string): Promise<SpaceGroup[]> {
  const { data, error } = await supabase.from("space_groups").select(GROUP_COLS).eq("space_id", spaceId).order("position").order("created_at");
  if (error) throw toSpaceError(error);
  return (data ?? []).map((row) => mapGroup(row as GroupRow));
}

export async function fetchSpacePalettes(spaceId: string, teamArea = false): Promise<SpacePalette[]> {
  // Ekip panosunda paletler dosyanın ANA ALANINDA yaşar (docs/history/376-*): panodaki palet öğeleri ona başvurur, bu yüzden pano açılırken
  // ana alanın paletleri de gelir (`teamArea`: çağıran bunun bir ekip alanı olduğunu bilir; kişisel Space için ek sorgu yoktur).
  const ids = [spaceId];
  const { data: area } = teamArea ? await supabase.from("spaces_with_team").select("team_file_id, team_area_main").eq("id", spaceId).maybeSingle() : { data: null };
  const row = area as { team_file_id: string | null; team_area_main: boolean | null } | null;
  if (row?.team_file_id && !row.team_area_main) {
    const { data: main } = await supabase.from("spaces_with_team").select("id").eq("team_file_id", row.team_file_id).eq("team_area_main", true).maybeSingle();
    if (main) ids.push((main as { id: string }).id);
  }
  const { data, error } = await supabase.from("space_palettes").select(PALETTE_COLS).in("space_id", ids).order("position").order("created_at");
  if (error) throw toSpaceError(error);
  return (data ?? []).map((item) => mapPalette(item as PaletteRow));
}

export type SpacePatch = Partial<Pick<Space, "title" | "description" | "kind" | "coverUrl" | "coverItemId" | "archivedAt">>;

/** Yalnız sahip (RLS). Etkilenen satır yoksa yetki hatası — sessiz başarı yok. */
export async function updateSpace(id: string, patch: SpacePatch): Promise<Space> {
  const body: Record<string, unknown> = {};
  if (patch.title !== undefined) body.title = patch.title.trim();
  if (patch.description !== undefined) body.description = patch.description.trim();
  if (patch.kind !== undefined) body.kind = patch.kind;
  if (patch.coverUrl !== undefined) body.cover_url = patch.coverUrl;
  if (patch.coverItemId !== undefined) body.cover_item_id = patch.coverItemId;
  if (patch.archivedAt !== undefined) body.archived_at = patch.archivedAt;
  // Güncelleme yalnız `spaces` tablosuna gider (ekip alanı sütunları `team_areas`ta, 518 Faz 3); güncel satır görünümden okunur.
  const { data: written, error } = await supabase.from("spaces").update(body).eq("id", id).select("id").maybeSingle();
  if (error) throw toSpaceError(error);
  if (!written) throw new SpaceError("space_forbidden", translateForRuntime("spaces.error.forbidden"));
  const space = await fetchSpace(id);
  if (!space) throw new SpaceError("space_forbidden", translateForRuntime("spaces.error.forbidden"));
  return space;
}

export async function deleteSpace(id: string): Promise<void> {
  const { data, error } = await supabase.from("spaces").delete().eq("id", id).select("id");
  if (error) throw toSpaceError(error);
  if (!data || data.length === 0) throw new SpaceError("space_forbidden", translateForRuntime("spaces.error.forbidden"));
}

/** "Son açılanlar" için; sonucu beklenmez, hatası sessizce yutulur (görüntülemeyi engellemez). */
export function touchSpace(spaceId: string): void {
  void supabase.rpc("touch_space", { p_space_id: spaceId }).then(() => undefined, () => undefined);
}

// ---------------------------------------------------------------------------------------------
// Öğeler
// ---------------------------------------------------------------------------------------------

export interface NewSpaceItem {
  id?: string;
  spaceId: string;
  kind: SpaceItemKind;
  x: number;
  y: number;
  w: number;
  h: number;
  z?: number;
  groupId?: string | null;
  promptId?: string | null;
  mediaUrl?: string | null;
  mediaWidth?: number | null;
  mediaHeight?: number | null;
  isDraft?: boolean;
  sourcePromptId?: string | null;
  contentType?: SpaceContentType | null;
  contentId?: string | null;
  paletteId?: string | null;
  title?: string;
  body?: string;
  note?: string;
  color?: SpaceColor;
  attachedItemId?: string | null;
  isPrivate?: boolean;
  /** Yalnız workflow çerçevesi için; verilmezse sütun hiç gönderilmez (migration öncesi sunucuyla da çalışır). */
  flowShowIo?: boolean;
  flowShowLinks?: boolean;
  flowShowRelations?: boolean;
  /** Workflow'dan aktarılan nesne (docs/history/262-*); verilmezse sütunlar hiç gönderilmez. */
  sourceWorkflowId?: string | null;
  sourceStepId?: string | null;
  sourceRole?: "step" | "prompt" | "image" | null;
  sourceStepNo?: number | null;
  /** Çizim öğeleri için (docs/history/367-*); verilmezse sütun hiç gönderilmez. */
  data?: Record<string, unknown>;
}

function itemInsertRow(item: NewSpaceItem, userId: string): Record<string, unknown> {
  return {
    // Kimlik istemcide üretilir: geri alınan silme aynı kimlikle geri gelir (ilişkili not/kapak bağlantıları korunur).
    id: item.id ?? crypto.randomUUID(),
    space_id: item.spaceId,
    kind: item.kind,
    x: Math.round(item.x),
    y: Math.round(item.y),
    w: Math.round(item.w),
    h: Math.round(item.h),
    z: item.z ?? 0,
    group_id: item.groupId ?? null,
    prompt_id: item.promptId ?? null,
    media_url: item.mediaUrl ?? null,
    media_width: item.mediaWidth ?? null,
    media_height: item.mediaHeight ?? null,
    is_draft: item.isDraft ?? false,
    source_prompt_id: item.sourcePromptId ?? null,
    content_type: item.contentType ?? null,
    content_id: item.contentId ?? null,
    palette_id: item.paletteId ?? null,
    title: item.title ?? "",
    body: item.body ?? "",
    note: item.note ?? "",
    color: item.color ?? "neutral",
    attached_item_id: item.attachedItemId ?? null,
    is_private: item.isPrivate ?? false,
    ...(item.flowShowIo === undefined ? {} : { flow_show_io: item.flowShowIo }),
    ...(item.flowShowLinks === undefined ? {} : { flow_show_links: item.flowShowLinks }),
    ...(item.flowShowRelations === undefined ? {} : { flow_show_relations: item.flowShowRelations }),
    ...(item.data ? { data: item.data } : {}),
    ...(item.sourceWorkflowId ? { source_workflow_id: item.sourceWorkflowId, source_step_id: item.sourceStepId ?? null, source_role: item.sourceRole ?? null, source_step_no: item.sourceStepNo ?? null } : {}),
    created_by: userId,
  };
}

/**
 * Ekip dosyasının ana alanları (docs/history/520-*): asıl öğeler `team_items` alt tablosuna yazılır, öteki her şey `space_items`'a. Hangi tabloya
 * yazılacağı ÖNCEDEN bilinir: `fetchSpace` bayrağı (`team_area_main`) bellekte tutar, bilinmiyorsa tek bir sorguyla öğrenilir (ana alan olmak
 * değişmez, bu yüzden önbellek güvenlidir). Sunucu yanlış tabloyu yine reddeder (`team_item_use_team_items`) — istemci hatayı yeniden denemeyle
 * gizlemez. Okuma/güncelleme/silme her iki tabloda da üst tablo adıyla çalışır.
 */
const mainAreaBySpace = new Map<string, boolean>();

async function isMainArea(spaceId: string): Promise<boolean> {
  const known = mainAreaBySpace.get(spaceId);
  if (known !== undefined) return known;
  const { data, error } = await supabase.from("spaces_with_team").select("team_area_main").eq("id", spaceId).maybeSingle();
  if (error) throw toSpaceError(error);
  if (!data) return false; // okunamayan alan: yazma zaten reddedilir; "ana alan değil" diye ÖNBELLEĞE alınmaz
  const main = (data as { team_area_main: boolean | null }).team_area_main === true;
  mainAreaBySpace.set(spaceId, main);
  return main;
}

export async function addSpaceItems(items: NewSpaceItem[], userId: string): Promise<SpaceItem[]> {
  if (items.length === 0) return [];
  const spaceIds = [...new Set(items.map((item) => item.spaceId))];
  const mains = new Set<string>();
  for (const spaceId of spaceIds) if (await isMainArea(spaceId)) mains.add(spaceId);
  const insertInto = async (table: "space_items" | "team_items", part: NewSpaceItem[]) => {
    if (part.length === 0) return [] as SpaceItemRow[];
    const { data, error } = await supabase.from(table).insert(part.map((item) => itemInsertRow(item, userId))).select(ITEM_COLS);
    if (error) throw toSpaceError(error);
    return (data ?? []) as SpaceItemRow[];
  };
  // Çağıranlar tek alana yazar; karışık gelirse her tablo için ayrı eklenir ve gelen sıra korunur.
  const canon = await insertInto("team_items", items.filter((item) => mains.has(item.spaceId)));
  const plain = await insertInto("space_items", items.filter((item) => !mains.has(item.spaceId)));
  const data = canon.length > 0 && plain.length > 0 ? items.map((item) => (mains.has(item.spaceId) ? canon : plain).shift() as SpaceItemRow) : [...canon, ...plain];
  if (data.length !== items.length) throw new SpaceError("space_forbidden", translateForRuntime("spaces.error.forbidden"));
  return (await resolveMirrorRows(data)).map(mapSpaceItem);
}

/** Kaldırılmış bir öğeyi aynı kimlikle geri koyar (geri al). Kaynağı artık okunamıyorsa sunucu reddeder. */
export async function restoreSpaceItems(items: SpaceItem[], userId: string): Promise<SpaceItem[]> {
  return addSpaceItems(items, userId);
}

export type SpaceItemPatch = Partial<Pick<SpaceItem, "title" | "body" | "note" | "color" | "isPrivate" | "attachedItemId" | "groupId" | "flowShowIo" | "flowShowLinks" | "flowShowRelations" | "locked" | "data">>;

/**
 * Öğeyi günceller. İÇERİK alanları (başlık/metin/not/gizli) ekip dosyasındaki bir yansımada ASIL öğeye yazılır (yansıma içerik taşımaz,
 * docs/history/518-*); konum/renk/grup/kilit/akış alanları satırın kendisinedir. `fileItemId`: çağıran satırın yansıma olup olmadığını biliyorsa verir
 * (`null` = yansıma değil); verilmezse yalnız içerik yazılırken tek bir sorguyla öğrenilir.
 */
export async function updateSpaceItem(id: string, patch: SpaceItemPatch, fileItemId?: string | null): Promise<SpaceItem> {
  const content: Record<string, unknown> = {};
  const placement: Record<string, unknown> = {};
  if (patch.title !== undefined) content.title = patch.title;
  if (patch.body !== undefined) content.body = patch.body;
  if (patch.note !== undefined) content.note = patch.note;
  if (patch.isPrivate !== undefined) content.is_private = patch.isPrivate;
  if (patch.color !== undefined) placement.color = patch.color;
  if (patch.attachedItemId !== undefined) placement.attached_item_id = patch.attachedItemId;
  if (patch.groupId !== undefined) placement.group_id = patch.groupId;
  if (patch.flowShowIo !== undefined) placement.flow_show_io = patch.flowShowIo;
  if (patch.flowShowLinks !== undefined) placement.flow_show_links = patch.flowShowLinks;
  if (patch.flowShowRelations !== undefined) placement.flow_show_relations = patch.flowShowRelations;
  if (patch.locked !== undefined) placement.locked = patch.locked;
  if (patch.data !== undefined) placement.data = patch.data;

  const hasContent = Object.keys(content).length > 0;
  let canon: string | null = fileItemId ?? null;
  if (hasContent && fileItemId === undefined) {
    const { data: row, error: lookupError } = await supabase.from("space_items").select("file_item_id").eq("id", id).maybeSingle();
    if (lookupError) throw toSpaceError(lookupError);
    canon = (row as { file_item_id: string | null } | null)?.file_item_id ?? null;
  }

  if (canon && hasContent) {
    const { data: written, error: contentError } = await supabase.from("space_items").update(content).eq("id", canon).select("id").maybeSingle();
    if (contentError) throw toSpaceError(contentError);
    if (!written) throw new SpaceError("space_forbidden", translateForRuntime("spaces.error.forbidden"));
    if (Object.keys(placement).length > 0) {
      const { data: placed, error: placeError } = await supabase.from("space_items").update(placement).eq("id", id).select("id").maybeSingle();
      if (placeError) throw toSpaceError(placeError);
      if (!placed) throw new SpaceError("space_forbidden", translateForRuntime("spaces.error.forbidden"));
    }
    const { data: fresh, error: freshError } = await supabase.from("space_items_resolved").select(ITEM_COLS).eq("id", id).maybeSingle();
    if (freshError) throw toSpaceError(freshError);
    if (!fresh) throw new SpaceError("space_forbidden", translateForRuntime("spaces.error.forbidden"));
    return mapSpaceItem(fresh as SpaceItemRow);
  }

  const { data, error } = await supabase.from("space_items").update({ ...content, ...placement }).eq("id", id).select(ITEM_COLS).maybeSingle();
  if (error) throw toSpaceError(error);
  if (!data) throw new SpaceError("space_forbidden", translateForRuntime("spaces.error.forbidden"));
  const [row] = await resolveMirrorRows([data as SpaceItemRow]);
  return mapSpaceItem(row);
}

/** Silinen kimlikleri döner (başkası zaten silmişse eksik gelir; çağıran yine yerelden düşer). */
export async function deleteSpaceItems(ids: string[]): Promise<string[]> {
  if (ids.length === 0) return [];
  const { data, error } = await supabase.from("space_items").delete().in("id", ids).select("id");
  if (error) throw toSpaceError(error);
  return (data ?? []).map((row) => (row as { id: string }).id);
}

// ---------------------------------------------------------------------------------------------
// Pano okları / bağlantıları (docs/history/262-*)
// ---------------------------------------------------------------------------------------------

interface ConnectionRow {
  id: string;
  space_id: string;
  from_item_id: string;
  to_item_id: string;
  label: string | null;
  line_style: ConnectorStyle;
  arrow: ConnectorArrow;
  route: ConnectorRoute;
  color: SpaceColor;
  source_workflow_id: string | null;
  source_role: "flow" | "link" | "relation" | null;
  created_by: string | null;
  created_at: string;
}

const CONNECTION_COLS = "id, space_id, from_item_id, to_item_id, label, line_style, arrow, route, color, source_workflow_id, source_role, created_by, created_at";

export function mapSpaceConnection(row: ConnectionRow): SpaceConnection {
  return {
    id: row.id,
    spaceId: row.space_id,
    fromItemId: row.from_item_id,
    toItemId: row.to_item_id,
    label: row.label ?? "",
    lineStyle: row.line_style,
    arrow: row.arrow,
    route: row.route,
    color: row.color,
    sourceWorkflowId: row.source_workflow_id,
    sourceRole: row.source_role,
    createdBy: row.created_by,
    createdAt: row.created_at,
  };
}

/** Space'in tüm okları (bir Space'te en çok 1000). Tablo henüz yoksa (migration gecikti) pano oksuz açılır, hata vermez. */
export async function fetchSpaceConnections(spaceId: string): Promise<SpaceConnection[]> {
  const { data, error } = await supabase.from("space_connections").select(CONNECTION_COLS).eq("space_id", spaceId).order("created_at", { ascending: true }).limit(1000);
  if (error) {
    console.error("fetchSpaceConnections", error);
    return [];
  }
  return (data ?? []).map((row) => mapSpaceConnection(row as ConnectionRow));
}

export interface NewSpaceConnection {
  id?: string;
  spaceId: string;
  fromItemId: string;
  toItemId: string;
  label?: string;
  lineStyle?: ConnectorStyle;
  arrow?: ConnectorArrow;
  route?: ConnectorRoute;
  color?: SpaceColor;
  sourceWorkflowId?: string | null;
  sourceRole?: "flow" | "link" | "relation" | null;
}

function connectionInsertRow(c: NewSpaceConnection, userId: string): Record<string, unknown> {
  return {
    // Kimlik istemcide üretilir: geri alınan silme aynı kimlikle geri gelir.
    id: c.id ?? crypto.randomUUID(),
    space_id: c.spaceId,
    from_item_id: c.fromItemId,
    to_item_id: c.toItemId,
    label: c.label ?? "",
    line_style: c.lineStyle ?? "solid",
    arrow: c.arrow ?? "end",
    route: c.route ?? "curve",
    color: c.color ?? "primary",
    ...(c.sourceWorkflowId ? { source_workflow_id: c.sourceWorkflowId, source_role: c.sourceRole ?? "flow" } : {}),
    created_by: userId,
  };
}

export async function addSpaceConnections(connections: NewSpaceConnection[], userId: string): Promise<SpaceConnection[]> {
  if (connections.length === 0) return [];
  const rows = connections.map((c) => connectionInsertRow(c, userId));
  const { data, error } = await supabase.from("space_connections").insert(rows).select(CONNECTION_COLS);
  if (error) throw toSpaceError(error);
  if (!data || data.length !== rows.length) throw new SpaceError("space_forbidden", translateForRuntime("spaces.error.forbidden"));
  return data.map((row) => mapSpaceConnection(row as ConnectionRow));
}

/**
 * Workflow aktarımı TEK işlemde (docs/history/339-*): çerçeve (grup) + nesneler + oklar `space_apply_workflow_plan` RPC'siyle yazılır.
 * Biri reddedilirse (yetki, kaynak okunamıyor, 500 öğe sınırı, geçersiz ok) hiçbiri kalmaz — yarım pano oluşmaz. Satır kimlikleri
 * istemcide üretilir (grup dahil), böylece yeniden deneme ve geri al aynı kimliklerle çalışır.
 */
export async function applyWorkflowPlan(
  spaceId: string,
  plan: { group: { id: string; name: string; position: number } | null; items: NewSpaceItem[]; connections: NewSpaceConnection[] },
  userId: string,
): Promise<{ group: SpaceGroup | null; items: SpaceItem[]; connections: SpaceConnection[] }> {
  const data = await rpc<{ group: GroupRow | null; items: SpaceItemRow[]; connections: ConnectionRow[] } | null>("space_apply_workflow_plan", {
    p_space_id: spaceId,
    p_group: plan.group ? { id: plan.group.id, name: plan.group.name, position: plan.group.position, color: "primary" } : null,
    p_items: plan.items.map((item) => itemInsertRow(item, userId)),
    p_connections: plan.connections.map((c) => connectionInsertRow(c, userId)),
  });
  if (!data || data.items.length !== plan.items.length || data.connections.length !== plan.connections.length) throw new SpaceError("space_forbidden", translateForRuntime("spaces.error.forbidden"));
  return { group: data.group ? mapGroup(data.group) : null, items: data.items.map((row) => mapSpaceItem(row)), connections: data.connections.map((row) => mapSpaceConnection(row)) };
}

export type SpaceConnectionPatch = Partial<Pick<SpaceConnection, "label" | "lineStyle" | "arrow" | "route" | "color" | "fromItemId" | "toItemId">>;

export async function updateSpaceConnection(id: string, patch: SpaceConnectionPatch): Promise<SpaceConnection> {
  const body: Record<string, unknown> = {};
  if (patch.label !== undefined) body.label = patch.label;
  if (patch.lineStyle !== undefined) body.line_style = patch.lineStyle;
  if (patch.arrow !== undefined) body.arrow = patch.arrow;
  if (patch.route !== undefined) body.route = patch.route;
  if (patch.color !== undefined) body.color = patch.color;
  if (patch.fromItemId !== undefined) body.from_item_id = patch.fromItemId;
  if (patch.toItemId !== undefined) body.to_item_id = patch.toItemId;
  const { data, error } = await supabase.from("space_connections").update(body).eq("id", id).select(CONNECTION_COLS).maybeSingle();
  if (error) throw toSpaceError(error);
  if (!data) throw new SpaceError("space_forbidden", translateForRuntime("spaces.error.forbidden"));
  return mapSpaceConnection(data as ConnectionRow);
}

/** Silinen kimlikleri döner (başkası zaten silmişse eksik gelir; çağıran yine yerelden düşer). */
export async function deleteSpaceConnections(ids: string[]): Promise<string[]> {
  if (ids.length === 0) return [];
  const { data, error } = await supabase.from("space_connections").delete().in("id", ids).select("id");
  if (error) throw toSpaceError(error);
  return (data ?? []).map((row) => (row as { id: string }).id);
}

export interface LayoutEntry {
  id: string;
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  z?: number;
  /** `undefined` = grup değişmez; `null` = gruptan çıkar. */
  groupId?: string | null;
}

/** Toplu yerleşim kaydı (tek istek). Dönen = gerçekten güncellenen öğeler. */
export async function saveSpaceLayout(spaceId: string, entries: LayoutEntry[]): Promise<string[]> {
  if (entries.length === 0) return [];
  const payload = entries.map((entry) => ({
    id: entry.id,
    x: entry.x === undefined ? null : Math.round(entry.x),
    y: entry.y === undefined ? null : Math.round(entry.y),
    w: entry.w === undefined ? null : Math.round(entry.w),
    h: entry.h === undefined ? null : Math.round(entry.h),
    z: entry.z === undefined ? null : Math.round(entry.z),
    group_id: entry.groupId ?? null,
    set_group: entry.groupId !== undefined,
  }));
  const ids = await rpc<string[] | null>("space_save_layout", { p_space_id: spaceId, p_items: payload });
  return ids ?? [];
}

// ---------------------------------------------------------------------------------------------
// Gruplar + paletler
// ---------------------------------------------------------------------------------------------

export async function createSpaceGroup(spaceId: string, name: string, userId: string, position = 0, color: SpaceColor = "primary"): Promise<SpaceGroup> {
  const { data, error } = await supabase
    .from("space_groups")
    .insert({ id: crypto.randomUUID(), space_id: spaceId, name: name.trim(), position, color, created_by: userId })
    .select(GROUP_COLS)
    .maybeSingle();
  if (error) throw toSpaceError(error);
  if (!data) throw new SpaceError("space_forbidden", translateForRuntime("spaces.error.forbidden"));
  return mapGroup(data as GroupRow);
}

export async function updateSpaceGroup(id: string, patch: { name?: string; color?: SpaceColor }): Promise<SpaceGroup> {
  const body: Record<string, unknown> = {};
  if (patch.name !== undefined) body.name = patch.name.trim();
  if (patch.color !== undefined) body.color = patch.color;
  const { data, error } = await supabase.from("space_groups").update(body).eq("id", id).select(GROUP_COLS).maybeSingle();
  if (error) throw toSpaceError(error);
  if (!data) throw new SpaceError("space_forbidden", translateForRuntime("spaces.error.forbidden"));
  return mapGroup(data as GroupRow);
}

/** Grubu siler; içindeki öğeler SİLİNMEZ, gruptan çıkar (sunucu: `on delete set null`). */
export async function deleteSpaceGroup(id: string): Promise<void> {
  const { data, error } = await supabase.from("space_groups").delete().eq("id", id).select("id");
  if (error) throw toSpaceError(error);
  if (!data || data.length === 0) throw new SpaceError("space_forbidden", translateForRuntime("spaces.error.forbidden"));
}

export interface PaletteInput {
  name: string;
  description: string;
  colors: string[];
  source?: "manual" | "image";
  sourceItemId?: string | null;
}

export async function createSpacePalette(spaceId: string, input: PaletteInput, userId: string, position = 0): Promise<SpacePalette> {
  const { data, error } = await supabase
    .from("space_palettes")
    .insert({
      id: crypto.randomUUID(),
      space_id: spaceId,
      name: input.name.trim(),
      description: input.description.trim(),
      colors: input.colors,
      source: input.source ?? "manual",
      source_item_id: input.sourceItemId ?? null,
      position,
      created_by: userId,
    })
    .select(PALETTE_COLS)
    .maybeSingle();
  if (error) throw toSpaceError(error);
  if (!data) throw new SpaceError("space_forbidden", translateForRuntime("spaces.error.forbidden"));
  return mapPalette(data as PaletteRow);
}

export async function updateSpacePalette(id: string, input: Partial<PaletteInput>): Promise<SpacePalette> {
  const body: Record<string, unknown> = {};
  if (input.name !== undefined) body.name = input.name.trim();
  if (input.description !== undefined) body.description = input.description.trim();
  if (input.colors !== undefined) body.colors = input.colors;
  if (input.source !== undefined) body.source = input.source;
  if (input.sourceItemId !== undefined) body.source_item_id = input.sourceItemId;
  const { data, error } = await supabase.from("space_palettes").update(body).eq("id", id).select(PALETTE_COLS).maybeSingle();
  if (error) throw toSpaceError(error);
  if (!data) throw new SpaceError("space_forbidden", translateForRuntime("spaces.error.forbidden"));
  return mapPalette(data as PaletteRow);
}

export async function deleteSpacePalette(id: string): Promise<void> {
  const { data, error } = await supabase.from("space_palettes").delete().eq("id", id).select("id");
  if (error) throw toSpaceError(error);
  if (!data || data.length === 0) throw new SpaceError("space_forbidden", translateForRuntime("spaces.error.forbidden"));
}

// ---------------------------------------------------------------------------------------------
// Üyeler, davetler, bağlantı, etkinlik
// ---------------------------------------------------------------------------------------------

export async function fetchSpaceMembers(spaceId: string): Promise<SpaceMember[]> {
  const { data, error } = await supabase
    .from("space_members")
    .select(`user_id, role, created_at, profile:profiles!space_members_user_id_fkey(${PERSON_COLS})`)
    .eq("space_id", spaceId)
    .order("created_at");
  if (error) throw toSpaceError(error);
  const order: Record<SpaceRole, number> = { owner: 0, editor: 1, viewer: 2 };
  return (data ?? [])
    .map((row) => {
      const r = row as unknown as { user_id: string; role: SpaceRole; created_at: string; profile: PersonRow | null };
      return { userId: r.user_id, role: r.role, createdAt: r.created_at, profile: mapPerson(r.profile) };
    })
    .sort((a, b) => order[a.role] - order[b.role] || a.createdAt.localeCompare(b.createdAt));
}

export async function fetchPendingSpaceInvitations(spaceId: string): Promise<SpaceInvitation[]> {
  const { data, error } = await supabase
    .from("space_invitations")
    .select(`id, invitee_id, role, created_at, invitee:profiles!space_invitations_invitee_id_fkey(${PERSON_COLS})`)
    .eq("space_id", spaceId)
    .eq("status", "pending")
    .order("created_at", { ascending: false });
  if (error) throw toSpaceError(error);
  return (data ?? []).map((row) => {
    const r = row as unknown as { id: string; invitee_id: string; role: "editor" | "viewer"; created_at: string; invitee: PersonRow | null };
    return { id: r.id, inviteeId: r.invitee_id, role: r.role, createdAt: r.created_at, invitee: mapPerson(r.invitee) };
  });
}

export async function fetchMySpaceInvitations(): Promise<MySpaceInvitation[]> {
  const rows = await rpc<
    {
      id: string;
      space_id: string;
      role: "editor" | "viewer";
      created_at: string;
      space_title: string;
      space_kind: SpaceKind;
      inviter_username: string | null;
      inviter_display_name: string | null;
      inviter_avatar_url: string | null;
    }[]
  >("my_space_invitations", {});
  return (rows ?? []).map((r) => ({
    id: r.id,
    spaceId: r.space_id,
    role: r.role,
    createdAt: r.created_at,
    spaceTitle: r.space_title,
    spaceKind: r.space_kind,
    inviter: r.inviter_username
      ? { username: r.inviter_username, displayName: r.inviter_display_name ?? r.inviter_username, avatarUrl: r.inviter_avatar_url }
      : null,
  }));
}

export async function inviteSpaceMember(spaceId: string, username: string, role: "editor" | "viewer"): Promise<string> {
  return rpc<string>("invite_space_member", { p_space_id: spaceId, p_username: username.trim().replace(/^@/, ""), p_role: role });
}

export async function respondSpaceInvitation(invitationId: string, accept: boolean): Promise<string> {
  return rpc<string>("respond_space_invitation", { p_invitation_id: invitationId, p_accept: accept });
}

export async function revokeSpaceInvitation(invitationId: string): Promise<void> {
  await rpc("revoke_space_invitation", { p_invitation_id: invitationId });
}

export async function setSpaceMemberRole(spaceId: string, userId: string, role: "editor" | "viewer"): Promise<void> {
  await rpc("set_space_member_role", { p_space_id: spaceId, p_user_id: userId, p_role: role });
}

/** Sahip çıkarır ya da üye kendisi ayrılır. */
export async function removeSpaceMember(spaceId: string, userId: string): Promise<void> {
  await rpc("remove_space_member", { p_space_id: spaceId, p_user_id: userId });
}

// ---------------------------------------------------------------------------------------------
// Görsel yükleme + kaynak içerik
// ---------------------------------------------------------------------------------------------

/**
 * Kullanıcının kendi görselini (referans/kapak) Space'in klasörüne yükler: `space-media/{space}/{uuid}.jpg`. Fotoğraf reddedilmez,
 * bayt bütçesine kadar küçülür (`image-processing.ts`). Dönen URL kimliktir; gösterirken signed URL'ye çevrilir.
 */
export async function uploadSpaceImage(spaceId: string, file: File): Promise<{ url: string; width: number; height: number }> {
  const { blob, width, height, contentType } = await resizeImageToBlob(file);
  const path = `${spaceId}/${crypto.randomUUID()}.jpg`;
  const { error } = await supabase.storage.from(SPACE_MEDIA_BUCKET).upload(path, blob, { contentType, upsert: false });
  if (error) throw new SpaceError("generic", translateForRuntime("spaces.error.upload"));
  return { url: supabase.storage.from(SPACE_MEDIA_BUCKET).getPublicUrl(path).data.publicUrl, width, height };
}

export interface SpaceSources {
  prompts: Map<string, Prompt>;
  requests: Map<string, PromptRequest>;
  workflows: Map<string, Workflow>;
  presets: Map<string, Preset>;
  skills: Map<string, Skill>;
}

export function emptySources(): SpaceSources {
  return { prompts: new Map(), requests: new Map(), workflows: new Map(), presets: new Map(), skills: new Map() };
}

/**
 * Öğelerin başvurduğu Promptly içeriği, OKUYUCUNUN kendi yetkisiyle (RLS). Dönmeyen kaynak = bu okuyucu için erişilemez
 * (gizlendi/silindi/engel) — öğe yer tutucuyla çizilir, içerik hiçbir yoldan gösterilmez.
 */
export async function fetchSpaceSources(items: SpaceItem[]): Promise<SpaceSources> {
  const promptIds = new Set<string>();
  const ids: Record<SpaceContentType, Set<string>> = { request: new Set(), workflow: new Set(), preset: new Set(), skill: new Set() };
  for (const item of items) {
    if (item.promptId) promptIds.add(item.promptId);
    if (item.sourcePromptId) promptIds.add(item.sourcePromptId);
    if (item.kind === "content" && item.contentType && item.contentId) ids[item.contentType].add(item.contentId);
  }
  const [prompts, requests, workflows, presets, skills] = await Promise.all([
    promptIds.size
      ? supabase
          .from("prompts")
          .select(PROMPT_SELECT)
          .in("id", [...promptIds])
          .then(({ data, error }) => {
            if (error) throw toSpaceError(error);
            return (data ?? []).map((row) => mapPromptRow(row as unknown as PromptRow)).filter((p) => !p.deletedAt);
          })
      : Promise.resolve([] as Prompt[]),
    ids.request.size ? fetchRequestsByIds([...ids.request]) : Promise.resolve([] as PromptRequest[]),
    ids.workflow.size ? fetchWorkflowsByIds([...ids.workflow]) : Promise.resolve([] as Workflow[]),
    ids.preset.size ? fetchPresetsByIds([...ids.preset]) : Promise.resolve([] as Preset[]),
    ids.skill.size ? fetchSkillsByIds([...ids.skill]) : Promise.resolve([] as Skill[]),
  ]);
  return {
    prompts: new Map(prompts.map((p) => [p.id, p])),
    requests: new Map(requests.map((r) => [r.id, r])),
    workflows: new Map(workflows.map((w) => [w.id, w])),
    presets: new Map(presets.map((p) => [p.id, p])),
    skills: new Map(skills.map((s) => [s.id, s])),
  };
}

/** Kullanıcının ekleyebildiği (sahip/düzenleyici, arşivlenmemiş) Space'leri — "Space'e ekle" penceresi. */
export async function listEditableSpaces(): Promise<SpaceSummary[]> {
  const all = await listSpaces({ filter: "all", sort: "opened", limit: 60 });
  return all.filter((space) => space.myRole === "owner" || space.myRole === "editor");
}

/** Bir Space'te bu kaynağın zaten olup olmadığı (yinelenen ekleme uyarısı). */
export async function findExistingItems(spaceIds: string[], ref: { promptId?: string; mediaUrl?: string; contentId?: string; workflowId?: string }): Promise<Set<string>> {
  if (spaceIds.length === 0) return new Set();
  let query = supabase.from("space_items").select("space_id").in("space_id", spaceIds);
  // Workflow: ayrı nesneler (kaynak işaretli) ya da eski tek parça çerçeve (docs/history/339-*).
  if (ref.workflowId) query = query.or(`source_workflow_id.eq.${ref.workflowId},and(kind.eq.content,content_type.eq.workflow,content_id.eq.${ref.workflowId})`);
  else if (ref.mediaUrl) query = query.eq("kind", "image").eq("media_url", ref.mediaUrl);
  else if (ref.promptId) query = query.eq("kind", "prompt").eq("is_draft", false).eq("prompt_id", ref.promptId);
  else if (ref.contentId) query = query.eq("kind", "content").eq("content_id", ref.contentId);
  else return new Set();
  const { data, error } = await query;
  if (error) return new Set();
  return new Set((data ?? []).map((row) => (row as { space_id: string }).space_id));
}

/** Liste satırından (kart menüsü) ayar penceresinin beklediği Space modeli. */
export function spaceFromSummary(summary: SpaceSummary): Space {
  return {
    id: summary.id,
    ownerId: summary.ownerId,
    title: summary.title,
    description: summary.description,
    kind: summary.kind,
    coverUrl: summary.coverUrl,
    coverItemId: summary.coverItemId,
    archivedAt: summary.archivedAt,
    createdAt: summary.createdAt,
    updatedAt: summary.updatedAt,
    updatedBy: null,
    teamId: summary.teamId ?? null,
    teamProjectId: null,
    teamFileId: null,
  };
}

/** Sahip kartı için herkese açık profil alanları (üye olmayan da sahibi görür; üye listesi görmez). */
export async function fetchSpacePerson(userId: string): Promise<SpacePerson | null> {
  const { data, error } = await supabase.from("profiles").select(PERSON_COLS).eq("id", userId).maybeSingle();
  if (error) return null;
  return mapPerson(data as PersonRow | null);
}
