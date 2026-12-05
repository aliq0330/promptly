"use client";

import { Suspense } from "react";
import { PageContainer } from "@/components/ui/page-header";
import { DiscoverFeed } from "@/features/feed/discover-feed";
import { useWeeklyStats } from "@/features/feed/discover-weekly-stats";
import { useTranslation } from "@/lib/i18n/language-provider";
import { formatCount, cn } from "@/lib/utils";
import { usePhoneDuplicateClass } from "@/components/layout/phone-title";

export default function DiscoverPage() {
  const { t } = useTranslation();
  const stats = useWeeklyStats();
  const duplicate = usePhoneDuplicateClass(t("nav.discover"));
  // docs/history/451-*: a visible editorial title with this week's real numbers (the sentence is left out until they arrive or if none).
  return (
    <PageContainer>
      <header className="mb-3 sm:mb-6 sm:pt-4">
        <h1 className={cn("font-display text-display font-extrabold text-text", duplicate)}>{t("nav.discover")}</h1>
        <p className="mt-1 text-body text-text-secondary md:min-h-6">
          {stats && stats.prompts + stats.workflows + stats.skills > 0
            ? t("discover.hero.stats", { prompts: formatCount(stats.prompts), workflows: formatCount(stats.workflows), skills: formatCount(stats.skills) })
            : null}
        </p>
      </header>
      <Suspense fallback={null}>
        <DiscoverFeed />
      </Suspense>
    </PageContainer>
  );
}
