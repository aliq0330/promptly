/**
 * Alttan açılan kartın (`Modal`) aşağı sürükleyerek kapanma kuralları — saf, DOM'suz (birim testli).
 *
 * Yatay kaydırılan bir şeridin (çip satırı, tablo, kod bloğu) üzerinde başlayan dokunma kartı HİÇ sürüklemez: parmak şeritte
 * hafif aşağı kayınca kart kapanıyordu. Kart yalnız şerit dışındaki alandan sürüklenir.
 */

/** Bir öğenin yatay kaydırılabilen şerit olup olmadığı: taşan genişlik + `overflow-x: auto | scroll`. */
export function isHorizontalScroller(el: { scrollWidth: number; clientWidth: number; overflowX: string }): boolean {
  return el.scrollWidth > el.clientWidth + 1 && (el.overflowX === "auto" || el.overflowX === "scroll");
}

export interface DragSample {
  y: number;
  t: number;
}

/** Dikey hız (px/ms): son `windowMs` içindeki örneklerden — tek son örnekten değil (küçük bir kayma "fırlatma" sayılmasın). */
export function windowedVelocity(samples: readonly DragSample[], windowMs = 100): number {
  if (samples.length < 2) return 0;
  const last = samples[samples.length - 1];
  let from = last;
  for (let i = samples.length - 1; i >= 0; i--) {
    if (last.t - samples[i].t > windowMs) break;
    from = samples[i];
  }
  return last.t > from.t ? (last.y - from.y) / (last.t - from.t) : 0;
}

/** Fırlatma sayılması için kartın en az bu kadar aşağı gitmiş olması gerekir (px). */
export const FLING_MIN_DISTANCE = 48;

/** Bırakınca kart kapansın mı: yükseklik eşiği (en çok 140 px / %30) ya da yeterince yol almış hızlı fırlatma. */
export function shouldDismiss(dy: number, height: number, velocity: number): boolean {
  if (dy > Math.min(140, height * 0.3)) return true;
  return velocity > 0.6 && dy > FLING_MIN_DISTANCE;
}
