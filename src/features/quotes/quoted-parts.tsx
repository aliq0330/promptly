"use client";

import { EyeOff } from "@/components/icons/eye-off";
import { SkillGlyph } from "@/components/icons/skill-glyph";
import type { IconComponent } from "@/components/icons/icon";
import { ContentTypePill } from "@/features/content/content-type-label";
import { SummaryTextArt } from "@/features/content/text-art";
import type { ContentSummary } from "@/features/communities/content-summary";
import { OutputPosterPreview, OutputThumbnailStrip } from "@/features/prompts/multi-image-output-options";
import { PlayableCardArt } from "@/features/prompts/playable-card-art";
import { useTranslation } from "@/lib/i18n/language-provider";
import type { CommunityPostContent } from "@/lib/supabase/communities";
import type { CommunityCard } from "@/lib/supabase/chat-groups";
import type { Skill } from "@/types";

/**
 * Alıntılanan içeriğin kart parçaları: akıştaki `QuoteCard` ve alıntı sayfasındaki `QuotedContentCard` AYNI görseli, kapak simgesini ve tür etiketini çizer
 * (ikinci bir "alıntılanan içerik" çizimi yazma).
 */

/**
 * Kartı çizilen "kaynak": alıntı (`Quote`) ve topluluk başvuru gönderisi (`CommunityPost`) ikisi de bu biçime uyar — alıntı sayfası ile başvuru
 * sayfası aynı kartı çizer (docs/history/513-*). `skill` yalnız alıntıda ayrı gelir; gönderide Skill `content` içindedir.
 */
export interface QuotedSource {
  id: string;
  content: CommunityPostContent | null;
  skill?: Skill | null;
  /** Alıntılanan topluluk (docs/history/536-*); yalnız alıntıda gelir, `content` ve `skill` o zaman boştur. */
  community?: CommunityCard | null;
}

/** Kartın görseli: içeriğin çıktısı/kapağı/yazısı; Skill'de özet; içerik gittiyse "artık görünmüyor". */
export function QuotedArt({ source, summary, goneLabel }: { source: QuotedSource; summary: ContentSummary | null; /** İçerik gittiyse yazı (varsayılan: alıntı metni; başvuru sayfası kendi metnini verir). */ goneLabel?: string }) {
  const { t } = useTranslation();
  const skill = source.skill ?? null;
  if (summary) {
    const poster = summary.playable ? summary.media[0] : undefined;
    if (summary.playable && poster) {
      return source.content?.type === "prompt" ? <PlayableCardArt prompt={source.content.data} poster={poster} /> : <OutputPosterPreview media={poster} />;
    }
    if (summary.media.length > 0) return <OutputThumbnailStrip media={summary.media} />;
    return <SummaryTextArt summary={summary} seed={source.id} />;
  }
  if (skill) {
    return (
      <p data-quote-skill-art="" className="flex aspect-[4/3] w-full flex-col items-center justify-center gap-2 bg-surface-soft px-4 text-center">
        <SkillGlyph size={32} aria-hidden className="text-text-muted" />
        <span className="line-clamp-3 break-words text-small text-text-secondary">{skill.summary}</span>
      </p>
    );
  }
  return (
    <p className="flex aspect-[4/3] w-full items-center justify-center gap-2 bg-surface-soft px-3 text-small text-text-muted">
      <EyeOff size={16} aria-hidden /> {goneLabel ?? t("quotes.card.contentGone")}
    </p>
  );
}

/** Görselin üstündeki tür etiketi ("Görsel Prompt · araç", "Skill"). */
export function QuotedKicker({ source, summary }: { source: QuotedSource; summary: ContentSummary | null }) {
  const { t } = useTranslation();
  if (source.skill) return <ContentTypePill icon={SkillGlyph} label={t("skill.singular")} detail={null} />;
  if (!summary) return null;
  return <ContentTypePill icon={summary.typeIcon} label={t(summary.typeLabelKey)} detail={summary.tools.length > 0 ? null : summary.detail} />;
}

/** Köşedeki yuvarlak tür simgesi. */
export function quotedTypeIcon(source: QuotedSource, summary: ContentSummary | null): IconComponent | undefined {
  return summary?.typeIcon ?? (source.skill ? SkillGlyph : undefined);
}
