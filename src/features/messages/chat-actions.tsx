"use client";

import { TrashIcon } from "@/components/ui/motion-icons";
import { Archive } from "@/components/icons/archive";
import { ArchiveRestore } from "@/components/icons/archive-restore";
import { Eraser } from "@/components/icons/eraser";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { cn } from "@/lib/utils";
import { useTranslation } from "@/lib/i18n/language-provider";
import type { Conversation } from "@/types";
import { InlineAlert } from "@/components/ui/inline-alert";
import { DialogShell } from "@/components/ui/dialog-shell";

export type ChatConfirmKind = "delete" | "clear";

const itemClass = "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-small hover:bg-surface-soft disabled:opacity-50";

/**
 * The chat actions of an accepted conversation — Arşivle / Arşivden çıkar,
 * Sohbeti sil, Mesajları temizle. Rendered as leading items of the thread
 * header's existing "⋮" menu (`ProfileMoreMenu extraItems`), so there is one
 * menu, not two. Archive/unarchive act immediately (they are reversible and
 * delete nothing); delete and clear ask for confirmation first.
 */
export function ChatActionItems({
  conversation,
  busy,
  onToggleArchive,
  onAsk,
  close,
  clearOnly = false,
}: {
  /** `conversation.kind === "group"` ise "Sohbeti sil" yerine "Listemden kaldır" yazar (grup SİLİNMEZ; yalnız kişisel liste). */
  conversation: Conversation;
  busy: boolean;
  onToggleArchive: () => void;
  onAsk: (kind: ChatConfirmKind) => void;
  close: () => void;
  /** Yalnız "Mesajları temizle" (ekip kanalı: arşiv ve listeden kaldırma ekip listelerine yansımaz, docs/history/488-*). */
  clearOnly?: boolean;
}) {
  const { t } = useTranslation();
  const archived = Boolean(conversation.archivedAt);
  return (
    <>
      {!clearOnly && (
        <button
          type="button"
          role="menuitem"
          disabled={busy}
          onClick={() => {
            close();
            onToggleArchive();
          }}
          className={cn(itemClass, "text-text")}
        >
          {archived ? <ArchiveRestore size={16} /> : <Archive size={16} />}
          {archived ? t("messages.unarchive") : t("messages.archive")}
        </button>
      )}
      <button
        type="button"
        role="menuitem"
        disabled={busy}
        onClick={() => {
          close();
          onAsk("clear");
        }}
        className={cn(itemClass, "text-text")}
      >
        <Eraser size={16} />
        {t("messages.clearHistory")}
      </button>
      {!clearOnly && (
        <button
          type="button"
          role="menuitem"
          disabled={busy}
          onClick={() => {
            close();
            onAsk("delete");
          }}
          className={cn(itemClass, "text-danger")}
        >
          <TrashIcon size={16} />
          {conversation.kind === "group" ? t("groups.chat.hideFromList") : t("messages.deleteChat")}
        </button>
      )}
    </>
  );
}

/** Confirmation for the two actions that remove something from the viewer's own view. Says exactly what happens — and what does not. */
export function ChatConfirmModal({
  kind,
  isGroup = false,
  busy,
  error,
  onConfirm,
  onCancel,
}: {
  kind: ChatConfirmKind;
  /** Grup sohbeti: metinler "diğer üyeler" der ve eylem grubu değil yalnız kişisel görünümü etkiler. */
  isGroup?: boolean;
  busy: boolean;
  error: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const title = kind === "delete" ? (isGroup ? t("groups.chat.hideFromList") : t("messages.deleteChat")) : t("messages.clearHistory");
  const body =
    kind === "delete"
      ? isGroup
        ? t("groups.chat.hideFromListConfirm")
        : t("messages.deleteChatConfirm")
      : isGroup
        ? t("groups.chat.clearHistoryConfirm")
        : t("messages.clearHistoryConfirm");
  return (
    <Modal onClose={busy ? () => undefined : onCancel} labelledBy="chat-confirm-title">
      <DialogShell className="w-full max-w-sm space-y-4 rounded-lg card-flat p-5 shadow-pop">
        <h2 id="chat-confirm-title" className="text-body font-semibold text-text">
          {title}
        </h2>
        <p className="text-small text-text-secondary">{body}</p>
        {error && (
          <InlineAlert>
            {error}
          </InlineAlert>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={onCancel} disabled={busy}>
            {t("common.cancel")}
          </Button>
          <Button type="button" variant={kind === "delete" ? "danger" : "primary"} size="sm" onClick={onConfirm} disabled={busy}>
            {busy ? t("common.loading") : title}
          </Button>
        </div>
      </DialogShell>
    </Modal>
  );
}
