"use client";

import { RequestGlyph } from "@/components/icons/request-glyph";
import { EmptyState } from "@/components/ui/empty-state";
import { useTranslation } from "@/lib/i18n/language-provider";
import { RequestCard } from "./request-card";
import type { PromptRequest } from "@/types";
import { Reveal } from "@/components/ui/reveal";
import { CONTENT_GRID_ITEM_CLASS, ContentGrid } from "@/features/content/content-card";

export function RequestList({ requests }: { requests: PromptRequest[] }) {
  const { t } = useTranslation();
  if (requests.length === 0) {
    return (
      <EmptyState
        icon={RequestGlyph}
        scene="requests"
        title={t("request.emptyListTitle")}
        description={t("request.emptyListBody")}
        action={{ label: t("create.requestTitle"), href: "/requests/new" }}
      />
    );
  }

  return (
    <ContentGrid>
      {requests.map((request, index) => (
        <Reveal key={request.id} index={index} className={CONTENT_GRID_ITEM_CLASS}>
          <RequestCard request={request} />
        </Reveal>
      ))}
    </ContentGrid>
  );
}
