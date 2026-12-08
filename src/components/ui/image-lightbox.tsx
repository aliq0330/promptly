"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft } from "@/components/icons/chevron-left";
import { ChevronRight } from "@/components/icons/chevron-right";
import { X } from "@/components/icons/x";
import { Portal } from "./portal";
import { lockBodyScroll, unlockBodyScroll } from "./modal";
import { useTranslation } from "@/lib/i18n/language-provider";
import { cn } from "@/lib/utils";
import { StorageImg } from "@/components/ui/storage-media";

export interface LightboxImage {
  url: string;
  alt?: string;
}

/**
 * A fullscreen image viewer — the "tıkladığımızda tam ekran olsun" request.
 * Built directly on `Portal` rather than the shared `Modal` shell: `Modal`
 * is specifically shaped for a card-style panel (bottom sheet on mobile,
 * centered dialog, `bg-surface` content) and would fight a lightbox's own
 * edge-to-edge black backdrop + centered, contain-fit image — but it DOES
 * reuse `Modal`'s own scroll lock (`lockBodyScroll`/`unlockBodyScroll`)
 * rather than a second one. Escape/backdrop-click closes; a multi-image
 * gallery gets arrow-key navigation, on-screen prev/next buttons, a
 * counter, and a bottom thumbnail strip to jump directly to any image —
 * a single image gets none of that extra chrome.
 */
export function ImageLightbox({
  images,
  initialIndex = 0,
  onClose,
}: {
  images: LightboxImage[];
  initialIndex?: number;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [index, setIndex] = useState(initialIndex);
  const hasMultiple = images.length > 1;
  const touchStart = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    lockBodyScroll();
    function handleKey(event: KeyboardEvent) {
      // Escape yalnız büyütmeyi kapatır: altta açık bir pencere/çekmece (Modal) aynı tuşla birlikte kapanmasın (pencere dinleyicisi yakalama evresinde çalışır).
      if (event.key === "Escape") {
        event.stopImmediatePropagation();
        onClose();
      } else if (hasMultiple && event.key === "ArrowRight") setIndex((prev) => (prev + 1) % images.length);
      else if (hasMultiple && event.key === "ArrowLeft") setIndex((prev) => (prev - 1 + images.length) % images.length);
    }
    window.addEventListener("keydown", handleKey, true);
    return () => {
      window.removeEventListener("keydown", handleKey, true);
      unlockBodyScroll();
    };
  }, [onClose, hasMultiple, images.length]);

  const current = images[index];
  if (!current) return null;

  return (
    <Portal>
      <div
        className="fixed inset-0 z-(--z-popover) flex flex-col bg-black/95 animate-fade-in"
        role="dialog"
        aria-modal="true"
        aria-label={t("media.imageGalleryLabel")}
        onClick={onClose}
      >
        <div className="flex items-center justify-between px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] text-on-art" onClick={(event) => event.stopPropagation()}>
          {hasMultiple ? (
            <span className="text-small tabular-nums">
              {index + 1} / {images.length}
            </span>
          ) : (
            <span />
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label={t("common.close")}
            className="rounded-sm p-2 text-on-art hover:bg-white/10"
          >
            <X size={24} />
          </button>
        </div>

        <div
          className="relative flex min-h-0 flex-1 items-center justify-center px-4 pb-4"
          onClick={(event) => event.stopPropagation()}
          // Horizontal swipe to move between photos (touch). A two-finger pinch is left to the browser's own zoom.
          onTouchStart={(event) => {
            touchStart.current = hasMultiple && event.touches.length === 1 ? { x: event.touches[0].clientX, y: event.touches[0].clientY } : null;
          }}
          onTouchEnd={(event) => {
            const start = touchStart.current;
            touchStart.current = null;
            if (!start || event.changedTouches.length !== 1) return;
            const dx = event.changedTouches[0].clientX - start.x;
            const dy = event.changedTouches[0].clientY - start.y;
            if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
            setIndex((prev) => (dx < 0 ? (prev + 1) % images.length : (prev - 1 + images.length) % images.length));
          }}
        >
          {hasMultiple && (
            <button
              type="button"
              onClick={() => setIndex((prev) => (prev - 1 + images.length) % images.length)}
              aria-label={t("media.previousImage")}
              className="absolute left-2 top-1/2 -translate-y-1/2 rounded-sm bg-black/40 p-2 text-on-art hover:bg-black/60 sm:left-4"
            >
              <ChevronLeft size={24} />
            </button>
          )}
          <StorageImg src={current.url} alt={current.alt ?? ""} className="max-h-full max-w-full select-none object-contain" draggable={false} />
          {hasMultiple && (
            <button
              type="button"
              onClick={() => setIndex((prev) => (prev + 1) % images.length)}
              aria-label={t("media.nextImage")}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-sm bg-black/40 p-2 text-on-art hover:bg-black/60 sm:right-4"
            >
              <ChevronRight size={24} />
            </button>
          )}
        </div>

        {hasMultiple && (
          <div
            className="scrollbar-fine flex gap-2 overflow-x-auto overflow-y-hidden px-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
            onClick={(event) => event.stopPropagation()}
          >
            {images.map((image, i) => (
              <button
                key={`${image.url}-${i}`}
                type="button"
                onClick={() => setIndex(i)}
                className={cn(
                  "h-14 w-14 shrink-0 overflow-hidden rounded-md border-2",
                  i === index ? "border-white" : "border-transparent opacity-60 hover:opacity-100",
                )}
              >
                <StorageImg src={image.url} alt="" className="h-full w-full object-cover" />
              </button>
            ))}
          </div>
        )}
      </div>
    </Portal>
  );
}
