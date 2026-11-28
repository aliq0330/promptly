"use client";

import { useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslation } from "@/lib/i18n/language-provider";
import { listTeamChannels } from "@/lib/supabase/teams";
import { teamHubHref } from "@/lib/team-chat";
import type { TeamCtx } from "./team-page";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Eski `/teams/local?tab=chat[&channel=]` adresleri (docs/history/488-*): ekip sayfasındaki Sohbet sekmesi kalktı, ekip sohbeti tek yerde — Mesajlar çalışma alanındaki
 * ekip kanal listesi + sohbet. Bu bileşen eski bağlantıyı (bildirim, paylaşılmış adres, yer imi) o sayfaya taşır; `channel` kimlik ya da ekip kanalı adıdır.
 */
export function TeamChatRedirect({ ctx }: { ctx: TeamCtx }) {
  const { t } = useTranslation();
  const router = useRouter();
  const params = useSearchParams();
  const wanted = params.get("channel");
  const teamId = ctx.team.id;
  useEffect(() => {
    let alive = true;
    void (async () => {
      let openId: string | null = null;
      if (wanted) {
        if (UUID.test(wanted)) openId = wanted;
        else {
          const rows = await listTeamChannels(teamId).catch(() => []);
          openId = rows.find((channel) => !channel.projectId && !channel.archivedAt && channel.name === wanted)?.id ?? null;
        }
      }
      if (alive) router.replace(teamHubHref(teamId, null, openId));
    })();
    return () => {
      alive = false;
    };
  }, [router, teamId, wanted]);
  return <p className="py-10 text-center text-small text-text-muted">{t("common.loading")}</p>;
}
