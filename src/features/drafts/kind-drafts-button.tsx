"use client";

import { useCallback } from "react";
import { DraftsButton } from "./drafts-button";
import { BULK_PUBLISH_KINDS, deleteDraft, fetchDraftDetails, fetchOwnDrafts, publishDrafts, type DraftKind } from "@/lib/supabase/drafts";

/** The "Taslaklar" header entry for one content type — see DraftsButton. */
export function KindDraftsButton({ kind, compact = false }: { kind: DraftKind; compact?: boolean }) {
  const load = useCallback((userId: string) => fetchOwnDrafts(kind, userId), [kind]);
  const onDelete = useCallback((id: string) => deleteDraft(kind, id), [kind]);
  const loadDetails = useCallback((ids: string[]) => fetchDraftDetails(kind, ids), [kind]);
  const onPublish = useCallback((ids: string[]) => publishDrafts(kind, ids), [kind]);
  return <DraftsButton load={load} onDelete={onDelete} loadDetails={loadDetails} onPublish={BULK_PUBLISH_KINDS.includes(kind) ? onPublish : undefined} kind={kind} compact={compact} />;
}
