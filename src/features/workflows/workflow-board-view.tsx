"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Maximize2 } from "@/components/icons/maximize-2";
import { Minus } from "@/components/icons/minus";
import { Plus } from "@/components/icons/plus";
import { IconButton } from "@/components/ui/icon-button";
import { Skeleton } from "@/components/ui/skeleton";
import { useTranslation } from "@/lib/i18n/language-provider";
import { BOARD_GAP_X, BOARD_MAX_SCALE, BOARD_MIN_SCALE, BOARD_ZOOM_STEP, clampBoardScale, pickBoardFit } from "@/lib/workflow-board-fit";
import { WorkflowFlowDiagram, useWorkflowFlow } from "./workflow-flow-diagram";

const OPTIONS = { showIo: true, showLinks: true, showRelations: true } as const;

/**
 * Workflow sayfasının "Pano" görünümü (docs/history/511-*, 512-*): adımlar, ok/çıktı→girdi akışı, adımın prompt kartı ve kartlar arasındaki
 * ilişkiler workflow'un KENDİ verisinden hesaplanıp çizilir. Space, üyelik ya da kayıtlı pano yoktur; workflow'u okuyabilen herkes
 * panoyu da görür (okuma `fetchWorkflowById`'in RLS'ine dayanır: adımda yalnız okunabilen promptun kimlik+başlığı gelir).
 * Salt okunurdur. Ekrana oturma saf `lib/workflow-board-fit.ts`'tedir: kapsayıcının gerçek genişliği ölçülür, adımlar okunur kalacak
 * sütun sayısı seçilir ve ilk açılışta tüm içerik sığar. + / − / "Sığdır", iki parmakla yakınlaştırma ve Ctrl + tekerlek vardır.
 */
export function WorkflowBoardView({ workflowId }: { workflowId: string }) {
  const { t } = useTranslation();
  const { data, state } = useWorkflowFlow(workflowId);
  const viewportRef = useRef<HTMLDivElement>(null);
  const [available, setAvailable] = useState(0);
  const [zoom, setZoom] = useState(1);
  const anchorRef = useRef<number | null>(null);

  useLayoutEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const measure = () => setAvailable(el.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [state]);

  const board = useMemo(
    () => (data && available > 0 ? pickBoardFit(data.steps, OPTIONS, available, data.relations) : null),
    [data, available],
  );
  const fit = board?.fit ?? 1;
  const scale = clampBoardScale(fit * zoom);

  // Güncel değerler olay dinleyicilerinde (pinch/tekerlek) eskimesin.
  const live = useRef({ scale, fit });
  useLayoutEffect(() => {
    live.current = { scale, fit };
  });

  /** Yeni ölçeğe geçerken görünür alanın yatay ORTASINDAKİ nokta yerinde kalır. */
  const zoomTo = useCallback((next: number) => {
    const el = viewportRef.current;
    const { scale: current, fit: base } = live.current;
    if (el) anchorRef.current = (el.scrollLeft + el.clientWidth / 2) / current;
    setZoom(clampBoardScale(next) / base);
  }, []);

  useLayoutEffect(() => {
    const el = viewportRef.current;
    const center = anchorRef.current;
    if (!el || center === null) return;
    anchorRef.current = null;
    el.scrollLeft = Math.max(0, center * scale - el.clientWidth / 2);
  }, [scale]);

  const reset = useCallback(() => {
    anchorRef.current = null;
    setZoom(1);
    if (viewportRef.current) viewportRef.current.scrollLeft = 0;
  }, []);

  // Ctrl/⌘ + tekerlek (ve dokunmatik yüzeyde sıkıştırma): sayfayı değil panoyu yakınlaştırır.
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      zoomTo(live.current.scale * Math.exp(-event.deltaY * 0.01));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomTo, state]);

  // İki parmakla yakınlaştırma + fareyle yatay sürükleme (dokunmatikte tarayıcı kaydırır).
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ dist: number; scale: number } | null>(null);
  const drag = useRef<{ x: number; left: number } | null>(null);
  const distance = () => {
    const [a, b] = [...pointers.current.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size === 2) gesture.current = { dist: Math.max(1, distance()), scale: live.current.scale };
    else if (event.pointerType === "mouse" && event.button === 0) drag.current = { x: event.clientX, left: event.currentTarget.scrollLeft };
  };
  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(event.pointerId)) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size === 2 && gesture.current) {
      zoomTo(gesture.current.scale * (distance() / gesture.current.dist));
    } else if (drag.current) {
      event.currentTarget.scrollLeft = drag.current.left - (event.clientX - drag.current.x);
    }
  };
  const onPointerEnd = (event: React.PointerEvent<HTMLDivElement>) => {
    pointers.current.delete(event.pointerId);
    if (pointers.current.size < 2) gesture.current = null;
    drag.current = null;
  };

  if (state === "failed" || (state === "ready" && !data)) {
    return (
      <p role="status" className="rounded-lg card-soft px-3 py-3 text-small text-text-secondary">
        {t("workflow.board.failed")}
      </p>
    );
  }
  if (state === "loading") return <Skeleton className="h-64 w-full rounded-lg" />;

  return (
    <div className="space-y-2" data-workflow-board="">
      <div className="flex items-center justify-end gap-1" data-board-zoom="">
        <IconButton label={t("spaces.board.zoomOut")} onClick={() => zoomTo(scale / BOARD_ZOOM_STEP)} disabled={scale <= BOARD_MIN_SCALE + 0.001} data-board-zoom-out="">
          <Minus size={16} />
        </IconButton>
        <span className="min-w-12 text-center text-caption font-semibold tabular-nums text-text-secondary" data-board-zoom-value="" aria-live="polite">
          {Math.round(scale * 100)}%
        </span>
        <IconButton label={t("spaces.board.zoomIn")} onClick={() => zoomTo(scale * BOARD_ZOOM_STEP)} disabled={scale >= BOARD_MAX_SCALE - 0.001} data-board-zoom-in="">
          <Plus size={16} />
        </IconButton>
        <IconButton label={t("spaces.board.fit")} onClick={reset} data-board-fit="">
          <Maximize2 size={16} />
        </IconButton>
      </div>
      <div
        ref={viewportRef}
        role="region"
        aria-label={t("workflow.board.aria")}
        data-board-viewport=""
        className="overflow-x-auto overscroll-x-contain rounded-lg card-soft"
        style={{ touchAction: "pan-x pan-y" }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onPointerLeave={onPointerEnd}
      >
        {data && board ? (
          <div className="flex">
            <div className="mx-auto" data-board-scale={scale.toFixed(3)} data-board-columns={board.perRow}>
              <WorkflowFlowDiagram data={data} options={{ ...OPTIONS, perRow: board.perRow, gapX: BOARD_GAP_X }} fit={{ mode: "fixed", scale }} />
            </div>
          </div>
        ) : (
          <div className="h-48" />
        )}
      </div>
      <p className="text-caption text-text-muted">{t("workflow.board.hint")}</p>
    </div>
  );
}
