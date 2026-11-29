"use client";

import { useId, useState } from "react";
import { CircleCheck } from "@/components/icons/circle-check";
import { Check } from "@/components/icons/check";
import { X } from "@/components/icons/x";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DialogShell } from "@/components/ui/dialog-shell";
import { Textarea, fieldLabelClassName } from "@/components/ui/field";
import { InlineAlert } from "@/components/ui/inline-alert";
import { Modal } from "@/components/ui/modal";
import { findTool } from "@/lib/ai-tool-catalog";
import { useTranslation } from "@/lib/i18n/language-provider";
import { MAX_SELECTION_NOTE, normalizeSelectionNote, selectionNoteTooLong } from "@/lib/request-responses";
import type { Prompt } from "@/types";
import { ResponseThumb } from "./response-row";

/**
 * İstek sahibinin yanıt seçme penceresi (docs/history/497-*): masaüstünde ortada, telefonda alttan açılan yerden kopuk kart (ortak `Modal`).
 * Önizleme, ne olacağının üç maddesi ve isteğe bağlı herkese açık not. `mode="note"` aynı pencereyle yalnız notu düzenler (yanıt zaten seçili).
 * Onayı üst bileşen yapar (`onConfirm` hata fırlatırsa pencere açık kalır ve hata gösterilir).
 */
export function ResponsePickerDialog({
  prompt,
  mode,
  initialNote,
  onConfirm,
  onCancel,
}: {
  prompt: Prompt;
  /** `pick`: ilk seçim; `change`: başka yanıttan geçiş; `note`: seçili yanıtın notunu düzenle. */
  mode: "pick" | "change" | "note";
  initialNote?: string;
  onConfirm: (note: string | null) => Promise<void>;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const titleId = useId();
  const noteId = useId();
  const [note, setNote] = useState(initialNote ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const tooLong = selectionNoteTooLong(note);
  const tool = prompt.tool ? (findTool(prompt.tool)?.name ?? prompt.tool) : null;

  async function submit() {
    if (busy || tooLong) return;
    setBusy(true);
    setError(null);
    try {
      await onConfirm(normalizeSelectionNote(note));
    } catch (err) {
      setError(err instanceof Error ? err.message : t("common.errorGeneric"));
      setBusy(false);
    }
  }

  const title = mode === "note" ? t("rr.pick.noteDialogTitle") : mode === "change" ? t("rr.pick.dialogTitleChange") : t("rr.pick.dialogTitle");
  const confirmLabel = mode === "note" ? t("rr.pick.saveNote") : mode === "change" ? t("rr.pick.confirmChange") : t("rr.pick.confirm");

  return (
    <Modal onClose={busy ? () => undefined : onCancel} labelledBy={titleId}>
      <DialogShell data-response-picker="" className="flex max-h-[85dvh] w-full max-w-md flex-col overflow-hidden">
        <div className="flex shrink-0 items-center justify-between gap-2 px-5 pb-2 pt-4">
          <h2 id={titleId} className="font-display text-h3 font-bold text-text">
            {title}
          </h2>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            aria-label={t("common.close")}
            className="-mr-2 flex h-11 w-11 items-center justify-center rounded-sm text-text-secondary hover:bg-surface-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            <X size={20} aria-hidden />
          </button>
        </div>
        <form
          className="flex min-h-0 flex-1 flex-col"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 pb-4">
            <div className="flex items-center gap-3">
              <ResponseThumb prompt={prompt} className="h-18 w-18" />
              <div className="min-w-0">
                <p className="break-words text-h3 font-bold leading-snug text-text">{prompt.title}</p>
                <p className="mt-1 flex flex-wrap items-center gap-2 text-label text-text-muted">
                  <Avatar src={prompt.author.avatarUrl} alt="" size={20} />
                  <span className="truncate">{prompt.author.username}</span>
                  {tool && <Badge variant="neutral">{tool}</Badge>}
                </p>
              </div>
            </div>

            {mode !== "note" && (
              <ul className="space-y-2 text-small text-text-secondary">
                {[t("rr.pick.effectTop"), t("rr.pick.effectNotify", { name: prompt.author.displayName || prompt.author.username }), t("rr.pick.effectClosed")].map((line) => (
                  <li key={line} className="flex gap-2">
                    <Check size={16} aria-hidden className="mt-0.5 shrink-0 text-success" />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            )}

            <div>
              <label htmlFor={noteId} className={fieldLabelClassName}>
                {t("rr.pick.noteLabel")} <span className="font-normal text-text-muted">({t("rr.pick.noteOptional")})</span>
              </label>
              <Textarea
                id={noteId}
                value={note}
                onChange={(event) => setNote(event.target.value)}
                rows={3}
                placeholder={t("rr.pick.notePlaceholder")}
                invalid={tooLong}
                disabled={busy}
                data-selection-note=""
              />
              <p className={tooLong ? "mt-1 text-caption text-danger" : "mt-1 text-right text-caption text-text-muted"}>
                {t("rr.pick.noteCount", { count: String(note.trim().length), max: String(MAX_SELECTION_NOTE) })}
              </p>
            </div>
            {error && <InlineAlert>{error}</InlineAlert>}
          </div>
          <div data-dialog-footer="" className="flex shrink-0 justify-end gap-2 border-t border-border-soft px-5 py-3">
            <Button type="button" variant="ghost" onClick={onCancel} disabled={busy}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={busy || tooLong} data-pick-confirm="">
              <CircleCheck size={16} aria-hidden />
              {busy ? t("common.saving") : confirmLabel}
            </Button>
          </div>
        </form>
      </DialogShell>
    </Modal>
  );
}
