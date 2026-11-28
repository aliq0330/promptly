"use client";

import { useCallback, useEffect, useState } from "react";
import { ChoiceGroup } from "@/components/ui/choice-group";
import { useAsyncAction } from "@/features/groups/use-async-action";
import { useTeamMutes } from "@/features/teams/team-chat-data";
import { NotifyMuteFor } from "@/features/notify/notify-section";
import { useTranslation } from "@/lib/i18n/language-provider";
import { isTemporarilyMuted, muteUntilIso, NOTIFY_LEVELS } from "@/lib/communities";
import { muteUntilFromHours, type NotifyChatLevel } from "@/lib/notify-standard";
import { fetchMyCommunityMembership, setCommunityNotifyPrefs, type MyCommunityMembership } from "@/lib/supabase/communities";
import { setCommunityChatLevel } from "@/lib/supabase/community-rooms";
import { fetchTeamPrefs, setTeamChatLevel, setTeamHubLevel } from "@/lib/supabase/teams";
import type { CommunityNotifyLevel } from "@/types";

/**
 * "Bildirimler" kartı (C bölümü, docs/history/488-*): Topluluk bilgisi ile Ekip bilgisi AYNI kartı gösterir — merkez düzeyi (Tümü · Yalnız önemli · Sessiz),
 * "Tüm sohbetler" düzeyi (Tüm mesajlar · Bahsetmeler · Sessiz) ve geçici sessize alma. Kademe kuralları docs/history/485-*, 486-*, 487-*'dedir;
 * bu dosya yalnız arayüzü kurar, sunucu çağrıları mevcut RPC'lerdir (`set_team_hub_level`, `set_team_chat_level`, `set_community_chat_level`, topluluk üyelik satırı).
 * Oda/kanal bilgisindeki dört seçenekli bölüm (`NotifySection`) bunun bir alt kademesidir.
 */

const CHAT_OPTIONS = [
  { key: "all", label: "notify.level.all" },
  { key: "mentions", label: "notify.level.mentions" },
  { key: "none", label: "notify.level.none" },
] as const;

type HubPick = "all" | "important" | "none";

/** Ekip: merkez + tüm ekip sohbetleri + geçici sessiz. Ekibin her kanalına tek tek yazmaz (eski toplu segment kalktı). */
export function TeamNotifyCard({ teamId, onChanged }: { teamId: string; onChanged?: () => void }) {
  const { t } = useTranslation();
  const action = useAsyncAction();
  const mutes = useTeamMutes(teamId, onChanged);
  const [chatLevel, setChatLevel] = useState<NotifyChatLevel | null>(null);
  const [hubLevel, setHubLevel] = useState<"all" | "important" | null>(null);
  useEffect(() => {
    let alive = true;
    void fetchTeamPrefs(teamId).then(
      (prefs) => {
        if (!alive) return;
        setChatLevel(prefs.chatLevel);
        setHubLevel(prefs.hubLevel);
      },
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, [teamId]);
  const busy = mutes.busy || !mutes.loaded || action.busy;
  const hubValue: HubPick = mutes.teamMuted ? "none" : (hubLevel ?? "all");

  return (
    <div className="space-y-3 px-4 py-4" data-notify-card="team">
      <h3 className="font-display text-body font-bold text-text">{t("tm.info.notifications")}</h3>
      <div className="space-y-1.5">
        <p className="text-caption font-semibold text-text-muted">{t("notify.section.team")}</p>
        <ChoiceGroup<HubPick>
          variant="segmented"
          ariaLabel={t("notify.section.team")}
          testId="team-notify-hub"
          value={hubValue}
          disabled={busy}
          onChange={(next) =>
            void action.run(async () => {
              await setTeamHubLevel(teamId, next);
              setHubLevel(next === "important" ? "important" : null);
              await mutes.refresh();
              onChanged?.();
              return true;
            })
          }
          options={[
            { key: "all", label: t("notify.hub.all") },
            { key: "important", label: t("notify.hub.important") },
            { key: "none", label: t("notify.level.none") },
          ]}
        />
        <p className="text-caption text-text-muted">{mutes.teamMuted ? t("ay.notify.muteTeamDesc") : t(hubLevel === "important" ? "notify.hub.hint.important" : "notify.hub.hint.all")}</p>
      </div>
      <div className="space-y-1.5">
        <p className="text-caption font-semibold text-text-muted">{t("notify.chats.team")}</p>
        <ChoiceGroup<NotifyChatLevel>
          variant="segmented"
          ariaLabel={t("notify.chats.team")}
          testId="team-notify-chats"
          value={chatLevel}
          disabled={busy}
          onChange={(next) =>
            void action.run(async () => {
              const before = chatLevel;
              setChatLevel(next);
              try {
                await setTeamChatLevel(teamId, next);
                onChanged?.();
              } catch (err) {
                setChatLevel(before);
                throw err;
              }
              return true;
            })
          }
          options={CHAT_OPTIONS.map((option) => ({ key: option.key, label: t(option.label) }))}
        />
        <p className="text-caption text-text-muted">{t("notify.chats.teamHint")}</p>
      </div>
      <NotifyMuteFor
        testId="team"
        until={mutes.teamUntil}
        busy={busy}
        hint={t("notify.muteFor.team")}
        onPick={(hours) => void mutes.muteFor(null, muteUntilFromHours(hours))}
        onClear={() => void mutes.muteFor(null, null)}
      />
      {(mutes.error || action.error) && (
        <p role="alert" className="text-caption text-danger">
          {mutes.error ?? action.error}
        </p>
      )}
    </div>
  );
}

/**
 * Topluluk: merkez (üyelik satırım) + tüm topluluk sohbetleri + geçici sessiz. "Tüm sohbetler"in Sessiz'i sohbetin `muted_at` işaretidir;
 * `chatMuted`/`onChatMutedChange` bilgi sayfasındaki konuşma durumunu ve listeyi birlikte güncellemek içindir.
 */
export function CommunityNotifyCard({
  groupId,
  userId,
  chatMuted,
  onChatMutedChange,
}: {
  groupId: string;
  userId: string;
  chatMuted: boolean;
  onChatMutedChange: (mutedAt: string | null) => void;
}) {
  const { t } = useTranslation();
  const action = useAsyncAction();
  const [membership, setMembership] = useState<MyCommunityMembership | null>(null);
  const [loaded, setLoaded] = useState(false);
  const load = useCallback(async () => {
    try {
      setMembership(await fetchMyCommunityMembership(groupId, userId));
    } catch {
      setMembership(null);
    } finally {
      setLoaded(true);
    }
  }, [groupId, userId]);
  useEffect(() => {
    let alive = true;
    void fetchMyCommunityMembership(groupId, userId).then(
      (row) => alive && setMembership(row),
      () => alive && setMembership(null),
    ).finally(() => alive && setLoaded(true));
    return () => {
      alive = false;
    };
  }, [groupId, userId]);

  const level: CommunityNotifyLevel = membership?.notifyLevel ?? "all";
  const mutedUntil = membership && isTemporarilyMuted(membership.notifyMutedUntil) ? membership.notifyMutedUntil : null;
  const busy = action.busy || !loaded;

  async function saveHub(next: CommunityNotifyLevel, until: string | null) {
    await action.run(async () => {
      await setCommunityNotifyPrefs(groupId, userId, next, until);
      await load();
      return true;
    });
  }

  return (
    <div className="space-y-3 px-4 py-4" data-notify-card="community">
      <h3 className="font-display text-body font-bold text-text">{t("tm.info.notifications")}</h3>
      <div className="space-y-1.5">
        <p className="text-caption font-semibold text-text-muted">{t("notify.section.community")}</p>
        <ChoiceGroup<CommunityNotifyLevel>
          variant="segmented"
          ariaLabel={t("notify.section.community")}
          testId="community-notify-hub"
          value={level}
          disabled={busy}
          onChange={(next) => void saveHub(next, null)}
          options={NOTIFY_LEVELS.map((value) => ({ key: value, label: t(`communities.notify.level.${value}`) }))}
        />
        <p className="text-caption text-text-muted">{t(`ay.prefs.level.${level}Help` as const)}</p>
      </div>
      <div className="space-y-1.5">
        <p className="text-caption font-semibold text-text-muted">{t("notify.chats.community")}</p>
        <ChoiceGroup<NotifyChatLevel>
          variant="segmented"
          ariaLabel={t("notify.chats.community")}
          testId="community-notify-chats"
          value={chatMuted ? "none" : (membership?.chatNotifyLevel ?? "mentions")}
          disabled={busy}
          onChange={(next) =>
            void action.run(async () => {
              await setCommunityChatLevel(groupId, next);
              onChatMutedChange(next === "none" ? new Date().toISOString() : null);
              await load();
              return true;
            })
          }
          options={CHAT_OPTIONS.map((option) => ({ key: option.key, label: t(option.label) }))}
        />
        <p className="text-caption text-text-muted">{t("notify.chats.communityHint")}</p>
      </div>
      <NotifyMuteFor
        testId="community"
        until={mutedUntil}
        busy={busy}
        hint={t("notify.muteFor.community")}
        onPick={(hours) => void saveHub(level, muteUntilIso(hours))}
        onClear={() => void saveHub(level, null)}
      />
      {action.error && (
        <p role="alert" className="text-caption text-danger">
          {action.error}
        </p>
      )}
    </div>
  );
}
