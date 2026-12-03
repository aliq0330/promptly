"use client";

import { ScrollRow } from "@/components/ui/scroll-row";
import { Skeleton } from "@/components/ui/skeleton";
import { useTranslation } from "@/lib/i18n/language-provider";
import { WorkflowFlowDiagram, useWorkflowFlow } from "./workflow-flow-diagram";

/** Telefonda tuvalin okunur kalması için alt genişlik: daha darda diyagram küçülmez, kaydırılır (`ScrollRow`). */
const MIN_BOARD_WIDTH = 720;

/**
 * Workflow sayfasının "Pano" görünümü (docs/history/511-*): adımlar, ok/çıktı→girdi akışı, adımın prompt kartı ve kartlar arası
 * ilişkiler workflow'un KENDİ verisinden hesaplanıp çizilir. Space, üyelik ya da kayıtlı pano yoktur; workflow'u okuyabilen herkes
 * panoyu da görür (okuma `fetchWorkflowById`'in RLS'ine dayanır: adımda yalnız okunabilen promptun kimlik+başlığı gelir).
 * Salt okunurdur ve workflow değişince kendiliğinden güncel kalır — düzenleme tek yerde: workflow'un kendisi.
 */
export function WorkflowBoardView({ workflowId }: { workflowId: string }) {
  const { t } = useTranslation();
  const { data, state } = useWorkflowFlow(workflowId);

  if (state === "loading") return <Skeleton className="h-64 w-full rounded-lg" />;
  if (state === "failed" || !data) {
    return (
      <p role="status" className="rounded-lg card-soft px-3 py-3 text-small text-text-secondary">
        {t("workflow.board.failed")}
      </p>
    );
  }
  return (
    <div className="space-y-2" data-workflow-board="">
      <ScrollRow className="rounded-lg card-soft" aria-label={t("workflow.board.aria")}>
        <div className="min-w-0 flex-1" style={{ minWidth: MIN_BOARD_WIDTH }}>
          <WorkflowFlowDiagram data={data} options={{ showIo: true, showLinks: true, showRelations: true }} fit={{ mode: "width" }} />
        </div>
      </ScrollRow>
      <p className="text-caption text-text-muted">{t("workflow.board.hint")}</p>
    </div>
  );
}
