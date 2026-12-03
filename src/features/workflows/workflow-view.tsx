"use client";

import { DISCOVER_SECTION_HREF } from "@/lib/list-routes";
import { SkillsUsingContent } from "@/features/skills/skill-aside-blocks";
import { EngageCommentCount, EngageComments, EngageLike, EngageReactionSummary, EngageQuoteSlot, EngageSave, EngageShare } from "@/features/content/scoped-engagement";
import { usePageTitle } from "@/components/layout/page-title";
import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Play } from "@/components/icons/play";
import { Workflow as WorkflowIcon } from "@/components/icons/workflow";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, type TabItem } from "@/components/ui/tabs";
import { DetailSkeleton, NotFoundBlock } from "@/components/ui/detail-skeleton";
import { useTeamContentRedirect } from "@/features/teams/team-return";
import { ContentTypeLabel } from "@/features/content/content-type-label";
import { DetailMetaCard } from "@/features/content/detail-meta-card";
import { FollowButton } from "@/features/profile/follow-button";
import { RelatedWorkflows } from "./related-workflows";
import { ImageLightbox } from "@/components/ui/image-lightbox";
import { useAuth } from "@/features/auth/auth-provider";
import { PostMenu } from "@/features/prompts/post-menu";
import { RelationMapMenu, RelationMapRow } from "@/features/relations/relation-map-link";
import { useRealWorkflows } from "./real-workflows-provider";
import { StorageImage, StorageImg } from "@/components/ui/storage-media";
import { clampedAspectRatio } from "@/lib/placeholder-image";
import { fetchWorkflowById } from "@/lib/supabase/workflows";
import { useTranslation } from "@/lib/i18n/language-provider";
import {
  AsideSection,
  DetailActionBar,
  DetailArt,
  DetailArtPlaceholder,
  DetailArtThumb,
  DetailAside,
  DetailBand,
  DetailByline,
  DetailComments,
  DetailLede,
  DetailShell,
  DetailTags,
  DetailTitle,
  DetailSection,
} from "@/features/content/detail-parts";
import type { Workflow, WorkflowStep, WorkflowVersion } from "@/types";
import { categoryLabel } from "./step-meta";
import { WorkflowFlow } from "./workflow-flow";
import { WorkflowRunner } from "./workflow-runner";
import { WorkflowBoardView } from "./workflow-board-view";
import { WorkflowSpacePreview } from "./workflow-space-preview";
import { WorkflowHistoryPanel } from "@/features/versions/content-history-panels";
import { VersionRestoreToast } from "@/features/versions/version-restore-toast";
import { fetchVersionsForWorkflow } from "@/lib/supabase/content-versions";

/** Read-only workflow page: who made it, what it's for, and the ordered steps — each links to its prompt / generator / request. */
export function WorkflowDetailView({ workflowId }: { workflowId?: string } = {}) {
  const { t, language } = useTranslation();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { removeFromCache } = useRealWorkflows();
  const { user } = useAuth();
  // `workflowId`: başvuru gönderisi sayfası aynı sayfayı gönderinin başvurduğu workflow ile çizer (adresteki `id` gönderinindir).
  const id = workflowId ?? searchParams.get("id");
  const [data, setData] = useState<
    { workflow: Workflow; steps: WorkflowStep[] } | null | undefined
  >(undefined);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [versions, setVersions] = useState<WorkflowVersion[]>([]);
  // Content (the default) or history — history exists only when the workflow has versions, owner included.
  const [tab, setTab] = useState<"workflow" | "history">("workflow");
  // "Akış" (the read-only flow), "Pano" (the same flow drawn as a board, 511) or "Adım adım" (the guided run); `?run=1` opens the run directly.
  const [view, setView] = useState<"flow" | "board" | "run">(searchParams.get("run") === "1" ? "run" : "flow");
  const stepsRef = useRef<HTMLElement>(null);
  usePageTitle(data?.workflow.title);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    fetchWorkflowById(id).then((result) => !cancelled && setData(result));
    return () => {
      cancelled = true;
    };
  }, [id]);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    fetchVersionsForWorkflow(id).then((result) => !cancelled && setVersions(result));
    return () => {
      cancelled = true;
    };
  }, [id]);

  // Ekibe özgü içeriğin kendi sayfası yok: ekip dosyasındaki öğeye yönlenir (docs/history/376-*).
  const teamRedirecting = useTeamContentRedirect("workflow", data?.workflow.teamFileId ? data.workflow.id : null);

  if (!id)
    return (
      <NotFoundBlock
        title={t("workflow.notFoundTitle")}
        description={t("common.brokenLinkHint")}
      />
    );
  if (data === undefined || teamRedirecting) return <DetailSkeleton />;
  if (!data)
    return (
      <NotFoundBlock
        title={t("workflow.notFoundTitle")}
        description={t("workflow.notFoundBody")}
      />
    );

  const { workflow, steps } = data;
  const isOwn = user?.id === workflow.creator.id;
  const category = categoryLabel(
    workflow.contentTypes,
    workflow.category,
    language,
  );
  const highlight = searchParams.get("hl");
  const highlightCommentId = highlight?.startsWith("comment:")
    ? highlight.slice("comment:".length)
    : null;

  const tabItems: TabItem<"workflow" | "history">[] = [
    { key: "workflow", label: t("workflow.singular") },
    ...(versions.length > 0 ? [{ key: "history" as const, label: t("history.tab") }] : []),
  ];

  const aside = (
    <DetailAside>
      <AsideSection id="detail-about-title" title={t("profile.tabAbout")} bare>
        <DetailMetaCard toolLabel={t("tool.recommendedLabel")} toolRefs={workflow.tools} hasChips={workflow.tags.length > 0} quoteCount={workflow.quoteCount} footer={<RelationMapRow kind="workflow" id={workflow.id} />}>
          <DetailTags tags={workflow.tags} />
        </DetailMetaCard>
      </AsideSection>
      <AsideSection id="workflow-info-title" title={t("workflow.sidebarInfo")}>
        <dl className="divide-y divide-border-soft text-label">
          <div className="flex items-center justify-between gap-3 px-4 py-2.5">
            <dt className="text-text-muted">{t("workflow.sidebarSteps")}</dt>
            <dd className="font-semibold tabular-nums text-text">{steps.length}</dd>
          </div>
          {category && (
            <div className="flex items-center justify-between gap-3 px-4 py-2.5">
              <dt className="text-text-muted">{t("workflow.sidebarType")}</dt>
              <dd className="truncate font-semibold text-text">{category}</dd>
            </div>
          )}
        </dl>
      </AsideSection>

      <RelatedWorkflows workflow={workflow} />
      <SkillsUsingContent type="workflow" id={workflow.id} />
    </DetailAside>
  );

  // The album art: the cover (+ more pictures) at its own ratio like a prompt's output, else the workflow icon.
  const cover = workflow.media[0];
  const coverRatio = cover?.width && cover.height ? clampedAspectRatio(cover.width, cover.height) : 16 / 9;
  const art = cover ? (
    <DetailArt
      ratio={coverRatio}
      caption={workflow.title}
      onOpen={() => setLightboxIndex(0)}
      thumbnails={
        workflow.media.length > 1
          ? workflow.media.slice(1).map((item, index) => (
              <DetailArtThumb key={item.id} onOpen={() => setLightboxIndex(index + 1)}>
                <StorageImg src={item.url} alt="" className="h-full w-full object-cover" />
              </DetailArtThumb>
            ))
          : undefined
      }
    >
      <StorageImage src={cover.url} alt={cover.alt} fill sizes="(min-width: 768px) 520px, 100vw" className="object-cover" />
    </DetailArt>
  ) : (
    <DetailArtPlaceholder icon={WorkflowIcon} />
  );

  return (
    <DetailShell
      band={
        <DetailBand
          hero
          art={art}
          backdrop={cover ? <StorageImage src={cover.url} alt="" fill sizes="50vw" className="object-cover" /> : undefined}
          kicker={
            <div className="flex flex-wrap items-center gap-2">
              <ContentTypeLabel icon={WorkflowIcon} label={t("workflow.singular")} detail={category} />
              {workflow.status === "draft" && <Badge variant="warning">{t("workflow.draftBadge")}</Badge>}
            </div>
          }
          title={<DetailTitle>{workflow.title}</DetailTitle>}
          byline={<DetailByline person={workflow.creator} createdAt={workflow.createdAt} language={language} follow={!isOwn && <FollowButton user={workflow.creator} />} />}
          menu={
            <RelationMapMenu kind="workflow" id={workflow.id}>
              <PostMenu
                target={{ kind: "workflow", workflow }}
                surface="detail"
                onDeleted={() => {
                  removeFromCache(workflow.id);
                  router.push(DISCOVER_SECTION_HREF.workflows);
                }}
              />
            </RelationMapMenu>
          }
        />
      }
      aside={aside}
      actions={
        <DetailActionBar
          below={<EngageReactionSummary id={workflow.id} likeCount={workflow.likeCount} contentType="workflow" />}
          primary={
            steps.length > 0 && (
              <Button
                size="lg"
                className="h-14 rounded-sm px-7 shadow-md"
                onClick={() => {
                  setTab("workflow");
                  setView("run");
                  requestAnimationFrame(() => stepsRef.current?.scrollIntoView({ block: "start", behavior: "smooth" }));
                }}
              >
                <Play size={20} aria-hidden /> {t("workflow.run.start")}
              </Button>
            )
          }
          end={
            <>
              <EngageQuoteSlot share={{ contentType: "workflow", workflow }} stats={{ contentType: "workflow", contentId: workflow.id, likeCount: workflow.likeCount, commentCount: workflow.commentCount, saveCount: workflow.saveCount }} size={20} />
              <EngageShare target={{ contentType: "workflow", workflow }} />
            </>
          }
        >
          <EngageLike id={workflow.id} likeCount={workflow.likeCount} contentType="workflow" size={20} />
          <EngageCommentCount workflowId={workflow.id} baseCount={workflow.commentCount} size={20} />
          <EngageSave workflowId={workflow.id} saveCount={workflow.saveCount} size={20} />
        </DetailActionBar>
      }
    >
      <article className="min-w-0 space-y-8">
        {workflow.description && <DetailLede>{workflow.description}</DetailLede>}

        {tabItems.length > 1 && <Tabs items={tabItems} active={tab} onChange={setTab} ariaLabel={t("history.sectionsAria")} />}

        {tab === "history" && versions.length > 0 && <WorkflowHistoryPanel workflowId={workflow.id} versions={versions} isOwner={isOwn} />}

        {tab === "workflow" && (<>
        {lightboxIndex !== null && (
          <ImageLightbox
            images={workflow.media.map((item) => ({ url: item.url, alt: item.alt }))}
            initialIndex={lightboxIndex}
            onClose={() => setLightboxIndex(null)}
          />
        )}

        <DetailSection
          ref={stepsRef}
          id="workflow-steps"
          title={t("workflow.viewStepsHeading")}
          action={
            steps.length > 0 && (
              <Tabs
                variant="segmented"
                ariaLabel={t("workflow.run.viewAria")}
                active={view}
                onChange={setView}
                items={[
                  { key: "flow", label: t("workflow.run.viewFlow") },
                  { key: "board", label: t("workflow.run.viewBoard") },
                  { key: "run", label: t("workflow.run.viewRun") },
                ]}
              />
            )
          }
        >
          {view === "run" && steps.length > 0 ? (
            <WorkflowRunner key={workflow.id} workflowId={workflow.id} steps={steps} />
          ) : view === "board" && steps.length > 0 ? (
            <WorkflowBoardView key={workflow.id} workflowId={workflow.id} />
          ) : (
            <WorkflowFlow steps={steps} />
          )}
        </DetailSection>
        <WorkflowSpacePreview workflowId={workflow.id} />
        </>)}

        <DetailComments>
          <EngageComments target={{ workflowId: workflow.id }} ownerId={workflow.creator.id} highlightCommentId={highlightCommentId} headless />
        </DetailComments>
        <VersionRestoreToast contentId={workflow.id} />
      </article>
    </DetailShell>
  );
}
