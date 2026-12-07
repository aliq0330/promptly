"use client";

/**
 * Sohbete paylaşım bağlantısından gelen "bekleyen paylaşım" (`?sharePromptId=` / `shareRequestId` / `shareWorkflowId` /
 * `sharePresetId` / `shareSpaceId` / `sharePostId`): yazma alanının üstündeki şeridin başlığı ve gönderimde eklenecek
 * içerik. `LocalConversationView`'dan davranış değiştirmeden ayrıldı (docs/history/372-*); yalnız geç gelen bir yanıtın
 * bağlantı değiştikten sonra yanlış başlık yazması engellendi.
 *
 * Önbellekte olan içerik eşzamanlı çözülür; olmayan için gerçek okuma yapılır. Okunamayan Space / topluluk gönderisi
 * başlık almaz ve `resolved: false` kalır (gönderilemez).
 */
import { useCallback, useEffect, useState } from "react";
import { summarizeContent } from "@/features/communities/content-summary";
import { useRealPresets } from "@/features/presets/real-presets-provider";
import { useRealPrompts } from "@/features/prompts/real-prompts-provider";
import { useRealRequests } from "@/features/requests/real-requests-provider";
import { useRealWorkflows } from "@/features/workflows/real-workflows-provider";
import { useTranslation } from "@/lib/i18n/language-provider";
import { fetchCommunityPostById } from "@/lib/supabase/communities";
import { fetchCommunityCards } from "@/lib/supabase/chat-groups";
import { fetchPresetById } from "@/lib/supabase/presets";
import { fetchQuoteById } from "@/lib/supabase/quotes";
import { fetchSpace } from "@/lib/supabase/spaces";
import { fetchSkillById } from "@/lib/supabase/skills";
import { fetchWorkflowById } from "@/lib/supabase/workflows";

export interface ShareParams {
  promptId: string | null;
  requestId: string | null;
  workflowId: string | null;
  presetId: string | null;
  postId: string | null;
  spaceId: string | null;
  skillId: string | null;
  quoteId: string | null;
  communityId: string | null;
}

export type PendingShare =
  | { type: "prompt" | "request"; id: string; title: string }
  | { type: "workflow" | "preset" | "space" | "skill" | "community_post" | "quote" | "community"; id: string; title: string; resolved: boolean };

/** Adres parametrelerini okur (dock'ta sohbet adresten gelmez — `null` verilir, paylaşım yok). */
export function readShareParams(params: URLSearchParams | null): ShareParams {
  return {
    promptId: params?.get("sharePromptId") ?? null,
    requestId: params?.get("shareRequestId") ?? null,
    workflowId: params?.get("shareWorkflowId") ?? null,
    presetId: params?.get("sharePresetId") ?? null,
    postId: params?.get("sharePostId") ?? null,
    spaceId: params?.get("shareSpaceId") ?? null,
    skillId: params?.get("shareSkillId") ?? null,
    quoteId: params?.get("shareQuoteId") ?? null,
    communityId: params?.get("shareCommunityId") ?? null,
  };
}

interface FetchedTitles {
  content: string | null; // prompt ya da istek
  workflow: string | null;
  preset: string | null;
  post: string | null;
  space: string | null;
  skill: string | null;
  quote: string | null;
  community: string | null;
}

const EMPTY: FetchedTitles = { content: null, workflow: null, preset: null, post: null, space: null, skill: null, quote: null, community: null };

export function usePendingShare(share: ShareParams): { pendingShare: PendingShare | null; dismissShare: () => void } {
  const { t } = useTranslation();
  const { getCached: getCachedPrompt, fetchById: fetchPromptById } = useRealPrompts();
  const { getCached: getCachedRequest, fetchById: fetchRequestById } = useRealRequests();
  const { getCached: getCachedWorkflow } = useRealWorkflows();
  const { getCached: getCachedPreset } = useRealPresets();
  const [fetched, setFetched] = useState<FetchedTitles>(EMPTY);
  const [dismissed, setDismissed] = useState(false);
  const { promptId, requestId, workflowId, presetId, postId, spaceId, skillId, quoteId, communityId } = share;

  // Yeni bir paylaşım bağlantısı: başlıklar sıfırlanır; önbellekte yoksa gerçek okuma yapılır.
  useEffect(() => {
    let cancelled = false;
    const set = (patch: Partial<FetchedTitles>) => {
      if (!cancelled) setFetched((prev) => ({ ...prev, ...patch }));
    };
    // eslint-disable-next-line react-hooks/set-state-in-effect -- resetting state for a new share deep link, not reacting to an external system
    setFetched(EMPTY);
    setDismissed(false);
    if (promptId && !getCachedPrompt(promptId)) {
      fetchPromptById(promptId).then((result) => {
        if (result) set({ content: result.title });
      });
    } else if (requestId && !getCachedRequest(requestId)) {
      fetchRequestById(requestId).then((result) => {
        if (result) set({ content: result.title });
      });
    } else if (workflowId && !getCachedWorkflow(workflowId)) {
      fetchWorkflowById(workflowId).then((result) => {
        if (result) set({ workflow: result.workflow.title });
      });
    } else if (presetId && !getCachedPreset(presetId)) {
      fetchPresetById(presetId).then((result) => {
        if (result) set({ preset: result.title });
      });
    } else if (spaceId) {
      // Space: başlık okunabilen Space'ten gelir; okunamıyorsa başlık gelmez ve gönderilemez.
      fetchSpace(spaceId)
        .then((result) => {
          if (result) set({ space: result.title });
        })
        .catch(() => undefined);
    } else if (skillId) {
      // Skill: başlık okunabilen (yayında + herkese açık ya da kendi) Skill'den gelir; okunamıyorsa başlık gelmez ve gönderilemez.
      fetchSkillById(skillId)
        .then((result) => {
          if (result) set({ skill: result.title });
        })
        .catch(() => undefined);
    } else if (communityId) {
      // Topluluk (docs/history/537-*): ad topluluk kartından gelir (`chat_groups` satırı üye olmayana okunmaz); görülemeyen/tamamen kapalı topluluğun adı gelmez ve gönderilemez.
      fetchCommunityCards([communityId])
        .then((cards) => {
          if (cards[0]) set({ community: cards[0].name });
        })
        .catch(() => undefined);
    } else if (quoteId) {
      // Alıntı (docs/history/501-*): başlık alıntılanan içeriğin başlığıdır; okunamıyorsa (silindi/gizlendi/engel) başlık gelmez ve gönderilemez.
      fetchQuoteById(quoteId)
        .then((result) => {
          const title = result ? (result.content ? summarizeContent(result.content).title : (result.skill?.title ?? result.community?.name ?? null)) : null;
          if (title) set({ quote: title });
        })
        .catch(() => undefined);
    } else if (postId) {
      // Topluluk başvuru gönderisi: başlık gönderinin başvurduğu içeriktendir; okunamıyorsa (topluluğa erişim yok) başlık gelmez ve gönderilemez.
      fetchCommunityPostById(postId)
        .then((result) => {
          const title = result?.content ? summarizeContent(result.content).title : null;
          if (title) set({ post: title });
        })
        .catch(() => undefined);
    }
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [promptId, requestId, workflowId, presetId, postId, spaceId, skillId, quoteId, communityId]);

  const dismissShare = useCallback(() => setDismissed(true), []);

  const loading = t("common.loading");
  const pendingShare: PendingShare | null = dismissed
    ? null
    : promptId
      ? { type: "prompt", id: promptId, title: getCachedPrompt(promptId)?.title ?? fetched.content ?? loading }
      : requestId
        ? { type: "request", id: requestId, title: getCachedRequest(requestId)?.title ?? fetched.content ?? loading }
        : workflowId
          ? {
              type: "workflow",
              id: workflowId,
              title: getCachedWorkflow(workflowId)?.title ?? fetched.workflow ?? loading,
              resolved: Boolean(getCachedWorkflow(workflowId) ?? fetched.workflow),
            }
          : presetId
            ? {
                type: "preset",
                id: presetId,
                title: getCachedPreset(presetId)?.title ?? fetched.preset ?? loading,
                resolved: Boolean(getCachedPreset(presetId) ?? fetched.preset),
              }
            : spaceId
              ? { type: "space", id: spaceId, title: fetched.space ?? loading, resolved: Boolean(fetched.space) }
              : skillId
                ? { type: "skill", id: skillId, title: fetched.skill ?? loading, resolved: Boolean(fetched.skill) }
                : communityId
                  ? { type: "community", id: communityId, title: fetched.community ?? loading, resolved: Boolean(fetched.community) }
                : quoteId
                  ? { type: "quote", id: quoteId, title: fetched.quote ?? loading, resolved: Boolean(fetched.quote) }
              : postId
                ? { type: "community_post", id: postId, title: fetched.post ?? loading, resolved: Boolean(fetched.post) }
                : null;

  return { pendingShare, dismissShare };
}
