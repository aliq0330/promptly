"use client";

import { useCallback, useEffect, useState } from "react";
import { Check } from "@/components/icons/check";
import { Loader2 } from "@/components/icons/loader-2";
import { DialogShell } from "@/components/ui/dialog-shell";
import { Portal } from "@/components/ui/portal";
import { useTranslation } from "@/lib/i18n/language-provider";
import {
  advanceBusy,
  busyProgress,
  busyStepState,
  startBusy,
  type ComposeBusy,
  type ComposeBusyMode,
  type ComposeBusyStep,
} from "@/lib/compose-busy";
import { cn } from "@/lib/utils";

/** Hızlı işlemde kart yanıp sönmesin: bu süre dolmadan çizilmez. */
const SHOW_AFTER_MS = 350;

/**
 * Oluşturma formlarının "Paylaş/Kaydet" bekleme durumu (docs/history/539-*): `begin` kartı kurar, `advance(anahtar)` gerçekten
 * başlayan adıma geçer, hata/erken dönüşte `end` kapatır. Başarıda sayfa değiştiği için kapatmak gerekmez.
 * Kart `ComposeShell`'e `busy` olarak verilir; yeni bir oluşturma formu aynı üçlüyü kullanır, kendi bekleme yüzeyini yazmaz.
 */
export function useComposeBusy() {
  const [busy, setBusy] = useState<ComposeBusy | null>(null);
  const begin = useCallback((mode: ComposeBusyMode, steps: ComposeBusyStep[]) => setBusy(startBusy(mode, steps)), []);
  const advance = useCallback((key: string) => setBusy((prev) => advanceBusy(prev, key)), []);
  const end = useCallback(() => setBusy(null), []);
  return { busy, begin, advance, end };
}

/** Form üstüne hafif örtü + ortada aşamalı kart: biten adım ✓, şu anki döner, altta tamamlanan adımlara bağlı ilerleme. */
export function ComposeBusyCard({ busy }: { busy: ComposeBusy }) {
  const { t } = useTranslation();
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setVisible(true), SHOW_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, []);
  if (!visible) return null;

  return (
    <Portal>
      <div data-compose-busy="" className="fixed inset-0 z-(--z-overlay) grid place-items-center bg-scrim p-4 animate-fade-in">
        <DialogShell role="status" aria-live="polite" className="max-w-sm animate-pop-in p-5">
          <div className="flex items-center gap-3">
            <Loader2 size={20} className="shrink-0 animate-spin text-primary-text" aria-hidden />
            <h2 className="font-display text-h3 font-bold text-text">{busy.mode === "share" ? t("compose.busy.sharing") : t("compose.busy.saving")}</h2>
          </div>
          <p className="mt-1 text-small text-text-secondary">{t("compose.busy.hint")}</p>
          <ul className="mt-4 space-y-3" data-compose-busy-steps="">
            {busy.steps.map((step, index) => {
              const state = busyStepState(busy, index);
              return (
                <li key={step.key} data-step-state={state} className={cn("flex items-center gap-3 text-body", state === "now" ? "font-semibold text-text" : state === "done" ? "text-text-secondary" : "text-text-muted")}>
                  <span
                    aria-hidden
                    className={cn(
                      "grid h-5 w-5 shrink-0 place-items-center rounded-full",
                      state === "done" && "bg-success text-success-foreground",
                      state === "todo" && "border-2 border-border-strong",
                    )}
                  >
                    {state === "done" && <Check size={12} />}
                    {state === "now" && <Loader2 size={20} className="animate-spin text-primary-text" />}
                  </span>
                  <span className="min-w-0 flex-1">{step.label}</span>
                  {state === "now" && step.detail && <span className="shrink-0 text-small font-normal text-text-muted">{step.detail}</span>}
                </li>
              );
            })}
          </ul>
          <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-surface-soft" aria-hidden>
            <div className="h-full rounded-full bg-primary transition-[width] duration-500 ease-out" style={{ width: `${busyProgress(busy)}%` }} />
          </div>
        </DialogShell>
      </div>
    </Portal>
  );
}
