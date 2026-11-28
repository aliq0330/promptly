"use client";

import { useTranslation } from "@/lib/i18n/language-provider";
import type { TranslationKey } from "@/lib/i18n/translations";
import type { DnaAxisRow } from "@/lib/prompt-compare/dna";

const SIZE = 320;
const CENTER = SIZE / 2;
const RADIUS = 104;

function point(index: number, count: number, fraction: number): [number, number] {
  const angle = -Math.PI / 2 + (index * 2 * Math.PI) / count;
  return [CENTER + Math.cos(angle) * RADIUS * fraction, CENTER + Math.sin(angle) * RADIUS * fraction];
}

const polygon = (values: number[]) => values.map((value, index) => point(index, values.length, value / 100).map((n) => n.toFixed(1)).join(",")).join(" ");

/**
 * DNA kapsamı radarı (A kesikli gri, B dolu turuncu). Renk tek başına anlam taşımaz: çizgi biçimi de farklıdır ve sayılar yanında yazılıdır.
 * Renkler yalnız tokenlardan (`currentColor` / CSS değişkenleri) gelir.
 */
export function DnaRadar({ rows, labelOf }: { rows: DnaAxisRow[]; labelOf: (id: DnaAxisRow["id"]) => string }) {
  const { t } = useTranslation();
  if (rows.length < 3) return null;
  const a = rows.map((row) => row.a.percent ?? 0);
  const b = rows.map((row) => row.b.percent ?? 0);
  const summary = rows.map((row) => `${labelOf(row.id)} A ${row.a.percent ?? 0} B ${row.b.percent ?? 0}`).join("; ");
  return (
    <svg viewBox={`-50 0 ${SIZE + 100} ${SIZE}`} role="img" aria-label={t("cmp.dna.radarAria" as TranslationKey, { values: summary })} className="mx-auto h-auto w-full max-w-xs" data-dna-radar="">
      <g fill="none" stroke="var(--color-border)" strokeWidth="1">
        {[0.25, 0.5, 0.75, 1].map((ring) => (
          <polygon key={ring} points={polygon(rows.map(() => ring * 100))} />
        ))}
        {rows.map((row, index) => {
          const [x, y] = point(index, rows.length, 1);
          return <line key={row.id} x1={CENTER} y1={CENTER} x2={x} y2={y} />;
        })}
      </g>
      <polygon points={polygon(a)} fill="none" stroke="var(--color-text-secondary)" strokeWidth="2.5" strokeDasharray="6 5" data-radar-series="a" />
      <polygon points={polygon(b)} fill="var(--color-primary)" fillOpacity="0.18" stroke="var(--color-primary)" strokeWidth="3" data-radar-series="b" />
      <g fill="var(--color-text)" fontSize="12" fontWeight="600" stroke="none">
        {rows.map((row, index) => {
          const [x, y] = point(index, rows.length, 1.22);
          const anchor = Math.abs(x - CENTER) < 6 ? "middle" : x > CENTER ? "start" : "end";
          return (
            <text key={row.id} x={x} y={y + 4} textAnchor={anchor}>
              {labelOf(row.id)}
            </text>
          );
        })}
      </g>
    </svg>
  );
}
