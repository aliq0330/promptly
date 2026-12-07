"use client";

import { useState, type ReactNode } from "react";
import { ChartNoAxesColumn } from "@/components/icons/chart-no-axes-column";
import { Flag } from "@/components/icons/flag";
import { Pencil } from "@/components/icons/pencil";
import { ShareGlyph } from "@/components/icons/share-glyph";
import { ActionMenu, ActionMenuRows, type ActionMenuRow } from "@/components/ui/action-menu";
import { Button } from "@/components/ui/button";
import { DialogShell } from "@/components/ui/dialog-shell";
import { fieldControlClassName, fieldLabelClassName } from "@/components/ui/field";
import { InlineAlert } from "@/components/ui/inline-alert";
import { Modal } from "@/components/ui/modal";
import { TrashIcon } from "@/components/ui/motion-icons";
import { useAuth } from "@/features/auth/auth-provider";
import { useReport } from "@/features/moderation/report-provider";
import { usePersonMenuRows } from "@/features/prompts/person-menu-rows";
import { BlockDialog } from "@/features/prompts/post-menu";
import { ShareModal } from "@/features/prompts/share-modal";
import { StatisticsModal } from "@/features/statistics/statistics-modal";
import { useTranslation } from "@/lib/i18n/language-provider";
import { compareLayout, type PostMenuGroup } from "@/lib/post-menu";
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

type Dialog = "share" | "stats" | "edit" | "delete" | "block";

/** Menü açıkken kurulan satırlar: kişi satırlarının durum kancaları (takip, sessize alma, engel) yalnız burada çalışır. */
function QuoteMenuRows({
  quote,
  surface,
  close,
  sheet,
  open,
}: {
  quote: Quote;
  surface: "card" | "detail";
  close: () => void;
  sheet: boolean;
  open: (dialog: Dialog) => void;
}) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { openReport } = useReport();
  const mine = user?.id === quote.author.id;
  const person = usePersonMenuRows(quote.author, { enabled: Boolean(user) && !mine, withFollow: surface === "card", openBlock: () => open("block") });

  const rows: (ActionMenuRow & { order: number })[] = [];
  const add = (id: string, group: PostMenuGroup, order: number, row: Omit<ActionMenuRow, "group" | "key">) => rows.push({ key: id, group, order, ...row });

  if (surface === "card") add("share", "send", 10, { label: t("common.share"), icon: <ShareGlyph size={16} />, onSelect: () => open("share"), attrs: { "data-post-menu-item": "share" } });
  add("stats", "content", 10, { label: t("postMenu.stats"), icon: <ChartNoAxesColumn size={16} />, onSelect: () => open("stats"), attrs: { "data-post-menu-item": "stats" } });
  if (user && mine) {
    add("edit-note", "content", 20, { label: t("quotes.menu.editNote"), icon: <Pencil size={16} />, onSelect: () => open("edit"), attrs: { "data-post-menu-item": "edit" } });
    add("delete", "safety", 60, { label: t("quotes.menu.delete"), icon: <TrashIcon size={16} />, tone: "danger", onSelect: () => open("delete"), attrs: { "data-post-menu-item": "delete" } });
  } else if (user) {
    add("report", "safety", 40, {
      label: t("postMenu.report"),
      icon: <Flag size={16} />,
      tone: "danger",
      attrs: { "data-post-menu-item": "report" },
      onSelect: () => openReport({ type: "quote", id: quote.id, title: quote.note, subtitle: quote.author.username ? `@${quote.author.username}` : null }),
    });
  }
  rows.push(...person);
  rows.sort((a, b) => compareLayout({ group: a.group as PostMenuGroup, order: a.order }, { group: b.group as PostMenuGroup, order: b.order }));
  return <ActionMenuRows rows={rows} close={close} sheet={sheet} />;
}

/**
 * Alıntının ⋮ menüsü (kartta ve alıntı sayfasında AYNI bileşen; docs/history/498-*, 501-*): normal gönderilerin menüsüyle aynı kabuk (`ActionMenu`:
 * yatay üç nokta, telefonda alttan açılan kart) ve aynı satırlar: Paylaş (yalnız kartta — sayfada eylem çubuğunda) · İstatistik · kendi alıntısı: Notu düzenle +
 * Alıntıyı sil (onaylı) · başkasının alıntısı: Takip et (yalnız kartta) · Sessize al · Engelle · Şikâyet et. Alıntılanan içeriğin kendi yönetimi orijinalin
 * sayfasında kalır.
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
  const [dialog, setDialog] = useState<Dialog | null>(null);

  // Portal'daki pencerenin olayları React ağacında kartın bağlantısına kadar kabarmasın (kart açılmasın).
  const stop = (node: ReactNode) => (
    <div onClick={(event) => event.stopPropagation()} onPointerDown={(event) => event.stopPropagation()}>
      {node}
    </div>
  );

  return (
    <>
      <ActionMenu label={t("quotes.card.menu")} title={t("quotes.card.menu")} surface={surface} dataAttrs={{ "data-post-menu": surface, "data-quote-menu": quote.id }}>
        {(close, { sheet }) => <QuoteMenuRows quote={quote} surface={surface} close={close} sheet={sheet} open={setDialog} />}
      </ActionMenu>
      {dialog === "share" && stop(<ShareModal target={{ contentType: "quote", quote }} onClose={() => setDialog(null)} />)}
      {dialog === "stats" &&
        stop(<StatisticsModal target={{ contentType: "quote", contentId: quote.id, likeCount: quote.likeCount, commentCount: quote.commentCount }} onClose={() => setDialog(null)} />)}
      {dialog === "edit" && stop(<QuoteEditNoteDialog quote={quote} onClose={() => setDialog(null)} onSaved={(note) => onNoteChange?.(note)} />)}
      {dialog === "delete" && stop(<QuoteDeleteDialog quote={quote} onClose={() => setDialog(null)} onDeleted={onDeleted} />)}
      {dialog === "block" && stop(<BlockDialog author={quote.author} onClose={() => setDialog(null)} />)}
    </>
  );
}
