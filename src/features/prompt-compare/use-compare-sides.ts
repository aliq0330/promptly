"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { fetchComparablePrompt, fetchCompareDetails, type PromptCompareDetails } from "@/lib/supabase/prompt-comparisons";
import { buildVersionOptions, contentOfVersion, type VersionOption } from "@/lib/prompt-compare/versions";
import type { SlotRef } from "@/lib/prompt-compare/url-state";
import type { CompareDenied } from "@/lib/prompt-compare/access";
import type { Prompt, PromptVersion } from "@/types";

/** Bir promptun karşılaştırma için yüklenmiş hâli (prompt + sürümler + DNA + değişkenler); sürümden bağımsızdır, bu yüzden sürüm değişince yeniden yüklenmez. */
export type LoadedPrompt =
  | { status: "ok"; prompt: Prompt; details: PromptCompareDetails }
  | { status: "denied"; reason: CompareDenied | "unavailable" }
  | { status: "failed" };

export interface SideContent {
  title: string;
  description: string;
  text: string;
  tool: string | null;
}

export interface ReadySide {
  status: "ready";
  ref: SlotRef;
  prompt: Prompt;
  details: PromptCompareDetails;
  /** Seçili sürümün (null = güncel) içeriği. */
  content: SideContent;
  /** Seçili sürümün kaydı; güncel hâlde null. */
  version: PromptVersion | null;
  versionOptions: VersionOption[];
  /** Kayıtlı DNA yalnız GÜNCEL hâl için geçerlidir (eski sürümün DNA'sı saklanmaz). */
  useSavedDna: boolean;
}

export type SideState =
  | { status: "empty" }
  | { status: "loading"; ref: SlotRef }
  | { status: "error"; ref: SlotRef; kind: "denied" | "scoped" | "deleted" | "failed" | "version" }
  | ReadySide;

/**
 * Seçili promptları yükler. Yükleme PROMPT KİMLİĞİ başınadır ve bellekte tutulur: yalnız sürüm değişince ağa gidilmez, aynı prompt iki yuvadaysa
 * (sürüm karşılaştırma) bir kez okunur. `retry` bir promptu yeniden dener.
 */
export function useCompareSides(slots: (SlotRef | null)[], userId: string | null) {
  const [loaded, setLoaded] = useState<Record<string, LoadedPrompt>>({});
  const inflight = useRef(new Set<string>());
  const idsKey = slots.map((slot) => slot?.promptId ?? "").join("|");
  const versionsKey = slots.map((slot) => slot?.version ?? "x").join("|");

  const load = useCallback(
    (promptId: string) => {
      if (inflight.current.has(promptId)) return;
      inflight.current.add(promptId);
      (async (): Promise<LoadedPrompt> => {
        try {
          const result = await fetchComparablePrompt(promptId, userId);
          if (result.status === "unavailable") return { status: "denied", reason: "unavailable" };
          if (result.status === "denied") return { status: "denied", reason: result.reason };
          const details = await fetchCompareDetails(promptId);
          return { status: "ok", prompt: result.prompt, details };
        } catch (error) {
          console.error("useCompareSides", error);
          return { status: "failed" };
        }
      })().then((outcome) => {
        inflight.current.delete(promptId);
        setLoaded((current) => ({ ...current, [promptId]: outcome }));
      });
    },
    [userId],
  );

  useEffect(() => {
    for (const slot of slots) {
      if (slot && !loaded[slot.promptId]) load(slot.promptId);
    }
    // `slots` kimlikleri `idsKey` ile izlenir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idsKey, loaded, load]);

  // Kimlik değişince (giriş/çıkış) görünürlük değişir: yüklemeler sıfırlanır (ilk açılışta sıfırlanacak bir şey yok).
  const lastUser = useRef(userId);
  useEffect(() => {
    if (lastUser.current === userId) return;
    lastUser.current = userId;
    setLoaded({});
    inflight.current.clear();
  }, [userId]);

  const retry = useCallback(
    (promptId: string) => {
      setLoaded((current) => {
        const next = { ...current };
        delete next[promptId];
        return next;
      });
    },
    [],
  );

  const states = useMemo<SideState[]>(
    () =>
      slots.map((ref): SideState => {
        if (!ref) return { status: "empty" };
        const entry = loaded[ref.promptId];
        if (!entry) return { status: "loading", ref };
        if (entry.status === "failed") return { status: "error", ref, kind: "failed" };
        if (entry.status === "denied") return { status: "error", ref, kind: entry.reason === "scoped" ? "scoped" : entry.reason === "deleted" ? "deleted" : "denied" };
        const live = { title: entry.prompt.title, description: entry.prompt.description, promptText: entry.prompt.promptText, tool: entry.prompt.tool };
        const content = contentOfVersion(live, entry.details.versions, ref.version);
        if (!content) return { status: "error", ref, kind: "version" };
        const options = buildVersionOptions(live, entry.details.versions);
        const selected = ref.version === null ? null : (entry.details.versions.find((version) => version.versionNumber === ref.version) ?? null);
        return {
          status: "ready",
          ref,
          prompt: entry.prompt,
          details: entry.details,
          content: { title: content.title, description: content.description, text: content.promptText, tool: content.tool },
          version: selected,
          versionOptions: options,
          useSavedDna: ref.version === null || options.some((option) => option.isCurrent && option.version === ref.version),
        };
      }),
    // `slots` içeriği `idsKey` + `versionsKey` ile izlenir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [loaded, idsKey, versionsKey],
  );

  return { states, retry };
}
