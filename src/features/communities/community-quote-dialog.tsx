"use client";

import { useState } from "react";
import Link from "next/link";
import { Button, buttonClassName } from "@/components/ui/button";
import { DialogShell } from "@/components/ui/dialog-shell";
import { fieldControlClassName, fieldLabelClassName } from "@/components/ui/field";
import { InlineAlert } from "@/components/ui/inline-alert";
import { Modal } from "@/components/ui/modal";
import { QuotedCommunityArt, QuotedCommunityKicker, communityFactsLine, type CommunityPreview } from "@/features/quotes/quoted-community";
import { useTranslation } from "@/lib/i18n/language-provider";
import { quoteHref } from "@/lib/quotes";
import { createQuote, QUOTE_NOTE_MAX } from "@/lib/supabase/quotes";

/**
 * Topluluğu akışta gönderi olarak paylaşma penceresi (docs/history/537-*): topluluk sayfasındaki ⋮ menüsünün "Akışta gönderi olarak paylaş" satırı.
 * Önizleme gönderide görünecek olanın aynısıdır (not + topluluk kartı); not isteğe bağlı (≤ 500). Herkes paylaşabilir (üye olmak gerekmez);
 * tek yazma yolu `create_quote('community', …)`. Yazan kişi sonucu görür: başarıda "Gönderiyi aç", hatada sunucunun çevrilmiş nedeni.
 */
export function CommunityQuoteDialog({ card, onClose }: { card: CommunityPreview; onClose: () => void }) {
  const { t } = useTranslation();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [quoteId, setQuoteId] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      setQuoteId(await createQuote("community", card.id, note));
    } catch (err) {
      setError(err instanceof Error ? err.message : t("common.actionFailedRetry"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal onClose={() => !busy && onClose()} labelledBy="community-quote-title">
      <DialogShell data-community-quote="" className="w-full max-w-sm space-y-4 rounded-lg card-flat p-5 shadow-pop">
        <div>
          <h2 id="community-quote-title" className="text-body font-semibold text-text">
            {t("quotes.community.dialogTitle")}
          </h2>
          <p className="mt-1 text-small text-text-muted">{t("quotes.community.dialogHint")}</p>
        </div>

        <div data-community-quote-preview="" className="overflow-hidden rounded-md card-soft">
          <QuotedCommunityArt card={card} />
          <div className="space-y-1 p-3">
            <div className="flex items-center gap-2">
              <QuotedCommunityKicker />
            </div>
            <p className="text-body font-semibold text-text">{card.name}</p>
            <p className="text-caption font-semibold text-text-secondary">{communityFactsLine(t, card)}</p>
          </div>
        </div>

        {quoteId ? (
          <div className="space-y-3">
            <p role="status" data-community-quote-done="" className="text-small font-medium text-success">
              {t("quotes.community.done")}
            </p>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={onClose}>
                {t("common.close")}
              </Button>
              <Link href={quoteHref(quoteId)} className={buttonClassName({ size: "sm" })}>
                {t("quotes.community.openPost")}
              </Link>
            </div>
          </div>
        ) : (
          <>
            <div>
              <label htmlFor="community-quote-note" className={fieldLabelClassName}>
                {t("quotes.community.noteLabel")}
              </label>
              <textarea
                id="community-quote-note"
                value={note}
                onChange={(event) => setNote(event.target.value)}
                rows={3}
                maxLength={QUOTE_NOTE_MAX}
                disabled={busy}
                placeholder={t("quotes.community.notePlaceholder")}
                data-community-quote-note=""
                className={`${fieldControlClassName} resize-none py-2.5`}
              />
              <p className="mt-1 text-right text-caption text-text-muted">
                {note.length}/{QUOTE_NOTE_MAX}
              </p>
            </div>
            {error && <InlineAlert>{error}</InlineAlert>}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={onClose} disabled={busy}>
                {t("common.cancel")}
              </Button>
              <Button type="button" size="sm" onClick={() => void submit()} disabled={busy} data-community-quote-submit="">
                {busy ? t("common.loading") : t("quotes.community.submit")}
              </Button>
            </div>
          </>
        )}
      </DialogShell>
    </Modal>
  );
}
