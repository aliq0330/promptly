/**
 * «Sen» menüsündeki Yaratıcı paneli kutusunun çizgisi (docs/history/529-*) — SAF: günlük sayılardan SVG `points` metni üretir. Tek nokta ya da hepsi
 * sıfırsa düz çizgi döner (boş seri hiçbir şey çizmez). Y ekseni ters (SVG), uçlarda `pad` kadar boşluk bırakılır.
 */
export function sparklinePoints(series: readonly number[], width: number, height: number, pad = 2): string {
  const values = series.map((v) => (Number.isFinite(v) && v > 0 ? v : 0));
  if (values.length === 0) return "";
  const max = Math.max(...values);
  const innerW = Math.max(0, width - pad * 2);
  const innerH = Math.max(0, height - pad * 2);
  const step = values.length > 1 ? innerW / (values.length - 1) : 0;
  return values
    .map((v, i) => {
      const x = values.length > 1 ? pad + i * step : width / 2;
      const y = max === 0 ? height - pad : pad + innerH - (v / max) * innerH;
      return `${round(x)},${round(y)}`;
    })
    .join(" ");
}

const round = (n: number) => Math.round(n * 100) / 100;
