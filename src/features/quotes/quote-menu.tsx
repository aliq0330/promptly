"use client";

import { useMemo, useState, type ReactNode } from "react";
import { ChartNoAxesColumn } from "@/components/icons/chart-no-axes-column";
import { Flag } from "@/components/icons/flag";
import { Pencil } from "@/components/icons/pencil";
import { Share2 } from "@/components/icons/share-2";
import { Button } from "@/components/ui/button";
import { DialogShell } from "@/components/ui/dialog-shell";
import { fieldControlClassName, fieldLabelClassName } from "@/components/ui/field";
import { InlineAlert } from "@/components/ui/inline-alert";
import { Modal } from "@/components/ui/modal";
import { TrashIcon } from "@/components/ui/motion-icons";
import { useAuth } from "@/features/auth/auth-provider";
import { useReport } from "@/features/moderation/report-provider";
import { ExtrasMenu } from "@/features/prompts/extras-menu";
import type { PostMenuExtra } from "@/features/prompts/post-menu-extras";
import { ShareModal } from "@/features/prompts/share-modal";
import { StatisticsModal } from "@/features/statistics/statistics-modal";
import { useTranslation } from "@/lib/i18n/language-provider";
import { deleteQuote, QUOTE_NOTE_MAX, updateQuoteNote, type Quote } from "@/lib/supabase/quotes";

/** "Alıntıyı sil" onayı (kart menüsü ve alıntı sayfasının ⋮ menüsü ortak kullanır): alıntı beğeni/yorumlarıyla kalkar, alıntılanan içerik durur. */
export function QuoteDeleteDialog({ quote, onClose, onDeleted }: { quote: Quote; onClose: () => void; onDeleted: () => void }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      await deleteQuote(quote.id);
      onClose();
      onDeleted();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("common.actionFailedRetry"));
      setBusy(false);
    }
  }

  return (
    <Modal onClose={() => !busy && onClose()} labelledBy="quote-delete-title">
      <DialogShell data-quote-delete className="w-full max-w-sm space-y-3 rounded-t-lg border border-border-soft bg-surface-elevated p-5 shadow-pop sm:rounded-lg">
        <h2 id="quote-delete-title" className="text-h3 font-bold text-text">
          {t("quotes.delete.title")}
        </h2>
        <p className="text-small text-text-secondary">{t("quotes.delete.body")}</p>
        {error && (
          <p role="alert" className="text-small text-danger">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
            {t("common.cancel")}
          </Button>
          <Button type="button" variant="danger" onClick={() => void remove()} disabled={busy} data-quote-delete-confirm="">
            {t("quotes.delete.confirm")}
          </Button>
        </div>
      </DialogShell>
    </Modal>
  );
}

/** "Notu düzenle" (docs/history/498-*): alıntının notunu değiştirir ya da boş bırakarak kaldırır; tek yazma yolu `update_quote_note` (yalnız sahibi). */
export function QuoteEditNoteDialog({ quote, onClose, onSaved }: { quote: Quote; onClose: () => void; onSaved: (note: string | null) => void }) {
  const { t } = useTranslation();
  const [note, setNote] = useState(quote.note ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const saved = await updateQuoteNote(quote.id, note);
      onSaved(saved);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("common.actionFailedRetry"));
      setBusy(false);
    }
  }

  return (
    <Modal onClose={() => !busy && onClose()} labelledBy="quote-edit-title">
      <DialogShell data-quote-edit className="w-full max-w-sm space-y-4 rounded-lg card-flat p-5 shadow-pop">
        <h2 id="quote-edit-title" className="text-body font-semibold text-text">
          {t("quotes.edit.title")}
        </h2>
        <div>
          <label htmlFor="quote-edit-note" className={fieldLabelClassName}>
            {t("quotes.section.noteLabel")}
          </label>
          <textarea
            id="quote-edit-note"
            value={note}
            onChange={(event) => setNote(event.target.value)}
            rows={4}
            maxLength={QUOTE_NOTE_MAX}
            disabled={busy}
            placeholder={t("quotes.section.notePlaceholder")}
            data-quote-edit-input=""
            className={`${fieldControlClassName} resize-none py-2.5`}
          />
          <p className="mt-1 text-caption text-text-muted">{t("quotes.edit.hint")}</p>
        </div>
        {error && <InlineAlert>{error}</InlineAlert>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={onClose} disabled={busy}>
            {t("common.cancel")}
          </Button>
          <Button type="button" size="sm" onClick={() => void save()} disabled={busy} data-quote-edit-save="">
            {busy ? t("common.loading") : t("common.save")}
          </Button>
        </div>
      </DialogShell>
    </Modal>
  );
}

type Dialog = "share" | "stats" | "edit" | "delete";

/**
 * Alıntının ⋮ menüsü (kartta ve alıntı sayfasında AYNI bileşen; docs/history/498-*): normal gönderilerin menüsüyle aynı kabuk (`ExtrasMenu` → `ActionMenu`:
 * yatay üç nokta, telefonda alttan açılan kart). Satırlar: Paylaş (yalnız kartta — sayfada eylem çubuğunda) · İstatistik · kendi alıntısı: Notu düzenle +
 * Alıntıyı sil (onaylı) · başkasının alıntısı: Şikâyet et. Alıntılanan içeriğin kendi yönetimi orijinalin sayfasında kalır.
 */
export function QuoteMenu({
  quote,
  surface = "card",
  onDeleted,
  onNoteChange,
}: {
  quote: Quote;
  surface?: "card" | "detail";
  onDeleted: () => void;
  /** Not kaydedilince yeni not ile çağrılır — çağıran kartı/sayfayı yeniden yüklemeden günceller. */
  onNoteChange?: (note: string | null) => void;
}) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { openReport } = useReport();
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const mine = user?.id === quote.author.id;

  const items = useMemo(() => {
    const rows: PostMenuExtra[] = [];
    if (surface === "card") rows.push({ key: "share", label: t("common.share"), icon: <Share2 size={16} />, group: "send", order: 10, onSelect: () => setDialog("share") });
    rows.push({ key: "stats", label: t("postMenu.stats"), icon: <ChartNoAxesColumn size={16} />, group: "content", order: 10, onSelect: () => setDialog("stats") });
    if (user && mine) {
      rows.push({ key: "edit-note", label: t("quotes.menu.editNote"), icon: <Pencil size={16} />, group: "content", order: 20, onSelect: () => setDialog("edit") });
      rows.push({ key: "delete", label: t("quotes.menu.delete"), icon: <TrashIcon size={16} />, tone: "danger", group: "safety", order: 60, onSelect: () => setDialog("delete") });
    } else if (user) {
      rows.push({
        key: "report",
        label: t("postMenu.report"),
        icon: <Flag size={16} />,
        tone: "danger",
        group: "safety",
        order: 40,
        onSelect: () => openReport({ type: "quote", id: quote.id, title: quote.note, subtitle: quote.author.username ? `@${quote.author.username}` : null }),
      });
    }
    return rows;
  }, [surface, user, mine, quote.id, quote.note, quote.author.username, openReport, t]);

  // Portal'daki pencerenin olayları React ağacında kartın bağlantısına kadar kabarmasın (kart açılmasın).
  const stop = (node: ReactNode) => (
    <div onClick={(event) => event.stopPropagation()} onPointerDown={(event) => event.stopPropagation()}>
      {node}
    </div>
  );

  return (
    <>
      <ExtrasMenu items={items} label={t("quotes.card.menu")} title={t("quotes.card.menu")} surface={surface} dataAttrs={{ "data-quote-menu": quote.id }} />
      {dialog === "share" && stop(<ShareModal target={{ contentType: "quote", quote }} onClose={() => setDialog(null)} />)}
      {dialog === "stats" &&
        stop(<StatisticsModal target={{ contentType: "quote", contentId: quote.id, likeCount: quote.likeCount, commentCount: quote.commentCount }} onClose={() => setDialog(null)} />)}
      {dialog === "edit" && stop(<QuoteEditNoteDialog quote={quote} onClose={() => setDialog(null)} onSaved={(note) => onNoteChange?.(note)} />)}
      {dialog === "delete" && stop(<QuoteDeleteDialog quote={quote} onClose={() => setDialog(null)} onDeleted={onDeleted} />)}
    </>
  );
}
