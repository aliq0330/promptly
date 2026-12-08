"use client";

import { DISCOVER_SECTION_HREF } from "@/lib/list-routes";
import { announcePublished } from "@/lib/publish-celebration";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCommunityContext, useCommunityReturn } from "@/features/communities/community-return";
import { useTeamCreateContext, useTeamReturn, useTeamLeaveHref } from "@/features/teams/file/team-return";
import { useAuth } from "@/features/auth/auth-provider";
import { useOwnProfile } from "@/features/auth/own-profile-provider";
import { PresetGlyph } from "@/components/icons/preset-glyph";
import { KindDraftsButton } from "@/features/drafts/kind-drafts-button";
import { ComposeShell, PublishPreview, useComposeLeave, useDirty } from "@/features/content/compose";
import { useComposeBusy } from "@/features/content/compose-busy";
import { ComposeAudienceLine, FormDisclosure, FormField, formTextInputClassName, formTextareaClassName } from "@/features/content/compose-form";
import { ComposeDetailPreview, ComposeStep, revealComposeField, type ComposeChecklistItem, type ComposeStepMeta } from "@/features/content/compose-steps";
import { PresetTryPanel } from "./preset-try-panel";
import { Globe } from "@/components/icons/globe";
import { Lock } from "@/components/icons/lock";
import { Users } from "@/components/icons/users";
import { cn } from "@/lib/utils";
import { ContentTypePicker, SuggestedTagsRow } from "@/features/content/compose-fields";
import { PublishPanel, type PublishPanelHandle, type PublishProblem } from "@/features/content/publish-panel";
import { MultiImagePicker, type MultiImageItem } from "@/features/content/multi-image-picker";
import { TaxonomyPicker } from "@/features/content/taxonomy-picker";
import { ToolPicker } from "@/features/content/tool-picker";
import { TagPicker } from "@/features/prompts/tag-picker";
import { useTagPicker } from "@/features/prompts/use-tag-picker";
import { usePrefillTag } from "@/features/challenges/use-prefill-tag";
import { useTagCatalog } from "@/features/tags/use-tag-catalog";
import { fetchPresetById, savePreset } from "@/lib/supabase/presets";
import { sanitizeSelection, type PresetField, type PresetSelection } from "@/lib/preset-fields";
import { normalizePresetForEditing, presetParameterEntries, resolvePresetFields } from "@/lib/preset-utils";
import { useTranslation } from "@/lib/i18n/language-provider";
import { presetHref } from "@/lib/utils";
import { resolveToolRefs } from "@/lib/ai-tool-catalog";
import { taxonomyPathLabel } from "@/lib/content-taxonomy";
import { PresetCard } from "./preset-card";
import { PresetParametersBuilder } from "./preset-parameters-builder";
import type { ContentVisibility, Preset, PromptContentType } from "@/types";


/**
 * Hazır Ayar create/edit form (`/presets/create`, `?edit=<id>`): name,
 * description, content type → category → subcategory (the shared taxonomy),
 * recommended tool/model, parameters (the SAME catalog the Prompt form's "Ek
 * Ayar Önerileri" uses, shown for the chosen type/category), tags, cover and
 * and the shared footer (Görünürlük switch, Taslağa kaydet / Paylaş) with a
 * live `PresetCard` preview. Yazma ekranında yalnız başlık, açıklama, kapak ve parametreler durur; Kategori / Araç / Etiketler
 * "Paylaşmadan önce" penceresindedir (docs/history/216-*, Prompt ve İstek'le aynı düzen).
 */
export function PresetEditor({ editId }: { editId: string | null }) {
  const { t, language } = useTranslation();
  const router = useRouter();
  const returnToCommunity = useCommunityReturn();
  const team = useTeamCreateContext();
  const returnToTeam = useTeamReturn(team);
  const teamLeaveHref = useTeamLeaveHref(team);
  const { communityId: communityIdFromUrl, name: communityName } = useCommunityContext();
  // Ekip dosyasından oluşturuluyorsa içerik ekibe özgüdür (topluluk bağlamı yok sayılır, docs/history/376-*).
  const communityId = team ? null : communityIdFromUrl;
  const { user, loading: authLoading } = useAuth();
  const { profile: ownProfile } = useOwnProfile();
  const { catalog } = useTagCatalog();

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [contentType, setContentType] = useState<PromptContentType>("image");
  const [category, setCategory] = useState<string | null>(null);
  const [subcategory, setSubcategory] = useState<string | null>(null);
  const [tools, setTools] = useState<string[]>([]);
  const [fields, setFields] = useState<PresetField[]>([]);
  const [selection, setSelection] = useState<PresetSelection>({});
  const [cover, setCover] = useState<MultiImageItem[]>([]);
  const [visibility, setVisibility] = useState<ContentVisibility>("public");
  const tagPicker = useTagPicker({ title, content: description, catalog });
  usePrefillTag(tagPicker.addManual, !editId);
  const tagsSeededRef = useRef(false);

  const [loadState, setLoadState] = useState<"loading" | "ready" | "notfound" | "forbidden">(editId ? "loading" : "ready");
  const [titleTouched, setTitleTouched] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const composeBusy = useComposeBusy();
  const [error, setError] = useState<string | null>(null);

  const effectiveSelection = useMemo(() => sanitizeSelection(selection, resolvePresetFields({ fields, selection })), [selection, fields]);

  useEffect(() => {
    if (!editId || authLoading || !user) return;
    let cancelled = false;
    fetchPresetById(editId).then((preset) => {
      if (cancelled) return;
      if (!preset) return setLoadState("notfound");
      if (preset.creator.id !== user.id) return setLoadState("forbidden");
      setTitle(preset.title);
      setDescription(preset.description);
      setContentType(preset.contentType);
      setCategory(preset.category);
      setSubcategory(preset.subcategory);
      setTools(preset.tools);
      // One value per field: a preset saved before that rule keeps only the chosen option of each of its own fields.
      const adopted = normalizePresetForEditing(preset.fields, preset.selection, language);
      setFields(adopted.fields);
      setSelection(adopted.selection);
      setCover(preset.coverUrl ? [{ key: "existing-cover", url: preset.coverUrl, width: 0, height: 0 }] : []);
      setVisibility(preset.visibility);
      if (!tagsSeededRef.current) {
        tagsSeededRef.current = true;
        preset.tags.forEach((tag) => tagPicker.addManual(tag));
      }
      setLoadState("ready");
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- addManual is stable; seeded once per load
  }, [editId, user, authLoading]);

  const titleError = titleTouched && title.trim().length < 3;

  // Tek sayfa form (docs/history/244-*): yayın bölümü + ✕'teki "kaydedilsin mi?".
  const panelRef = useRef<PublishPanelHandle>(null);
  const dirty = useDirty(
    JSON.stringify([title, description, contentType, category, subcategory, tools, fields, selection, cover.map((item) => item.key), tagPicker.accepted.map((entry) => entry.tag.slug), visibility]),
    loadState === "ready",
  );
  const leave = useComposeLeave({ dirty, saveDraft: () => save(true, true) });

  /** `leaving`: ✕ → "Taslağa kaydet" — kaydedip çıkılır (taslak listesine gitmez). */
  async function save(asDraft: boolean, leaving = false): Promise<boolean> {
    if (!user || isSaving) return false;
    setTitleTouched(true);
    setError(null);
    if (title.trim().length < 3) {
      if (leaving) document.getElementById("preset-title")?.focus();
      return false;
    }
    if (!asDraft && Object.keys(effectiveSelection).length === 0) {
      setError(t("presetBuilder.errorNoFields"));
      return false;
    }
    // Own fields need a name and a value; anything half-typed is left out of the saved preset.
    const savedFields = fields.filter((f) => f.name.trim() && effectiveSelection[f.id] !== undefined);
    const savedSelection = sanitizeSelection(effectiveSelection, resolvePresetFields({ fields: savedFields, selection: effectiveSelection }));
    setIsSaving(true);
    if (!asDraft) {
      composeBusy.begin(editId ? "save" : "share", [
        { key: "save", label: t(editId ? "compose.busy.step.saveEdit" : "compose.busy.step.savePreset") },
        { key: "open", label: t("compose.busy.step.open") },
      ]);
    }
    try {
      const id = await savePreset(
        {
          id: editId,
          title,
          description,
          coverUrl: cover[0]?.url ?? null,
          contentType,
          category,
          subcategory,
          tools,
          fields: savedFields,
          selection: savedSelection,
          tags: tagPicker.accepted.map((entry) => entry.tag),
          status: asDraft ? "draft" : "published",
          visibility,
          communityId,
          teamFileId: team?.fileId,
        },
        user.id,
      );
      if (asDraft && leaving) return true;
      composeBusy.advance("open");
      if (!asDraft && !editId) announcePublished();
      router.push(asDraft ? (teamLeaveHref ?? DISCOVER_SECTION_HREF.presets) : ((await returnToTeam("preset", id)) ?? (await returnToCommunity("preset", id)) ?? presetHref({ id })));
      return true;
    } catch (err) {
      console.error("savePreset", err);
      setError(err instanceof Error && err.message ? err.message : t("preset.errorSave"));
      composeBusy.end();
      setIsSaving(false);
      return false;
    }
  }

  if (authLoading || loadState === "loading") {
    return <div className="mx-auto max-w-lg px-4 py-16 text-center text-small text-text-muted">{t("common.loading")}</div>;
  }
  if (!user) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center">
        <h1 className="mb-2 text-h2 font-bold text-text">{t("auth.loginRequiredTitle")}</h1>
        <p className="mb-4 text-small text-text-muted">{t("preset.loginRequiredBody")}</p>
        <div className="flex justify-center gap-2">
          <Link href="/login" className="inline-flex h-9 items-center rounded-sm bg-primary px-4 text-small font-medium text-primary-foreground hover:bg-primary-hover">
            {t("header.login")}
          </Link>
          <Link href="/signup" className="inline-flex h-9 items-center rounded-sm border border-border px-4 text-small font-medium text-text hover:bg-accent-surface">
            {t("auth.createAccount")}
          </Link>
        </div>
      </div>
    );
  }
  if (loadState === "notfound" || loadState === "forbidden") {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center">
        <h1 className="mb-2 text-h2 font-bold text-text">{loadState === "forbidden" ? t("preset.noEditPermissionTitle") : t("preset.notFoundTitle")}</h1>
        <p className="mb-4 text-small text-text-muted">{loadState === "forbidden" ? t("preset.noEditPermissionBody") : t("preset.notFoundBody")}</p>
        <Link href={DISCOVER_SECTION_HREF.presets} className="inline-flex h-9 items-center rounded-sm border border-border px-4 text-small font-medium text-text hover:bg-accent-surface">
          {t("preset.backToPresets")}
        </Link>
      </div>
    );
  }

  const previewPreset: Preset = {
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
    title: title || t("preset.untitled"),
    description: description || t("prompt.noDescriptionAdded"),
    coverUrl: cover[0]?.url ?? null,
    contentType,
    category,
    subcategory,
    tools,
    fields,
    selection: effectiveSelection,
    status: "published",
    visibility,
    likeCount: 0,
    commentCount: 0,
    saveCount: 0,
    tags: tagPicker.accepted.map((entry) => entry.tag),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const problems: PublishProblem[] = [
    ...(title.trim().length < 3 ? [{ key: "title", label: t("preset.errorTitle"), onFix: () => revealComposeField("preset-title") }] : []),
    ...(Object.keys(effectiveSelection).length === 0 ? [{ key: "fields", label: t("presetBuilder.errorNoFields"), onFix: () => revealComposeField("preset-parameters") }] : []),
  ];

  /** Tür değişince parametre katalogu da değişir: alanlar ve seçim sıfırlanır (eski davranış). */
  function changeTaxonomy(next: { contentType: PromptContentType; category: string | null; subcategory: string | null }) {
    if (next.contentType !== contentType) {
      setFields([]);
      setSelection({});
    }
    setContentType(next.contentType);
    setCategory(next.category);
    setSubcategory(next.subcategory);
  }

  const categoryPath = category ? taxonomyPathLabel({ contentType, category, subcategory }, language, false) : "";
  const resolvedFields = resolvePresetFields({ fields, selection: effectiveSelection });
  const audienceLabel = team && !editId ? t("tf.create.destination") : communityId ? (communityName ?? t("compose.aCommunity")) : visibility === "private" ? t("publish.private") : t("publish.public");
  const audienceIcon = communityId || (team && !editId) ? Users : visibility === "private" ? Lock : Globe;

  // Adımlı düzen (docs/history/505-*): her adımın durumu ve kapalıyken görünen tek satırlık özeti formun o anki değerlerinden.
  const paramCount = Object.keys(effectiveSelection).length;
  const toolLabel = resolveToolRefs(tools)[0]?.label;
  const detailParts = [toolLabel, categoryPath, tagPicker.accepted.length > 0 ? t("cs.tagCount", { count: tagPicker.accepted.length }) : ""].filter(Boolean);
  const titleOk = title.trim().length >= 3;
  const steps: ComposeStepMeta[] = [
    {
      id: "basics",
      title: t("formSection.basics"),
      summary: title.trim() || undefined,
      state: titleOk ? "done" : "missing",
      required: true,
      intro: t("cs.preset.introBasics"),
    },
    {
      id: "parameters",
      title: t("compose.sectionParameters"),
      summary: paramCount > 0 ? t("cs.preset.paramCount", { count: paramCount }) : undefined,
      state: paramCount > 0 ? "done" : "missing",
      required: true,
      intro: t("cs.preset.introParams"),
    },
    {
      id: "details",
      title: t("cs.preset.details"),
      summary: detailParts.length > 0 ? detailParts.join(" · ") : t("cs.detailsSummary"),
      state: detailParts.length > 0 || description.trim() ? "done" : "optional",
      intro: t("cs.preset.introDetails"),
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
    { key: "params", label: t("cs.check.params"), state: paramCount > 0 ? "ok" : "missing" },
    { key: "description", label: t("cs.preset.check.description"), state: description.trim() ? "ok" : "todo" },
  ];
  const parameterRows = presetParameterEntries({ fields, selection: effectiveSelection }, language);

  return (
    <ComposeShell
      title={editId ? t("preset.editTitle") : t("compose.newPreset")}
      titleExtra={<KindDraftsButton kind="preset" compact />}
      onClose={leave.requestClose}
      onPublish={() => panelRef.current?.publish()}
      publishLabel={editId ? t("common.save") : t("common.share")}
      publishDisabled={isSaving}
      busy={composeBusy.busy}
      publishDimmed={problems.length > 0}
      onSaveDraft={communityId ? undefined : () => void save(true)}
      steps={steps}
      problems={problems}
      checklist={checklist}
      audience={{ label: audienceLabel, icon: audienceIcon }}
      phoneActionBar
      preview={{
        card: <PresetCard preset={previewPreset} />,
        detail: (
          <ComposeDetailPreview
            typeLabel={[t("preset.singular"), toolLabel].filter(Boolean).join(" · ")}
            title={title.trim() || t("preset.untitled")}
            author={{ name: ownProfile?.displayName ?? t("prompt.previewAuthorName"), avatarUrl: ownProfile?.avatarUrl ?? null }}
            images={cover.map((item) => item.url)}
            description={description.trim() || undefined}
            tags={tagPicker.accepted.map((entry) => entry.tag.label)}
            extra={
              parameterRows.length > 0 ? (
                <div className="rounded-md bg-surface-soft p-3">
                  <p className="mb-1 text-caption font-semibold text-text-muted">{t("cs.preset.paramCount", { count: parameterRows.length })}</p>
                  <ul className="divide-y divide-border-soft text-small">
                    {parameterRows.map((row) => (
                      <li key={row.fieldId} className="flex justify-between gap-3 py-1">
                        <span className="text-text-secondary">{row.fieldLabel}</span>
                        <span className="min-w-0 truncate font-semibold text-text">{row.valueLabel}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : undefined
            }
          />
        ),
        extra: [
          {
            key: "try",
            label: t("cs.preset.tryTab"),
            interactive: true,
            node: <PresetTryPanel preset={previewPreset} fields={resolvedFields} selection={effectiveSelection} />,
          },
        ],
      }}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          panelRef.current?.publish();
        }}
        data-compose-body=""
        className="min-w-0 space-y-6"
      >
        {communityId && (
          <ComposeAudienceLine profile={ownProfile} label={communityName ?? t("compose.aCommunity")} onClick={() => revealComposeField("compose-publish")} />
        )}

        <ComposeStep id="basics">
          <div className="grid grid-cols-[96px_minmax(0,1fr)] items-start gap-4">
            <div className="space-y-1.5">
              <span className="block text-caption font-semibold text-text-muted">{t("cs.preset.coverLabel")}</span>
              <MultiImagePicker max={1} items={cover} onChange={setCover} hint="" gridClassName="grid-cols-1" />
            </div>
            <FormField
              label={t("cs.preset.nameLabel")}
              htmlFor="preset-title"
              required
              error={titleError ? t("preset.errorTitle") : null}
            >
              <input
                id="preset-title"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                onBlur={() => setTitleTouched(true)}
                maxLength={120}
                placeholder={t("preset.titlePlaceholder")}
                aria-invalid={titleError}
                className={cn(formTextInputClassName, "font-display text-h3 font-bold")}
              />
            </FormField>
          </div>
          <FormField label={t("cs.preset.typeLabel")} required>
            <ContentTypePicker value={contentType} onChange={(type) => changeTaxonomy({ contentType: type, category: null, subcategory: null })} />
          </FormField>
        </ComposeStep>

        <ComposeStep id="parameters">
          <div id="preset-parameters" data-preset-parameters="" className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <span className="rounded-xs bg-primary-soft px-3 py-0.5 text-caption font-semibold text-primary-text">{t("cs.preset.paramCount", { count: Object.keys(effectiveSelection).length })}</span>
            <p className="w-full text-caption text-text-muted">{t("cs.preset.paramHint")}</p>
          </div>
          <div>
            <PresetParametersBuilder
              contentType={contentType}
              category={category}
              subcategory={subcategory}
              tools={tools}
              fields={fields}
              selection={selection}
              onChange={(nextFields, nextSelection) => {
                setFields(nextFields);
                setSelection(nextSelection);
              }}
              embedded
            />
          </div>
          </div>
        </ComposeStep>

        <ComposeStep id="details">
          <FormField label={t("preset.descriptionLabel")} htmlFor="preset-desc" optional>
            <textarea
              id="preset-desc"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              maxLength={1000}
              rows={3}
              placeholder={t("preset.descriptionPlaceholder")}
              className={formTextareaClassName}
            />
          </FormField>
          <FormDisclosure id="tool" label={t("formSection.tool")} value={resolveToolRefs(tools)[0]?.label}>
            <ToolPicker value={tools} onChange={setTools} contentType={contentType} category={category} />
          </FormDisclosure>
          <FormDisclosure id="category" label={t("taxonomy.categoryLabel")} value={categoryPath}>
            <TaxonomyPicker bare value={{ contentType, category, subcategory }} onChange={changeTaxonomy} />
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
            onConfirm={() => void save(false)}
            onSaveDraft={() => void save(true)}
            onBlocked={(problem) => {
              setTitleTouched(true);
              setAttempted(true);
              problem.onFix?.();
            }}
            busy={isSaving}
            confirmLabel={isSaving ? t("common.saving") : editId ? t("common.save") : team ? t("tf.create.confirm") : t("common.share")}
            hideDestination={Boolean(editId)}
            team={team}
            visibility={visibility}
            onVisibilityChange={setVisibility}
            problems={problems}
            showProblems={attempted}
            preview={
              <PublishPreview
                thumbnail={cover[0]?.url ?? null}
                icon={PresetGlyph}
                typeLabel={t("preset.singular")}
                title={title.trim() || t("preset.untitled")}
                meta={ownProfile ? `@${ownProfile.username}` : ""}
              />
            }
          >
            {error && (
              <p role="alert" className="text-small text-danger">
                {error}
              </p>
            )}
          </PublishPanel>
        </ComposeStep>
      </form>
      {leave.dialog}
    </ComposeShell>
  );
}
