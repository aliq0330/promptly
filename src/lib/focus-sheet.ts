/**
 * Odak'ın prompt sayfası (`docs/history/436-*`, `510-*`) — saf kurallar (React / Supabase yok, `focus-sheet.test.ts` sınar): telefonda sayfa
 * gönderinin altındadır ve akışı kaydırır gibi aşağıdan yukarı gelir; açılma ilerlemesi `p` (0 = kapalı şerit, 1 = tam sayfa) sürüklemeyle sürekli
 * değişir, bırakınca hız karar verir. Sekmeler, sonuç görsellerinde gezinme, klavye eşlemesi ve etkin gönderi hesabı da burada.
 */
import type { PostEntry } from "@/lib/supabase/feed";

/** Bir dokunuş ile sürükleme arasındaki sınır (px): daha azı dokunuştur (şerit açılır, sekme seçilir), fazlası sayfayı sürükler. */
export const FOCUS_SHEET_DRAG_SLOP = 6;
/** Bırakırken bu hızdan (px/ms) hızlı bir fırlatma, konuma bakmadan yönüne karar verir. */
export const FOCUS_PAGE_FLICK = 0.45;
/** Açılış / kapanış süresi (ms): 140/220/340 dilinin "gelen şey" ucu. */
export const FOCUS_PAGE_MS = 380;

/** İlerlemeyi 0..1 aralığına kıstırır. */
export function focusPageClamp(value: number): number {
  return Math.max(0, Math.min(1, value));
}

/**
 * Sürükleme sırasındaki ilerleme: parmak `dy` px (+ = aşağı) hareket etti; sayfa `distance` px yol alır (sahnenin yüksekliği), yukarı çekmek açar.
 * `start` = sürükleme başladığındaki ilerleme.
 */
export function focusPageDrag(start: number, dy: number, distance: number): number {
  if (distance <= 0) return focusPageClamp(start);
  return focusPageClamp(start - dy / distance);
}

/** Son örneklerden dikey hız (px/ms, + = yukarı). */
export function focusPageVelocity(samples: readonly { y: number; t: number }[]): number {
  if (samples.length < 2) return 0;
  const first = samples[0];
  const last = samples[samples.length - 1];
  return last.t > first.t ? (first.y - last.y) / (last.t - first.t) : 0;
}

/** Bırakınca sayfanın gideceği yer: hızlı fırlatma yönünü izler, yavaşsa yarıdan ötesi açık sayılır. */
export function focusPageRelease(progress: number, velocity: number): 0 | 1 {
  if (velocity > FOCUS_PAGE_FLICK) return 1;
  if (velocity < -FOCUS_PAGE_FLICK) return 0;
  return progress > 0.5 ? 1 : 0;
}

/** Açılış eğrisi (ease-out cubic): hızlı başlar, yerine yumuşak oturur. */
export function focusPageEase(t: number): number {
  const x = focusPageClamp(t);
  return 1 - Math.pow(1 - x, 3);
}

export type FocusTabId = "main" | "comments" | "results" | "versions";

/** Kartın sekmeleri: yalnız prompt'un sonuçları ve (varsa) sürümleri vardır; diğer türlerde ana sekme + yorumlar. */
export function focusTabs(kind: PostEntry["kind"], hasVersions: boolean): FocusTabId[] {
  if (kind !== "prompt") return ["main", "comments"];
  return hasVersions ? ["main", "comments", "results", "versions"] : ["main", "comments", "results"];
}

/** Sonuç görselleri arasında bir adım (uçlarda sarmaz). */
export function focusResultStep(index: number, count: number, direction: 1 | -1): number {
  if (count <= 0) return 0;
  return Math.max(0, Math.min(index + direction, count - 1));
}

/** Dikey kaydırıcıda etkin gönderi: her gönderi bir ekran yüksekliğidir. */
export function focusActiveIndex(scrollTop: number, clientHeight: number, count: number): number {
  if (count <= 0 || clientHeight <= 0) return 0;
  return Math.max(0, Math.min(Math.round(scrollTop / clientHeight), count - 1));
}

export type FocusKeyAction = "next" | "prev" | "resultNext" | "resultPrev" | "first" | "last" | "panel" | "copy" | "close";

/** ↑ ↓ / PageUp PageDown / j k gönderiler, ← → / h l sonuç görselleri, P panel, C kopyala, Esc kapat. */
export function focusKeyAction(key: string): FocusKeyAction | null {
  switch (key) {
    case "ArrowDown":
    case "PageDown":
    case "j":
      return "next";
    case "ArrowUp":
    case "PageUp":
    case "k":
      return "prev";
    case "ArrowRight":
    case "l":
      return "resultNext";
    case "ArrowLeft":
    case "h":
      return "resultPrev";
    case "Home":
      return "first";
    case "End":
      return "last";
    case "p":
    case "P":
      return "panel";
    case "c":
    case "C":
      return "copy";
    case "Escape":
      return "close";
    default:
      return null;
  }
}
