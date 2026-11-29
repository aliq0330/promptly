"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/features/auth/auth-provider";
import {
  createRealRequest,
  deleteRealRequest,
  fetchRecentRequests,
  fetchRequestById,
  selectRealRequestResponse,
  type SelectResponseResult,
  updateRealRequest,
  updateRealRequestStatus,
  type CreateRealRequestInput,
  type UpdateRealRequestInput,
} from "@/lib/supabase/requests";
import type { KeysetCursor } from "@/lib/supabase/pagination";
import { useTranslation } from "@/lib/i18n/language-provider";
import type { PromptRequest, PromptRequestStatus, UserProfile } from "@/types";

const PAGE_SIZE = 60;

interface RealRequestsContextValue {
  realRequests: PromptRequest[];
  /** True until the (lazy) first page has arrived — or failed. */
  loading: boolean;
  ensureLoaded: () => void;
  hasMore: boolean;
  loadingMore: boolean;
  loadMore: () => Promise<void>;
  getCached: (id: string) => PromptRequest | undefined;
  fetchById: (id: string) => Promise<PromptRequest | null>;
  addRequest: (input: CreateRealRequestInput, authorProfile: UserProfile) => Promise<PromptRequest>;
  updateRequest: (id: string, input: UpdateRealRequestInput) => Promise<PromptRequest>;
  updateStatus: (id: string, status: Extract<PromptRequestStatus, "open" | "closed">) => Promise<void>;
  deleteRequest: (id: string) => Promise<void>;
  /** Removes a request from the cache without calling the delete API again — for a caller (`PostMenu`'s `onDeleted`) that already did the real, successful delete itself. Mirrors `RealGeneratorsProvider.removeFromCache`. */
  removeFromCache: (id: string) => void;
  selectResponse: (id: string, promptId: string | null, note?: string | null) => Promise<SelectResponseResult>;
}

const RealRequestsContext = createContext<RealRequestsContextValue | null>(null);

/**
 * Real, cross-user, cross-device prompt requests — the same
 * `RealPromptsProvider` shape, backed by the actual Supabase
 * `prompt_requests` table. RLS (Bölüm 19) already guarantees only a
 * request's own author can call `updateStatus`/`deleteRequest`/
 * `selectResponse` successfully, so no client-side ownership check is
 * needed here.
 */
export function RealRequestsProvider({ children }: { children: React.ReactNode }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [realRequests, setRealRequests] = useState<PromptRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const loadingRef = useRef(false);
  const cursorRef = useRef<KeysetCursor | null>(null);
  const [hasMore, setHasMore] = useState(true);

  // Lazy first page (docs/history/325-*): only the screens that LIST requests ask for it (`useRealRequestsList`); every other (app)
  // route used to pay for this request on load. `getCached` / `fetchById` do not depend on the list.
  const startedRef = useRef(false);
  const ensureLoaded = useCallback(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    fetchRecentRequests(PAGE_SIZE)
      .then((page) => {
        setRealRequests((prev) => {
          const seen = new Set(prev.map((r) => r.id));
          return [...prev, ...page.items.filter((r) => !seen.has(r.id))];
        });
        cursorRef.current = page.nextCursor;
        setHasMore(page.nextCursor !== null);
      })
      .catch(() => {
        startedRef.current = false;
      })
      .finally(() => setLoading(false));
  }, []);

  const loadMore = useCallback(async () => {
    // See the matching note in `real-prompts-provider.tsx` — `loadingRef`
    // (not the `loadingMore` state) guards against a same-tick double-click.
    if (loadingRef.current || !cursorRef.current) return;
    loadingRef.current = true;
    setLoadingMore(true);
    try {
      const page = await fetchRecentRequests(PAGE_SIZE, cursorRef.current);
      setRealRequests((prev) => {
        const seen = new Set(prev.map((r) => r.id));
        return [...prev, ...page.items.filter((r) => !seen.has(r.id))];
      });
      cursorRef.current = page.nextCursor;
      setHasMore(page.nextCursor !== null);
    } finally {
      loadingRef.current = false;
      setLoadingMore(false);
    }
  }, []);

  const getCached = useCallback(
    (id: string) => realRequests.find((request) => request.id === id),
    [realRequests],
  );

  const fetchById = useCallback(
    async (id: string) => {
      const cached = realRequests.find((request) => request.id === id);
      if (cached) return cached;
      return fetchRequestById(id);
    },
    [realRequests],
  );

  const addRequest = useCallback(
    async (input: CreateRealRequestInput, authorProfile: UserProfile) => {
      if (!user) throw new Error(t("request.loginRequiredToPublish"));
      const request = await createRealRequest(input, user.id, authorProfile);
      if (!request.isDraft) setRealRequests((prev) => [request, ...prev]);
      return request;
    },
    [user, t],
  );

  const updateRequest = useCallback(
    async (id: string, input: UpdateRealRequestInput) => {
      if (!user) throw new Error(t("request.loginRequiredToPublish"));
      const request = await updateRealRequest(id, user.id, input);
      setRealRequests((prev) => {
        if (prev.some((r) => r.id === id)) return prev.map((r) => (r.id === id ? request : r));
        return input.publish ? [request, ...prev] : prev;
      });
      return request;
    },
    [user, t],
  );

  const updateStatus = useCallback(async (id: string, status: Extract<PromptRequestStatus, "open" | "closed">) => {
    await updateRealRequestStatus(id, status);
    setRealRequests((prev) => prev.map((request) => (request.id === id ? { ...request, status } : request)));
  }, []);

  const deleteRequest = useCallback(async (id: string) => {
    await deleteRealRequest(id);
    setRealRequests((prev) => prev.filter((request) => request.id !== id));
  }, []);

  const removeFromCache = useCallback((id: string) => {
    setRealRequests((prev) => prev.filter((request) => request.id !== id));
  }, []);

  const selectResponse = useCallback(async (id: string, promptId: string | null, note?: string | null) => {
    const result = await selectRealRequestResponse(id, promptId, note);
    setRealRequests((prev) =>
      prev.map((request) =>
        request.id === id
          ? { ...request, selectedResponsePromptId: result.selectedResponsePromptId, selectionNote: result.selectionNote, status: result.status }
          : request,
      ),
    );
    // Liste önbelleğinde olmayan istek (doğrudan bağlantıyla açılan sayfa) da sonucu görsün diye çağırana da verilir.
    return result;
  }, []);

  const value = useMemo(
    () => ({
      realRequests,
      loading,
      ensureLoaded,
      hasMore,
      loadingMore,
      loadMore,
      getCached,
      fetchById,
      addRequest,
      updateRequest,
      updateStatus,
      deleteRequest,
      removeFromCache,
      selectResponse,
    }),
    [
      realRequests,
      loading,
      ensureLoaded,
      hasMore,
      loadingMore,
      loadMore,
      getCached,
      fetchById,
      addRequest,
      updateRequest,
      updateStatus,
      deleteRequest,
      removeFromCache,
      selectResponse,
    ],
  );

  return <RealRequestsContext.Provider value={value}>{children}</RealRequestsContext.Provider>;
}

export function useRealRequests() {
  const ctx = useContext(RealRequestsContext);
  if (!ctx) throw new Error("useRealRequests must be used within a RealRequestsProvider");
  return ctx;
}

/** Same as `useRealRequests`, for a screen that shows the request LIST: it also starts the (lazy) first-page fetch. */
export function useRealRequestsList() {
  const ctx = useRealRequests();
  const { ensureLoaded } = ctx;
  useEffect(() => {
    ensureLoaded();
  }, [ensureLoaded]);
  return ctx;
}
