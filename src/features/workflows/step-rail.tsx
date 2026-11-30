"use client";

import { useState } from "react";
import { ArrowDown } from "@/components/icons/arrow-down";
import { ArrowRight } from "@/components/icons/arrow-right";
import { Plus } from "@/components/icons/plus";
import { ScrollRow } from "@/components/ui/scroll-row";
import { useTranslation } from "@/lib/i18n/language-provider";
import { cn } from "@/lib/utils";
import type { WorkflowStep } from "@/types";
import { STEP_TYPE_META, stepSubtitle } from "./step-meta";

/** Bir adımın yayın için eksiği var mı: ad yok ya da içeriği yok/okunamıyor (`validateWorkflow` kuralının görsel aynası). */
export function stepIncomplete(step: WorkflowStep): boolean {
  return !step.title.trim() || !step.content || Boolean(step.contentMissing);
}

/**
 * Adım rayı (docs/history/505-*, Creator Studio "Adımlar" adımı): adımlar yatay bir şeritte 1 → 2 → 3 olarak durur, seçilen adımın
 * editörü rayın altında açılır. Sırayı değiştirmek: sürükle-bırak (fare) ya da adım kartındaki Yukarı/Aşağı (dokunmatik, klavye).
 * Eksik adım (adsız / içeriksiz) `showProblems` açıkken kırmızı halkalı numara taşır.
 */
export function StepRail({
  steps,
  selectedId,
  onSelect,
  onReorder,
  onAdd,
  showProblems,
}: {
  steps: WorkflowStep[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onReorder: (from: number, to: number) => void;
  onAdd: () => void;
  showProblems: boolean;
}) {
  const { t } = useTranslation();
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);

  return (
    <ScrollRow className="items-center gap-1.5 pb-2" data-step-rail="">
      {steps.map((step, index) => {
        const selected = step.id === selectedId;
        const bad = showProblems && stepIncomplete(step);
        const Icon = STEP_TYPE_META[step.stepType].icon;
        return (
          <div key={step.id} className="flex shrink-0 items-center gap-1.5">
            <div
              draggable
              onDragStart={(event) => {
                setDragIndex(index);
                event.dataTransfer.effectAllowed = "move";
                event.dataTransfer.setData("text/plain", step.id);
              }}
              onDragOver={(event) => {
                if (dragIndex === null) return;
                event.preventDefault();
                setOverIndex(index);
              }}
              onDrop={(event) => {
                event.preventDefault();
                if (dragIndex !== null && dragIndex !== index) onReorder(dragIndex, index);
                setDragIndex(null);
                setOverIndex(null);
              }}
              onDragEnd={() => {
                setDragIndex(null);
                setOverIndex(null);
              }}
              className={cn(dragIndex === index && "opacity-40")}
            >
              <button
                type="button"
                onClick={() => onSelect(step.id)}
                aria-current={selected ? "step" : undefined}
                data-step-chip={step.id}
                title={t("workflow.dragStep")}
                className={cn(
                  "flex h-10 max-w-[14rem] items-center gap-2 rounded-sm border bg-surface pl-2 pr-3 text-small font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
                  selected ? "border-primary bg-primary-soft text-primary-text" : "border-border-strong text-text hover:bg-surface-soft",
                  overIndex === index && dragIndex !== index && "border-dashed border-primary",
                )}
              >
                <span
                  aria-hidden
                  className={cn(
                    "grid h-6 w-6 shrink-0 place-items-center rounded-full text-caption font-semibold",
                    bad ? "border-2 border-danger bg-danger-soft text-danger" : selected ? "bg-primary text-primary-foreground" : "bg-surface-soft text-text-secondary",
                  )}
                >
                  {index + 1}
                </span>
                <Icon size={16} aria-hidden className="shrink-0 text-text-muted" />
                <span className={cn("min-w-0 truncate", !step.title.trim() && "font-normal text-text-muted")}>{step.title.trim() || t("workflow.untitledStep")}</span>
              </button>
            </div>
            {index < steps.length - 1 && <ArrowRight size={16} aria-hidden className="shrink-0 text-text-muted" />}
          </div>
        );
      })}
      <button
        type="button"
        onClick={onAdd}
        data-step-add=""
        className="flex h-10 shrink-0 items-center gap-1.5 rounded-sm border border-dashed border-border-strong px-3 text-small font-semibold text-text-secondary transition-colors hover:bg-surface-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
      >
        <Plus size={16} aria-hidden />
        {t("workflow.addStep")}
      </button>
    </ScrollRow>
  );
}

/**
 * Önizlemenin "Akış" görünümü: adımlar alt alta, aralarında bir sonraki adımın bu adımdan aldığı çıktı adları. Saf çizim (istek atmaz) —
 * canlı yayın akışı (`WorkflowFlow`) gibi ağır değildir, formdaki her değişiklikle birlikte güncellenir.
 */
export function StepFlowSummary({ steps }: { steps: WorkflowStep[] }) {
  const { t, language } = useTranslation();
  if (steps.length === 0) {
    return (
      <div className="rounded-md border border-dashed border-border-strong bg-surface-soft p-5 text-center" data-flow-empty="">
        <p className="text-small font-medium text-text">{t("workflow.noStepsTitle")}</p>
        <p className="mt-1 text-caption text-text-muted">{t("cs.workflow.flowEmpty")}</p>
      </div>
    );
  }
  return (
    <ol className="min-w-0" data-flow-summary="">
      {steps.map((step, index) => {
        const next = steps[index + 1];
        const carried = next ? next.inputs.filter((input) => input.source?.stepId === step.id) : [];
        const meta = STEP_TYPE_META[step.stepType];
        const Icon = meta.icon;
        const bad = stepIncomplete(step);
        const subtitle = stepSubtitle(step, language);
        return (
          <li key={step.id} className="min-w-0">
            <div className={cn("flex items-center gap-2 rounded-md border bg-surface px-3 py-2", bad ? "border-danger/60" : "border-border-strong")}>
              <span
                aria-hidden
                className={cn("grid h-6 w-6 shrink-0 place-items-center rounded-full text-caption font-semibold", bad ? "border-2 border-danger bg-danger-soft text-danger" : "bg-primary text-primary-foreground")}
              >
                {index + 1}
              </span>
              <span className="min-w-0 flex-1">
                <span className={cn("block truncate text-small font-semibold", step.title.trim() ? "text-text" : "text-text-muted")}>{step.title.trim() || t("workflow.untitledStep")}</span>
                <span className="flex min-w-0 items-center gap-1 text-caption text-text-muted">
                  <Icon size={12} aria-hidden className="shrink-0" />
                  <span className="truncate">{step.content ? [t(meta.labelKey), subtitle].filter(Boolean).join(" · ") : t("cs.workflow.noContentYet")}</span>
                </span>
              </span>
            </div>
            {next && (
              <div className="flex items-center gap-2 py-1 pl-4" aria-hidden>
                <span className="flex flex-col items-center text-border-strong">
                  <span className="h-1.5 w-px bg-border-strong" />
                  <ArrowDown size={12} />
                </span>
                {carried.length > 0 && (
                  <span className="flex min-w-0 flex-wrap gap-1">
                    {carried.map((input) => (
                      <span key={input.id} className="max-w-[10rem] truncate rounded-xs bg-primary-soft px-2 py-0.5 text-caption text-primary-text">
                        {step.outputs.find((output) => output.id === input.source!.outputId)?.label}
                      </span>
                    ))}
                  </span>
                )}
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
