"use client";

import { useEffect, useState } from "react";
import { Trash2 } from "@/components/icons/trash-2";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { InlineAlert } from "@/components/ui/inline-alert";
import { Skeleton } from "@/components/ui/skeleton";
import { SpaceDialog } from "@/features/spaces/space-modals";
import { useTranslation } from "@/lib/i18n/language-provider";
import type { TranslationKey } from "@/lib/i18n/translations";
import { friendlyServerMessage } from "@/lib/supabase/server-errors";
import { deleteComparison, fetchMyComparisons, type SavedComparison } from "@/lib/supabase/prompt-comparisons";
import { formatRelativeTime } from "@/lib/utils";

/** Kaydettiğim karşılaştırmalar: aç / sil. Yalnız referans listesi (kimlikler); prompt metni gösterilmez, açınca güncel hâliyle okunur. */
export function SavedComparisonsDialog({ onClose, onOpen }: { onClose: () => void; onOpen: (comparison: SavedComparison) => void }) {
  const { t, language } = useTranslation();
  const [state, setState] = useState<{ status: "loading" } | { status: "failed" } | { status: "ready"; items: SavedComparison[] }>({ status: "loading" });
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let cancelled = false;
    fetchMyComparisons()
      .then((items) => !cancelled && setState({ status: "ready", items }))
      .catch((err) => {
        console.error("SavedComparisonsDialog", err);
        if (!cancelled) setState({ status: "failed" });
      });
    return () => {
      cancelled = true;
    };
  }, [reload]);

  async function remove(id: string) {
    setError(null);
    try {
      await deleteComparison(id);
      setConfirmId(null);
      setState((current) => (current.status === "ready" ? { status: "ready", items: current.items.filter((item) => item.id !== id) } : current));
    } catch (err) {
      setError(friendlyServerMessage((err as Error).message) ?? t("cmp.saveFailed"));
    }
  }

  const kindKey = (kind: SavedComparison["kind"]): TranslationKey => `cmp.tab.${kind}` as TranslationKey;

  return (
    <SpaceDialog title={t("cmp.sessions.title")} onClose={onClose} overLayers footer={<Button type="button" variant="outline" onClick={onClose}>{t("cmp.sessions.close")}</Button>}>
      <div className="space-y-2" data-compare-sessions="">
        {error && <InlineAlert>{error}</InlineAlert>}
        {state.status === "loading" && (
          <div className="space-y-2" role="status">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
            <span className="sr-only">{t("cmp.loading")}</span>
          </div>
        )}
        {state.status === "failed" && (
          <div className="space-y-2" role="alert">
            <InlineAlert>{t("cmp.sessions.failed")}</InlineAlert>
            <Button type="button" variant="outline" size="sm" onClick={() => { setState({ status: "loading" }); setReload((n) => n + 1); }}>
              {t("cmp.retry")}
            </Button>
          </div>
        )}
        {state.status === "ready" && state.items.length === 0 && <p className="py-6 text-center text-small text-text-muted">{t("cmp.sessions.empty")}</p>}
        {state.status === "ready" && state.items.length > 0 && (
          <ul className="space-y-2">
            {state.items.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center gap-2 rounded-md border border-border-soft p-3" data-saved-comparison={item.id}>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-label font-semibold text-text">{item.title || t("cmp.sessions.untitled")}</p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-caption text-text-muted">
                    <Badge variant="neutral">{t(kindKey(item.kind))}</Badge>
                    <span>{t("cmp.sessions.items", { count: String(item.items.length) })}</span>
                    <span>· {formatRelativeTime(item.updatedAt, language)}</span>
                  </p>
                </div>
                {confirmId === item.id ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-caption text-text-secondary">{t("cmp.sessions.deleteConfirm")}</span>
                    <Button type="button" size="sm" variant="danger" onClick={() => void remove(item.id)}>
                      {t("cmp.sessions.delete")}
                    </Button>
                    <Button type="button" size="sm" variant="ghost" onClick={() => setConfirmId(null)}>
                      {t("cmp.sessions.close")}
                    </Button>
                  </div>
                ) : (
                  <div className="flex gap-2">
                    <Button type="button" size="sm" onClick={() => onOpen(item)} data-saved-open={item.id}>
                      {t("cmp.sessions.openOne")}
                    </Button>
                    <Button type="button" size="sm" variant="ghost" onClick={() => setConfirmId(item.id)} aria-label={t("cmp.sessions.delete")}>
                      <Trash2 size={16} aria-hidden="true" />
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </SpaceDialog>
  );
}
