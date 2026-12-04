"use client";

import { useEffect, useState } from "react";
import { Maximize2 } from "@/components/icons/maximize-2";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useTranslation } from "@/lib/i18n/language-provider";
import { fetchSpaceItems, type SpaceItem } from "@/lib/supabase/spaces";

const PREVIEW_MAX = 60;

/**
 * Telefonda dosyanın "Pano" görünümü (mockup: önizleme + "Tam ekranda düzenle"): panonun öğeleri küçültülmüş, SALT OKUNUR bir haritada çizilir;
 * yerleştirme/çizim tam ekran pano sayfasındadır (iki parmakla gezinme orada). Yeni bir pano özelliği buraya konmaz.
 */
export function BoardPhonePreview({ boardId, onOpen }: { boardId: string; onOpen: () => void }) {
  const { t } = useTranslation();
  const [items, setItems] = useState<SpaceItem[] | null>(null);
  useEffect(() => {
    let live = true;
    void fetchSpaceItems(boardId)
      .then((list) => live && setItems(list))
      .catch(() => live && setItems([]));
    return () => {
      live = false;
    };
  }, [boardId]);

  const shown = (items ?? []).slice(0, PREVIEW_MAX);
  const minX = Math.min(...shown.map((i) => i.x), 0);
  const minY = Math.min(...shown.map((i) => i.y), 0);
  const maxX = Math.max(...shown.map((i) => i.x + i.w), 1);
  const maxY = Math.max(...shown.map((i) => i.y + i.h), 1);
  const width = Math.max(maxX - minX, 1);
  const height = Math.max(maxY - minY, 1);

  return (
    <div className="space-y-3" data-testid="board-phone-preview">
      <div className="overflow-hidden rounded-lg card-soft">
        {items === null ? (
          <Skeleton className="h-64 w-full" />
        ) : shown.length === 0 ? (
          <p className="grid h-64 place-items-center px-6 text-center text-small text-text-secondary">{t("tf.preview.empty")}</p>
        ) : (
          <svg viewBox={`${minX - 40} ${minY - 40} ${width + 80} ${height + 80}`} className="h-64 w-full" role="img" aria-label={t("tf.preview.aria")} data-preview-items={shown.length}>
            {shown.map((item) => (
              <g key={item.id}>
                <rect x={item.x} y={item.y} width={item.w} height={item.h} rx={12} className="fill-surface stroke-border-strong" strokeWidth={Math.max(width, height) / 400} />
                {item.title && (
                  <text x={item.x + item.w / 2} y={item.y + item.h / 2} textAnchor="middle" className="fill-text-secondary" fontSize={Math.max(width, height) / 40}>
                    {item.title.slice(0, 18)}
                  </text>
                )}
              </g>
            ))}
          </svg>
        )}
      </div>
      <p className="text-small text-text-secondary">{t("tf.preview.hint")}</p>
      <Button type="button" onClick={onOpen} className="h-12 w-full gap-2 rounded-sm" data-preview-open>
        <Maximize2 size={20} aria-hidden />
        {t("tf.preview.open")}
      </Button>
    </div>
  );
}
