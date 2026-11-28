"use client";

import { useState } from "react";
import { ArrowUpRight } from "@/components/icons/arrow-up-right";
import { Pin } from "@/components/icons/pin";
import { Search } from "@/components/icons/search";
import { Star } from "@/components/icons/star";
import { ConfirmDialog } from "@/features/groups/confirm-dialog";
import { InfoCard, InfoFacts, InfoIdentity, InfoPanelShell, InfoRow } from "@/features/messages/info-panel-kit";
import { NOTIFY_PICK_LABEL, NotifyMuteFor, NotifySection } from "@/features/notify/notify-section";
import { muteUntilFromHours, pickToServer, roomPickOf, type NotifyPick } from "@/lib/notify-standard";
import { useTranslation } from "@/lib/i18n/language-provider";
import { archiveCommunityRoom, deleteCommunityRoom, setRoomMuteUntil, setRoomNotify } from "@/lib/supabase/community-rooms";
import type { CommunityRoom } from "@/types";
import { RoomFormModal } from "./room-form-modal";
import { RoomIconTile } from "./room-icon";
import { patchCachedRoom, refreshCommunityRooms } from "./use-community-rooms";
import { InlineAlert } from "@/components/ui/inline-alert";

/**
 * Oda bilgisi (docs/history/353-*; tam ekran panel: docs/history/489-*): Topluluk/Ekip bilgisiyle AYNI iskelet (`InfoPanelShell` — telefonda tam ekran, geniş ekranda sağdan panel).
 * A kimlik · B kim görür/yazar/üyeler/çevrimiçi · C bildirimler (dört seçenek + süreli sessiz) · D sabit · yıldızlı · ara · E Topluluk bilgisi · F yönetim (Düzenle · Arşivle · Sil [yalnız sahip]).
 * Yetkiyi yalnızca gizlemek yetmez: her işlem sunucuda yeniden yetkilendirilir.
 */
export function RoomInfoSheet({
  community,
  rooms,
  room,
  canManage,
  isOwner,
  pinnedCount,
  starredCount,
  memberCount,
  onlineCount,
  onOpenCommunityInfo,
  onShowPinned,
  onSearch,
  onClose,
  onGone,
}: {
  community: { id: string; name: string };
  rooms: readonly CommunityRoom[];
  room: CommunityRoom;
  canManage: boolean;
  /** Odayı yalnız topluluk sahibi siler. */
  isOwner: boolean;
  /** Yalnız açık odanın sabit mesajı bilinir; başka odanın bilgisi açıldıysa 0 verilir ve satır pasif kalır. */
  pinnedCount: number;
  starredCount: number;
  /** Erişim ve sayılar (B bölümü): topluluğun üye ve çevrimiçi sayısı (oda başına üyelik yoktur). */
  memberCount: number;
  onlineCount: number;
  /** E bölümü: üst düzey bilgiye (Topluluk bilgisi) geçiş. */
  onOpenCommunityInfo: () => void;
  onShowPinned: () => void;
  onSearch: () => void;
  onClose: () => void;
  /** Oda arşivlendi/silindi: sohbet varsayılan odaya döner. */
  onGone: () => void;
}) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<"archive" | "delete" | null>(null);
  const [editing, setEditing] = useState(false);
  const readOnly = !room.isDefault && room.postingPolicy === "admins";

  async function changeNotify(next: NotifyPick) {
    setBusy(true);
    setError(null);
    const server = pickToServer(next);
    const before = { notifyLevel: room.notifyLevel, muted: room.muted, mutedUntil: room.mutedUntil };
    patchCachedRoom(community.id, room.id, { notifyLevel: server, muted: server === "none", mutedUntil: null });
    try {
      await setRoomNotify(room.id, server);
      await refreshCommunityRooms(community.id);
    } catch {
      patchCachedRoom(community.id, room.id, before);
      setError(t("rooms.chat.muteFailed"));
    } finally {
      setBusy(false);
    }
  }

  async function muteFor(hours: number | null) {
    setBusy(true);
    setError(null);
    const until = hours === null ? null : muteUntilFromHours(hours);
    patchCachedRoom(community.id, room.id, { mutedUntil: until });
    try {
      await setRoomMuteUntil(room.id, until);
      await refreshCommunityRooms(community.id);
    } catch {
      patchCachedRoom(community.id, room.id, { mutedUntil: room.mutedUntil });
      setError(t("rooms.chat.muteFailed"));
    } finally {
      setBusy(false);
    }
  }

  async function run(kind: "archive" | "delete") {
    setBusy(true);
    setError(null);
    try {
      if (kind === "archive") await archiveCommunityRoom(room.id, true);
      else await deleteCommunityRoom(room.id);
      await refreshCommunityRooms(community.id);
      setConfirm(null);
      onGone();
    } catch {
      setError(t("rooms.info.failed"));
    } finally {
      setBusy(false);
    }
  }

  const buttonClass = "flex h-11 flex-1 items-center justify-center rounded-sm border border-border text-small font-semibold text-text hover:bg-surface-soft disabled:opacity-50";

  return (
    <>
      <InfoPanelShell title={room.name} titleId="room-info-title" onClose={busy ? () => undefined : onClose} attrs={{ "data-room-info": "" }}>
        <InfoIdentity
          media={<RoomIconTile icon={room.icon} size={104} className="rounded-xl" />}
          name={room.name}
          sub={t("rooms.info.title", { community: community.name })}
          description={room.description || t("rooms.info.noDescription")}
        />

        <InfoFacts
          data-info-facts=""
          facts={[
            [t("rooms.info.whoSees"), room.readPolicy === "staff" ? t("rooms.info.seesStaff") : t("rooms.info.seesAll")],
            [t("rooms.info.whoPosts"), room.isDefault ? t("rooms.info.postsDefault") : room.postingPolicy === "admins" ? t("rooms.info.postsStaff") : t("rooms.info.postsAll")],
            [t("tm.chan.members"), t("tm.chat.memberCount", { count: memberCount })],
            [t("tm.chan.online"), t("tm.chat.memberCount", { count: onlineCount })],
          ]}
        />

        <InfoCard>
          <div className="px-4 py-4">
            <NotifySection<NotifyPick>
              testId="room"
              heading={t("rooms.info.notifyHeading")}
              value={roomPickOf(room.notifyLevel, room.effectiveLevel !== undefined, room.muted)}
              disabled={busy}
              onChange={(next) => void changeNotify(next)}
              mute={<NotifyMuteFor testId="room" until={room.mutedUntil} busy={busy} onPick={(h) => void muteFor(h)} onClear={() => void muteFor(null)} />}
              items={[
                { key: "default", description: room.effectiveLevel && !room.notifyLevel && !room.mutedUntil ? t("notify.default.room", { level: t(NOTIFY_PICK_LABEL[room.effectiveLevel]) }) : t("notify.default.roomUnknown") },
                { key: "all", description: t("notify.room.all") },
                { key: "mentions", description: t("notify.room.mentions") },
                { key: "none", description: t("notify.room.none") },
              ]}
            />
          </div>
        </InfoCard>

        <InfoCard>
          <InfoRow icon={<Pin size={20} />} onClick={pinnedCount > 0 ? onShowPinned : undefined} value={pinnedCount > 0 ? pinnedCount : t("messages.contact.none")} testId="pinned" attrs={{ "data-room-info-row": "pinned" }}>
            {t("rooms.info.pinned")}
          </InfoRow>
          <InfoRow icon={<Star size={20} />} href="/messages/starred" value={starredCount > 0 ? starredCount : t("messages.contact.none")} testId="starred" attrs={{ "data-room-info-row": "starred" }}>
            {t("messages.contact.starred")}
          </InfoRow>
          <InfoRow icon={<Search size={20} />} onClick={onSearch} testId="search" attrs={{ "data-room-info-row": "search" }}>
            {t("rooms.info.search")}
          </InfoRow>
          <InfoRow icon={<ArrowUpRight size={20} />} onClick={onOpenCommunityInfo} testId="community" attrs={{ "data-room-info-row": "community" }}>
            {t("groups.chat.info")}
          </InfoRow>
        </InfoCard>

        {readOnly && !canManage && <p className="mx-6 mt-3 text-caption text-text-muted">{t("rooms.info.readOnlyHint")}</p>}

        {canManage && (
          <div className="mx-4 mt-3 space-y-2" data-room-admin>
            <p className="px-2 text-caption font-semibold text-text-muted">{t("rooms.info.adminHeading")}</p>
            <div className="flex gap-2">
              <button type="button" data-room-edit onClick={() => setEditing(true)} className={buttonClass}>
                {t("rooms.info.edit")}
              </button>
              {!room.isDefault && (
                <button type="button" data-room-archive onClick={() => setConfirm("archive")} className={buttonClass}>
                  {t("rooms.manage.archive")}
                </button>
              )}
              {!room.isDefault && isOwner && (
                <button type="button" data-room-delete onClick={() => setConfirm("delete")} className="flex h-11 flex-1 items-center justify-center rounded-sm border border-danger/40 text-small font-semibold text-danger hover:bg-danger-soft">
                  {t("tm.chan.delete")}
                </button>
              )}
            </div>
          </div>
        )}
        {error && !confirm && <InlineAlert className="mx-4 mt-3">{error}</InlineAlert>}
      </InfoPanelShell>

      {confirm && (
        <ConfirmDialog
          id="room-confirm-title"
          overLayers
          title={confirm === "archive" ? t("rooms.info.archiveTitle", { name: room.name }) : t("rooms.manage.deleteTitle", { name: room.name })}
          body={confirm === "archive" ? t("rooms.info.archiveBody") : t("rooms.manage.deleteBody")}
          confirmLabel={confirm === "archive" ? t("rooms.manage.archive") : t("tm.chan.delete")}
          danger={confirm === "delete"}
          busy={busy}
          error={error}
          onCancel={() => setConfirm(null)}
          onConfirm={() => void run(confirm)}
        />
      )}
      {editing && <RoomFormModal communityId={community.id} rooms={rooms} room={room} onClose={() => setEditing(false)} onSaved={() => setEditing(false)} />}
    </>
  );
}
