"use client";

import { X } from "@/components/icons/x";
import { Scale } from "@/components/icons/scale";
import { Button } from "@/components/ui/button";
import { FLOATING_PANEL_CLASS } from "@/components/ui/floating";
import { useTranslation } from "@/lib/i18n/language-provider";
import { MAX_COMPARE_RESPONSES, canCompare } from "@/lib/request-responses";
import type { Prompt } from "@/types";
import { ResponseThumb } from "./response-row";

/**
 * Karşılaştırma çubuğu (docs/history/497-*): seçilen yanıtların küçük resimleri + "Karşılaştır". Yanıt satırlarındaki "Karşılaştırmaya ekle" ile
 * beslenir; basınca `/prompts/compare` açılır (karşılaştırma ayrı bir ekran DEĞİL, mevcut sayfadır). Altta yüzer; telefonda alt menü ve sabit eylem
 * satırının üstünde durur, ekran klavyesi açıkken gizlenir (`data-keyboard-hide`).
 */
export function CompareTray({ prompts, onRemove, onClear, onOpen }: { prompts: Prompt[]; onRemove: (promptId: string) => void; onClear: () => void; onOpen: () => void }) {
  const { t } = useTranslation();
  if (prompts.length === 0) return null;
  const ready = canCompare(prompts.map((p) => p.id));
  return (
    <div
      role="region"
      aria-label={t("rr.compare.trayAria")}
      data-compare-tray=""
      data-keyboard-hide=""
      className={`fixed inset-x-3 bottom-[calc(9rem+env(safe-area-inset-bottom))] z-(--z-popover) mx-auto flex max-w-xl items-center gap-3 p-2 md:bottom-6 ${FLOATING_PANEL_CLASS}`}
    >
      <div className="flex shrink-0 gap-2">
        {prompts.map((prompt) => (
          <span key={prompt.id} className="relative">
            <ResponseThumb prompt={prompt} className="h-11 w-11 rounded-sm" />
            <button
              type="button"
              onClick={() => onRemove(prompt.id)}
              aria-label={t("rr.compare.remove", { title: prompt.title })}
              className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-text text-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              <X size={12} aria-hidden />
            </button>
          </span>
        ))}
        {prompts.length < MAX_COMPARE_RESPONSES && <span aria-hidden className="h-11 w-11 rounded-sm border border-dashed border-control-border" />}
      </div>
      <div className="hidden min-w-0 flex-1 sm:block">
        <p className="truncate text-label font-semibold text-text">{t("rr.compare.trayTitle", { count: String(prompts.length) })}</p>
        <p className="truncate text-caption text-text-muted">{ready ? t("rr.compare.trayReady") : t("rr.compare.trayMore")}</p>
      </div>
      <span className="flex-1 sm:hidden" />
      <Button type="button" variant="ghost" size="sm" onClick={onClear}>
        {t("rr.compare.clear")}
      </Button>
      <Button type="button" size="sm" onClick={onOpen} disabled={!ready} data-compare-open="">
        <Scale size={16} aria-hidden />
        {t("rr.compare.open")}
      </Button>
    </div>
  );
}
