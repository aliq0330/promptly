"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ExternalLink } from "@/components/icons/external-link";
import { Maximize2 } from "@/components/icons/maximize-2";
import { Badge } from "@/components/ui/badge";
import { buttonClassName } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ImageLightbox } from "@/components/ui/image-lightbox";
import { InlineAlert } from "@/components/ui/inline-alert";
import { Skeleton } from "@/components/ui/skeleton";
import { StorageImage } from "@/components/ui/storage-media";
import { PromptPlayableOutput } from "@/features/prompts/prompt-playable-output";
import { ResultTypePreview } from "@/features/prompts/result-type-preview";
import { findTool } from "@/lib/ai-tool-catalog";
import { useTranslation } from "@/lib/i18n/language-provider";
import { fetchResultsForPrompt } from "@/lib/supabase/prompt-results";
import { cn, resultHref } from "@/lib/utils";
import type { PromptResultSummary } from "@/types";
import type { ReadySide } from "./use-compare-sides";

type Loaded = { promptId: string; results: PromptResultSummary[]; total: number; failed: boolean };

function OutputColumn({ side, slotLabel }: { side: ReadySide; slotLabel: string }) {
  const { t } = useTranslation();
  const { prompt } = side;
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [index, setIndex] = useState(0);
  const [zoom, setZoom] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetchResultsForPrompt(prompt.id, { limit: 6 })
      .then((page) => !cancelled && setLoaded({ promptId: prompt.id, results: page.results, total: page.total, failed: false }))
      .catch((error) => {
        console.error("OutputColumn", error);
        if (!cancelled) setLoaded({ promptId: prompt.id, results: [], total: 0, failed: true });
      });
    return () => {
      cancelled = true;
    };
  }, [prompt.id]);

  const ready = loaded && loaded.promptId === prompt.id ? loaded : null;
  const images = prompt.media;
  const current = images[Math.min(index, Math.max(0, images.length - 1))];
  const hasAuthorOutput = prompt.contentType === "video" || prompt.contentType === "audio" || images.length > 0;
  const nothing = !hasAuthorOutput && ready && ready.results.length === 0 && !ready.failed;

  return (
    <Card padding="md" className="min-w-0 space-y-3" data-compare-output={slotLabel} data-output-prompt={prompt.id}>
      <div className="flex items-center gap-2">
        <span aria-hidden="true" className="flex h-7 w-7 items-center justify-center rounded-xs bg-primary-soft text-label font-semibold text-primary-text">
          {slotLabel}
        </span>
        <h3 className="min-w-0 flex-1 truncate text-label font-semibold text-text">{prompt.title}</h3>
        {prompt.tool && <Badge variant="outline">{findTool(prompt.tool)?.name ?? prompt.tool}</Badge>}
      </div>

      {(prompt.contentType === "video" || prompt.contentType === "audio") && (
        <div>
          <p className="mb-1.5 text-caption font-semibold text-text-muted">{t("cmp.outputs.authorOutput")}</p>
          <PromptPlayableOutput prompt={prompt} />
        </div>
      )}

      {prompt.contentType !== "video" && prompt.contentType !== "audio" && images.length > 0 && current && (
        <div className="space-y-2">
          <p className="text-caption font-semibold text-text-muted">{t("cmp.outputs.authorOutput")}</p>
          <div className="relative overflow-hidden rounded-md bg-surface-soft">
            <div className="relative mx-auto w-full" style={{ aspectRatio: `${current.width || 1} / ${current.height || 1}`, maxHeight: "28rem" }}>
              <StorageImage src={current.url} alt={current.alt || prompt.title} fill sizes="(min-width: 1024px) 560px, 100vw" className="object-contain" />
            </div>
            <button
              type="button"
              onClick={() => setZoom(true)}
              aria-label={t("cmp.outputs.zoom")}
              data-output-zoom=""
              className="absolute right-2 top-2 flex h-9 w-9 items-center justify-center rounded-sm bg-art-chip text-on-art focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              <Maximize2 size={16} aria-hidden="true" />
            </button>
          </div>
          {images.length > 1 && (
            <div className="flex items-center gap-2" role="group" aria-label={t("cmp.outputs.count", { index: String(index + 1), total: String(images.length) })}>
              {images.map((media, mediaIndex) => (
                <button
                  key={media.id}
                  type="button"
                  onClick={() => setIndex(mediaIndex)}
                  aria-label={t("cmp.outputs.count", { index: String(mediaIndex + 1), total: String(images.length) })}
                  aria-pressed={mediaIndex === index}
                  className={cn("relative h-12 w-12 overflow-hidden rounded-xs border-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus", mediaIndex === index ? "border-primary" : "border-border-soft")}
                >
                  <StorageImage src={media.url} alt="" fill sizes="48px" className="object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      {zoom && <ImageLightbox images={images.map((media) => ({ url: media.url, alt: media.alt || prompt.title }))} initialIndex={index} onClose={() => setZoom(false)} />}

      <div>
        <p className="mb-1.5 text-caption font-semibold text-text-muted">
          {t("cmp.outputs.title")}
          {ready && ready.total > 0 ? ` · ${ready.total}` : ""}
        </p>
        {!ready ? (
          <div className="grid grid-cols-3 gap-2" role="status">
            <Skeleton className="aspect-square" />
            <Skeleton className="aspect-square" />
            <Skeleton className="aspect-square" />
            <span className="sr-only">{t("cmp.outputs.loading")}</span>
          </div>
        ) : ready.failed ? (
          <InlineAlert>{t("cmp.outputs.failed")}</InlineAlert>
        ) : ready.results.length > 0 ? (
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3" data-output-results="">
            {ready.results.map((result) => (
              <li key={result.id} className="min-w-0">
                <Link href={resultHref(result)} className="group block overflow-hidden rounded-md border border-border-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus" aria-label={`${t("cmp.outputs.openResult")} · @${result.creator.username}`}>
                  <ResultTypePreview result={result} size="card" />
                  <span className="flex items-center gap-1 px-2 py-1 text-caption text-text-muted">
                    <ExternalLink size={12} aria-hidden="true" />
                    <span className="truncate">{t("cmp.outputs.userResult", { name: result.creator.username })}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-small text-text-muted">{t("cmp.outputs.none")}</p>
        )}
      </div>

      {nothing && (
        <Link href={`/studio?prompt=${prompt.id}`} className={buttonClassName({ variant: "outline", size: "sm" })} data-output-studio="">
          {t("cmp.outputs.openInStudio")}
        </Link>
      )}
    </Card>
  );
}

/**
 * Çıktı karşılaştırma: iki promptun GERÇEK çıktıları yan yana — yazarın prompta eklediği çıktı (`prompt_media` görselleri / video-ses için
 * mevcut oynatıcı) ve topluluğun paylaştığı sonuçlar (`prompt_results`). Yeni bir çıktı deposu YOK. Sonuçlarda model/seed/ayar kaydı
 * olmadığı için "aynı model/ayar" karşılaştırması sunulmaz (yalnız araç adı gösterilir ve farklıysa uyarılır).
 */
export function OutputCompare({ a, b }: { a: ReadySide | null; b: ReadySide | null }) {
  const { t } = useTranslation();
  const toolsDiffer = a && b && (a.prompt.tool ?? "") !== (b.prompt.tool ?? "");
  return (
    <section className="space-y-3" data-compare-section="outputs">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-h3 font-bold text-text">{t("cmp.outputs.title")}</h2>
      </div>
      <p className="text-small text-text-muted">{t("cmp.outputs.note")}</p>
      {toolsDiffer && <InlineAlert tone="warning">{t("cmp.outputs.toolsDiffer")}</InlineAlert>}
      <div className="grid gap-4 md:grid-cols-2">
        {a ? <OutputColumn key={`${a.prompt.id}`} side={a} slotLabel="A" /> : <Card padding="md" className="text-small text-text-muted">{t("cmp.slot.waitingFirst")}</Card>}
        {b ? <OutputColumn key={`${b.prompt.id}`} side={b} slotLabel="B" /> : <Card padding="md" className="text-small text-text-muted">{t("cmp.slot.waiting")}</Card>}
      </div>
    </section>
  );
}
