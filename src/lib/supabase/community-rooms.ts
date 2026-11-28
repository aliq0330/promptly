import { supabase } from "./client";
import { callRpc } from "./chat-groups";
import type { CommunityRoom, CommunityRoomIcon } from "@/types";

/**
 * Topluluk sohbet odaları veri erişimi (docs/history/352-*). Her yazma bir SECURITY DEFINER RPC'dir (kimlik auth.uid()'den, yetki
 * `manage_rooms` yeteneği); burası yalnızca çağırır ve sunucunun makine kodlarını çevrilmiş `GroupActionError`'a dönüştürür.
 */

interface RoomOverviewRow {
  id: string;
  name: string;
  description: string | null;
  icon: string;
  section: string | null;
  position: number;
  posting_policy: string;
  read_policy: string;
  is_default: boolean;
  archived_at: string | null;
  muted: boolean;
  unread_count: number | null;
  last_message_at: string | null;
  can_post: boolean;
  /** v2 (docs/history/486-*) sütunları; eski sunucuda yoktur. */
  notify_level?: string | null;
  muted_until?: string | null;
  effective_level?: string | null;
}

const LEVELS = ["all", "mentions", "none"] as const;
const asLevel = (v: unknown): "all" | "mentions" | "none" | null => (LEVELS as readonly unknown[]).includes(v) ? (v as "all" | "mentions" | "none") : null;

const ICONS: readonly string[] = ["message", "prompt", "image", "megaphone", "sparkles", "help", "shield", "palette"];

export function mapRoomRow(row: RoomOverviewRow): CommunityRoom {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    icon: (ICONS.includes(row.icon) ? row.icon : "message") as CommunityRoomIcon,
    section: row.section,
    position: row.position,
    postingPolicy: row.posting_policy === "admins" ? "admins" : "members",
    readPolicy: row.read_policy === "staff" ? "staff" : "all",
    isDefault: row.is_default,
    archivedAt: row.archived_at,
    muted: row.muted === true,
    unreadCount: Number(row.unread_count ?? 0),
    lastMessageAt: row.last_message_at,
    canPost: row.can_post === true,
    notifyLevel: asLevel(row.notify_level),
    mutedUntil: row.muted_until ?? null,
    effectiveLevel: asLevel(row.effective_level) ?? undefined,
  };
}

/** Bir topluluğun odaları + kişisel durumum + okunmamış sayıları. Üye değilsem ya da migration yoksa boş liste. */
export async function fetchCommunityRooms(communityId: string): Promise<CommunityRoom[]> {
  // v2 düzey/süre sütunlarını da döner; migration henüz uygulanmadıysa (eski sunucu) eski işleve düşer.
  const v2 = await supabase.rpc("community_rooms_overview_v2", { p_community_id: communityId });
  if (!v2.error) return Array.isArray(v2.data) ? (v2.data as RoomOverviewRow[]).map(mapRoomRow) : [];
  const { data, error } = await supabase.rpc("community_rooms_overview", { p_community_id: communityId });
  if (error) throw new Error(error.message);
  return Array.isArray(data) ? (data as RoomOverviewRow[]).map(mapRoomRow) : [];
}

export interface RoomInput {
  name: string;
  description?: string | null;
  icon?: CommunityRoomIcon;
  section?: string | null;
  postingPolicy?: "members" | "admins";
  readPolicy?: "all" | "staff";
}

export async function createCommunityRoom(communityId: string, input: RoomInput): Promise<string> {
  return callRpc<string>("create_community_room", {
    p_community_id: communityId,
    p_name: input.name,
    p_description: input.description?.trim() || null,
    p_icon: input.icon ?? "message",
    p_section: input.section?.trim() || null,
    p_posting_policy: input.postingPolicy ?? "members",
    p_read_policy: input.readPolicy ?? "all",
  });
}

export async function updateCommunityRoom(roomId: string, input: Partial<RoomInput>): Promise<void> {
  const patch: Record<string, unknown> = {};
  if (input.name !== undefined) patch.name = input.name;
  if (input.description !== undefined) patch.description = input.description?.trim() ?? "";
  if (input.icon !== undefined) patch.icon = input.icon;
  if (input.section !== undefined) patch.section = input.section?.trim() ?? "";
  if (input.postingPolicy !== undefined) patch.posting_policy = input.postingPolicy;
  if (input.readPolicy !== undefined) patch.read_policy = input.readPolicy;
  await callRpc<null>("update_community_room", { p_room_id: roomId, p_patch: patch });
}

export async function reorderCommunityRooms(communityId: string, roomIds: string[]): Promise<void> {
  await callRpc<null>("reorder_community_rooms", { p_community_id: communityId, p_room_ids: roomIds });
}

export async function archiveCommunityRoom(roomId: string, archived: boolean): Promise<void> {
  await callRpc<null>("archive_community_room", { p_room_id: roomId, p_archived: archived });
}

export async function deleteCommunityRoom(roomId: string): Promise<void> {
  await callRpc<null>("delete_community_room", { p_room_id: roomId });
}

/** Okundu imleci (yalnız Genel dışındaki odalar; Genel için `markConversationReadUpTo`). En iyi çaba: hata görüntülemeyi engellemez. */
export async function markRoomReadUpTo(roomId: string, upTo: string): Promise<boolean> {
  const { error } = await supabase.rpc("mark_room_read_up_to", { p_room_id: roomId, p_up_to: upTo });
  if (error) console.error("markRoomReadUpTo", error);
  return !error;
}

export async function setRoomMuted(roomId: string, muted: boolean): Promise<void> {
  await callRpc<null>("set_room_muted", { p_room_id: roomId, p_muted: muted });
}

/** Bu odadaki bildirim düzeyim: "all" | "mentions" | "none"; null = Varsayılan (topluluk sohbet düzeyini izle). Süreli sessizliği iptal eder. */
export async function setRoomNotify(roomId: string, level: "all" | "mentions" | "none" | null): Promise<void> {
  await callRpc<null>("set_room_notify", { p_room_id: roomId, p_level: level });
}

/** Odayı süreyle sessize al (düzeyine dokunmaz); `until` null ise süreli sessizliği kaldırır. */
export async function setRoomMuteUntil(roomId: string, until: string | null): Promise<void> {
  await callRpc<null>("set_room_mute_until", { p_room_id: roomId, p_until: until });
}

/** "Tüm topluluk sohbetleri" düzeyim (docs/history/486-*): "none" eski sohbet sessize almasıdır. */
export async function setCommunityChatLevel(communityId: string, level: "all" | "mentions" | "none"): Promise<void> {
  await callRpc<null>("set_community_chat_level", { p_community: communityId, p_level: level });
}

/** Odayı kendim için sabitle / sabitlemeyi kaldır (docs/history/381-*). */
export async function setRoomPinned(roomId: string, pinned: boolean): Promise<void> {
  await callRpc<null>("set_room_pinned", { p_room_id: roomId, p_pinned: pinned });
}

/**
 * Bir topluluktaki sabitlediğim odalar (oda kimliği → sabitleme zamanı). Eski veritabanında fonksiyon yoksa (migration henüz uygulanmadıysa)
 * sabit yokmuş gibi boş döner: liste sabitsiz çizilir, hiçbir şey kırılmaz.
 */
export async function fetchMyRoomPins(communityId: string): Promise<Map<string, string>> {
  const { data, error } = await supabase.rpc("my_room_pins", { p_community_id: communityId });
  if (error) {
    console.error("fetchMyRoomPins", error);
    return new Map();
  }
  const list = Array.isArray(data) ? (data as { room_id: string; pinned_at: string }[]) : [];
  return new Map(list.map((row) => [row.room_id, row.pinned_at]));
}
