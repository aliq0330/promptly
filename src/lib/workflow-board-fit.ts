import { computeFlowLayout, type FlowLayout, type FlowOptions, type FlowRelationLike, type FlowStepLike } from "./workflow-flow-layout.ts";

/**
 * Workflow "Pano" görünümünün ekrana oturması (docs/history/512-*): saf ve birim testli. Sabit genişlik yok — kapsayıcının GERÇEK genişliğine bakılır;
 * adımlar okunur kalacak kadar büyük ölçekle sığacak sütun sayısı seçilir (telefonda 1, tablette 2–3, masaüstünde 4), yetmezse en az 1 sütun.
 */

/** Yan yana adımlar arası boşluk: ok etiketi ("Oluşturulan görsel") adımların üstüne binmesin. */
export const BOARD_GAP_X = 120;
/** Bu ölçeğin altında yazı küçülür: bir sütun azaltılır. */
export const BOARD_MIN_READABLE = 0.8;
/** İlk açılışta ölçek bunu aşmaz (dar ekranda tek sütun büyüyüp devleşmesin). */
export const BOARD_MAX_INITIAL = 1.2;
export const BOARD_MIN_SCALE = 0.3;
export const BOARD_MAX_SCALE = 2.5;
export const BOARD_ZOOM_STEP = 1.25;
const MAX_COLUMNS = 4;

export function clampBoardScale(scale: number): number {
  if (!Number.isFinite(scale)) return 1;
  return Math.min(BOARD_MAX_SCALE, Math.max(BOARD_MIN_SCALE, scale));
}

export interface BoardFit {
  perRow: number;
  layout: FlowLayout;
  /** Kapsayıcıya sığan başlangıç ölçeği (`BOARD_MIN_SCALE`–`BOARD_MAX_INITIAL`). */
  fit: number;
}

export function pickBoardFit(
  steps: FlowStepLike[],
  options: Pick<FlowOptions, "showIo" | "showLinks" | "showRelations">,
  available: number,
  relations: FlowRelationLike[] = [],
): BoardFit {
  const widest = Math.max(1, Math.min(steps.length, MAX_COLUMNS));
  const avail = Math.max(1, available);
  let result: BoardFit | null = null;
  for (let perRow = widest; perRow >= 1; perRow -= 1) {
    const layout = computeFlowLayout(steps, { ...options, perRow, gapX: BOARD_GAP_X }, relations);
    const raw = avail / layout.width;
    result = { perRow, layout, fit: Math.min(BOARD_MAX_INITIAL, Math.max(BOARD_MIN_SCALE, raw)) };
    if (raw >= BOARD_MIN_READABLE) break;
  }
  return result as BoardFit;
}
