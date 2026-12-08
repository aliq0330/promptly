"use client";
import { DISCOVER_SECTION_HREF } from "@/lib/list-routes";
import { announcePublished } from "@/lib/publish-celebration";
import { useCommunityContext, useCommunityReturn } from "@/features/communities/community-return";
import { useTeamCreateContext, useTeamReturn } from "@/features/teams/file/team-return";
import { ToolPicker } from "@/features/content/tool-picker";

import { useEffect, useRef, useState } from "react";
import { RequestGlyph } from "@/components/icons/request-glyph";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { RequestCard } from "./request-card";
import { useRealRequests } from "./real-requests-provider";
import { useAuth } from "@/features/auth/auth-provider";
import { useOwnProfile } from "@/features/auth/own-profile-provider";
import { TaxonomyPicker } from "@/features/content/taxonomy-picker";
import { useTagCatalog } from "@/features/tags/use-tag-catalog";
import { useTagPicker } from "@/features/prompts/use-tag-picker";
import { usePrefillTag } from "@/features/challenges/use-prefill-tag";
import { TagPicker } from "@/features/prompts/tag-picker";
import { MultiImagePicker } from "@/features/content/multi-image-picker";
import { multiImageItemFromMedia, toDeferredMediaInputs, type MultiImageItem } from "@/lib/supabase/media-input";
import { requestHref } from "@/lib/utils";
import { useTranslation } from "@/lib/i18n/language-provider";
import { KindDraftsButton } from "@/features/drafts/kind-drafts-button";
import { ComposeShell, PublishPreview, useComposeLeave, useDirty } from "@/features/content/compose";
import { useComposeBusy } from "@/features/content/compose-busy";
import { ComposeAudienceLine, FormDisclosure, FormField, formTextInputClassName, formTextareaClassName } from "@/features/content/compose-form";
import { ComposeDetailPreview, ComposeStep, revealComposeField, type ComposeChecklistItem, type ComposeStepMeta } from "@/features/content/compose-steps";
import { Globe } from "@/components/icons/globe";
import { Lock } from "@/components/icons/lock";
import { Users } from "@/components/icons/users";
import type { TranslationKey } from "@/lib/i18n/translations";
import { ContentTypePicker, SuggestedTagsRow } from "@/features/content/compose-fields";
import { PublishPanel, type PublishPanelHandle, type PublishProblem } from "@/features/content/publish-panel";
import { taxonomyPathLabel } from "@/lib/content-taxonomy";
import { resolveToolRefs } from "@/lib/ai-tool-catalog";
import type { ContentVisibility, PromptContentType, PromptRequest } from "@/types";
import { MentionTextarea } from "@/features/mentions/mention-field";

/** Yön alanının hızlı satırları (docs/history/446-*): dokununca "Stil: " gibi bir satır eklenir. */
const DIRECTION_CHIPS: TranslationKey[] = ["cs.request.chipStyle", "cs.request.chipColor", "cs.request.chipComposition", "cs.request.chipAvoid"];
/** İsteğin referans görseli sınırı (eskiden de 6'ydı: `MultiImagePicker` varsayılanı). */
const REFERENCE_MAX = 6;


const TITLE_MIN = 10;
const TITLE_MAX = 100;
const DESCRIPTION_MIN = 20;
const DESCRIPTION_MAX = 500;

/**
 * Real, working request creation — a genuine row in `public.prompt_requests`,
 * visible to every visitor (CLAUDE.md's mock-data removal: every request is
 * a real Supabase row now, so publishing always requires a signed-in
 * account).
 */
export function CreateRequestForm() {
  const { t, language } = useTranslation();
  const router = useRouter();
  const searchParams = useSearchParams();
  const returnToCommunity = useCommunityReturn();
  const team = useTeamCreateContext();
  const returnToTeam = useTeamReturn(team);
  const { communityId: communityIdFromUrl, name: communityName } = useCommunityContext();
  // Ekip dosyasından oluşturuluyorsa içerik ekibe özgüdür (topluluk bağlamı yok sayılır, docs/history/376-*).
  const communityId = team ? null : communityIdFromUrl;
  const { addRequest, updateRequest, getCached, fetchById } = useRealRequests();
  const [draftNotice, setDraftNotice] = useState(false);
  const { user } = useAuth();
  const { profile: ownProfile } = useOwnProfile();

  const editId = searchParams.get("edit");
  const isEditMode = Boolean(editId);

  const { catalog: tagCatalog } = useTagCatalog();

  const [contentType, setContentType] = useState<PromptContentType>("image");
  const [category, setCategory] = useState<string | null>(null);
  const [subcategory, setSubcategory] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [creativeDirection, setCreativeDirection] = useState("");
  // Legacy free-text tool: no longer editable, only carried through unchanged so old requests keep it.
  const [preferredTool, setPreferredTool] = useState("");
  const [tools, setTools] = useState<string[]>([]);
  // İstek başlığı+açıklaması birlikte analiz ediliyor (CLAUDE.md §12) —
  // isteğin kendi etiketleri, bir yanıtın etiketleriyle asla karıştırılmıyor
  // (bkz. create-prompt-form.tsx'in answerRequest modu).
  const tagPicker = useTagPicker({ title, content: description, catalog: tagCatalog });
  usePrefillTag(tagPicker.addManual, !isEditMode);
  const [images, setImages] = useState<MultiImageItem[]>([]);
  const [visibility, setVisibility] = useState<ContentVisibility>("public");
  const [titleTouched, setTitleTouched] = useState(false);
  const [descriptionTouched, setDescriptionTouched] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const composeBusy = useComposeBusy();
  const [publishError, setPublishError] = useState<string | null>(null);

  const [editingRequest, setEditingRequest] = useState<PromptRequest | null>(null);
  const isEditingDraft = isEditMode && Boolean(editingRequest?.isDraft);
  const [editForbidden, setEditForbidden] = useState(false);
  const [editChecked, setEditChecked] = useState(!isEditMode);
  const [fieldsSeeded, setFieldsSeeded] = useState(!isEditMode);

  // Fetch the real request being edited (cache-first, then a live fetch) —
  // same pattern as create-prompt-form.tsx's `?edit=` mode.
  useEffect(() => {
    if (!isEditMode || !editId) return;
    let cancelled = false;
    async function load() {
      const cached = getCached(editId!);
      const found = cached ?? (await fetchById(editId!));
      if (cancelled) return;
      // No shared/collaborative editing exists in this app — only the
      // real owner's own edit can ever succeed (RLS), so this is checked
      // up front for an honest message instead of a late RLS rejection.
      if (found && user && found.author.id === user.id) {
        setEditingRequest(found);
      } else if (found) {
        setEditForbidden(true);
      }
      setEditChecked(true);
    }
    load();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isEditMode, editId, user]);

  // Backfill the form once the real request loads (one-time seed, same
  // async-source pattern as create-prompt-form.tsx). content_type/status/
  // selection are deliberately never touched by editing (see
  // updateRealRequest's own doc comment) — reference images ARE editable.
  useEffect(() => {
    if (fieldsSeeded || !editingRequest) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time seed once the async source loads
    setContentType(editingRequest.contentType ?? "image");
    setCategory(editingRequest.category);
    setSubcategory(editingRequest.subcategory);
    setTitle(editingRequest.title);
    setDescription(editingRequest.description);
    setCreativeDirection(editingRequest.creativeDirection);
    setPreferredTool(editingRequest.preferredTool ?? "");
    setTools(editingRequest.tools ?? []);
    setImages(multiImageItemFromMedia(editingRequest.media));
    setVisibility(editingRequest.visibility ?? "public");
    editingRequest.tags.forEach((tag) => tagPicker.addManual(tag));
    setFieldsSeeded(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- tagPicker.addManual is stable (useCallback)
  }, [editingRequest, fieldsSeeded]);

  const titleError =
    title.trim().length === 0
      ? t("request.titleEmptyError")
      : title.trim().length < TITLE_MIN
        ? t("request.titleTooShortError", { min: TITLE_MIN })
        : null;
  const descriptionError =
    description.trim().length === 0
      ? t("request.descriptionEmptyError")
      : description.trim().length < DESCRIPTION_MIN
        ? t("request.descriptionTooShortError", { min: DESCRIPTION_MIN })
        : null;
  const isValid = !titleError && !descriptionError;

  // Tek sayfa form (docs/history/244-*): yayın bölümü (`PublishPanel`) ve ✕'teki "kaydedilsin mi?".
  const panelRef = useRef<PublishPanelHandle>(null);
  const canSaveDraft = !isEditMode || isEditingDraft;
  const dirty = useDirty(
    JSON.stringify([contentType, category, subcategory, title, description, creativeDirection, tools, images.map((item) => item.key), tagPicker.accepted.map((entry) => entry.tag.slug), visibility]),
    editChecked && fieldsSeeded,
  );
  const leave = useComposeLeave({ dirty, saveDraft: canSaveDraft ? () => handleSaveDraft(true) : undefined });

  /** `leaving`: ✕ → "Taslağa kaydet" — kaydedip çıkılır (yeni taslak düzenleme adresine gitmez). */
  async function handleSaveDraft(leaving = false): Promise<boolean> {
    if (isSubmitting || !user || !ownProfile) return false;
    if (!title.trim()) {
      setTitleTouched(true);
      setPublishError(t("draft.titleRequired"));
      if (leaving) document.getElementById("request-title")?.focus();
      return false;
    }
    setPublishError(null);
    setDraftNotice(false);
    setIsSubmitting(true);
    const tagsInput = {
      tags: tagPicker.accepted.map((entry) => entry.tag),
      tagSources: Object.fromEntries(tagPicker.accepted.map((entry) => [entry.tag.slug, entry.source])),
    };
    try {
      if (isEditMode && editingRequest) {
        await updateRequest(editingRequest.id, {
          title,
          description,
          creativeDirection,
          category,
          subcategory,
          preferredTool: preferredTool || null,
          tools,
          ...tagsInput,
          images: toDeferredMediaInputs(images),
          visibility,
        });
        setDraftNotice(true);
        setIsSubmitting(false);
        return true;
      }
      const draft = await addRequest(
        {
          title,
          description,
          creativeDirection,
          contentType,
          category,
          subcategory,
          preferredTool: preferredTool || null,
          tools,
          ...tagsInput,
          images: toDeferredMediaInputs(images),
          visibility,
          teamFileId: team?.fileId,
          isDraft: true,
        },
        ownProfile,
      );
      // Adres `?edit=` ile değişse de aynı form örneği yaşar: kilit açılmazsa sonraki "Paylaş" sessizce hiçbir şey yapmaz.
      setIsSubmitting(false);
      // `replace`: yazma ekranının içinde adres değişimi geçmişe kayıt eklemez, yoksa her taslak ✕'i bir adım daha geriye sarar.
      if (!leaving) router.replace(`/requests/new?edit=${draft.id}`);
      return true;
    } catch (err) {
      setPublishError(err instanceof Error ? err.message : t("draft.saveFailed"));
      setIsSubmitting(false);
      return false;
    }
  }

  /** Son kontrol penceresinin "Paylaş"ı (yazma ekranının "Paylaş"ı yalnız pencereyi açar). */
  async function publish() {
    setTitleTouched(true);
    setDescriptionTouched(true);
    if (!isValid || isSubmitting || !user || !ownProfile) return;

    setPublishError(null);
    setIsSubmitting(true);
    composeBusy.begin(isEditMode ? "save" : "share", [
      {
        key: "save",
        label: t(isEditMode ? "compose.busy.step.saveEdit" : "compose.busy.step.saveRequest"),
        detail: images.length > 0 ? t("compose.busy.step.imageCount", { count: images.length }) : undefined,
      },
      { key: "open", label: t("compose.busy.step.open") },
    ]);
    try {
      if (isEditMode && editingRequest) {
        const updated = await updateRequest(editingRequest.id, {
          title,
          description,
          creativeDirection,
          category,
          subcategory,
          preferredTool: preferredTool || null,
          tools,
          tags: tagPicker.accepted.map((entry) => entry.tag),
          tagSources: Object.fromEntries(tagPicker.accepted.map((entry) => [entry.tag.slug, entry.source])),
          images: toDeferredMediaInputs(images),
          visibility,
          publish: isEditingDraft,
        });
        composeBusy.advance("open");
        router.push(requestHref(updated));
        return;
      }

      const request = await addRequest(
        {
          title,
          description,
          creativeDirection,
          contentType,
          category,
          subcategory,
          preferredTool: preferredTool || null,
          tools,
          tags: tagPicker.accepted.map((entry) => entry.tag),
          tagSources: Object.fromEntries(tagPicker.accepted.map((entry) => [entry.tag.slug, entry.source])),
          images: toDeferredMediaInputs(images),
          visibility,
          communityId,
          teamFileId: team?.fileId,
        },
        ownProfile,
      );
      composeBusy.advance("open");
      announcePublished();
      router.push((await returnToTeam("request", request.id)) ?? (await returnToCommunity("request", request.id)) ?? requestHref(request));
    } catch (err) {
      setPublishError(err instanceof Error ? err.message : t("request.publishFailed"));
      composeBusy.end();
      setIsSubmitting(false);
    }
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <h1 className="mb-2 text-h2 font-bold text-text">{t("auth.loginRequiredTitle")}</h1>
        <p className="mb-4 text-small text-text-muted">{t("request.loginToCreateMessage")}</p>
        <div className="flex justify-center gap-2">
          <Link
            href="/login"
            className="inline-flex h-9 items-center rounded-sm bg-primary px-4 text-small font-medium text-primary-foreground hover:bg-primary-dark"
          >
            {t("header.login")}
          </Link>
          <Link
            href="/signup"
            className="inline-flex h-9 items-center rounded-sm border border-border px-4 text-small font-medium text-text hover:bg-accent-surface"
          >
            {t("auth.createAccount")}
          </Link>
        </div>
      </div>
    );
  }

  if (!editChecked) {
    return <div className="mx-auto max-w-lg px-4 py-16 text-center text-small text-text-muted">{t("common.loading")}</div>;
  }

  if (editForbidden) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center">
        <h1 className="mb-2 text-h2 font-bold text-text">{t("request.noEditPermissionTitle")}</h1>
        <p className="mb-4 text-small text-text-muted">{t("request.noEditPermissionBody")}</p>
        <Link
          href={DISCOVER_SECTION_HREF.requests}
          className="inline-flex h-9 items-center rounded-sm border border-border px-4 text-small font-medium text-text hover:bg-accent-surface"
        >
          {t("request.backToRequests")}
        </Link>
      </div>
    );
  }

  if (isEditMode && !editingRequest) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center">
        <h1 className="mb-2 text-h2 font-bold text-text">{t("request.requestNotFound")}</h1>
        <p className="mb-4 text-small text-text-muted">{t("request.editSourceGoneBody")}</p>
        <Link
          href={DISCOVER_SECTION_HREF.requests}
          className="inline-flex h-9 items-center rounded-sm border border-border px-4 text-small font-medium text-text hover:bg-accent-surface"
        >
          {t("request.backToRequests")}
        </Link>
      </div>
    );
  }

  const previewRequest: PromptRequest = {
    id: "preview",
    author: ownProfile ?? {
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
    title: title || t("request.untitledRequest"),
    description: description || t("prompt.noDescriptionAdded"),
    creativeDirection,
    contentType,
    category,
    subcategory,
    preferredTool: preferredTool || null,
    tools,
    media: images.map((item, index) => ({ id: item.existingId ?? `preview-${index}`, url: item.url, width: item.width, height: item.height, alt: title })),
    referenceImage: images[0]
      ? { id: images[0].existingId ?? "preview-0", url: images[0].url, width: images[0].width, height: images[0].height, alt: title }
      : undefined,
    tags: tagPicker.accepted.map((entry) => entry.tag),
    status: "open",
    responseCount: 0,
    likeCount: 0,
    commentCount: 0,
    createdAt: new Date().toISOString(),
    deletedAt: null,
  };

  const isSaveMode = isEditMode && !isEditingDraft;
  const focusField = (id: string) => () => revealComposeField(id);
  const problems: PublishProblem[] = [
    ...(titleError ? [{ key: "title", label: titleError, onFix: focusField("request-title") }] : []),
    ...(descriptionError ? [{ key: "description", label: descriptionError, onFix: focusField("request-description") }] : []),
  ];
  const categoryPath = category ? taxonomyPathLabel({ contentType, category, subcategory }, language, false) : "";
  const showTitleError = titleTouched && Boolean(titleError);
  const showDescriptionError = descriptionTouched && Boolean(descriptionError);
  const publishLabel = isSubmitting ? (isSaveMode ? t("common.saving") : t("prompt.publishing")) : isSaveMode ? t("common.save") : t("common.share");

  // Adımlı düzen (docs/history/505-*): her adımın durumu ve kapalıyken görünen tek satırlık özeti formun o anki değerlerinden.
  const toolLabel = resolveToolRefs(tools)[0]?.label;
  const detailParts = [toolLabel, categoryPath, tagPicker.accepted.length > 0 ? t("cs.tagCount", { count: tagPicker.accepted.length }) : ""].filter(Boolean);
  const audienceLabel =
    team && !isEditMode
      ? t("tf.create.destination")
      : communityId
        ? (communityName ?? t("compose.aCommunity"))
        : visibility === "private"
          ? t("publish.private")
          : t("publish.public");
  const audienceIcon = communityId || (team && !isEditMode) ? Users : visibility === "private" ? Lock : Globe;
  const firstDirectionLine = creativeDirection.trim().split("\n")[0] ?? "";
  const steps: ComposeStepMeta[] = [
    {
      id: "ask",
      title: t("cs.request.whatLooking"),
      summary: title.trim() || undefined,
      state: !titleError && !descriptionError ? "done" : "missing",
      required: true,
      intro: t("cs.request.introAsk"),
    },
    {
      id: "direction",
      title: t("cs.request.stepDirection"),
      summary: firstDirectionLine || t("cs.none"),
      state: creativeDirection.trim() ? "done" : "optional",
      intro: t("cs.request.introDirection"),
    },
    {
      id: "references",
      title: t("cs.request.references"),
      summary: images.length > 0 ? t("cs.request.refCount", { count: images.length, max: REFERENCE_MAX }) : t("cs.none"),
      state: images.length > 0 ? "done" : "optional",
      intro: t("cs.request.introRefs", { count: REFERENCE_MAX }),
    },
    {
      id: "preferences",
      title: t("cs.request.preferences"),
      summary: detailParts.length > 0 ? detailParts.join(" · ") : t("cs.detailsSummary"),
      state: detailParts.length > 0 ? "done" : "optional",
      intro: t("cs.request.introPrefs"),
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
    { key: "title", label: t("cs.check.titleType"), state: titleError ? "missing" : "ok" },
    { key: "description", label: t("cs.check.description"), state: descriptionError ? "missing" : "ok" },
    { key: "direction", label: t("cs.request.check.direction"), state: creativeDirection.trim() ? "ok" : "todo" },
    { key: "references", label: t("cs.request.check.references"), state: images.length > 0 ? "ok" : "todo" },
  ];

  /** "+ Stil" gibi çipler yöne yeni bir başlıklı satır ekler ve imleci satırın sonuna koyar (metin kullanıcınındır, üzerine yazılmaz). */
  function addDirectionLine(label: string) {
    const line = `${label}: `;
    const next = creativeDirection.trim() ? `${creativeDirection.replace(/\s+$/, "")}\n${line}` : line;
    setCreativeDirection(next);
    requestAnimationFrame(() => {
      const field = document.getElementById("request-direction") as HTMLTextAreaElement | null;
      if (!field) return;
      field.focus();
      field.setSelectionRange(next.length, next.length);
    });
  }

  return (
    <ComposeShell
      title={isEditMode ? t("request.editRequestTitle") : t("compose.newRequest")}
      titleExtra={<KindDraftsButton kind="request" compact />}
      onClose={leave.requestClose}
      onPublish={() => panelRef.current?.publish()}
      publishLabel={isSaveMode ? t("common.save") : t("cs.request.share")}
      publishDisabled={isSubmitting}
      busy={composeBusy.busy}
      publishDimmed={problems.length > 0}
      onSaveDraft={canSaveDraft && !communityId ? () => void handleSaveDraft() : undefined}
      steps={steps}
      problems={problems}
      checklist={checklist}
      audience={{ label: audienceLabel, icon: audienceIcon }}
      phoneActionBar
      preview={{
        card: <RequestCard request={previewRequest} />,
        detail: (
          <ComposeDetailPreview
            typeLabel={[t("request.title"), toolLabel].filter(Boolean).join(" · ")}
            title={title.trim() || t("request.untitledRequest")}
            author={{ name: ownProfile?.displayName ?? t("prompt.previewAuthorName"), avatarUrl: ownProfile?.avatarUrl ?? null }}
            images={images.map((item) => item.url)}
            description={description.trim() || undefined}
            tags={tagPicker.accepted.map((entry) => entry.tag.label)}
            extra={
              <>
                {creativeDirection.trim() && (
                  <div className="rounded-md bg-surface-soft p-3">
                    <p className="mb-1 text-caption font-semibold text-text-muted">{t("cs.request.stepDirection")}</p>
                    <p className="whitespace-pre-wrap break-words text-small text-text">{creativeDirection}</p>
                  </div>
                )}
                <span className="inline-flex h-9 items-center rounded-sm bg-primary px-4 text-small font-semibold text-primary-foreground">{t("request.reply")}</span>
              </>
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
        className="space-y-6"
      >
        {communityId && (
          <ComposeAudienceLine profile={ownProfile} label={communityName ?? t("compose.aCommunity")} onClick={() => revealComposeField("compose-publish")} />
        )}

        <ComposeStep id="ask">
          <FormField
            label={t("cs.request.whatLooking")}
            labelClassName="font-display text-h2 font-bold text-text"
            htmlFor="request-title"
            required
            error={showTitleError ? titleError : null}
          >
            <input
              id="request-title"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              onBlur={() => setTitleTouched(true)}
              maxLength={TITLE_MAX}
              placeholder={t("request.titlePlaceholder")}
              aria-invalid={showTitleError}
              className={formTextInputClassName}
            />
          </FormField>
          <FormField label={t("compose.whatMaking")} required>
            <ContentTypePicker
              value={contentType}
              onChange={(type) => {
                setContentType(type);
                setCategory(null);
                setSubcategory(null);
              }}
              locked={isEditMode}
            />
          </FormField>
          <FormField label={t("cs.request.tellMore")} htmlFor="request-description" required error={showDescriptionError ? descriptionError : null}>
            <textarea
              id="request-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              onBlur={() => setDescriptionTouched(true)}
              maxLength={DESCRIPTION_MAX}
              rows={3}
              placeholder={t("request.descriptionPlaceholder")}
              aria-invalid={showDescriptionError}
              className={formTextareaClassName}
            />
            <p className="text-right text-caption text-text-muted">{`${description.length}/${DESCRIPTION_MAX}`}</p>
          </FormField>
        </ComposeStep>

        <ComposeStep id="direction">
          <div className="space-y-3 rounded-md border border-primary bg-primary-soft p-4" data-request-direction="">
          <div className="space-y-0.5">
            <label htmlFor="request-direction" className="block text-h3 font-bold text-text">
              {t("cs.request.directionTitle")}
            </label>
            <p className="text-small text-text-muted">{t("cs.request.directionHint")}</p>
          </div>
          <MentionTextarea
            id="request-direction"
            rows={7}
            value={creativeDirection}
            onChange={setCreativeDirection}
            placeholder={t("request.creativeDirectionPlaceholder")}
            className={formTextareaClassName}
          />
          <div className="flex flex-wrap gap-2">
            {DIRECTION_CHIPS.map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => addDirectionLine(t(key))}
                aria-label={t("cs.request.addChipAria", { label: t(key) })}
                data-direction-chip={key}
                className="inline-flex h-9 items-center gap-1 rounded-sm border border-border bg-surface px-4 text-small font-medium text-text-secondary transition-colors hover:border-border-strong hover:text-text"
              >
                + {t(key)}
              </button>
            ))}
          </div>
          </div>
        </ComposeStep>

        <ComposeStep id="references">
          <FormField label={t("cs.request.references")} optional hint={t("cs.request.referencesMax", { count: REFERENCE_MAX })}>
            <MultiImagePicker items={images} onChange={setImages} max={REFERENCE_MAX} />
          </FormField>
        </ComposeStep>

        <ComposeStep id="preferences">
          <FormDisclosure id="tool" label={t("formSection.tool")} value={resolveToolRefs(tools)[0]?.label}>
            <ToolPicker value={tools} onChange={setTools} contentType={contentType} category={category} />
          </FormDisclosure>
          <FormDisclosure id="category" label={t("taxonomy.categoryLabel")} value={categoryPath}>
            <TaxonomyPicker
              bare
              value={{ contentType, category, subcategory }}
              onChange={(next) => {
                setContentType(next.contentType);
                setCategory(next.category);
                setSubcategory(next.subcategory);
              }}
              lockContentType={isEditMode}
              lockedHint={t("prompt.notEditableWhileEditing")}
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
        </ComposeStep>

        <ComposeStep id="publish" anchorId="compose-publish">
          <PublishPanel
            ref={panelRef}
            onConfirm={() => void publish()}
            onSaveDraft={canSaveDraft ? () => void handleSaveDraft() : undefined}
            onBlocked={(problem) => {
              setTitleTouched(true);
              setDescriptionTouched(true);
              problem.onFix?.();
            }}
            busy={isSubmitting}
            confirmLabel={team && !isEditMode ? t("tf.create.confirm") : publishLabel}
            hideDestination={isEditMode}
            team={team}
            visibility={visibility}
            onVisibilityChange={setVisibility}
            problems={problems}
            showProblems={titleTouched || descriptionTouched}
            preview={
              <PublishPreview
                thumbnail={images[0]?.url ?? null}
                icon={RequestGlyph}
                typeLabel={[t("request.title"), resolveToolRefs(tools)[0]?.label].filter(Boolean).join(" · ")}
                title={title.trim() || t("request.untitledRequest")}
                meta={[ownProfile ? `@${ownProfile.username}` : "", ...tagPicker.accepted.slice(0, 3).map((entry) => `#${entry.tag.label}`)].filter(Boolean).join(" · ")}
              />
            }
          >
            {draftNotice && <p className="text-small text-success">{t("draft.saved")}</p>}
            {publishError && (
              <p role="alert" className="animate-pop-in text-small text-danger">
                {publishError}
              </p>
            )}
          </PublishPanel>
        </ComposeStep>
      </form>
      {leave.dialog}
    </ComposeShell>
  );
}
