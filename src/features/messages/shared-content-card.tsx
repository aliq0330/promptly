"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { IconComponent } from "@/components/icons/icon";
import { ArrowUpRight } from "@/components/icons/arrow-up-right";
import { Lock } from "@/components/icons/lock";
import { SpaceGlyph } from "@/components/icons/space-glyph";
import { PresetGlyph } from "@/components/icons/preset-glyph";
import { RequestGlyph } from "@/components/icons/request-glyph";
import { Users } from "@/components/icons/users";
import { WorkflowGlyph as WorkflowIcon } from "@/components/icons/workflow-glyph";
import { PromptGlyph } from "@/components/icons/prompt-glyph";
import { Badge } from "@/components/ui/badge";
import { buttonClassName } from "@/components/ui/button";
import { CARD_SAVE_CLASS } from "@/features/content/action-styles";
import { SaveButton } from "@/features/prompts/save-button";
import { SpaceCoverArt } from "@/features/spaces/space-visuals";
import { fetchSpace, type Space } from "@/lib/supabase/spaces";
import { fetchSkillById } from "@/lib/supabase/skills";
import { fetchQuoteById, type Quote } from "@/lib/supabase/quotes";
import { quoteHref } from "@/lib/quotes";
import { QuoteGlyph as QuoteIcon } from "@/components/icons/quote-glyph";
import { SkillGlyph } from "@/components/icons/skill-glyph";
import { cn } from "@/lib/utils";
import { spaceHref } from "@/lib/spaces";
import { useRealPrompts } from "@/features/prompts/real-prompts-provider";
import { useRealRequests } from "@/features/requests/real-requests-provider";
import { fetchWorkflowById } from "@/lib/supabase/workflows";
import { useRealWorkflows } from "@/features/workflows/real-workflows-provider";
import { fetchPresetById } from "@/lib/supabase/presets";
import { useRealPresets } from "@/features/presets/real-presets-provider";
import { STATUS_LABELS, STATUS_VARIANTS } from "@/features/requests/request-card";
import { presetHref, promptHref, requestHref, skillHref, workflowHref } from "@/lib/utils";
import { fetchCommunityPostById, type CommunityPost } from "@/lib/supabase/communities";
import { summarizeContent } from "@/features/communities/content-summary";
import { communityHref, postPageHref } from "@/lib/communities";
import { CommunityGlyph } from "@/components/icons/community-glyph";
import { communityFactsLine, QuotedCommunityArt, QuotedCommunityJoin } from "@/features/quotes/quoted-community";
import { fetchCommunityCard, type CommunityCard } from "@/lib/supabase/communities";
import { useTranslation } from "@/lib/i18n/language-provider";
import type { Preset, Prompt, PromptMedia, PromptRequest, Skill, Workflow } from "@/types";
import { StorageImage } from "@/components/ui/storage-media";

const CARD_CLASS = "block w-72 max-w-full space-y-2 rounded-xl bg-surface-soft p-2 text-left";

/** Kaydedilebilen paylaşım türleri (istek ve Space kaydedilmez — docs/history/184-*). */
type SaveTarget = { kind: "prompt" | "workflow" | "preset"; id: string };

/**
 * One shared-content card for every kind (prompt / request / workflow / preset / Space / community post), docs/history/268-*: a cover with
 * the type chip over it, the title, who owns it, a two-line description, and one row of actions — "İçeriği aç" and (where the kind can be
 * saved) the bookmark. Content the viewer cannot read (hidden, private to a community they are not in, or removed) is NOT a link and says
 * so — "Sayfa gizli veya kaldırılmış" — instead of a card that loads forever (docs/history/195-*).
 */
function SharedCard({
  state,
  href,
  icon: Icon,
  typeLabel,
  ownerName,
  badge,
  thumbnail,
  cover,
  title,
  description,
  openLabel,
  hiddenMessage,
  testId,
  save,
  action,
}: {
  state: "loading" | "hidden" | "ready";
  href: string;
  icon: IconComponent;
  typeLabel: string;
  ownerName?: string | null;
  badge?: React.ReactNode;
  thumbnail?: PromptMedia | null;
  /** A cover that is not a prompt-media picture (a Space's collage). */
  cover?: React.ReactNode;
  title?: string | null;
  description?: string | null;
  openLabel: string;
  /** What a hidden card says (default: the page is hidden or removed). */
  hiddenMessage?: string;
  testId?: string;
  save?: SaveTarget;
  /** A kind-specific primary action (a community's "Katıl"): takes the open button's place; the open link becomes a secondary one. */
  action?: React.ReactNode;
}) {
  const { t } = useTranslation();
  if (state === "hidden") {
    return (
      <div className={cn(CARD_CLASS, "p-3")} data-shared-card="hidden" data-shared-post-card={testId === "post" ? "none" : undefined}>
        <span className="flex items-center gap-1.5 text-caption font-medium text-text-muted">
          <Lock size={12} />
          {typeLabel}
        </span>
        <span className="block text-caption text-text-muted">{hiddenMessage ?? t("messages.contentHidden")}</span>
      </div>
    );
  }
  return (
    <div className={CARD_CLASS} data-shared-card={state} data-shared-post-card={testId === "post" ? "ready" : undefined}>
      <Link href={href} className="block space-y-2 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus">
        <span className="relative block h-32 w-full overflow-hidden rounded-xl bg-primary-soft">
          {cover ??
            (thumbnail ? (
              <StorageImage src={thumbnail.url} alt={thumbnail.alt} fill sizes="288px" className="object-cover" />
            ) : (
              <span aria-hidden className="flex h-full w-full items-center justify-center text-primary-text/60">
                <Icon size={36} />
              </span>
            ))}
          <span
            data-shared-type
            className="absolute left-2 top-2 inline-flex h-6 items-center gap-1 rounded-xs bg-background/85 px-2 text-caption font-semibold text-text shadow-xs backdrop-blur"
          >
            <Icon size={12} className="shrink-0" aria-hidden />
            {typeLabel}
          </span>
          {badge && <span className="absolute right-2 top-2">{badge}</span>}
        </span>
        <span className="block space-y-0.5 px-1.5">
          <span className="line-clamp-2 font-display text-h3 font-bold leading-snug text-text">{title ?? t("common.loading")}</span>
          {ownerName && (
            <span className="block truncate text-caption text-text-muted" data-shared-owner>
              {ownerName}
            </span>
          )}
          {description && <span className="line-clamp-2 pt-0.5 text-small leading-snug text-text-secondary">{description}</span>}
        </span>
      </Link>
      <div className="flex items-center gap-2 px-0.5 pb-0.5">
        {action && state === "ready" && <div className="min-w-0 flex-1">{action}</div>}
        <Link href={href} className={buttonClassName({ variant: action && state === "ready" ? "outline" : "primary", className: cn("h-11 gap-1.5", !(action && state === "ready") && "flex-1") })} data-shared-open>
          {openLabel}
          <ArrowUpRight size={16} aria-hidden />
        </Link>
        {save && state === "ready" && (
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-surface-elevated text-text">
            <SaveButton className={CARD_SAVE_CLASS} {...(save.kind === "prompt" ? { promptId: save.id } : save.kind === "workflow" ? { workflowId: save.id } : { presetId: save.id })} />
          </span>
        )}
      </div>
    </div>
  );
}

/**
 * Cache-first load of one shared item: `settled` flips once the answer is known, so "still loading" and "not readable / gone"
 * (the fetch resolved with nothing — RLS shows a person only what they may read) are told apart.
 */
function useSharedItem<T>(cached: T | null | undefined, load: () => Promise<T | null>, key: string): { value: T | null; settled: boolean } {
  const [fetched, setFetched] = useState<{ key: string; value: T | null } | null>(null);
  useEffect(() => {
    if (cached) return;
    let cancelled = false;
    load()
      .then((value) => {
        if (!cancelled) setFetched({ key, value });
      })
      .catch(() => {
        if (!cancelled) setFetched({ key, value: null });
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-runs only for another item or when the cache fills
  }, [key, Boolean(cached)]);
  if (cached) return { value: cached, settled: true };
  const mine = fetched?.key === key ? fetched : null;
  return { value: mine?.value ?? null, settled: mine !== null };
}

/** A message's shared-prompt content card — a real prompt, or the "hidden / removed" card for one the viewer cannot read (Bölüm 9.7's safe-delete). */
export function SharedPromptCard({ promptId }: { promptId: string }) {
  const { t } = useTranslation();
  const { getCached, fetchById } = useRealPrompts();
  const { value, settled } = useSharedItem<Prompt>(getCached(promptId), () => fetchById(promptId), promptId);
  const prompt = value && !value.deletedAt ? value : null;
  return (
    <SharedCard
      state={settled && !prompt ? "hidden" : prompt ? "ready" : "loading"}
      href={promptHref({ id: promptId })}
      icon={PromptGlyph}
      typeLabel={t("communities.feed.type.prompt")}
      ownerName={prompt?.author?.displayName}
      thumbnail={prompt?.media[0]}
      title={prompt?.title}
      description={prompt?.description}
      openLabel={t("messages.openContent")}
      save={prompt ? { kind: "prompt", id: promptId } : undefined}
    />
  );
}

/** A message's shared-workflow content card — same shape as `SharedPromptCard`, found by id (parsed from the plain-text share block, see `workflow-share-format.ts`). */
export function SharedWorkflowCard({ workflowId }: { workflowId: string }) {
  const { t } = useTranslation();
  const { getCached } = useRealWorkflows();
  const { value, settled } = useSharedItem<Workflow>(
    getCached(workflowId),
    () => fetchWorkflowById(workflowId).then((result) => result?.workflow ?? null),
    workflowId,
  );
  return (
    <SharedCard
      state={settled && !value ? "hidden" : value ? "ready" : "loading"}
      href={workflowHref({ id: workflowId })}
      icon={WorkflowIcon}
      typeLabel={t("communities.feed.type.workflow")}
      ownerName={value?.creator?.displayName}
      thumbnail={value?.media[0]}
      title={value?.title}
      description={value?.description}
      openLabel={t("messages.openWorkflow")}
      save={value ? { kind: "workflow", id: workflowId } : undefined}
    />
  );
}

/** A message's shared-preset content card — same shape as `SharedWorkflowCard`, found by id (parsed from the plain-text share block, see `preset-share-format.ts`). */
export function SharedPresetCard({ presetId }: { presetId: string }) {
  const { t } = useTranslation();
  const { getCached } = useRealPresets();
  const { value, settled } = useSharedItem<Preset>(getCached(presetId), () => fetchPresetById(presetId), presetId);
  return (
    <SharedCard
      state={settled && !value ? "hidden" : value ? "ready" : "loading"}
      href={presetHref({ id: presetId })}
      icon={PresetGlyph}
      typeLabel={t("communities.feed.type.preset")}
      ownerName={value?.creator?.displayName}
      thumbnail={value?.coverUrl ? { id: presetId, url: value.coverUrl, width: 320, height: 320, alt: "" } : null}
      title={value?.title}
      description={value?.description}
      openLabel={t("messages.openPreset")}
      save={value ? { kind: "preset", id: presetId } : undefined}
    />
  );
}

/** A message's shared-Space card — found by id (parsed from the plain-text share block, see `space-share-format.ts`); a Space the viewer cannot read is the "hidden or removed" card (the fetch returns nothing). */
export function SharedSpaceCard({ spaceId }: { spaceId: string }) {
  const { t } = useTranslation();
  const { value, settled } = useSharedItem<Space>(null, () => fetchSpace(spaceId), spaceId);
  return (
    <SharedCard
      state={settled && !value ? "hidden" : value ? "ready" : "loading"}
      href={spaceHref(spaceId)}
      icon={SpaceGlyph}
      typeLabel={t("communities.feed.type.space")}
      title={value?.title}
      cover={value ? <SpaceCoverArt urls={value.coverUrl ? [value.coverUrl] : []} className="h-full w-full" iconSize={36} /> : undefined}
      description={value?.description}
      openLabel={t("messages.openSpace")}
    />
  );
}

/** A message's shared-Skill card — found by id (parsed from the plain-text share block, see `skill-share-format.ts`); a Skill the viewer cannot read is the "hidden or removed" card. */
export function SharedSkillCard({ skillId }: { skillId: string }) {
  const { t } = useTranslation();
  const { value, settled } = useSharedItem<Skill>(null, () => fetchSkillById(skillId), skillId);
  return (
    <SharedCard
      state={settled && !value ? "hidden" : value ? "ready" : "loading"}
      href={skillHref({ id: skillId })}
      icon={SkillGlyph}
      typeLabel={t("skill.singular")}
      title={value?.title}
      ownerName={value?.creator.displayName}
      description={value?.summary}
      openLabel={t("messages.openSkill")}
    />
  );
}

/**
 * A message's shared-quote card (docs/history/501-*) — found by id from the plain-text share block (`quote-share-format.ts`). The card shows the QUOTE (its author,
 * the quoted content's title and picture, the note); a quote the viewer cannot read (deleted, content hidden, blocked) is the "hidden or removed" card.
 */
export function SharedQuoteCard({ quoteId }: { quoteId: string }) {
  const { t } = useTranslation();
  const { value: quote, settled } = useSharedItem<Quote>(null, () => fetchQuoteById(quoteId), quoteId);
  const summary = quote?.content ? summarizeContent(quote.content) : null;
  return (
    <SharedCard
      state={settled && !quote ? "hidden" : quote ? "ready" : "loading"}
      href={quoteHref(quoteId)}
      icon={QuoteIcon}
      typeLabel={t("quotes.badge")}
      ownerName={quote?.author.displayName}
      thumbnail={summary?.media[0]}
      title={summary?.title ?? quote?.skill?.title ?? quote?.community?.name}
      description={quote?.note ?? summary?.description ?? quote?.community?.description}
      openLabel={t("quotes.card.open")}
    />
  );
}

/**
 * A message's shared-community card (docs/history/536-*) — found by id from the plain-text share block (`community-share-format.ts`). The card is the community's
 * PUBLIC card (`community_cards`: name, cover picture, visibility, member count — a "Kapalı" community's card is readable by everyone, its content is not); the
 * recipient can join / request to join right here (`CommunityJoinButton`). A community that is gone or fully private is the "hidden or removed" card.
 */
export function SharedCommunityCard({ communityId }: { communityId: string }) {
  const { t } = useTranslation();
  const { value: card, settled } = useSharedItem<CommunityCard>(null, () => fetchCommunityCard(communityId), communityId);
  return (
    <SharedCard
      state={settled && !card ? "hidden" : card ? "ready" : "loading"}
      href={communityHref(communityId)}
      icon={CommunityGlyph}
      typeLabel={t("groups.page.eyebrow")}
      title={card?.name}
      ownerName={card ? communityFactsLine(t, card) : undefined}
      cover={card ? <QuotedCommunityArt card={card} /> : undefined}
      description={card?.description}
      openLabel={t("quotes.page.openCommunity")}
      testId="community"
      action={card && !card.closedAt ? <QuotedCommunityJoin card={card} size="md" className="[&_button]:w-full [&_a]:w-full" /> : undefined}
    />
  );
}

/** A message's shared-request content card — same shape as `SharedPromptCard`. */
export function SharedRequestCard({ requestId }: { requestId: string }) {
  const { t } = useTranslation();
  const { getCached, fetchById } = useRealRequests();
  const { value, settled } = useSharedItem<PromptRequest>(getCached(requestId), () => fetchById(requestId), requestId);
  return (
    <SharedCard
      state={settled && !value ? "hidden" : value ? "ready" : "loading"}
      href={requestHref({ id: requestId })}
      icon={RequestGlyph}
      typeLabel={t("communities.feed.type.request")}
      ownerName={value?.author?.displayName}
      badge={value && <Badge variant={STATUS_VARIANTS[value.status]}>{t(STATUS_LABELS[value.status])}</Badge>}
      thumbnail={value?.media[0]}
      title={value?.title}
      description={value?.description}
      openLabel={t("messages.viewRequest")}
    />
  );
}

/**
 * A message's shared community-post card (an APPLICATION post, found by id from the plain-text share block, see `community-post-share-format.ts`).
 * The post is readable only by people who can read its community: a recipient who can't gets "hidden or removed" — never the content (RLS returns no row).
 */
export function SharedCommunityPostCard({ postId }: { postId: string }) {
  const { t } = useTranslation();
  const { value: post, settled } = useSharedItem<CommunityPost>(null, () => fetchCommunityPostById(postId), postId);
  const summary = post?.content ? summarizeContent(post.content) : null;
  return (
    <SharedCard
      state={settled && !post ? "hidden" : post ? "ready" : "loading"}
      href={postPageHref(postId)}
      icon={Users}
      typeLabel={t("messages.sharedCommunityPost")}
      ownerName={summary?.author?.displayName ?? post?.author?.displayName}
      thumbnail={summary?.media[0]}
      title={summary?.title ?? (post ? t("communities.feed.contentGone") : null)}
      description={summary?.description}
      openLabel={t("messages.openContent")}
      hiddenMessage={t("messages.communityPostNoAccess")}
      testId="post"
    />
  );
}
