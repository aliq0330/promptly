"use client";

import { DISCOVER_SECTION_HREF } from "@/lib/list-routes";
import { EngageCommentCount, EngageComments, EngageLike, EngageQuoteSlot, EngageReactionSummary, EngageShare } from "@/features/content/scoped-engagement";
import { usePageTitle } from "@/components/layout/page-title";
import { DetailMetaCard } from "@/features/content/detail-meta-card";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { MessageSquareOff } from "@/components/icons/message-square-off";
import { Reply } from "@/components/icons/reply";
import { Sparkles } from "@/components/icons/sparkles";
import { useRouter, useSearchParams } from "next/navigation";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button, buttonClassName } from "@/components/ui/button";
import { ContentTypeLabel } from "@/features/content/content-type-label";
import { contentActionClassName } from "@/features/content/action-styles";
import { CONTENT_TYPE_META } from "@/features/prompts/content-type-meta";
import { PromptCard } from "@/features/prompts/prompt-card";
import { RelationMapMenu, RelationMapRow } from "@/features/relations/relation-map-link";
import { EditHistoryPanel } from "@/features/prompts/edit-history-panel";
import { RequestHistoryPanel } from "@/features/versions/content-history-panels";
import { VersionRestoreToast } from "@/features/versions/version-restore-toast";
import { Tabs, type TabItem } from "@/components/ui/tabs";
import { fetchVersionsForRequest } from "@/lib/supabase/content-versions";
import { PostMenu } from "@/features/prompts/post-menu";
import { TaxonomyLinks } from "@/features/content/taxonomy-links";
import { FollowButton } from "@/features/profile/follow-button";
import { clampedAspectRatio } from "@/lib/placeholder-image";
import { ImageLightbox } from "@/components/ui/image-lightbox";
import { RelatedRequests } from "./related-requests";
import { useAuth } from "@/features/auth/auth-provider";
import { fetchPromptsForRequest } from "@/lib/supabase/prompts";
import { useRealRequests } from "./real-requests-provider";
import { STATUS_LABELS, STATUS_VARIANTS } from "./request-card";
import { parseHighlightValue } from "@/lib/notification-utils";
import { cn, formatCount, profileHref } from "@/lib/utils";
import { AsideSection, DetailActionBar, DetailArt, DetailArtPlaceholder, DetailArtThumb, DetailAside, DetailBand, DetailByline, DetailComments, DetailSection, DetailShell, DetailTags, DetailTitle, Eyebrow } from "@/features/content/detail-parts";
import { useTranslation } from "@/lib/i18n/language-provider";
import type { Prompt, PromptRequest, RequestVersion } from "@/types";
import { ScrollablePrompt } from "@/features/content/scrollable-prompt";
import { StorageImage, StorageImg } from "@/components/ui/storage-media";
import { MentionText } from "@/features/mentions/mention-text";

/** Same fade timing as the comment-thread flash — one shared feel across the app for "you just jumped here from a notification". */
const HIGHLIGHT_DURATION_MS = 2500;

/** Real request detail rendering, used by `/requests/local?id=…`. */
export function RequestDetailView({ request }: { request: PromptRequest }) {
  const { t, language } = useTranslation();
  usePageTitle(request.title);
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user: authUser } = useAuth();
  const {
    getCached: getCachedRealRequest,
    updateStatus: updateRealStatus,
    removeFromCache,
    selectResponse: selectRealResponse,
  } = useRealRequests();
  const [answers, setAnswers] = useState<Prompt[]>([]);
  const [versions, setVersions] = useState<RequestVersion[]>([]);
  const [activeTab, setActiveTab] = useState<"request" | "history">("request");
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [selectionTarget, setSelectionTarget] = useState<{ id: string; confirming: boolean } | null>(null);
  const [selectionError, setSelectionError] = useState<string | null>(null);
  const [isSelecting, setIsSelecting] = useState(false);

  const highlight = parseHighlightValue(searchParams.get("hl"));
  const highlightCommentId = highlight?.kind === "comment" ? highlight.id : null;
  const highlightResponseId =
    highlight?.kind === "response_new" || highlight?.kind === "response_selected" || highlight?.kind === "response_unselected"
      ? highlight.id
      : null;
  const [flashedResponseId, setFlashedResponseId] = useState<string | null>(null);
  const [responseHighlightNotFound, setResponseHighlightNotFound] = useState(false);
  const responseRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const processedResponseHighlight = useRef<string | null>(null);
  // "İsteğini düzenledi" bildirimi (request_edited) isteğin kendisine işaret
  // ediyor (bir yanıta/yoruma değil, PromptDetailView'ın "post" flash'ıyla
  // birebir aynı fikir) — HIGHLIGHT_DURATION_MS sonra kendiliğinden kalkar.
  const [isRequestFlashed, setIsRequestFlashed] = useState(highlight?.kind === "request" && highlight.id === request.id);

  useEffect(() => {
    if (!isRequestFlashed) return;
    const timer = setTimeout(() => setIsRequestFlashed(false), HIGHLIGHT_DURATION_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only ever fires once, on mount, for the initial flash
  }, []);

  // Re-read the live version of the request from the cache so status/
  // selection changes below reflect immediately without a page reload.
  const live = getCachedRealRequest(request.id) ?? request;

  useEffect(() => {
    let cancelled = false;
    fetchPromptsForRequest(live.id).then((prompts) => {
      if (!cancelled) setAnswers(prompts);
    });
    return () => {
      cancelled = true;
    };
  }, [live.id]);

  // Land on the specific response a request_response notification pointed
  // at (Aşama 4.6) — once the real answer list has loaded.
  useEffect(() => {
    if (!highlightResponseId || processedResponseHighlight.current === highlightResponseId) return;
    if (answers.length === 0) return; // still loading — try again once it's populated
    processedResponseHighlight.current = highlightResponseId;
    const el = responseRefs.current.get(highlightResponseId);
    if (!answers.some((a) => a.id === highlightResponseId)) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time result of a lookup that only ever runs once per highlightResponseId (guarded above), not a render-time derivation
      setResponseHighlightNotFound(true);
      return;
    }
    if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
    setFlashedResponseId(highlightResponseId);
    const timer = setTimeout(() => setFlashedResponseId(null), HIGHLIGHT_DURATION_MS);
    return () => clearTimeout(timer);
  }, [answers, highlightResponseId]);

  useEffect(() => {
    let cancelled = false;
    fetchVersionsForRequest(live.id).then((result) => {
      if (!cancelled) setVersions(result);
    });
    return () => {
      cancelled = true;
    };
  }, [live.id]);

  const isOwnRequest = authUser?.id === live.author.id;
  // "Geçmiş" exists only when the request has versions (owner included) — never an empty tab.
  const tabItems: TabItem<"request" | "history">[] = [
    { key: "request", label: t("request.title") },
    ...(versions.length > 0 ? [{ key: "history" as const, label: t("history.tab") }] : []),
  ];
  // "answered" (closed by selecting a response) and "closed" (closed
  // manually) both mean "not accepting new answers" from a visitor's
  // point of view — see request-card.tsx's STATUS_LABELS comment.
  const isClosed = live.status !== "open";
  const hasSelection = Boolean(live.selectedResponsePromptId);
  // Own-request status management ("İsteği kapat/aç") or the "Yanıtla" CTA
  // — genuinely distinct from the like/comment/reply/share action row above
  // (Prompt has no equivalent of either), so it's not part of the "SADECE 4
  // aksiyon" row; only rendered when there's actually something to show.
  const showManagementAction = isOwnRequest ? !hasSelection : !isClosed;

  async function handleToggleStatus() {
    const nextStatus = isClosed ? "open" : "closed";
    await updateRealStatus(live.id, nextStatus);
  }

  /**
   * `PostMenu` already performed the real, successful delete itself (or
   * Bölüm 9.41's safe-delete soft-deleted it) — this only reflects that
   * outcome: drop it from the shared cache so `/requests` doesn't show a
   * stale card, then navigate away. Mirrors `GeneratorDetailView`'s
   * `handleDeleted`/`removeFromCache` (Bölüm 9.55), same reasoning.
   */
  function handleDeleted() {
    removeFromCache(live.id);
    router.push(DISCOVER_SECTION_HREF.requests);
  }

  async function confirmSelection(promptId: string | null) {
    setIsSelecting(true);
    setSelectionError(null);
    try {
      await selectRealResponse(live.id, promptId);
      setSelectionTarget(null);
    } catch (err) {
      setSelectionError(
        err instanceof Error ? err.message : t("common.errorGeneric"),
      );
    } finally {
      setIsSelecting(false);
    }
  }

  // Older references may have no stored dimensions (0) — fall back to 4:3 instead of NaN.
  const referenceRatio = live.referenceImage?.width && live.referenceImage.height
    ? clampedAspectRatio(live.referenceImage.width, live.referenceImage.height)
    : 4 / 3;

  const typeMeta = live.contentType ? CONTENT_TYPE_META[live.contentType] : null;

  // The album art: the reference picture(s), else the request icon.
  const art = live.referenceImage ? (
    <DetailArt
      ratio={referenceRatio}
      caption={t("request.referenceImage")}
      onOpen={() => setLightboxIndex(0)}
      thumbnails={
        live.media.length > 1
          ? live.media.slice(1).map((extra, index) => (
              <DetailArtThumb key={extra.id} onOpen={() => setLightboxIndex(index + 1)}>
                <StorageImg src={extra.url} alt={extra.alt} className="h-full w-full object-cover" />
              </DetailArtThumb>
            ))
          : undefined
      }
    >
      <StorageImage src={live.referenceImage.url} alt={live.referenceImage.alt} fill sizes="(min-width: 768px) 520px, 100vw" className="object-cover" />
    </DetailArt>
  ) : (
    <DetailArtPlaceholder icon={Sparkles} />
  );

  // The page's one big action: answer the request (others) or close/reopen it (owner, until a reply is chosen).
  const primary = showManagementAction ? (
    isOwnRequest ? (
      <Button type="button" variant="outline" size="lg" className="h-14 rounded-sm px-7" onClick={handleToggleStatus}>
        <MessageSquareOff size={20} />
        {isClosed ? t("request.markAsOpen") : t("request.closeRequest")}
      </Button>
    ) : (
      <Link href={`/create?answerRequest=${live.id}`} className={buttonClassName({ size: "lg", className: "h-14 rounded-sm px-7 shadow-md" })}>
        <Reply size={20} />
        {t("request.reply")}
      </Link>
    )
  ) : undefined;

  return (
    <DetailShell
      band={
        <DetailBand
          hero
          art={art}
          backdrop={live.referenceImage ? <StorageImage src={live.referenceImage.url} alt="" fill sizes="50vw" className="object-cover" /> : undefined}
          kicker={
            <div className="flex flex-wrap items-center gap-2">
              <ContentTypeLabel icon={Sparkles} label={t("request.title")} detail={typeMeta ? t(typeMeta.labelKey) : null} />
              <Badge variant={STATUS_VARIANTS[live.status]}>
                <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-current" />
                {t(STATUS_LABELS[live.status])}
              </Badge>
            </div>
          }
          title={<DetailTitle>{live.title}</DetailTitle>}
          byline={<DetailByline person={live.author} createdAt={live.createdAt} language={language} follow={!isOwnRequest && <FollowButton user={live.author} />} />}
          menu={
            <RelationMapMenu kind="request" id={live.id}>
              <PostMenu target={{ kind: "request", request: live }} surface="detail" onDeleted={handleDeleted} />
            </RelationMapMenu>
          }
        />
      }
      actions={
        // Beğeni · Yorum · Yanıt (scrolls to the replies) … İstatistik · Paylaş — no Kopyala for a request.
        <DetailActionBar
          below={<EngageReactionSummary id={live.id} likeCount={live.likeCount} contentType="request" />}
          primary={primary}
          end={
            <>
              <EngageQuoteSlot share={{ contentType: "request", request: live }} stats={{ contentType: "request", contentId: live.id, likeCount: live.likeCount, commentCount: live.commentCount }} size={20} />
              <EngageShare target={{ contentType: "request", request: live }} />
            </>
          }
        >
          <EngageLike id={live.id} likeCount={live.likeCount} contentType="request" size={20} />
          <EngageCommentCount requestId={live.id} baseCount={live.commentCount} size={20} />
          <a
            href="#request-responses"
            onClick={() => setActiveTab("request")}
            className={contentActionClassName(false)}
            title={t("request.replies")}
            aria-label={`${t("request.replies")} (${formatCount(live.responseCount)})`}
          >
            <Reply size={20} />
            <span aria-hidden>{formatCount(live.responseCount)}</span>
          </a>
        </DetailActionBar>
      }
      aside={
        <DetailAside>
          <AsideSection id="detail-about-title" title={t("profile.tabAbout")} bare>
            <DetailMetaCard
              toolLabel={t("tool.preferredLabel")}
              toolRefs={live.tools}
              legacyTool={live.preferredTool}
              hasChips={Boolean(live.contentType && live.category) || live.tags.length > 0}
              quoteCount={live.quoteCount}
              footer={<RelationMapRow kind="request" id={live.id} />}
            >
              {live.contentType && <TaxonomyLinks contentType={live.contentType} category={live.category} subcategory={live.subcategory} />}
              <DetailTags tags={live.tags} />
            </DetailMetaCard>
          </AsideSection>
          <ContributorsList answers={answers} />
          <RelatedRequests request={live} />
        </DetailAside>
      }
    >
      <article
        className={cn(
          "min-w-0 space-y-8 rounded-lg transition-colors duration-700",
          isRequestFlashed && "bg-primary/10 ring-1 ring-primary/40",
        )}
      >


        {tabItems.length > 1 && <Tabs items={tabItems} active={activeTab} onChange={setActiveTab} ariaLabel={t("history.sectionsAria")} />}

        {activeTab === "history" && versions.length > 0 && (
          <div className="space-y-4">
            <RequestHistoryPanel requestId={live.id} versions={versions} isOwner={isOwnRequest} />
              </div>
        )}

        {activeTab === "request" && (<>
        <DetailSection title={t("detail.requestBrief")}>
          <div className="overflow-hidden rounded-xl bg-surface-soft">
            <ScrollablePrompt className="px-5 py-5 text-small text-text">{live.description}</ScrollablePrompt>
          </div>
          {live.creativeDirection && (
            <blockquote className="m-0 border-l-[3px] border-primary pl-4">
              <Eyebrow tone="primary" className="mb-2">
                {t("request.creativeDirection")}
              </Eyebrow>
              <p className="text-h3 leading-relaxed text-text sm:text-lg">
                <MentionText text={live.creativeDirection} />
              </p>
            </blockquote>
          )}
        </DetailSection>

        {lightboxIndex !== null && (
          <ImageLightbox
            images={live.media.map((item) => ({ url: item.url, alt: item.alt }))}
            initialIndex={lightboxIndex}
            onClose={() => setLightboxIndex(null)}
          />
        )}

        {!isOwnRequest && isClosed && (
          <p className="text-caption text-text-muted">{t("request.requestClosedNoNewReplies")}</p>
        )}
        {isOwnRequest && <EditHistoryPanel contentType="prompt_request" contentId={live.id} />}
      <DetailSection
        id="request-responses"
        title={
          <>
            {t("request.creativeReplies")}
            <span className="font-sans text-label font-normal tabular-nums text-text-muted"> · {answers.length}</span>
          </>
        }
      >
        {responseHighlightNotFound && (
          <p className="rounded-md bg-surface-soft px-3 py-2.5 text-small text-text-muted">
            {t("request.replyNoLongerAvailable")}
          </p>
        )}
        {answers.length === 0 ? (
          <div className="space-y-3 rounded-xl border border-dashed border-border py-8 text-center text-small text-text-muted">
            <p>{t("request.noRepliesYet")}</p>
            {!isClosed && !isOwnRequest && (
              <Link href={`/create?answerRequest=${live.id}`} className="font-medium text-primary-text underline">
                {t("request.beTheFirstToReply")}
              </Link>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            {answers.map((prompt) => {
              const isSelected = live.selectedResponsePromptId === prompt.id;
              const isPendingThis = selectionTarget?.id === prompt.id && selectionTarget.confirming;

              return (
                <div
                  key={prompt.id}
                  ref={(el) => {
                    if (el) responseRefs.current.set(prompt.id, el);
                    else responseRefs.current.delete(prompt.id);
                  }}
                  className={cn(
                    "space-y-2 rounded-lg transition-colors duration-700",
                    flashedResponseId === prompt.id && "-m-1.5 bg-primary/10 p-1.5 ring-1 ring-primary/40",
                  )}
                >
                  <PromptCard prompt={prompt} />
                  {isOwnRequest && (
                    <div className="flex flex-wrap items-center gap-2 px-1">
                      {isSelected ? (
                        <>
                          {isPendingThis ? (
                            <>
                              <span className="text-caption text-text-muted">{t("request.confirmUnselect")}</span>
                              <button
                                type="button"
                                onClick={() => setSelectionTarget(null)}
                                className="text-caption font-medium text-text-muted hover:text-text"
                              >
                                {t("common.cancel")}
                              </button>
                              <button
                                type="button"
                                disabled={isSelecting}
                                onClick={() => confirmSelection(null)}
                                className="text-caption font-medium text-danger hover:underline"
                              >
                                {t("request.unselectReply")}
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setSelectionTarget({ id: prompt.id, confirming: true })}
                              className="text-caption font-medium text-text-muted hover:text-text"
                            >
                              {t("request.unselectReply")}
                            </button>
                          )}
                        </>
                      ) : isPendingThis ? (
                        <>
                          <span className="text-caption text-text-muted">{t("request.confirmSelect")}</span>
                          <button
                            type="button"
                            onClick={() => setSelectionTarget(null)}
                            className="text-caption font-medium text-text-muted hover:text-text"
                          >
                            {t("common.cancel")}
                          </button>
                          <button
                            type="button"
                            disabled={isSelecting}
                            onClick={() => confirmSelection(prompt.id)}
                            className="text-caption font-medium text-primary-text hover:underline"
                          >
                            {t("request.selectReply")}
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setSelectionTarget({ id: prompt.id, confirming: true })}
                          className="text-caption font-medium text-primary-text hover:underline"
                        >
                          {t("request.selectReply")}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
        {selectionError && <p className="text-small text-danger">{selectionError}</p>}
      </DetailSection>
        </>)}

      <DetailComments>
        {/*
          Kapalı bir istekte de yorumlar/yanıtlar AÇIK kalmalı — "kapalı"
          yalnızca isteğin yeni bir tam yanıt (Prompt) kabul etmediği
          anlamına geliyor (yukarıdaki "Yanıtla" linki/`validate_prompt_
          response_target` sunucu kontrolü), yorum sistemine hiç dokunmuyor.
          `PromptDetailView` de zaten hiç `disabledReason` geçirmiyor —
          burası da artık aynı, koşulsuz davranışı kullanıyor.
        */}
        <EngageComments target={{ requestId: live.id }} ownerId={live.author.id} highlightCommentId={highlightCommentId} headless />
      </DetailComments>
      <VersionRestoreToast contentId={live.id} />
      </article>
    </DetailShell>
  );
}

/** Distinct authors of the real replies loaded above — no extra query, nothing rendered until there is at least one. */
function ContributorsList({ answers }: { answers: Prompt[] }) {
  const { t } = useTranslation();
  const authors = Array.from(new Map(answers.map((a) => [a.author.id, a.author])).values());
  if (authors.length === 0) return null;
  return (
    <AsideSection id="request-contributors-title" title={t("request.contributors")}>
      <ul className="divide-y divide-border-soft">
        {authors.slice(0, 6).map((author) => (
          <li key={author.id}>
            <Link href={profileHref(author)} className="group flex items-center gap-3 px-4 py-2.5 transition-colors duration-200 hover:bg-surface-soft">
              <Avatar src={author.avatarUrl} alt={author.displayName} size={32} />
              <span className="min-w-0 leading-tight">
                <span className="block truncate text-label font-semibold text-text transition-colors group-hover:text-primary-text">{author.displayName}</span>
                <span className="block truncate text-caption text-text-muted">@{author.username}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </AsideSection>
  );
}
