"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeft } from "@/components/icons/arrow-left";
import { CircleCheck } from "@/components/icons/circle-check";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/auth-provider";
import { ResponsePickerDialog } from "@/features/requests/response-picker-dialog";
import { useRealRequests } from "@/features/requests/real-requests-provider";
import { useTranslation } from "@/lib/i18n/language-provider";
import { requestHref } from "@/lib/utils";
import type { Prompt, PromptRequest } from "@/types";
import type { ReadySide } from "./use-compare-sides";

/**
 * Karşılaştırma bir istek sayfasından açıldıysa (`?req=`; docs/history/497-*): "İsteğe dön" bağlantısı ve — istek sahibine, iki yanıt da o isteğin
 * yanıtıysa — her yanıt için "Bunu seç". Seçim aynı onay penceresiyle (not dahil) ve aynı sunucu yolundan (`select_request_response`) yapılır; istek
 * okunamazsa ya da yanıtlar başka bir isteğe aitse yalnız dönüş bağlantısı kalır (sayfa bunun dışında normal çalışır).
 */
export function RequestCompareContext({ requestId, sides }: { requestId: string; sides: (ReadySide | null)[] }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { fetchById, getCached, selectResponse } = useRealRequests();
  const [request, setRequest] = useState<PromptRequest | null>(() => getCached(requestId) ?? null);
  const [target, setTarget] = useState<Prompt | null>(null);

  useEffect(() => {
    if (request) return;
    let cancelled = false;
    fetchById(requestId).then((found) => {
      if (!cancelled) setRequest(found);
    });
    return () => {
      cancelled = true;
    };
  }, [fetchById, request, requestId]);

  // Seçim sonrası önbellekteki güncel istek (seçili yanıt/not) kullanılır.
  const live = request && getCached(requestId) ? getCached(requestId)! : request;
  const isOwner = Boolean(user && live && live.author.id === user.id);
  const picks = sides.filter((side): side is ReadySide => Boolean(side)).filter((side) => side.prompt.origin.type === "request-response" && side.prompt.origin.requestId === requestId);

  return (
    <div className="space-y-3" data-compare-request-context="">
      <Link href={requestHref({ id: requestId })} className="inline-flex items-center gap-1.5 text-label font-semibold text-text-secondary hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus">
        <ArrowLeft size={16} aria-hidden />
        {live ? `${t("cmp.fromRequest")} · ${live.title}` : t("cmp.fromRequest")}
      </Link>
      {isOwner && live && picks.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {picks.map((side) => {
            const picked = live.selectedResponsePromptId === side.prompt.id;
            return (
              <Button key={side.prompt.id} type="button" variant={picked ? "outline" : "secondary"} size="sm" disabled={picked} onClick={() => setTarget(side.prompt)} data-compare-pick-response={side.prompt.id}>
                <CircleCheck size={16} aria-hidden />
                {picked ? t("cmp.pickedThis") : `${t("cmp.pickThis")} · ${side.prompt.title}`}
              </Button>
            );
          })}
        </div>
      )}
      {target && live && (
        <ResponsePickerDialog
          prompt={target}
          mode={live.selectedResponsePromptId ? "change" : "pick"}
          onConfirm={async (note) => {
            const result = await selectResponse(live.id, target.id, note);
            setRequest((prev) => (prev ? { ...prev, ...result } : prev));
            setTarget(null);
          }}
          onCancel={() => setTarget(null)}
        />
      )}
    </div>
  );
}
