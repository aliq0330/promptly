"use client";

import { useEffect, useState } from "react";
import { X } from "@/components/icons/x";
import { StorageImage } from "@/components/ui/storage-media";
import { useRealPrompts } from "@/features/prompts/real-prompts-provider";
import { useRealRequests } from "@/features/requests/real-requests-provider";
import { useMessageImageUrls } from "./message-image-grid";
import { isGifOnly } from "@/lib/supabase/message-images";
import { parseWorkflowShareBody } from "./workflow-share-format";
import { parsePresetShareBody } from "./preset-share-format";
import { parseSpaceShareBody } from "./space-share-format";
import { parseSkillShareBody } from "./skill-share-format";
import { parseQuoteShareBody } from "./quote-share-format";
import { parseCommunityShareBody } from "./community-share-format";
import { parseCommunityPostShareBody } from "./community-post-share-format";
import { useTranslation } from "@/lib/i18n/language-provider";
import type { TranslationKey } from "@/lib/i18n/translations";
import type { Message, PromptMedia } from "@/types";

type T = (key: TranslationKey, params?: Record<string, string | number>) => string;

/**
 * What a replied-to message "is", in one short line — its text, else the shared item (prompt / request / workflow /
 * preset / skill / Space / community post: the plain-text share blocks are recognised, their raw block never shown) by its TITLE (the
 * generic "a prompt" only while the title is not known — e.g. still loading, or the viewer cannot read it), else "a photo".
 */
export function describeReplied(message: Message, t: T, itemTitle?: string | null): string {
  if (message.deletedAt) return t("messages.deletedMessage");
  const shared = !message.sharedPromptId && !message.sharedRequestId;
  if (shared) {
    // Düz metin paylaşım blokları (workflow, hazır ayar, Space, Skill, topluluk gönderisi): ham başlık + bağlantı bloğu hiç gösterilmez (docs/history/417-*).
    const block =
      parseWorkflowShareBody(message.body) ??
      parsePresetShareBody(message.body) ??
      parseSpaceShareBody(message.body) ??
      parseSkillShareBody(message.body) ??
      parseCommunityPostShareBody(message.body) ??
      parseQuoteShareBody(message.body) ??
      parseCommunityShareBody(message.body);
    if (block) return block.note ?? block.title;
  }
  if (message.body) return message.body;
  if (message.sharedPromptId) return itemTitle ?? t("messages.aPrompt");
  if (message.sharedRequestId) return itemTitle ?? t("request.aRequest");
  if (message.attachments.length > 0) return t(isGifOnly(message.attachments) ? "messages.aGif" : "messages.aPhoto");
  return "";
}

type Thumb = { kind: "photo"; url: string } | { kind: "media"; media: PromptMedia };

/**
 * What a replied-to message points at, beyond its own text: the TITLE of the prompt / request it shares, and a small
 * picture when it has one (its first photo, or the first image of that prompt / request). Cache-first, one fetch.
 */
export function useRepliedItem(message: Message | null): { title: string | null; thumb: Thumb | null } {
  const attachments = message && !message.deletedAt ? message.attachments.slice(0, 1) : [];
  const photoUrls = useMessageImageUrls(attachments);
  const { getCached: getPrompt, fetchById: fetchPrompt } = useRealPrompts();
  const { getCached: getRequest, fetchById: fetchRequest } = useRealRequests();
  const promptId = message && !message.deletedAt ? message.sharedPromptId : null;
  const requestId = message && !message.deletedAt ? message.sharedRequestId : null;
  const [fetched, setFetched] = useState<{ id: string; media: PromptMedia | null; title: string | null } | null>(null);

  useEffect(() => {
    const id = promptId ?? requestId;
    if (!id) return;
    if (promptId ? getPrompt(promptId) : requestId ? getRequest(requestId) : null) return;
    let cancelled = false;
    (promptId ? fetchPrompt(promptId) : fetchRequest(id))
      .then((item) => {
        if (!cancelled) setFetched({ id, media: item?.media[0] ?? null, title: item?.title ?? null });
      })
      .catch(() => {
        if (!cancelled) setFetched({ id, media: null, title: null });
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only the shared item's identity matters
  }, [promptId, requestId]);

  const id = promptId ?? requestId;
  const cachedItem = promptId ? getPrompt(promptId) : requestId ? getRequest(requestId) : null;
  const title = id ? (cachedItem?.title ?? (fetched?.id === id ? fetched.title : null)) : null;
  if (attachments[0]) {
    const url = photoUrls.get(attachments[0].path);
    return { title, thumb: url ? { kind: "photo", url } : null };
  }
  if (!id) return { title: null, thumb: null };
  const media = cachedItem?.media[0] ?? (fetched?.id === id ? fetched.media : null);
  return { title, thumb: media ? { kind: "media", media } : null };
}

/** The small square picture of a replied-to message (nothing when it has none). */
export function ReplyThumb({ thumb, size }: { thumb: Thumb | null; size: number }) {
  if (!thumb) return null;
  return (
    <span
      data-reply-thumb
      className="relative block shrink-0 overflow-hidden rounded-md card-inset"
      style={{ width: size, height: size }}
    >
      {thumb.kind === "photo" ? (
        // eslint-disable-next-line @next/next/no-img-element -- signed Storage URL
        <img src={thumb.url} alt="" draggable={false} className="h-full w-full object-cover" />
      ) : (
        <StorageImage src={thumb.media.url} alt="" fill sizes={`${size}px`} className="object-cover" />
      )}
    </span>
  );
}

/**
 * The bar above the composer while replying (Instagram-style): who is being replied to, a one-line summary of the message,
 * and — when it has one — its picture, small, on the right.
 */
export function ComposerReplyBar({
  message,
  isMine,
  senderName,
  onCancel,
}: {
  message: Message;
  isMine: boolean;
  senderName: string;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const replied = useRepliedItem(message);
  return (
    <div data-reply-bar className="mb-2 flex items-center gap-3 rounded-lg bg-surface px-3 py-2">
      <div className="min-w-0 flex-1">
        <p className="truncate text-small font-semibold text-text">
          {isMine ? t("messages.replyingToSelf") : t("messages.replyingToName", { name: senderName })}
        </p>
        <p className="truncate text-caption text-text-muted">{describeReplied(message, t, replied.title)}</p>
      </div>
      <ReplyThumb thumb={replied.thumb} size={40} />
      <button
        type="button"
        onClick={onCancel}
        aria-label={t("messages.cancelReplyAriaLabel")}
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-sm text-text-muted transition-colors hover:bg-surface hover:text-text"
      >
        <X size={16} />
      </button>
    </div>
  );
}
