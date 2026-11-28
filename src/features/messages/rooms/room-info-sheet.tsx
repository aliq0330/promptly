"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight } from "@/components/icons/arrow-up-right";
import { Pin } from "@/components/icons/pin";
import { Search } from "@/components/icons/search";
import { Star } from "@/components/icons/star";
import { X } from "@/components/icons/x";
import { Modal } from "@/components/ui/modal";
import { ConfirmDialog } from "@/features/groups/confirm-dialog";
import { NOTIFY_PICK_LABEL, NotifyMuteFor, NotifySection } from "@/features/notify/notify-section";
import { muteUntilFromHours, pickToServer, roomPickOf, type NotifyPick } from "@/lib/notify-standard";
import { useTranslation } from "@/lib/i18n/language-provider";
import { archiveCommunityRoom, setRoomMuteUntil, setRoomNotify } from "@/lib/supabase/community-rooms";
import { cn } from "@/lib/utils";
import type { CommunityRoom } from "@/types";
import { RoomFormModal } from "./room-form-modal";
import { RoomIconTile } from "./room-icon";
import { patchCachedRoom, refreshCommunityRooms } from "./use-community-rooms";
import { InlineAlert } from "@/components/ui/inline-alert";
import { DialogShell } from "@/components/ui/dialog-shell";

/**
 * Oda bilgisi (Yön A, mockup "Topluluk 4", docs/history/353-*): topluluk sohbetinin oda çipinden / bilgi sayfasındaki oda satırından açılan alttan sayfa.
 * Kim görür · Kim yazar, bu odadaki bildirim (Tümü / Sessiz — oda bildirimi iki düzeylidir), sabit mesajlar · ara · topluluk sayfası ve
 * (oda yönetimi yetkisine) Düzenle · Arşivle. Yetkiyi yalnızca gizlemek yetmez: her işlem sunucuda yeniden yetkilendirilir.
 */
export function RoomInfoSheet({
  community,
  rooms,
  room,
  canManage,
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
  /** Oda arşivlendi: sohbet varsayılan odaya döner. */
  onGone: () => void;
}) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmArchive, setConfirmArchive] = useState(false);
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

  async function archive() {
    setBusy(true);
    setError(null);
    try {
      await archiveCommunityRoom(room.id, true);
      await refreshCommunityRooms(community.id);
      setConfirmArchive(false);
      onGone();
    } catch {
      setError(t("rooms.info.failed"));
    } finally {
      setBusy(false);
    }
  }

  const facts: [string, string][] = [
    [t("rooms.info.whoSees"), room.readPolicy === "staff" ? t("rooms.info.seesStaff") : t("rooms.info.seesAll")],
    [t("rooms.info.whoPosts"), room.isDefault ? t("rooms.info.postsDefault") : room.postingPolicy === "admins" ? t("rooms.info.postsStaff") : t("rooms.info.postsAll")],
    [t("tm.chan.members"), t("tm.chat.memberCount", { count: memberCount })],
    [t("tm.chan.online"), t("tm.chat.memberCount", { count: onlineCount })],
  ];
  const rowClass =
    "flex min-h-12 w-full items-center gap-3 border-b border-border-soft px-4 text-left last:border-b-0 hover:bg-surface-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus disabled:opacity-50";

  return (
    <>
      <Modal onClose={busy ? () => undefined : onClose} labelledBy="room-info-title">
        <DialogShell data-room-info className="flex max-h-[85dvh] w-full max-w-md flex-col rounded-t-xl border border-border-soft bg-surface shadow-pop sm:rounded-lg">
          <div className="flex shrink-0 items-center gap-3 px-5 pb-2 pt-5">
            <RoomIconTile icon={room.icon} size={40} />
            <div className="min-w-0 flex-1 leading-tight">
              <h2 id="room-info-title" className="truncate font-display text-h3 font-bold text-text">
                {room.name}
              </h2>
              <p className="truncate text-small text-text-muted">{t("rooms.info.title", { community: community.name })}</p>
            </div>
            <button type="button" onClick={onClose} aria-label={t("common.close")} className="grid h-9 w-9 shrink-0 place-items-center rounded-sm bg-surface-soft text-text-secondary hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus">
              <X size={20} aria-hidden />
            </button>
          </div>

          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 pb-4">
            <p className="text-small leading-relaxed text-text-secondary">{room.description || t("rooms.info.noDescription")}</p>

            <dl className="overflow-hidden rounded-lg border border-border-soft">
              {facts.map(([label, value]) => (
                <div key={label} className="flex items-baseline justify-between gap-3 border-b border-border-soft px-4 py-2.5 text-small last:border-b-0">
                  <dt className="text-text-muted">{label}</dt>
                  <dd className="text-right font-semibold text-text">{value}</dd>
                </div>
              ))}
            </dl>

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

            <div className="overflow-hidden rounded-lg border border-border-soft">
              <button type="button" data-room-info-row="pinned" disabled={pinnedCount === 0} onClick={onShowPinned} className={rowClass}>
                <Pin size={20} className="shrink-0 text-text" aria-hidden />
                <span className="min-w-0 flex-1 text-small font-semibold text-text">{t("rooms.info.pinned")}</span>
                <span className="text-small text-text-muted">{pinnedCount}</span>
              </button>
              <Link href="/messages/starred" data-room-info-row="starred" className={rowClass}>
                <Star size={20} className="shrink-0 text-text" aria-hidden />
                <span className="min-w-0 flex-1 text-small font-semibold text-text">{t("messages.contact.starred")}</span>
                <span className="text-small text-text-muted">{starredCount}</span>
              </Link>
              <button type="button" data-room-info-row="search" onClick={onSearch} className={rowClass}>
                <Search size={20} className="shrink-0 text-text" aria-hidden />
                <span className="min-w-0 flex-1 text-small font-semibold text-text">{t("rooms.info.search")}</span>
              </button>
              <button type="button" data-room-info-row="community" onClick={onOpenCommunityInfo} className={rowClass}>
                <ArrowUpRight size={20} className="shrink-0 text-primary-text" aria-hidden />
                <span className="min-w-0 flex-1 text-small font-semibold text-primary-text">{t("groups.chat.info")}</span>
              </button>
            </div>

            {readOnly && !canManage && <p className="text-caption text-text-muted">{t("rooms.info.readOnlyHint")}</p>}

            {canManage && (
              <div className="space-y-2" data-room-admin>
                <p className="text-caption font-semibold text-text-muted">{t("rooms.info.adminHeading")}</p>
                <div className="flex gap-2">
                  <button type="button" data-room-edit onClick={() => setEditing(true)} className="flex h-11 flex-1 items-center justify-center rounded-sm border border-border text-small font-semibold text-text hover:bg-surface-soft">
                    {t("rooms.info.edit")}
                  </button>
                  {!room.isDefault && (
                    <button type="button" data-room-archive onClick={() => setConfirmArchive(true)} className={cn("flex h-11 flex-1 items-center justify-center rounded-sm border border-border text-small font-semibold text-text hover:bg-surface-soft")}>
                      {t("rooms.manage.archive")}
                    </button>
                  )}
                </div>
              </div>
            )}
            {error && !confirmArchive && (
              <InlineAlert>
                {error}
              </InlineAlert>
            )}
          </div>
        </DialogShell>
      </Modal>

      {confirmArchive && (
        <ConfirmDialog
          id="room-archive-title"
          title={t("rooms.info.archiveTitle", { name: room.name })}
          body={t("rooms.info.archiveBody")}
          confirmLabel={t("rooms.manage.archive")}
          busy={busy}
          error={error}
          onCancel={() => setConfirmArchive(false)}
          onConfirm={() => void archive()}
        />
      )}
      {editing && <RoomFormModal communityId={community.id} rooms={rooms} room={room} onClose={() => setEditing(false)} onSaved={() => setEditing(false)} />}
    </>
  );
}
