"use client";

import { useState } from "react";
import Link from "next/link";
import { BookmarkGlyph } from "@/components/icons/bookmark-glyph";
import { StoryGlyph } from "@/components/icons/story-glyph";
import { Check } from "@/components/icons/check";
import { SpaceGlyph } from "@/components/icons/space-glyph";
import { Download } from "@/components/icons/download";
import { Link2 } from "@/components/icons/link-2";
import { ShareGlyph } from "@/components/icons/share-glyph";
import { X } from "@/components/icons/x";
import { Modal } from "@/components/ui/modal";
import { useAuth } from "@/features/auth/auth-provider";
import { STATUS_LABELS, STATUS_VARIANTS } from "@/features/requests/request-card";
import { taxonomyPathLabel } from "@/lib/content-taxonomy";
import type { Language } from "@/lib/i18n/translations";
import { contentActionClassName } from "@/features/content/action-styles";
import { placeholderArt } from "@/lib/placeholder-image";
import { RESULT_MEDIA_TYPE_LABELS } from "@/lib/prompt-result-media";
import { cn, presetHref, promptHref, requestHref, resultHref, skillHref, workflowHref } from "@/lib/utils";
import { useTranslation } from "@/lib/i18n/language-provider";
import type { TranslationKey } from "@/lib/i18n/translations";
import { shareRefFromQuery } from "@/features/messages/share-message";
import { CONTENT_TYPE_META } from "./content-type-meta";
import { SharePeople } from "./share-people";
import { canUseNativeShare, copyShareLink, nativeShareLink } from "./share-button";
import type { Preset, Prompt, PromptRequest, PromptResult, Skill, StoryLinkedType, Workflow } from "@/types";
import { StorageBackground } from "@/components/ui/storage-media";
import { SaveToCollectionModal } from "@/features/collections/save-to-collection-modal";
import { AddToSpaceModal, type AddToSpaceTarget } from "@/features/spaces/add-to-space-modal";
import { ExportPromptsModal } from "@/features/exchange/export-prompts-modal";
import { fetchPromptForExport } from "@/lib/supabase/prompt-exchange";
import { summarizeContent } from "@/features/communities/content-summary";
import { quoteHref } from "@/lib/quotes";
import type { Quote } from "@/lib/supabase/quotes";
import type { CommunityCard } from "@/lib/supabase/chat-groups";
import { communityHref } from "@/lib/communities";
import { iconButtonClassName } from "@/components/ui/icon-button";
import type { IconComponent } from "@/components/icons/icon";

export type ShareModalTarget =
  | { contentType: "prompt"; prompt: Prompt }
  | { contentType: "request"; request: PromptRequest }
  | { contentType: "workflow"; workflow: Workflow }
  | { contentType: "preset"; preset: Preset }
  /** Bir Skill (docs/history/391-*, 393-*): bağlantı statik paylaşım sayfasıdır (`/share/skill/<id>/`, kendi başlığı/açıklamasıyla). */
  | { contentType: "skill"; skill: Skill }
  | { contentType: "prompt_result"; result: PromptResult }
  /** Bir topluluk gönderisi (başvuru): önizleme çağıran tarafından hazırlanır; bağlantı gönderinin kendi sayfasıdır. */
  | { contentType: "community_post"; postId: string; title: string; description: string; thumbnailUrl: string | null; badgeLabel: string; href: string }
  /** Bir içeriğin ALINTISI (docs/history/217-*): bağlantı alıntının kendi sayfasıdır. */
  | { contentType: "quote"; quote: Quote }
  /** Bir topluluğun kendisi (docs/history/537-*): topluluk sayfasının ⋮ menüsündeki "Kişilere gönder" — yalnız kişiler + bağlantı (hikâye/Space/koleksiyon/dışa aktarma yok). */
  | { contentType: "community"; community: Pick<CommunityCard, "id" | "name" | "description" | "avatarUrl"> };

interface SharePreview {
  id: string;
  title: string;
  description: string;
  thumbnailUrl: string | null;
  badgeLabel: string;
  badgeVariant: "neutral" | "success" | "danger";
  href: string;
  /**
   * The query string a `/messages?...` deep link needs to attach this
   * content to the next message sent (Bölüm 9.8's existing pattern —
   * `shareGeneratorId` is new but purely client-side, never written to the
   * database). `null` when this content type has no message-sharing
   * support at all (a Kullanıcı Sonucu — `messages` has no `shared_result_
   * id` column and adding one is out of this feature's scope, CLAUDE.md
   * §24's "gereksiz yeni sistemler oluşturma") — the modal simply hides
   * that option in that case rather than pointing at something that
   * doesn't work.
   */
  messageParam: string | null;
  /**
   * `true` = bağlantı olduğu gibi paylaşılır (herkese açık içeriğin statik paylaşım sayfasına çevrilmez). Topluluğa özgü içerik ve
   * topluluk gönderisi özel saklanır: paylaşım sayfası yoktur ve bağlantıyı yalnız topluluğu okuyabilenler açabilir.
   */
  directLink: boolean;
  /**
   * Hikâyede paylaş (docs/history/198-*): yalnız yayında + herkese açık + topluluğa ait olmayan içerik (sunucu yeniden denetler);
   * değer `/stories/create?link=` biçimidir. `null` = bu içerik hikâyeye bağlanamaz.
   */
  storyLink: string | null;
}

function getSharePreview(target: ShareModalTarget, t: (key: TranslationKey) => string, language: Language): SharePreview {
  if (target.contentType === "prompt") {
    const prompt = target.prompt;
    return {
      id: prompt.id,
      title: prompt.title,
      description: prompt.description,
      thumbnailUrl: prompt.media[0]?.url ?? null,
      badgeLabel: t(CONTENT_TYPE_META[prompt.contentType].labelKey),
      badgeVariant: "neutral",
      href: promptHref(prompt),
      messageParam: `sharePromptId=${prompt.id}`,
      directLink: !!prompt.communityId,
      storyLink: storyLinkFor("prompt", prompt.id, prompt.status === "published" && prompt.visibility === "public" && !prompt.communityId),
    };
  }
  if (target.contentType === "workflow") {
    const workflow = target.workflow;
    return {
      id: workflow.id,
      title: workflow.title,
      description: workflow.description,
      thumbnailUrl: workflow.coverUrl,
      badgeLabel: t("workflow.singular"),
      badgeVariant: "neutral",
      href: workflowHref(workflow),
      messageParam: `shareWorkflowId=${workflow.id}`,
      directLink: !!workflow.communityId,
      storyLink: storyLinkFor("workflow", workflow.id, workflow.status === "published" && workflow.visibility === "public" && !workflow.communityId),
    };
  }
  if (target.contentType === "preset") {
    const preset = target.preset;
    return {
      id: preset.id,
      title: preset.title,
      description: preset.description,
      thumbnailUrl: preset.coverUrl,
      badgeLabel: `${t("preset.singular")} · ${taxonomyPathLabel(preset, language, true)}`,
      badgeVariant: "neutral",
      href: presetHref(preset),
      messageParam: `sharePresetId=${preset.id}`,
      directLink: !!preset.communityId,
      storyLink: storyLinkFor("preset", preset.id, preset.status === "published" && preset.visibility === "public" && !preset.communityId),
    };
  }
  if (target.contentType === "request") {
    const request = target.request;
    return {
      id: request.id,
      title: request.title,
      description: request.description,
      thumbnailUrl: request.referenceImage?.url ?? null,
      badgeLabel: t(STATUS_LABELS[request.status]),
      badgeVariant: STATUS_VARIANTS[request.status],
      href: requestHref(request),
      messageParam: `shareRequestId=${request.id}`,
      directLink: !!request.communityId,
      storyLink: storyLinkFor("request", request.id, !request.isDraft && (request.visibility ?? "public") === "public" && !request.communityId),
    };
  }
  if (target.contentType === "skill") {
    const skill = target.skill;
    return {
      id: skill.id,
      title: skill.title,
      description: skill.summary,
      thumbnailUrl: null,
      badgeLabel: `${t("skill.singular")} · v${skill.version}`,
      badgeVariant: "neutral",
      href: skillHref(skill),
      messageParam: `shareSkillId=${skill.id}`,
      directLink: false,
      storyLink: storyLinkFor("skill", skill.id, skill.status === "published" && skill.visibility === "public"),
    };
  }
  if (target.contentType === "quote") {
    const quote = target.quote;
    const summary = quote.content ? summarizeContent(quote.content) : null;
    return {
      id: quote.id,
      title: summary?.title ?? quote.community?.name ?? t("quotes.badge"),
      description: quote.note ?? summary?.description ?? quote.community?.description ?? "",
      thumbnailUrl: summary?.media[0]?.url ?? quote.community?.avatarUrl ?? null,
      badgeLabel: summary ? `${t("quotes.badge")} · ${t(summary.typeLabelKey)}` : quote.community ? `${t("quotes.badge")} · ${t("groups.page.eyebrow")}` : t("quotes.badge"),
      badgeVariant: "neutral",
      href: quoteHref(quote.id),
      // Alıntının kendisi sohbete gönderilebilir (docs/history/501-*): normal gönderilerdeki gibi önce kişiler.
      messageParam: `shareQuoteId=${quote.id}`,
      directLink: true,
      storyLink: null,
    };
  }
  if (target.contentType === "community") {
    const community = target.community;
    return {
      id: community.id,
      title: community.name,
      description: community.description ?? "",
      thumbnailUrl: community.avatarUrl,
      badgeLabel: t("groups.page.eyebrow"),
      badgeVariant: "neutral",
      href: communityHref(community.id),
      messageParam: `shareCommunityId=${community.id}`,
      // Topluluğun adresi zaten herkese açık bir sayfadır (kapalı topluluğun KARTI da); statik paylaşım sayfasına çevrilmez.
      directLink: true,
      storyLink: null,
    };
  }
  if (target.contentType === "community_post") {
    return {
      id: target.postId,
      title: target.title,
      description: target.description,
      thumbnailUrl: target.thumbnailUrl,
      badgeLabel: target.badgeLabel,
      badgeVariant: "neutral",
      href: target.href,
      messageParam: `sharePostId=${target.postId}`,
      directLink: true,
      storyLink: null,
    };
  }
  const result = target.result;
  const originTitle = result.originalPrompt?.title ?? "";
  return {
    id: result.id,
    title: originTitle ? `${result.creator.displayName} — ${originTitle}` : result.creator.displayName,
    description: result.mediaType === "text" || result.mediaType === "other" ? result.textContent ?? "" : "",
    thumbnailUrl: result.thumbnailUrl,
    badgeLabel: t(RESULT_MEDIA_TYPE_LABELS[result.mediaType]),
    badgeVariant: "neutral",
    href: resultHref(result),
    messageParam: null,
    directLink: false,
    storyLink: null,
  };
}

/** "Kendin için" hedefleri: Space'e ekle (topluluğa ait içerik eklenemez) ve koleksiyona kaydet (istek kaydedilemez). */
function selfTargets(target: ShareModalTarget): { space: AddToSpaceTarget | null; save: { promptId?: string; workflowId?: string; presetId?: string; skillId?: string } | null } {
  if (target.contentType === "prompt") {
    const x = target.prompt;
    return { space: x.communityId ? null : { type: "prompt", id: x.id }, save: { promptId: x.id } };
  }
  if (target.contentType === "request") {
    const x = target.request;
    return { space: x.communityId ? null : { type: "request", id: x.id }, save: null };
  }
  if (target.contentType === "workflow") {
    const x = target.workflow;
    return { space: x.communityId ? null : { type: "workflow", id: x.id }, save: { workflowId: x.id } };
  }
  if (target.contentType === "preset") {
    const x = target.preset;
    return { space: x.communityId ? null : { type: "preset", id: x.id }, save: { presetId: x.id } };
  }
  // Skill: Space'e eklenir (docs/history/404-*) ve koleksiyona kaydedilir.
  if (target.contentType === "skill") {
    return { space: { type: "skill", id: target.skill.id }, save: target.skill.status === "published" && target.skill.visibility === "public" ? { skillId: target.skill.id } : null };
  }
  return { space: null, save: null };
}

function storyLinkFor(type: StoryLinkedType, id: string, eligible: boolean): string | null {
  return eligible ? `/stories/create?link=${type}:${id}` : null;
}

/**
 * The one "Paylaş" surface for a prompt, a generator, or a prompt request
 * (CLAUDE.md Bölüm 9.52 — Unified Share System). Replaces the old direct
 * "tap the share icon → native share sheet opens immediately" behavior:
 * now the icon opens this modal first, and the two big option cards decide
 * what actually happens — neither of which is a new system:
 *
 * - "Promptly'de mesaj olarak gönder" navigates to the EXACT same
 *   `/messages?sharePromptId=`/`shareRequestId=` flow `PostMenu`'s old
 *   "Mesajla gönder" menu item used to open (that menu item is gone —
 *   this is its one, unified replacement). A generator has no rich embed
 *   column in `messages` (only prompts/requests do, Bölüm 9.8) and this
 *   task's own rule is "no new messaging table/column/architecture", so a
 *   shared generator rides the exact same conversation-picker screen via a
 *   client-only `shareGeneratorId` query param that `LocalConversationView`
 *   resolves into a plain-text body (title + real link) at send time —
 *   still the same, unmodified `sendMessage()` call every other message in
 *   this app already goes through, just pre-composed differently.
 * - "Diğer uygulamalarla paylaş" calls `shareOrCopyLink` — the exact
 *   native-share/clipboard function `ShareButton` always used, extracted
 *   rather than rewritten.
 *
 * Modeled on `SaveToCollectionModal`'s shell (Modal wrapper, header + close
 * X, `rounded-lg border bg-surface p-5 shadow-lg` panel) rather than the
 * reference mockup's own colors — this project's own design tokens
 * (CLAUDE.md Bölüm 4/9.50), not a copy-paste of someone else's palette.
 */
export function ShareModal({ target, onClose }: { target: ShareModalTarget; onClose: () => void }) {
  const { user } = useAuth();
  const { t, language } = useTranslation();
  const [copied, setCopied] = useState(false);
  const [self, setSelf] = useState<"space" | "save" | "export" | null>(null);
  const preview = getSharePreview(target, t, language);
  const selfOptions = user ? selfTargets(target) : { space: null, save: null };

  // "Kendin için" bir pencere açar; Paylaş penceresinin yerini alır (üst üste iki pencere olmaz).
  if (self === "space" && selfOptions.space) return <AddToSpaceModal target={selfOptions.space} onClose={onClose} />;
  if (self === "save" && selfOptions.save) return <SaveToCollectionModal {...selfOptions.save} onClose={onClose} />;
  // Dışa aktar (docs/history/480-*): yalnız prompt (başkasınınki yazar adı + bağlantıyla); topluluğa özgü içerik topluluktan çıkmaz.
  if (self === "export" && target.contentType === "prompt") {
    const promptId = target.prompt.id;
    return <ExportPromptsModal single load={() => fetchPromptForExport(promptId, user?.id).then((item) => (item ? [item] : []))} onClose={onClose} />;
  }

  // "Bağlantıyı kopyala": her zaman panoya kopyalar; "Diğer uygulamalar": sistem paylaşım sayfası (yalnız destekleyen cihazda).
  async function handleCopyLink() {
    if (await copyShareLink(preview.href, { direct: preview.directLink })) {
      setCopied(true);
      setTimeout(onClose, 1200);
    }
  }
  async function handleNativeShare() {
    const result = await nativeShareLink(preview.href, preview.title, { direct: preview.directLink });
    if (result === "shared") onClose();
  }

  const shareRef = user ? shareRefFromQuery(preview.messageParam, preview.title) : null;
  // Eylem satırı (docs/history/447-*): kimse seçili değilken kişi ızgarasının altında durur; hepsi tek tür simge + kısa etiket.
  const canExport = target.contentType === "prompt" && !target.prompt.communityId;
  const actionRow = (
    <div className="flex flex-wrap items-start justify-around gap-x-1 gap-y-3" data-share-actions="">
      <ShareAction icon={copied ? Check : Link2} label={copied ? t("share.action.copied") : t("share.action.copyLink")} onClick={handleCopyLink} data-share-copy="" />
      {canUseNativeShare() && <ShareAction icon={ShareGlyph} label={t("share.action.system")} onClick={handleNativeShare} data-share-link="" />}
      {user && preview.storyLink && <ShareAction icon={StoryGlyph} label={t("share.action.story")} href={preview.storyLink} onClick={onClose} data-share-to-story="" />}
      {selfOptions.space && <ShareAction icon={SpaceGlyph} label={t("share.action.space")} onClick={() => setSelf("space")} data-share-add-to-space="" />}
      {selfOptions.save && <ShareAction icon={BookmarkGlyph} label={t("share.action.collection")} onClick={() => setSelf("save")} data-share-save="" />}
      {canExport && <ShareAction icon={Download} label={t("share.action.export")} onClick={() => setSelf("export")} data-share-export="" />}
    </div>
  );

  return (
    <Modal onClose={onClose} labelledBy="share-modal-title">
      <div
        className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-lg card-flat p-5 shadow-lg"
        onClick={(event) => event.stopPropagation()}
        data-share-modal={target.contentType}
      >
        <div className="flex items-start justify-between gap-2">
          <h2 id="share-modal-title" className="text-body font-semibold text-text">
            {t("common.share")}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("common.close")}
            className={iconButtonClassName(false, "h-9 w-9 rounded-md")}
          >
            <X size={20} />
          </button>
        </div>

        {/* Küçük içerik çipi: neyin paylaşıldığını söyler, açıklama göstermez (docs/history/447-*; eski kart uzun açıklamayı kesmeden gösteriyordu). */}
        <div className="mt-3 flex min-w-0 items-center gap-2 rounded-sm bg-surface-soft py-1 pl-1 pr-3" data-share-preview="">
          <StorageBackground
            as="span"
            url={preview.thumbnailUrl}
            fallback={placeholderArt(preview.id, 96, 96)}
            className="h-6 w-6 shrink-0 rounded-full bg-cover bg-center"
          />
          <span className="min-w-0 truncate text-small text-text">
            <span className="text-text-muted">{preview.badgeLabel} · </span>
            <span className="font-semibold">{preview.title}</span>
          </span>
        </div>

        {user && shareRef ? (
          <SharePeople share={shareRef} moreHref={`/messages?${preview.messageParam}`} onDone={onClose} actions={actionRow} />
        ) : user ? (
          <div className="mt-4 border-t border-border-soft pt-3">{actionRow}</div>
        ) : (
          <div className="mt-4 border-t border-border-soft pt-3">{actionRow}</div>
        )}
      </div>
    </Modal>
  );
}

/**
 * The physical "Paylaş" icon button — same icon/size/touch-target every
 * card/detail page already used for `ShareButton` — except its click opens
 * `ShareModal` instead of triggering native share directly.
 */
export function ShareTriggerButton({
  target,
  label,
  size = 16,
  className,
}: {
  target: ShareModalTarget;
  /** Optional visible text next to the icon (matches ShareButton's own `label` prop, used on detail-page hero rows). */
  label?: string;
  /** Icon size (Odak's action rail uses a larger one, like its Like/Comment/Save). */
  size?: number;
  className?: string;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          setOpen(true);
        }}
        aria-label={t("common.share")}
        title={t("common.share")}
        className={contentActionClassName(false, className)}
      >
        <ShareGlyph size={size} />
        {label && <span className="hidden sm:inline">{label}</span>}
      </button>
      {open && <ShareModal target={target} onClose={() => setOpen(false)} />}
    </>
  );
}


/** Eylem satırındaki simge düğmesi: yuvarlak simge + altında kısa etiket; `href` verilirse bağlantı olur. */
function ShareAction({
  icon: Icon,
  label,
  onClick,
  href,
  disabled,
  title,
  ...data
}: {
  icon: IconComponent;
  label: string;
  onClick?: () => void;
  href?: string;
  disabled?: boolean;
  title?: string;
  [key: `data-${string}`]: string | undefined;
}) {
  const className = "flex w-16 flex-col items-center gap-1 text-center disabled:cursor-not-allowed disabled:opacity-50";
  const face = (
    <>
      <span className="grid h-11 w-11 place-items-center rounded-sm bg-surface-soft text-text transition-colors group-hover:bg-primary-soft group-hover:text-primary-text">
        <Icon size={20} />
      </span>
      <span className="w-full truncate text-caption text-text-secondary">{label}</span>
    </>
  );
  return href ? (
    <Link href={href} onClick={onClick} className={cn(className, "group")} {...data}>
      {face}
    </Link>
  ) : (
    <button type="button" onClick={onClick} disabled={disabled} title={title} className={cn(className, "group")} {...data}>
      {face}
    </button>
  );
}
