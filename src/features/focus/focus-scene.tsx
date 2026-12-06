"use client";

import { memo, useContext, useState, type ReactNode } from "react";
import Link from "next/link";
import { ChevronUp } from "@/components/icons/chevron-up";
import { Avatar } from "@/components/ui/avatar";
import type { PostFeedItem } from "@/features/feed/types";
import { focusFeedCover, focusFeedImages, focusFeedLayout, focusFeedTone, type FocusTone } from "@/lib/focus-feed";
import { useTranslation } from "@/lib/i18n/language-provider";
import { presetParameterEntries } from "@/lib/preset-utils";
import { cn, profileHref } from "@/lib/utils";
import { FocusPanelContext, HIDE_WHILE_FILL } from "./focus-context";
import { FocusFeedRail } from "./focus-feed-rail";
import { usePromptFill, type PromptFill } from "./focus-fill";
import { PlayableMedia, ResultsRow } from "./focus-media";
import { modelOf, RequestBrief, RequestStatus, SkillBrief, type SlideModel } from "./focus-structures";
import { FocusPhonePage } from "./focus-phone-page";
import { FocusPromptWords } from "./focus-words";
import { usePromptOutput, useWorkflowFocusSteps } from "./use-focus-data";

/**
 * One post of Odak, the "Sahne" (docs/history/436-*, the A + C merge): a full screen of the vertical feed. The post's own content is the scene —
 * its picture(s) (a sideways row of results), its playing video / audio, or, with nothing to look at, its words / brief / parameters /
 * step chain / summary on a tint of its own; over it on a phone the action rail, the author + title, and the prompt strip (the card's closed
 * state — tap or drag it up to open the card). From `md` the scene is a centred 4:5 card; the actions and the prompt live in the side panel.
 */

const TONE_BG: Record<FocusTone, string> = {
  text: "bg-focus-text",
  request: "bg-focus-request",
  preset: "bg-focus-preset",
  workflow: "bg-focus-workflow",
  skill: "bg-focus-skill",
};
const TONE_FADE: Record<FocusTone, string> = {
  text: "from-focus-text",
  request: "from-focus-request",
  preset: "from-focus-preset",
  workflow: "from-focus-workflow",
  skill: "from-focus-skill",
};

/* -------------------------------------------------------------- scene bodies */

/** The label row every scene opens with: the kind's icon + "Metin Prompt · Claude" (+ the request's status). */
function SceneLabel({ model, trailing }: { model: SlideModel; trailing?: ReactNode }) {
  const Icon = model.icon;
  return (
    <div className="flex min-w-0 items-center gap-2 text-caption font-semibold text-on-art-muted">
      <Icon size={16} aria-hidden className="shrink-0" />
      <span className="truncate">
        {model.typeLabel}
        {model.tool && <> · {model.tool}</>}
      </span>
      {trailing && <span className="ml-auto shrink-0">{trailing}</span>}
    </div>
  );
}

/** A workflow's chain as the scene: numbered steps joined by a line, each with its label and the prompt / kind it runs. */
function WorkflowChain({ workflowId, stepCount, near }: { workflowId: string; stepCount: number; near: boolean }) {
  const { t } = useTranslation();
  const { data: steps } = useWorkflowFocusSteps(workflowId, near);
  const listed = (steps ?? []).slice(0, 6);
  if (listed.length === 0) return <p className="text-label font-semibold text-on-art">{t("workflow.stepCount", { count: String(stepCount) })}</p>;
  const rest = (steps?.length ?? 0) - listed.length;
  return (
    <ol className="flex flex-col" data-focus-chain="">
      {listed.map((step, index) => {
        const label = step.title || step.content?.title || t("focusFeed.stepFallback", { n: String(index + 1) });
        const sub = step.content?.title && step.content.title !== label ? step.content.title : null;
        return (
          <li key={step.id} className="flex gap-3">
            <div className="flex flex-col items-center">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-label font-semibold text-primary-foreground">{index + 1}</span>
              {(index < listed.length - 1 || rest > 0) && <span aria-hidden className="my-1 w-0.5 flex-1 bg-on-art-faint" />}
            </div>
            <div className={cn("min-w-0", index < listed.length - 1 || rest > 0 ? "pb-4" : undefined)}>
              <p className="break-words text-body font-semibold text-on-art">{label}</p>
              {sub && <p className="prompt-text mt-0.5 truncate text-caption text-on-art-muted">{sub}</p>}
            </div>
          </li>
        );
      })}
      {rest > 0 && <li className="pl-11 text-caption font-semibold text-on-art-muted">+{rest}</li>}
    </ol>
  );
}

/** A preset's parameters as one list, one value per field, hairlines between — the whole set, not a teaser. */
function ParameterList({ item }: { item: Extract<PostFeedItem, { kind: "preset" }> }) {
  const { t, language } = useTranslation();
  const entries = presetParameterEntries(item.data, language);
  if (entries.length === 0) return null;
  return (
    <div>
      <dl className="flex flex-col border-t border-on-art-faint/40" data-focus-params="">
        {entries.slice(0, 8).map((entry) => (
          <div key={entry.fieldId} className="flex min-h-12 min-w-0 items-center justify-between gap-4 border-b border-on-art-faint/40 text-body">
            <dt className="shrink-0 text-on-art-muted">{entry.fieldLabel}</dt>
            <dd className="min-w-0 truncate text-right font-semibold text-on-art">{entry.valueLabel}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 text-caption font-semibold text-on-art-muted">
        {entries.length > 8 ? `+${entries.length - 8} · ` : ""}
        {t("preset.paramCount", { count: entries.length })}
      </p>
    </div>
  );
}

function SceneBody({
  item,
  model,
  tone,
  near,
  fill,
  editing,
  onEdit,
}: {
  item: PostFeedItem;
  model: SlideModel;
  tone: FocusTone;
  near: boolean;
  fill: PromptFill | null;
  editing: string | null;
  onEdit: (name: string) => void;
}) {
  const { t } = useTranslation();
  const hasVariables = (fill?.variables.length ?? 0) > 0;
  return (
    <div className="absolute inset-0 px-6 pt-[calc(6rem+env(safe-area-inset-top))] max-md:pr-[5rem] max-md:pb-[calc(var(--focus-strip-h)+1rem)] max-md:group-data-[sheet=fill]/stage:pb-[9rem] md:p-8">
      <div className="relative h-full overflow-hidden">
        <div className="flex flex-col gap-4">
          <SceneLabel
            model={model}
            trailing={
              item.kind === "request" ? (
                <RequestStatus request={item.data} />
              ) : editing && fill ? (
                <span className="text-secondary">{t("focusFeed.fieldsProgress", { filled: String(fill.progress.filled), total: String(fill.progress.total) })}</span>
              ) : undefined
            }
          />
          {item.kind === "prompt" ? (
            item.data.promptText.trim() ? (
              <>
                <FocusPromptWords prompt={item.data} fill={fill} editing={editing} onEdit={onEdit} />
                {hasVariables && <p className="text-caption text-on-art-muted">{t("focusFeed.tapVariable")}</p>}
              </>
            ) : (
              <p className="whitespace-pre-line break-words text-body leading-relaxed text-on-art">{model.description || model.title}</p>
            )
          ) : item.kind === "request" ? (
            <>
              <p className="whitespace-pre-line break-words font-display text-h2 font-bold leading-snug text-on-art">{model.description || model.title}</p>
              <RequestBrief request={item.data} onImage />
            </>
          ) : item.kind === "preset" ? (
            <>
              {model.description && <p className="line-clamp-3 break-words text-body leading-relaxed text-on-art-muted">{model.description}</p>}
              <ParameterList item={item} />
            </>
          ) : item.kind === "workflow" ? (
            <>
              {model.description && <p className="line-clamp-2 break-words text-body leading-relaxed text-on-art-muted">{model.description}</p>}
              <WorkflowChain workflowId={item.data.id} stepCount={item.data.stepCount} near={near} />
            </>
          ) : (
            <>
              <p className="whitespace-pre-line break-words font-display text-h2 font-bold leading-snug text-on-art">{model.description || model.title}</p>
              <SkillBrief skill={item.data} onImage />
            </>
          )}
        </div>
        <div aria-hidden className={cn("pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-linear-to-t to-transparent", TONE_FADE[tone])} />
      </div>
    </div>
  );
}

/* --------------------------------------------------------------------- slide */

/**
 * One post of Odak: a full-screen snap point of the vertical feed. `near` = within reach of the active post: only then are pictures / video / audio /
 * workflow steps / variable definitions loaded; `active` additionally fetches the "Çalıştı mı?" tally and starts playing.
 */
export const FocusFeedSlide = memo(function FocusFeedSlide({
  item,
  index,
  active,
  near,
  editing,
  next,
}: {
  item: PostFeedItem;
  index: number;
  active: boolean;
  near: boolean;
  /** The post that follows this one (its title is the "Sonraki" hint over the strip); none at the end of the list. */
  next?: PostFeedItem;
  /** The variable of THIS post the picker is open on (text scene: its chip is ringed). */
  editing: string | null;
}) {
  const { t } = useTranslation();
  const { editVariable, desktop } = useContext(FocusPanelContext);
  const model = modelOf(item, t);
  const nextTitle = active && next ? modelOf(next, t).title : null;
  const cover = focusFeedCover(item);
  const layout = focusFeedLayout(item);
  const prompt = item.kind === "prompt" ? item.data : null;
  // A playable prompt whose output and poster are both missing reads as its words (once the lookup is done).
  const { data: output, loading: outputLoading } = usePromptOutput(layout === "playable" ? prompt : null, near);
  const playableWithoutMedia = layout === "playable" && !cover && !outputLoading && !output && near;
  const tone = focusFeedTone(item, playableWithoutMedia);
  const images = layout === "visual" ? focusFeedImages(item) : [];
  const fill = usePromptFill(prompt, near);
  const [resultIndex, setResultIndex] = useState(0);
  const picture = tone === null;

  return (
    <section
      data-slide-index={index}
      data-focus-tone={tone ?? undefined}
      aria-label={model.title}
      className="focus-slide relative h-full shrink-0 snap-start snap-always max-md:overflow-hidden md:flex md:items-center md:justify-center"
    >
      {/* Phone: the slide is a TRACK (docs/history/527-*) — the scene on top, the prompt page right under it; opening the page carries the track up. */}
      <div className="focus-track">
      <div className="focus-scene-box">
      <div
        data-album-art
        className={cn(
          "absolute inset-0 overflow-hidden",
          "md:relative md:inset-auto md:aspect-[4/5] md:h-[min(44rem,calc(100%-9rem))] md:shrink-0 md:rounded-xl md:shadow-[0_30px_70px_rgb(0_0_0/0.5)]",
          tone ? TONE_BG[tone] : "bg-story-stage",
        )}
      >
        {layout === "playable" && !playableWithoutMedia && prompt ? (
          <PlayableMedia prompt={prompt} cover={cover} active={active} near={near} />
        ) : layout === "visual" ? (
          <ResultsRow covers={images} active={active} near={near} onIndex={setResultIndex} />
        ) : tone ? (
          <SceneBody
            item={item}
            model={model}
            tone={tone}
            near={near}
            fill={fill}
            editing={editing}
            onEdit={(name) => editVariable(item, name)}
          />
        ) : null}

        {picture && (
          <>
            <div aria-hidden className="art-scrim-top pointer-events-none absolute inset-x-0 top-0 h-36" />
            <div aria-hidden className="art-scrim pointer-events-none absolute inset-x-0 bottom-0 h-72 md:h-40" />
          </>
        )}

        {images.length > 1 && (
          <div
            data-results-chip=""
            className="pointer-events-none absolute left-3 top-[calc(4.5rem+env(safe-area-inset-top))] z-10 flex h-9 items-center gap-3 rounded-sm bg-art-chip px-4 text-caption font-semibold text-on-art md:top-auto md:bottom-4 md:left-auto md:right-4"
          >
            <span aria-hidden className="flex items-center gap-1">
              {images.map((_, i) => (
                <span key={i} className={cn("h-1.5 rounded-full bg-on-art transition-[width,opacity] duration-200", i === resultIndex ? "w-4 opacity-100" : "w-1.5 opacity-50")} />
              ))}
            </span>
            {t("focusFeed.resultOf", { current: String(resultIndex + 1), total: String(images.length) })}
          </div>
        )}

        {/* Desktop card: the author chip over the picture's foot (the actions and the prompt are in the side panel). */}
        <Link
          href={profileHref(model.author)}
          tabIndex={-1}
          aria-hidden
          className={cn("absolute bottom-4 left-4 z-10 hidden h-10 items-center gap-2 rounded-sm bg-art-chip py-1 pl-1 pr-4 text-label font-semibold text-on-art md:flex", tone && "md:hidden")}
        >
          <Avatar src={model.author.avatarUrl} alt="" size={32} />
          <span className="max-w-48 truncate">{model.author.displayName}</span>
        </Link>
      </div>

      <div aria-hidden className="focus-dim md:hidden" />
      {/* Phone: the action rail rides the scene's foot (it travels and fades with it). */}
      <div className={cn(HIDE_WHILE_FILL, "absolute right-2 bottom-[calc(var(--focus-strip-h)+0.75rem)] z-20 md:hidden")}>
        <div className="focus-rail-fade">
          <FocusFeedRail item={item} layout="reel" playable={layout === "playable" && !playableWithoutMedia} />
        </div>
      </div>
      {/* Phone: a quiet "Sonraki · title" over the strip tells the feed goes on (it steps aside while the card is dragged or the page opens). */}
      {nextTitle && (
        <div aria-hidden className={cn(HIDE_WHILE_FILL, "pointer-events-none absolute inset-x-0 bottom-[calc(var(--focus-strip-h)+0.75rem)] z-10 flex justify-center md:hidden")}>
          <span data-focus-next-hint="" className="focus-next-hint inline-flex h-7 max-w-[15rem] items-center gap-1.5 rounded-full border border-white/10 bg-art-chip px-3 text-caption font-medium text-on-art backdrop-blur-md">
            <ChevronUp size={12} aria-hidden className="shrink-0" />
            <span className="truncate">{t("focusFeed.nextUp", { title: nextTitle })}</span>
          </span>
        </div>
      )}
      </div>
      {/* The prompt page: its header is the strip at the screen's foot. */}
      {!desktop && <FocusPhonePage item={item} model={model} fill={fill} active={active} near={near} />}
      </div>
    </section>
  );
});
