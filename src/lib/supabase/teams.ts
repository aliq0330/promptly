import { supabase } from "./client";
import type { TranslationKey } from "@/lib/i18n/translations";
import { translateForRuntime } from "@/lib/i18n/runtime";
import type { TeamRole, TeamSpaceLevel } from "@/lib/teams";

/**
 * Ekipler veri katmanı (docs/history/353-*). Her çağrı tek bir SECURITY DEFINER/INVOKER RPC'dir; yetki kararı SUNUCUDADIR
 * (`_team_can`), burası yalnız çağırır, satırları camelCase'e çevirir ve veritabanının kısa hata kodlarını okunur cümleye dönüştürür.
 */
export class TeamActionError extends Error {
  readonly code: string | null;
  constructor(code: string | null, message: string) {
    super(message);
    this.name = "TeamActionError";
    this.code = code;
  }
}

const KNOWN_CODES = new Set([
  "not_authenticated", "forbidden", "team_forbidden", "team_not_found", "team_invalid", "team_name_invalid", "team_owner_limit", "team_owner_required",
  "team_member_limit", "team_guest_limit", "team_group_limit", "team_channel_limit", "team_space_limit", "team_invitation_limit", "team_confirm_mismatch",
  "space_not_found", "space_forbidden", "space_invalid", "space_team_managed", "space_item_locked", "team_library_locked", "space_title_required",
  "channel_not_found", "channel_invalid", "channel_default_locked", "channel_name_taken", "group_not_found", "group_invalid", "group_name_taken",
  "member_not_found", "user_not_found", "already_member", "invitation_not_found", "invitation_expired", "link_not_found", "link_unavailable",
  "link_limit_reached", "invite_blocked", "owner_must_transfer", "item_not_approved", "item_deprecated", "pin_limit_reached", "message_not_found",
  "self_vote_not_allowed", "copy_required", "space_item_limit", "rate_limit",
  "space_project_managed", "project_library_exists", "project_channel_exists",
  // Ekip projeleri v2 (docs/history/362-*)
  "project_not_found", "project_invalid", "project_archived", "project_lockout", "team_project_limit", "team_file_limit", "team_board_limit",
  "team_variable_limit", "team_area_managed", "channel_project_managed", "review_protected", "review_content_locked", "review_delete_forbidden",
  // Proje/dosya kanalları (docs/history/369-*)
  "channel_exists", "project_channel_limit",
  // Dosya arşivi (docs/history/523-*)
  "file_has_pending",
]);

function errorCodeOf(message: string | undefined): string | null {
  const first = (message ?? "").trim().split(/[\s:(]/)[0] ?? "";
  return KNOWN_CODES.has(first) ? first : null;
}

export function toTeamError(error: { message?: string } | null | undefined): TeamActionError {
  const code = errorCodeOf(error?.message);
  const key = (code ? `tm.error.${code}` : "tm.error.generic") as TranslationKey;
  return new TeamActionError(code, translateForRuntime(key));
}

const camelKey = (key: string) => key.replace(/_([a-z0-9])/g, (_, c: string) => c.toUpperCase());

/** snake_case → camelCase (iç içe). Kimlik/zaman dizgeleri olduğu gibi kalır; yalnız nesne anahtarları değişir. */
export function camelize<T>(value: unknown): T {
  if (Array.isArray(value)) return value.map((item) => camelize(item)) as T;
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) out[camelKey(key)] = camelize(item);
    return out as T;
  }
  return value as T;
}

export async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw toTeamError(error);
  return camelize<T>(data);
}

/** Liste RPC'leri dizi döner; beklenmedik biçim (eski/eksik sunucu işlevi) boş liste sayılır, arayüz çökmez. */
export const rows = async <T>(fn: string, args?: Record<string, unknown>): Promise<T[]> => {
  const data = await rpc<T[] | null>(fn, args);
  return Array.isArray(data) ? data : [];
};

// ---------------------------------------------------------------------------------------------
// Tipler
// ---------------------------------------------------------------------------------------------

export type TeamTone = string;

export interface TeamSummary {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  tone: TeamTone;
  myRole: TeamRole;
  memberCount: number;
  guestCount: number;
  spaceCount: number;
  channelCount: number;
  unreadCount: number;
  lastActivityAt: string;
  librarySpaceId: string | null;
  guestUntil: string | null;
  /** Yalnız `listMyTeams` doldurur (Ekipler kartı): ilk üç üye ve herkese açık son etkinlik. */
  membersPreview?: { userId: string; username: string; displayName: string; avatarUrl: string | null }[];
  recent?: { action: string; label: string | null; actorName: string | null; at: string } | null;
}

export interface TeamInvitation {
  id: string;
  teamId: string;
  teamName: string;
  teamTone: string;
  role: TeamRole;
  guestDays: number | null;
  guestOrg: string | null;
  invitedBy: string;
  inviterUsername: string;
  inviterName: string;
  inviterAvatarUrl: string | null;
  createdAt: string;
  expiresAt: string;
}

export interface TeamTodo {
  teamId: string;
  teamName: string;
  teamSlug: string;
  kind: string;
  n: number;
  label: string;
  href: string;
  at: string;
}

export interface TeamMember {
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  role: TeamRole;
  joinedAt: string;
  guestOrg: string | null;
  guestUntil: string | null;
  groupIds: string[] | null;
  groupNames: string[] | null;
}

export interface TeamSpaceRow {
  id: string;
  ownerId: string;
  ownerUsername: string;
  ownerDisplayName: string;
  ownerAvatarUrl: string | null;
  title: string;
  description: string | null;
  kind: string;
  visibility: string;
  coverUrl: string | null;
  coverItemUrl: string | null;
  previewUrls: string[] | null;
  imageCount: number;
  promptCount: number;
  noteCount: number;
  memberCount: number;
  myRole: string | null;
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
  accessMode: string;
  guestCount: number;
  isLibrary: boolean;
}

export interface TeamGroup {
  id: string;
  name: string;
  tone: string;
  leadId: string | null;
  leadName: string | null;
  leadsApprove: boolean;
  memberCount: number;
  memberIds: string[] | null;
  /** Grubun Space erişimi (`level`: edit | view). */
  spaces: { spaceId: string; title: string; level: TeamSpaceLevel }[] | null;
  /** Gruba bağlı Space klasörleri (`prompts` = klasördeki prompt sayısı). */
  folders: { spaceGroupId: string; name: string; prompts: number }[] | null;
}

export interface TeamGuest {
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  guestOrg: string | null;
  guestUntil: string | null;
  joinedAt: string;
  expired: boolean;
  spaces: { spaceId: string; title: string; role: string }[] | null;
  channels: { channelId: string; name: string }[] | null;
}

export interface TeamChannel {
  id: string;
  name: string;
  description: string | null;
  mode: "open" | "private" | "space" | "project";
  spaceId: string | null;
  spaceTitle: string | null;
  postingPolicy: "members" | "admins";
  notifyDefault: "all" | "mentions" | "none";
  isDefault: boolean;
  position: number;
  archivedAt: string | null;
  unreadCount: number;
  muted: boolean;
  notifyLevel: "all" | "mentions" | "none";
  lastMessageAt: string | null;
  memberCount: number;
  canPost: boolean;
  /**
   * Etkin sessizliğin KAYNAĞI (docs/history/369-*): "team" ekibin tamamı, "project" projenin tüm kanalları, "channel" yalnız bu kanal; null = sessiz değil.
   * `muted` = `muteScope !== null` (eski sunucu: yalnız kanal sessizliği). Ekip/proje sessizken kanalın kendi `notifyLevel` değeri saklıdır ama etkisizdir.
   */
  muteScope?: "team" | "project" | "channel" | null;
  /** Proje kanalları (mode = "project"): ana kanal (`projectMain`), dosya kanalı (`fileId`) ya da adlı ek kanal. Ekip kanallarında hepsi boş. */
  projectId?: string | null;
  projectTitle?: string | null;
  fileId?: string | null;
  fileTitle?: string | null;
  projectMain?: boolean;
  /** Bildirim standardı Faz 2 (docs/history/486-*): kendi seçimim (boş = Varsayılan), süreli sessizlik bitişi, "Tüm ekip sohbetleri" düzeyim. Eski sunucuda yok. */
  myNotifyLevel?: "all" | "mentions" | "none" | null;
  mutedUntil?: string | null;
  teamChatLevel?: "all" | "mentions" | "none" | null;
  /** Kişisel işaretler (docs/history/489-*): "Arşivle" ve "Listemden kaldır" yalnız KENDİ listelerimi etkiler; eski sunucuda yok. */
  myArchivedAt?: string | null;
  myDeletedAt?: string | null;
}

export interface TeamPolicy {
  contentOwner: "team" | "author";
  offboardDefault: "ask" | "team" | "admin";
  defaultMemberRole: "member" | "editor";
  inviteLinkTtlDays: number;
  publishExternalRole: "owner" | "admin" | "editor";
  guestInviteRole: "owner" | "admin" | "editor";
  exportRole: "owner" | "admin";
}

export interface TeamAuditEntry {
  id: string;
  createdAt: string;
  category: string;
  action: string;
  targetLabel: string | null;
  details: Record<string, unknown> | null;
  actorId: string | null;
  actorUsername: string | null;
  actorName: string | null;
  actorAvatarUrl: string | null;
}

export interface TeamInviteLink {
  id: string;
  role: TeamRole;
  createdBy: string;
  createdByName: string;
  expiresAt: string;
  revokedAt: string | null;
  maxUses: number | null;
  useCount: number;
  createdAt: string;
}

export interface TeamPendingInvite {
  id: string;
  inviteeId: string;
  inviteeUsername: string;
  inviteeName: string;
  inviteeAvatarUrl: string | null;
  role: TeamRole;
  guestDays: number | null;
  guestOrg: string | null;
  invitedByName: string;
  createdAt: string;
}

export interface AccessEntry {
  type: "member" | "group";
  id: string;
  /** Space girişlerinde 4 seviye; kanal girişlerinde yalnız edit/view (sunucu kuralı). */
  level: TeamSpaceLevel;
  /** Yalnız okuma: sunucu ad/alt metin/konuk bitişini ekler (yazarken gönderilmez). */
  name?: string;
  username?: string | null;
  sub?: string | null;
  guestUntil?: string | null;
}

/** Panel (`team_insights`, docs/history/362-*): PROJE etkinliği — ekip alanlarına eklenen öğeler, onay süresi, katkı verenler, bekleyenler. */
export interface TeamInsightsData {
  days: number;
  added: number;
  addedPrev: number;
  approvalHours: number | null;
  approvalHoursPrev: number | null;
  contributors: number;
  contributorsPrev: number;
  members: number;
  projects: number;
  daily: { day: string; n: number }[];
  alerts: { pending: number; oldestPendingDays: number | null; changes: number };
  top: { id: string; title: string; added: number; pending: number }[];
}

export interface TeamAccessOverviewRow {
  spaceId: string;
  title: string;
  kind: string;
  isLibrary: boolean;
  mode: string;
  memberCount: number;
  guestCount: number;
  entryCount: number;
  creatorName: string | null;
  updatedAt: string;
  archivedAt: string | null;
}

// ---------------------------------------------------------------------------------------------
// Ekip
// ---------------------------------------------------------------------------------------------

export const PAGE = 30;

export async function listMyTeams(
  offset = 0,
  { preview: withPreview = true }: { preview?: boolean } = {},
): Promise<{ items: TeamSummary[]; total: null; nextOffset: number | null }> {
  const data = await rows<TeamSummary>("my_teams", { p_limit: PAGE + 1, p_offset: offset });
  const items = data.slice(0, PAGE);
  // Kart önizlemesi (avatar yığını + son etkinlik) ayrı, ekleyici bir RPC'dir; okunamazsa kart onsuz çizilir. Kart çizmeyen yüzeyler (kenar çubuğu,
  // docs/history/466-*) `preview: false` ile bu ikinci isteği hiç göndermez.
  const preview = items.length && withPreview
    ? await rows<{ teamId: string; membersPreview: TeamSummary["membersPreview"]; recent: TeamSummary["recent"] }>("my_teams_preview", { p_ids: items.map((team) => team.id) }).catch(() => [])
    : [];
  const byTeam = new Map((Array.isArray(preview) ? preview : []).map((row) => [row.teamId, row]));
  return {
    items: items.map((team) => ({ ...team, membersPreview: byTeam.get(team.id)?.membersPreview ?? [], recent: byTeam.get(team.id)?.recent ?? null })),
    total: null,
    nextOffset: data.length > PAGE ? offset + PAGE : null,
  };
}

export const createTeam = (name: string, description: string, tone: string) => rpc<string>("team_create", { p_name: name, p_description: description, p_tone: tone });

export const updateTeam = (team: string, patch: Record<string, unknown>) => rpc<void>("team_update", { p_team: team, p_patch: patch });

/** Bir ekibin kimliği ya da kısa adıyla özeti (listeden bulunur; üye olmayan için varlığı sızmaz → null). */
export async function fetchMyTeam(idOrSlug: string): Promise<TeamSummary | null> {
  for (let offset = 0; offset < 600; offset += PAGE) {
    const page = await listMyTeams(offset);
    const found = page.items.find((team) => team.id === idOrSlug || team.slug === idOrSlug);
    if (found) return found;
    if (page.nextOffset === null) return null;
  }
  return null;
}

export const fetchTeamPolicy = async (team: string): Promise<TeamPolicy> => {
  const { data, error } = await supabase
    .from("teams")
    .select(
      "content_owner, offboard_default, default_member_role, invite_link_ttl_days, publish_external_role, guest_invite_role, export_role",
    )
    .eq("id", team)
    .maybeSingle();
  if (error) throw toTeamError(error);
  if (!data) throw new TeamActionError("team_not_found", translateForRuntime("tm.error.team_not_found"));
  return camelize<TeamPolicy>(data);
};

export const myTeamCan = async (team: string, cap: string): Promise<boolean> => Boolean(await rpc<boolean>("team_my_can", { p_team: team, p_cap: cap }));

export const deleteTeam = (team: string, confirm: string, deleteSpaces: boolean) => rpc<void>("team_delete", { p_team: team, p_confirm: confirm, p_delete_spaces: deleteSpaces });

export const leaveTeam = (team: string) => rpc<void>("team_leave", { p_team: team });

export const transferOwnership = (team: string, user: string) => rpc<void>("team_transfer_ownership", { p_team: team, p_new_owner: user });

// ---------------------------------------------------------------------------------------------
// Space'ler ve erişim
// ---------------------------------------------------------------------------------------------

export async function listTeamSpaces(team: string, offset = 0): Promise<{ items: TeamSpaceRow[]; total: null; nextOffset: number | null }> {
  const data = await rows<TeamSpaceRow>("team_list_spaces", { p_team: team, p_limit: PAGE + 1, p_offset: offset });
  return { items: data.slice(0, PAGE), total: null, nextOffset: data.length > PAGE ? offset + PAGE : null };
}

/** `channel` verilirse projenin kanalı da açılır (yeni 7 argümanlı imza); verilmezse eski imza çağrılır (eski veritabanıyla uyumlu). */
export const createTeamSpace = (team: string, title: string, description: string, kind: string, groups: string[], mode: string, channel?: boolean) =>
  rpc<string>("team_create_space", {
    p_team: team,
    p_title: title,
    p_description: description,
    p_kind: kind,
    p_groups: groups,
    p_mode: mode,
    ...(channel === undefined ? {} : { p_channel: channel }),
  });

/** Var olan proje için kanal aç (kart menüsü "Kanal aç"). */
export const createProjectChannel = (space: string) => rpc<string>("team_create_project_channel", { p_space: space });

export const fetchSpaceAccess = (space: string) => rpc<{ mode: string; isLibrary: boolean; entries: AccessEntry[] }>("team_space_access", { p_space: space });

const entriesOut = (entries: AccessEntry[]) => entries.map((e) => ({ type: e.type, id: e.id, level: e.level }));

export const setSpaceAccess = (space: string, mode: "all" | "selected" | "admins", entries: AccessEntry[]) => rpc<void>("team_set_space_access", { p_space: space, p_mode: mode, p_entries: entriesOut(entries) });

/** Çağıranın ekibin okuyabildiği projelerindeki seviyesi (tek çağrı): `Map<space id, seviye>`. */
export async function fetchMySpaceLevels(team: string): Promise<Map<string, TeamSpaceLevel>> {
  const data = await rows<{ spaceId: string; level: TeamSpaceLevel }>("team_my_space_levels", { p_team: team });
  return new Map(data.map((row) => [row.spaceId, row.level]));
}

export const fetchAccessOverview = (team: string) => rows<TeamAccessOverviewRow>("team_access_overview", { p_team: team });

// ---------------------------------------------------------------------------------------------
// Üyeler, davetler, gruplar, konuklar
// ---------------------------------------------------------------------------------------------

export async function listTeamMembers(team: string, search: string, role: string | null, offset = 0): Promise<{ items: TeamMember[]; total: null; nextOffset: number | null }> {
  const data = await rows<TeamMember>("team_list_members", { p_team: team, p_search: search || null, p_role: role, p_limit: PAGE + 1, p_offset: offset });
  return { items: data.slice(0, PAGE), total: null, nextOffset: data.length > PAGE ? offset + PAGE : null };
}

/**
 * Şu an çevrimiçi ekip üyeleri (docs/history/517-*): görünürlük kişi başına sunucuda (`_presence_can_view`), en çok 200 kişi. Sayfalama yoktur;
 * arama ve rol süzgeci istemcide uygulanır (topluluk "Çevrimiçi" süzgeciyle aynı).
 */
export async function listTeamOnlineMembers(team: string, limit = 100): Promise<TeamMember[]> {
  return rows<TeamMember>("team_online_members", { p_team: team, p_limit: limit });
}

export const setMemberRole = (team: string, user: string, role: TeamRole) => rpc<void>("team_set_member_role", { p_team: team, p_user: user, p_role: role });

export const memberContentSummary = (team: string, user: string) => rpc<Record<string, number>>("team_member_content_summary", { p_team: team, p_user: user });

export const removeMember = (team: string, user: string, mode: "team" | "member" | "personal", newOwner: string | null, notify: boolean) =>
  rpc<Record<string, unknown>>("team_remove_member", { p_team: team, p_user: user, p_mode: mode, p_new_owner: newOwner, p_notify: notify });

export const inviteUser = (team: string, username: string, role: TeamRole, guestDays: number | null, guestOrg: string | null) =>
  rpc<string>("team_invite_user", { p_team: team, p_username: username.replace(/^@/, "").trim(), p_role: role, p_guest_days: guestDays, p_guest_org: guestOrg });

export const listMyInvitations = () => rows<TeamInvitation>("my_team_invitations");

export const respondInvitation = (invitation: string, accept: boolean) => rpc<{ status: "accepted" | "declined"; teamId?: string; slug?: string }>("team_respond_invitation", { p_invitation: invitation, p_accept: accept });

export const listPendingInvites = (team: string) => rows<TeamPendingInvite>("team_list_invitations", { p_team: team });

export const cancelInvitation = (invitation: string) => rpc<void>("team_cancel_invitation", { p_invitation: invitation });

export const listInviteLinks = (team: string) => rows<TeamInviteLink>("team_list_invite_links", { p_team: team });

/** Ham bağlantı jetonu yalnız oluştururken bir kez döner (sunucuda SHA-256 özeti durur). */
export const createInviteLink = (team: string, role: TeamRole, maxUses: number | null, ttlDays: number | null) =>
  rpc<{ token: string; linkId: string; expiresAt: string; maxUses: number | null; role: TeamRole }>("team_create_invite_link", { p_team: team, p_role: role, p_max_uses: maxUses, p_ttl_days: ttlDays });

export const revokeInviteLink = (link: string) => rpc<void>("team_revoke_invite_link", { p_link: link });

export interface TeamLinkPreview {
  teamName: string;
  tone: string;
  role: TeamRole;
  memberCount: number;
  alreadyMember: boolean;
  valid: boolean;
  expiresAt: string;
}

export const previewTeamLink = (token: string) => rpc<TeamLinkPreview>("preview_team_link", { p_token: token });

export const joinTeamViaLink = (token: string) => rpc<{ teamId: string; slug: string }>("join_team_via_link", { p_token: token });

export const listTeamGroups = (team: string) => rows<TeamGroup>("team_list_groups", { p_team: team });

export const createTeamGroup = (team: string, name: string, tone: string, lead: string | null) => rpc<string>("team_create_group", { p_team: team, p_name: name, p_tone: tone, p_lead: lead });

export const updateTeamGroup = (group: string, patch: Record<string, unknown>) => rpc<void>("team_update_group", { p_group: group, p_patch: patch });

export const deleteTeamGroup = (group: string) => rpc<void>("team_delete_group", { p_group: group });

export const setGroupMembers = (group: string, users: string[]) => rpc<void>("team_set_group_members", { p_group: group, p_users: users });

export const linkSpaceGroup = (spaceGroup: string, teamGroup: string | null) => rpc<void>("team_link_space_group", { p_space_group: spaceGroup, p_team_group: teamGroup });

export const listTeamGuests = (team: string) => rows<TeamGuest>("team_list_guests", { p_team: team });

export const extendGuest = (team: string, user: string, days: number) => rpc<string>("team_extend_guest", { p_team: team, p_user: user, p_days: days });

export const pruneExpiredGuests = (team: string) => rpc<number>("team_prune_expired_guests", { p_team: team });

// ---------------------------------------------------------------------------------------------
// Kanallar
// ---------------------------------------------------------------------------------------------

/** Ekibin TÜM kanalları — ekip kanalları + proje/dosya/ek kanallar — etkin sessizlik kaynağıyla (`team_channels_overview`, docs/history/369-*). */
export const listTeamChannels = async (team: string) => {
  // v2 düzey/süre sütunlarını da döner; migration henüz uygulanmadıysa eski işleve düşer.
  // v3 kişisel arşiv/listeden kaldırma işaretlerini de döner (docs/history/489-*); eski sunucuda v2'ye, o da yoksa ilk işleve düşer.
  try {
    return await rows<TeamChannel>("team_channels_overview_v3", { p_team: team });
  } catch {
    try {
      return await rows<TeamChannel>("team_channels_overview_v2", { p_team: team });
    } catch {
      return rows<TeamChannel>("team_channels_overview", { p_team: team });
    }
  }
};

/**
 * Projeye ana kanal DIŞINDA bir kanal ekler: `file` verilirse o dosyanın sohbet kanalı (dosya başına en çok bir; ad dosyadan), verilmezse adlı ek kanal
 * ("duyurular" gibi). Yalnız proje lideri; dosya kanalı kendiliğinden açılmaz, dosya oluştururken sorulur ya da sonradan eklenir.
 */
export const addProjectChannel = (project: string, input: { name?: string | null; description?: string; file?: string | null; posting?: "members" | "admins"; notify?: "all" | "mentions" | "none" }) =>
  rpc<string>("team_add_project_channel", {
    p_project: project,
    p_name: input.name ?? null,
    p_description: input.description ?? "",
    p_file: input.file ?? null,
    p_posting: input.posting ?? "members",
    p_notify: input.notify ?? "mentions",
  });

/** Ekibin tamamını (`project` boş) ya da bir projeyi sessize al / sesini aç. Etkin sessizlik ekip → proje → kanal birleşimidir. */
export const setTeamMute = (team: string, project: string | null, muted: boolean) => rpc<void>("team_set_mute", { p_team: team, p_project: project, p_muted: muted });

/** Çağıranın sessize aldığı ekipler ve projeler (satır = sessiz; `projectId` boş = ekibin tamamı). */
export const listMyTeamMutes = () => rows<{ teamId: string; projectId: string | null }>("team_my_mutes");

/** Süreli ekip/proje sessizlikleri ve bitişleri (docs/history/486-*); eski sunucuda boş. */
export const listMyTeamMuteUntil = () => rows<{ teamId: string; projectId: string | null; untilAt: string }>("team_my_mute_until").catch(() => []);

/** Ekibi/projeyi süreyle sessize al (`until` boş = süresiz); `muted=false` kaldırır. */
export const muteTeam = (team: string, project: string | null, muted: boolean, until: string | null) => rpc<void>("team_mute", { p_team: team, p_project: project, p_muted: muted, p_until: until });

/** Kanalı süreyle sessize al (düzeyine dokunmaz); `until` boşsa süreli sessizliği kaldırır. */
export const muteChannelUntil = (channel: string, until: string | null) => rpc<void>("team_mute_channel", { p_channel: channel, p_until: until });

/** "Tüm ekip sohbetleri" düzeyim (null = kanalın kendi varsayılanı). */
export const setTeamChatLevel = (team: string, level: "all" | "mentions" | "none" | null) => rpc<void>("team_set_chat_level", { p_team: team, p_level: level });

/** Ekip merkezi düzeyi (docs/history/487-*): "all" | "important" | "none" ("none" = ekibi süresiz sessize al; sessizliği de kaldırır). */
export const setTeamHubLevel = (team: string, level: "all" | "important" | "none") => rpc<void>("team_set_hub_level", { p_team: team, p_level: level });

/** Kişisel ekip tercihlerim: "Tüm ekip sohbetleri" düzeyi + ekip merkezi düzeyi. Eski sunucuda yalnız sohbet düzeyi bilinir. */
export const fetchTeamPrefs = async (team: string): Promise<{ chatLevel: "all" | "mentions" | "none" | null; hubLevel: "all" | "important" | null }> => {
  try {
    const list = await rows<{ chatLevel: "all" | "mentions" | "none" | null; hubLevel: "all" | "important" | null }>("team_my_prefs_v2", { p_team: team });
    return { chatLevel: list[0]?.chatLevel ?? null, hubLevel: list[0]?.hubLevel ?? null };
  } catch {
    return { chatLevel: await fetchTeamChatLevel(team), hubLevel: null };
  }
};

/** Proje düzeyi: "all" | "mentions" (projedeki kanalların varsayılanı) | "none" (projeyi sessize al) | null (Varsayılan: ekip sohbet düzeyini izle). */
export const setTeamProjectLevel = (team: string, project: string, level: "all" | "mentions" | "none" | null) => rpc<void>("team_set_project_level", { p_team: team, p_project: project, p_level: level });

/** Seçilmiş proje sohbet düzeylerim (proje kimliği → düzey); eski sunucuda boş. */
export const listMyProjectLevels = async (team: string): Promise<Record<string, "all" | "mentions">> => {
  try {
    const list = await rows<{ projectId: string; chatLevel: "all" | "mentions" }>("team_my_project_levels", { p_team: team });
    return Object.fromEntries(list.map((row) => [row.projectId, row.chatLevel]));
  } catch {
    return {};
  }
};

export const fetchTeamChatLevel = async (team: string): Promise<"all" | "mentions" | "none" | null> => {
  try {
    const list = await rows<{ chatLevel: "all" | "mentions" | "none" | null }>("team_my_prefs", { p_team: team });
    return list[0]?.chatLevel ?? null;
  } catch {
    return null;
  }
};

export const createTeamChannel = (team: string, input: { name: string; description: string; mode: string; space: string | null; posting: string; notify: string; entries: AccessEntry[] }) =>
  rpc<string>("team_create_channel", { p_team: team, p_name: input.name, p_description: input.description, p_mode: input.mode, p_space: input.space, p_posting: input.posting, p_notify: input.notify, p_entries: entriesOut(input.entries) });

export const updateTeamChannel = (channel: string, patch: Record<string, unknown>) => rpc<void>("team_update_channel", { p_channel: channel, p_patch: patch });

export const archiveTeamChannel = (channel: string, archived: boolean) => rpc<void>("team_archive_channel", { p_channel: channel, p_archived: archived });

export const deleteTeamChannel = (channel: string) => rpc<void>("team_delete_channel", { p_channel: channel });

export const setChannelNotify = (channel: string, level: "all" | "mentions" | "none" | null) => rpc<void>("team_set_channel_notify", { p_channel: channel, p_level: level });

export const fetchChannelAccess = (channel: string) => rpc<{ mode: string; entries: AccessEntry[] }>("team_channel_access", { p_channel: channel });

export const setChannelAccess = (channel: string, entries: AccessEntry[]) => rpc<void>("team_set_channel_access", { p_channel: channel, p_entries: entriesOut(entries) });

export const moderateTeamMessage = (message: string) => rpc<void>("team_moderate_message", { p_message: message });

// ---------------------------------------------------------------------------------------------
// Panel, denetim, dışa aktarma
// ---------------------------------------------------------------------------------------------

export const fetchTeamInsights = (team: string, days: number) => rpc<TeamInsightsData>("team_insights", { p_team: team, p_days: days });

export const listMyTodos = () => rows<TeamTodo>("my_team_todos");

export async function listAudit(team: string, category: string | null, days: number, before: string | null): Promise<TeamAuditEntry[]> {
  return rows<TeamAuditEntry>("team_audit_list", { p_team: team, p_category: category, p_days: days, p_limit: PAGE + 1, p_before: before });
}

export const fetchAuditStats = (team: string, days: number) => rpc<Record<string, number>>("team_audit_stats", { p_team: team, p_days: days });

export const exportTeam = (team: string) => rpc<Record<string, unknown>>("team_export", { p_team: team });

export interface ChannelMember {
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  teamRole: TeamRole;
}

export const listChannelMembers = (channel: string, offset = 0) => rows<ChannelMember>("team_channel_members", { p_channel: channel, p_limit: 200, p_offset: offset });
