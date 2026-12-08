"use client";

import { DISCOVER_SECTION_HREF } from "@/lib/list-routes";
import { announcePublished } from "@/lib/publish-celebration";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCommunityContext, useCommunityReturn } from "@/features/communities/community-return";
import { useTeamCreateContext, useTeamReturn } from "@/features/teams/file/team-return";
import { WorkflowGlyph as WorkflowIcon } from "@/components/icons/workflow-glyph";
import { X } from "@/components/icons/x";
import { TriangleAlert } from "@/components/icons/triangle-alert";
import { useAuth } from "@/features/auth/auth-provider";
import { useOwnProfile } from "@/features/auth/own-profile-provider";
import { fetchWorkflowById, saveWorkflow } from "@/lib/supabase/workflows";
import { invalidateWorkflowFlow } from "@/lib/supabase/workflow-flow";
import { applyWorkflowSpaceChoice } from "@/lib/supabase/workflow-space";
import { WorkflowSpaceField, useWorkflowSpaceChoice } from "./workflow-space-field";
import { useTranslation } from "@/lib/i18n/language-provider";
import { appendLinkedStep, duplicateStep, moveStep, newStep, sanitizeLinks, suggestInputsFromVariables, validateWorkflow, type WorkflowIssue } from "@/lib/workflow-logic";
import { fetchVariablesForPrompt } from "@/lib/supabase/prompt-variables";
import { cn } from "@/lib/utils";
import { multiImageItemFromMedia } from "@/lib/supabase/media-input";
import type { ContentVisibility, Workflow, WorkflowContentRef, WorkflowStep } from "@/types";
import { AddContentModal } from "./add-content-modal";
import { ContentPane, GeneralPane, IOPane, StepActions } from "./step-panes";
import { StepFlowSummary, StepRail, stepIncomplete } from "./step-rail";
import { WorkflowCard } from "./workflow-card";
import { useTagPicker } from "@/features/prompts/use-tag-picker";
import { usePrefillTag } from "@/features/challenges/use-prefill-tag";
import { useTagCatalog } from "@/features/tags/use-tag-catalog";
import { EMPTY_META, WorkflowMetaForm, type WorkflowMeta } from "./workflow-meta-form";
import type { TranslationKey } from "@/lib/i18n/translations";
import { KindDraftsButton } from "@/features/drafts/kind-drafts-button";
import { ComposeShell, PublishPreview, useComposeLeave } from "@/features/content/compose";
import { useComposeBusy } from "@/features/content/compose-busy";
import { ComposeAudienceLine, FormDisclosure } from "@/features/content/compose-form";
import { ComposeDetailPreview, ComposeStep, revealComposeField, type ComposeChecklistItem, type ComposeStepMeta } from "@/features/content/compose-steps";
import { Globe } from "@/components/icons/globe";
import { Lock } from "@/components/icons/lock";
import { Users } from "@/components/icons/users";
import { SuggestedTagsRow } from "@/features/content/compose-fields";
import { PublishPanel, type PublishPanelHandle, type PublishProblem } from "@/features/content/publish-panel";
import { TaxonomyPicker } from "@/features/content/taxonomy-picker";
import { ToolPicker } from "@/features/content/tool-picker";
import { TagPicker } from "@/features/prompts/tag-picker";
import { resolveToolRefs } from "@/lib/ai-tool-catalog";
import { taxonomyPathLabel } from "@/lib/content-taxonomy";

type SaveState = "idle" | "saving" | "saved" | "error";
type LoadState = "loading" | "ready" | "notfound" | "forbidden";
type AddTarget = { stepId: string | null; initialMode: "existing" | "scratch" } | null;

/**
 * The workflow editor, in the Creator Studio layout (docs/history/505-*): Temel bilgiler → Adımlar (a horizontal step rail + the
 * selected step's editor, live "Akış" preview on the right) → Ayrıntılar → Kim görsün?. Nothing here runs a model — it only saves how
 * existing content is chained.
 */
export function WorkflowEditor({ editId }: { editId: string | null }) {
  const { t, language } = useTranslation();
  const router = useRouter();
  const returnToCommunity = useCommunityReturn();
  const team = useTeamCreateContext();
  const returnToTeam = useTeamReturn(team);
  const { communityId: communityIdFromUrl, name: communityName } = useCommunityContext();
  // Ekip dosyasından oluşturuluyorsa içerik ekibe özgüdür (topluluk bağlamı yok sayılır, docs/history/376-*).
  const communityId = team ? null : communityIdFromUrl;
  const { user, loading: authLoading } = useAuth();
  const { profile: ownProfile } = useOwnProfile();

  const [workflowId, setWorkflowId] = useState<string | null>(editId);
  const [loadState, setLoadState] = useState<LoadState>(editId ? "loading" : "ready");
  const [meta, setMeta] = useState<WorkflowMeta>(EMPTY_META);
  const { catalog } = useTagCatalog();
  const tagPicker = useTagPicker({ title: meta.title, content: meta.description, catalog });
  usePrefillTag(tagPicker.addManual, !editId);
  const tagsSeededRef = useRef(false);
  const [steps, setSteps] = useState<WorkflowStep[]>([]);
  const stepsRef = useRef(steps);
  useEffect(() => {
    stepsRef.current = steps;
  }, [steps]);
  const [status, setStatus] = useState<"draft" | "published">("draft");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const composeBusy = useComposeBusy();
  const [saveError, setSaveError] = useState<string | null>(null);
  const [issues, setIssues] = useState<WorkflowIssue[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [visibility, setVisibility] = useState<ContentVisibility>("public");
  // "Space'te göster" (docs/history/261-*): karar yayınlanınca uygulanır.
  const spaceChoice = useWorkflowSpaceChoice(workflowId, user?.id ?? null);
  const [addTarget, setAddTarget] = useState<AddTarget>(null);

  // Load an existing workflow (owner only).
  useEffect(() => {
    if (!editId || authLoading) return;
    if (!user) return;
    let cancelled = false;
    fetchWorkflowById(editId).then((result) => {
      if (cancelled) return;
      if (!result) return setLoadState("notfound");
      if (result.workflow.creator.id !== user.id) return setLoadState("forbidden");
      setMeta({
        title: result.workflow.title,
        description: result.workflow.description,
        media: multiImageItemFromMedia(result.workflow.media),
        contentType: (result.workflow.contentTypes[0] ?? "image") as WorkflowMeta["contentType"],
        category: result.workflow.category,
        subcategory: result.workflow.subcategory,
        tools: result.workflow.tools,
      });
      if (!tagsSeededRef.current) {
        tagsSeededRef.current = true;
        for (const tag of result.workflow.tags) tagPicker.addManual(tag);
      }
      setSteps(result.steps);
      setStatus(result.workflow.status);
      setVisibility(result.workflow.visibility);
      setSelectedId(result.steps[0]?.id ?? null);
      setLoadState("ready");
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- addManual is stable; seeded once per load
  }, [editId, user, authLoading]);

  // Unsaved changes: ask before the tab closes.
  useEffect(() => {
    if (!dirty) return;
    const handler = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);

  const selected = useMemo(() => steps.find((s) => s.id === selectedId) ?? steps[0] ?? null, [steps, selectedId]);
  const selectedIndex = selected ? steps.findIndex((s) => s.id === selected.id) : -1;

  const touch = useCallback(() => {
    setDirty(true);
    setSaveState("idle");
    setIssues([]);
  }, []);

  /** Every step change goes through here so links that stopped making sense (reorder, delete, removed output) are dropped and reported. */
  const commitSteps = useCallback(
    (next: WorkflowStep[]) => {
      const cleaned = sanitizeLinks(next);
      setSteps(cleaned.steps);
      setNotice(cleaned.removed > 0 ? t("workflow.linksRemoved", { count: String(cleaned.removed) }) : null);
      touch();
    },
    [t, touch],
  );

  const patchStep = (id: string, patch: Partial<WorkflowStep>) => commitSteps(steps.map((s) => (s.id === id ? { ...s, ...patch } : s)));

  /**
   * A prompt just landed on a step: its `{variables}` become that step's inputs (docs/history/340-*). Runs after the step is in the
   * list, against the LATEST steps (the person may have kept editing), and only if the step still holds that same prompt.
   * A failed read adds nothing — the person can still add inputs by hand.
   */
  function suggestInputsFor(stepId: string, ref: WorkflowContentRef) {
    if (ref.type !== "prompt") return;
    void fetchVariablesForPrompt(ref.id).then((variables) => {
      const names = variables.map((variable) => variable.name);
      const live = stepsRef.current.find((s) => s.id === stepId);
      if (!live || live.content?.id !== ref.id) return;
      const { added } = suggestInputsFromVariables(live, names);
      if (added === 0) return;
      setSteps((current) => current.map((s) => (s.id === stepId && s.content?.id === ref.id ? suggestInputsFromVariables(s, names).step : s)));
      touch();
      setNotice(t("workflow.inputsSuggested", { count: String(added) }));
    });
  }

  function handleContent(ref: WorkflowContentRef) {
    const target = addTarget;
    setAddTarget(null);
    if (!target) return;
    if (target.stepId) {
      commitSteps(
        steps.map((s) =>
          s.id === target.stepId ? { ...s, stepType: ref.type, content: ref, contentMissing: false, title: s.title || ref.title } : s,
        ),
      );
      suggestInputsFor(target.stepId, ref);
      return;
    }
    const step = { ...newStep(ref.type), title: ref.title, content: ref };
    // The new step's first input is wired to the previous step's output by default (changeable in Girdi / Çıktı).
    commitSteps(appendLinkedStep(steps, step, t("workflow.defaultOutputLabel")));
    setSelectedId(step.id);
    suggestInputsFor(step.id, ref);
  }

  function handleDuplicate(step: WorkflowStep) {
    const copy = duplicateStep(step, t("workflow.copySuffix"));
    const index = steps.findIndex((s) => s.id === step.id);
    const next = steps.slice();
    next.splice(index + 1, 0, copy);
    commitSteps(next);
    setSelectedId(copy.id);
  }

  function handleDelete(step: WorkflowStep) {
    const index = steps.findIndex((s) => s.id === step.id);
    const next = steps.filter((s) => s.id !== step.id);
    commitSteps(next);
    setSelectedId(next[Math.min(index, next.length - 1)]?.id ?? null);
  }

  function handleReorder(from: number, to: number) {
    commitSteps(moveStep(steps, from, to));
  }

  function issueMessage(issue: WorkflowIssue): string {
    const n = String((issue.stepIndex ?? 0) + 1);
    const keys: Record<WorkflowIssue["code"], TranslationKey> = {
      titleRequired: "workflow.issueTitleRequired",
      noSteps: "workflow.issueNoSteps",
      stepNoTitle: "workflow.issueStepTitle",
      stepNoContent: "workflow.issueStepContent",
      stepContentMissing: "workflow.issueStepMissing",
      stepRequestNotAllowed: "workflow.issueStepRequest",
    };
    return t(keys[issue.code], { n });
  }

  async function handleSave(target: "draft" | "published"): Promise<boolean> {
    if (!user || saveState === "saving") return false;
    const found = validateWorkflow(meta, steps, target === "published");
    setIssues(found);
    const blocking = found.filter((i) => i.level === "error");
    if (blocking.length > 0) {
      const firstStep = blocking.find((i) => i.stepId);
      if (firstStep?.stepId) setSelectedId(firstStep.stepId);
      return false;
    }
    setSaveState("saving");
    setSaveError(null);
    if (target === "published") {
      composeBusy.begin(editId ? "save" : "share", [
        { key: "save", label: t(editId ? "compose.busy.step.saveEdit" : "compose.busy.step.saveWorkflow") },
        { key: "open", label: t("compose.busy.step.open") },
      ]);
    }
    try {
      // content_types = the main type plus the types of the content the steps link to (what the workflow "chains").
      const contentTypes = Array.from(new Set([meta.contentType, ...steps.map((step) => step.content?.contentType).filter((type): type is NonNullable<typeof type> => Boolean(type))]));
      const { contentType: _mainType, ...rest } = meta;
      void _mainType;
      const id = await saveWorkflow({ id: workflowId, ...rest, contentTypes, tags: tagPicker.accepted.map((entry) => entry.tag), status: target, visibility, communityId, teamFileId: team?.fileId, steps }, user.id);
      setWorkflowId(id);
      setStatus(target);
      setDirty(false);
      setSaveState("saved");
      if (!editId) window.history.replaceState(null, "", `${window.location.pathname}?edit=${id}`);
      invalidateWorkflowFlow(id);
      if (target === "published") {
        // Workflow kaydedildi; Space bağı ayrı bir adım. Başarısız olursa kullanıcı yerinde kalır (Paylaş yeniden dener), workflow kaybolmaz.
        try {
          spaceChoice.settle(await applyWorkflowSpaceChoice({ workflowId: id, title: meta.title, userId: user.id, choice: spaceChoice.choice }));
        } catch {
          setSaveState("error");
          setSaveError(t("wfSpace.field.applyFailed"));
          composeBusy.end();
          return false;
        }
      }
      if (target === "published" && !editId) announcePublished();
      if (target === "published") composeBusy.advance("open");
      if (target === "published") router.push((await returnToTeam("workflow", id)) ?? (await returnToCommunity("workflow", id)) ?? `/workflows/local?id=${id}`);
      return true;
    } catch {
      setSaveState("error");
      setSaveError(t("workflow.errorSave"));
      composeBusy.end();
      return false;
    }
  }

  // Tek sayfa form (docs/history/244-*): yayın bölümü + ✕'teki "kaydedilsin mi?" (yayındaki workflow taslağa dönmez).
  const panelRef = useRef<PublishPanelHandle>(null);
  const [attempted, setAttempted] = useState(false);
  const leave = useComposeLeave({ dirty, saveDraft: status === "published" ? undefined : () => handleSave("draft") });
  // Eksikler: başlık, adım ve adım içerikleri (yayın kuralı `validateWorkflow`); ilk "Paylaş" denemesinden sonra gösterilir.
  const liveIssues = validateWorkflow(meta, steps, true);

  const gate = authLoading || loadState === "loading" ? (
    <div className="mx-auto max-w-lg px-4 py-16 text-center text-small text-text-muted">{t("common.loading")}</div>
  ) : !user ? (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <h1 className="mb-2 text-h2 font-bold text-text">{t("auth.loginRequiredTitle")}</h1>
        <p className="mb-4 text-small text-text-muted">{t("workflow.loginRequired")}</p>
        <Link href="/login" className="inline-flex h-9 items-center rounded-sm bg-primary px-4 text-small font-medium text-primary-foreground hover:bg-primary-hover">
          {t("header.login")}
        </Link>
      </div>
  ) : loadState === "notfound" || loadState === "forbidden" ? (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <h1 className="mb-2 text-h2 font-bold text-text">{t("workflow.notFoundTitle")}</h1>
        <p className="mb-4 text-small text-text-muted">{loadState === "forbidden" ? t("workflow.notYours") : t("workflow.notFoundBody")}</p>
        <Link href={DISCOVER_SECTION_HREF.workflows} className="text-small font-medium text-primary-text hover:underline">
          {t("workflow.pageTitle")}
        </Link>
      </div>
  ) : null;

  const stateLabel =
    saveState === "saving"
      ? t("workflow.saving")
      : dirty
        ? t("workflow.unsaved")
        : saveState === "saved"
          ? t("workflow.saved")
          : status === "published"
            ? t("workflow.statePublished")
            : t("workflow.stateDraft");

  if (gate || !user) return <div className="w-full min-w-0">{gate}</div>;

  const isSaveMode = status === "published";
  const problems: PublishProblem[] = liveIssues
    .filter((issue) => issue.level === "error")
    .map((issue, index) => ({
      key: `${issue.code}-${issue.stepId ?? index}`,
      label: issueMessage(issue),
      onFix: issue.stepId
        ? () => {
            setSelectedId(issue.stepId!);
            revealComposeField("workflow-steps");
          }
        : issue.code === "noSteps"
          ? () => revealComposeField("workflow-steps")
          : () => revealComposeField("wf-title"),
    }));
  const warnings = liveIssues.filter((issue) => issue.level !== "error");

  function updateMeta(patch: Partial<WorkflowMeta>) {
    setMeta((prev) => ({ ...prev, ...patch }));
    touch();
  }
  const categoryPath = meta.category ? taxonomyPathLabel({ contentType: meta.contentType, category: meta.category, subcategory: meta.subcategory }, language, false) : "";

  // Adımlı düzen (docs/history/505-*): her adımın durumu ve kapalıyken görünen tek satırlık özeti formun o anki değerlerinden.
  const toolLabel = resolveToolRefs(meta.tools)[0]?.label;
  const detailParts = [toolLabel, categoryPath, tagPicker.accepted.length > 0 ? t("cs.tagCount", { count: tagPicker.accepted.length }) : ""].filter(Boolean);
  const titleOk = !liveIssues.some((issue) => issue.code === "titleRequired");
  const stepErrors = liveIssues.filter((issue) => issue.level === "error" && issue.code !== "titleRequired");
  const audienceLabel =
    team && !editId ? t("tf.create.destination") : communityId ? (communityName ?? t("compose.aCommunity")) : visibility === "private" ? t("publish.private") : t("publish.public");
  const audienceIcon = communityId || (team && !editId) ? Users : visibility === "private" ? Lock : Globe;
  const composeSteps: ComposeStepMeta[] = [
    {
      id: "basics",
      title: t("formSection.basics"),
      summary: meta.title.trim() || undefined,
      state: titleOk ? "done" : "missing",
      required: true,
      intro: t("cs.workflow.introBasics"),
    },
    {
      id: "steps",
      title: t("workflow.stepsHeading"),
      summary: steps.length > 0 ? t("workflow.stepCount", { count: steps.length }) : undefined,
      state: stepErrors.length === 0 ? "done" : "missing",
      required: true,
      intro: t("cs.workflow.introSteps"),
    },
    {
      id: "details",
      title: t("compose.sectionDetails"),
      summary: detailParts.length > 0 ? detailParts.join(" · ") : t("cs.detailsSummary"),
      state: detailParts.length > 0 ? "done" : "optional",
      intro: t("cs.workflow.introDetails"),
    },
    {
      id: "publish",
      title: t("publish.whoSees"),
      summary: audienceLabel,
      state: "done",
      intro: t("cs.prompt.introPublish"),
    },
  ];
  const checklist: ComposeChecklistItem[] = [
    { key: "title", label: t("cs.check.titleType"), state: titleOk ? "ok" : "missing" },
    { key: "steps", label: t("cs.workflow.check.steps"), state: steps.length > 0 ? "ok" : "missing" },
    { key: "content", label: t("cs.workflow.check.content"), state: steps.length > 0 && !steps.some(stepIncomplete) ? "ok" : "missing" },
    { key: "description", label: t("cs.workflow.check.description"), state: meta.description.trim() ? "ok" : "todo" },
  ];
  const previewWorkflow: Workflow = {
    id: "preview",
    creator: ownProfile ?? {
      id: "preview",
      username: "sen",
      displayName: t("prompt.previewAuthorName"),
      avatarUrl: null,
      coverUrl: null,
      bio: null,
      website: null,
      followerCount: 0,
      followingCount: 0,
      createdAt: new Date().toISOString(),
    },
    title: meta.title.trim() || t("compose.untitledWorkflow"),
    description: meta.description || t("prompt.noDescriptionAdded"),
    media: meta.media.map((item, index) => ({ id: item.existingId ?? `preview-${index}`, url: item.url, width: item.width, height: item.height, alt: meta.title })),
    coverUrl: meta.media[0]?.url ?? null,
    contentTypes: Array.from(new Set([meta.contentType, ...steps.map((step) => step.content?.contentType).filter((type): type is NonNullable<typeof type> => Boolean(type))])),
    category: meta.category,
    subcategory: meta.subcategory,
    tools: meta.tools,
    status: "published",
    visibility,
    stepCount: steps.length,
    likeCount: 0,
    saveCount: 0,
    commentCount: 0,
    tags: tagPicker.accepted.map((entry) => entry.tag),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  return (
    <ComposeShell
      title={editId ? t("workflow.editTitle") : t("compose.newWorkflow")}
      titleExtra={<KindDraftsButton kind="workflow" compact />}
      status={
        <span aria-live="polite" className={cn("font-medium", dirty ? "text-warning" : saveState === "saved" ? "text-success" : "text-text-muted")}>
          {stateLabel}
        </span>
      }
      onClose={leave.requestClose}
      onPublish={() => panelRef.current?.publish()}
      publishLabel={isSaveMode ? t("common.save") : t("common.share")}
      publishDisabled={saveState === "saving"}
      busy={composeBusy.busy}
      publishDimmed={problems.length > 0}
      onSaveDraft={status === "published" || communityId ? undefined : () => void handleSave("draft")}
      steps={composeSteps}
      problems={problems}
      checklist={checklist}
      audience={{ label: audienceLabel, icon: audienceIcon }}
      phoneActionBar
      preview={{
        leading: [{ key: "flow", label: t("cs.workflow.flowTab"), node: <StepFlowSummary steps={steps} /> }],
        card: <WorkflowCard workflow={previewWorkflow} />,
        detail: (
          <ComposeDetailPreview
            typeLabel={`${t("workflow.singular")} · ${t("workflow.stepCount", { count: steps.length })}`}
            title={meta.title.trim() || t("compose.untitledWorkflow")}
            author={{ name: ownProfile?.displayName ?? t("prompt.previewAuthorName"), avatarUrl: ownProfile?.avatarUrl ?? null }}
            images={meta.media.map((item) => item.url)}
            description={meta.description.trim() || undefined}
            tags={tagPicker.accepted.map((entry) => entry.tag.label)}
            extra={
              steps.length > 0 ? (
                <ol className="space-y-1 rounded-md bg-surface-soft p-3 text-small">
                  {steps.map((step, index) => (
                    <li key={step.id} className="truncate font-semibold text-text">
                      {index + 1}. {step.title.trim() || t("workflow.untitledStep")}
                    </li>
                  ))}
                </ol>
              ) : undefined
            }
          />
        ),
      }}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          panelRef.current?.publish();
        }}
        data-compose-body=""
        className="min-w-0 space-y-3 md:space-y-4"
      >
        {communityId && (
          <ComposeAudienceLine profile={ownProfile} label={communityName ?? t("compose.aCommunity")} onClick={() => revealComposeField("compose-publish")} />
        )}

        <ComposeStep id="basics">
          <WorkflowMetaForm
            meta={meta}
            titleError={issues.some((i) => i.code === "titleRequired") || (attempted && !meta.title.trim())}
            onChange={(patch) => {
              setMeta((prev) => ({ ...prev, ...patch }));
              touch();
            }}
          />
        </ComposeStep>

        <ComposeStep id="steps">
          <div id="workflow-steps" data-workflow-steps="" className="space-y-4">
            {notice && (
              <p className="flex items-start justify-between gap-2 rounded-md bg-primary-soft p-2.5 text-caption text-primary-text">
                {notice}
                <button type="button" onClick={() => setNotice(null)} aria-label={t("common.close")}>
                  <X size={16} />
                </button>
              </p>
            )}
            <StepRail
              steps={steps}
              selectedId={selected?.id ?? null}
              onSelect={setSelectedId}
              onReorder={handleReorder}
              onAdd={() => setAddTarget({ stepId: null, initialMode: "existing" })}
              showProblems={attempted}
            />
            {selected ? (
              <div className="space-y-5 rounded-md card-soft p-4" data-step-editor={selected.id}>
                <div className="flex items-center justify-between gap-3">
                  <h3 className="min-w-0 truncate text-body font-semibold text-text">
                    {selectedIndex + 1} · {selected.title || t("workflow.untitledStep")}
                  </h3>
                  <StepActions
                    index={selectedIndex}
                    count={steps.length}
                    onDuplicate={() => handleDuplicate(selected)}
                    onDelete={() => handleDelete(selected)}
                    onMove={(delta) => handleReorder(selectedIndex, selectedIndex + delta)}
                  />
                </div>
                <GeneralPane step={selected} onChange={(patch) => patchStep(selected.id, patch)} />
                <div className="border-t border-border-soft pt-5">
                  <ContentPane step={selected} onPick={(m) => setAddTarget({ stepId: selected.id, initialMode: m })} />
                </div>
                <div className="border-t border-border-soft pt-5">
                  <IOPane step={selected} steps={steps} index={selectedIndex} onChange={(patch) => patchStep(selected.id, patch)} />
                </div>
              </div>
            ) : (
              <div className="rounded-md border border-dashed border-border-strong bg-surface-soft p-5 text-center">
                <p className="text-small font-medium text-text">{t("workflow.noStepsTitle")}</p>
                <p className="mt-1 text-caption text-text-muted">{t("workflow.noStepsBody")}</p>
                {attempted && <p className="mt-2 text-small font-medium text-danger">{t("workflow.issueNoSteps")}</p>}
              </div>
            )}
          </div>
        </ComposeStep>

        <ComposeStep id="details">
          <FormDisclosure id="tool" label={t("formSection.tool")} value={toolLabel}>
            <ToolPicker value={meta.tools} onChange={(tools) => updateMeta({ tools })} contentType={meta.contentType} category={meta.category} />
            <p className="mt-2 text-caption text-text-muted">{t("workflow.noteToolsMeta")}</p>
          </FormDisclosure>
          <FormDisclosure id="category" label={t("taxonomy.categoryLabel")} value={categoryPath}>
            <TaxonomyPicker
              bare
              value={{ contentType: meta.contentType, category: meta.category, subcategory: meta.subcategory }}
              onChange={(next) => updateMeta({ contentType: next.contentType, category: next.category, subcategory: next.subcategory })}
            />
          </FormDisclosure>
          <FormDisclosure
            id="tags"
            label={t("forms.tags")}
            value={tagPicker.accepted.length > 0 ? t("compose.tagCount", { count: tagPicker.accepted.length }) : undefined}
            hint={tagPicker.suggested.length > 0 ? t("compose.suggestionCount", { count: tagPicker.suggested.length }) : undefined}
          >
            <TagPicker picker={tagPicker} />
          </FormDisclosure>
          <SuggestedTagsRow picker={tagPicker} />
          {/* Ekibe özgü workflow kişisel Space'e eklenemez (sunucu da reddeder), seçenek hiç sunulmaz. */}
          {!team && (
            <WorkflowSpaceField
              choice={spaceChoice.choice}
              onChange={(next) => {
                spaceChoice.update(next);
                touch();
              }}
              spaces={spaceChoice.spaces}
              failed={spaceChoice.failed}
              workflowVisibility={visibility}
              isDraft={status !== "published"}
            />
          )}
        </ComposeStep>

        <ComposeStep id="publish" anchorId="compose-publish">
          <PublishPanel
            ref={panelRef}
            onConfirm={() => void handleSave("published")}
            onSaveDraft={status === "published" ? undefined : () => void handleSave("draft")}
            onBlocked={(problem) => {
              setAttempted(true);
              problem.onFix?.();
            }}
            busy={saveState === "saving"}
            confirmLabel={saveState === "saving" ? t("workflow.saving") : team && !isSaveMode ? t("tf.create.confirm") : isSaveMode ? t("common.save") : t("common.share")}
            hideDestination={Boolean(editId)}
            team={team}
            visibility={visibility}
            onVisibilityChange={(next) => {
              setVisibility(next);
              touch();
            }}
            problems={problems}
            showProblems={attempted}
            preview={
              <PublishPreview
                thumbnail={meta.media[0]?.url ?? null}
                icon={WorkflowIcon}
                typeLabel={t("workflow.singular")}
                title={meta.title.trim() || t("compose.untitledWorkflow")}
                meta={t("workflow.stepCount", { count: steps.length })}
              />
            }
          >
            {saveState === "saved" && status === "draft" && !dirty && <p className="text-small text-success">{t("draft.saved")}</p>}
            {saveError && <p role="alert" className="rounded-md border border-danger/40 bg-danger/5 p-3 text-small text-danger">{saveError}</p>}
            {attempted && warnings.length > 0 && (
              <div role="status" className="rounded-md border border-warning/40 bg-warning/5 p-3">
                <p className="mb-1 flex items-center gap-1.5 text-small font-semibold text-text">
                  <TriangleAlert size={16} className="text-warning" />
                  {t("workflow.issuesHeading")}
                </p>
                <ul className="list-disc space-y-0.5 pl-5 text-caption text-text-secondary">
                  {warnings.map((issue, i) => (
                    <li key={i}>{issueMessage(issue)}</li>
                  ))}
                </ul>
              </div>
            )}
          </PublishPanel>
        </ComposeStep>
      </form>

      {addTarget && <AddContentModal initialMode={addTarget.initialMode} onSelect={handleContent} onClose={() => setAddTarget(null)} />}
      {leave.dialog}
    </ComposeShell>
  );
}
