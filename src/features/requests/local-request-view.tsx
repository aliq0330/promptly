"use client";

import { DISCOVER_SECTION_HREF } from "@/lib/list-routes";
import { DetailSkeleton } from "@/components/ui/detail-skeleton";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { RequestDetailView } from "./request-detail-view";
import { useRealRequests } from "./real-requests-provider";
import { useTeamContentRedirect } from "@/features/teams/file/team-return";
import { useTranslation } from "@/lib/i18n/language-provider";
import type { PromptRequest } from "@/types";

/**
 * Client-rendered request detail — every request is a real Supabase row
 * now (CLAUDE.md's mock-data removal), so this looks it up client-side by a
 * `?id=` query param: a cache hit from `RealRequestsProvider`'s recent
 * batch, or a live fetch otherwise. See `requestHref()` in lib/utils.ts.
 */
export function LocalRequestView() {
  const { t } = useTranslation();
  const searchParams = useSearchParams();
  const id = searchParams.get("id");
  const { getCached, fetchById } = useRealRequests();

  const cachedRequest = id ? getCached(id) : undefined;

  const [fetchedRequest, setFetchedRequest] = useState<PromptRequest | null>(null);
  const [checkedRemote, setCheckedRemote] = useState(false);

  useEffect(() => {
    let cancelled = false;

    if (!id || cachedRequest) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- already cached, nothing async to wait on
      setCheckedRemote(true);
      return;
    }

    setCheckedRemote(false);
    fetchById(id).then((request) => {
      if (!cancelled) {
        setFetchedRequest(request);
        setCheckedRemote(true);
      }
    });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, Boolean(cachedRequest)]);

  const request = cachedRequest ?? fetchedRequest ?? undefined;
  // Ekibe özgü içeriğin kendi sayfası yok: ekip dosyasındaki öğeye yönlenir (docs/history/376-*).
  const teamRedirecting = useTeamContentRedirect("request", request?.teamFileId ? request.id : null);

  if ((!request && !checkedRemote) || teamRedirecting) {
    return <DetailSkeleton />;
  }

  if (!request) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center">
        <h1 className="mb-2 text-h2 font-bold text-text">{t("request.requestNotFound")}</h1>
        <p className="mb-4 text-small text-text-muted">
          {t("request.notFoundBody")}
        </p>
        <Link
          href={DISCOVER_SECTION_HREF.requests}
          className="inline-flex h-9 items-center rounded-sm border border-border px-4 text-small font-medium text-text hover:bg-accent-surface"
        >
          {t("request.backToRequests")}
        </Link>
      </div>
    );
  }

  if (request.deletedAt) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center">
        <h1 className="mb-2 text-h2 font-bold text-text">{t("request.thisRequestDeletedTitle")}</h1>
        <p className="mb-4 text-small text-text-muted">
          {t("request.deletedButRepliesVisibleBody")}
        </p>
        <Link
          href={DISCOVER_SECTION_HREF.requests}
          className="inline-flex h-9 items-center rounded-sm border border-border px-4 text-small font-medium text-text hover:bg-accent-surface"
        >
          {t("request.backToRequests")}
        </Link>
      </div>
    );
  }

  return <RequestDetailView request={request} />;
}
