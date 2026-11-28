"use client";

import { useState } from "react";
import { ArrowUpRight } from "@/components/icons/arrow-up-right";
import { Hash } from "@/components/icons/hash";
import { Lock } from "@/components/icons/lock";
import { Pin } from "@/components/icons/pin";
import { Search } from "@/components/icons/search";
import { Star } from "@/components/icons/star";
import { ConfirmDialog } from "@/features/groups/confirm-dialog";
import { InfoCard, InfoFacts, InfoIdentity, InfoPanelShell, InfoRow } from "@/features/messages/info-panel-kit";
import { NOTIFY_CHANNEL_HINT, NOTIFY_PICK_LABEL, NotifyInheritBanner, NotifyMuteFor, NotifySection } from "@/features/notify/notify-section";
import { channelDefaultLevel, channelPickOf, muteUntilFromHours, pickToServer, type NotifyPick } from "@/lib/notify-standard";
import { useTranslation } from "@/lib/i18n/language-provider";
import { archiveTeamChannel, deleteTeamChannel, muteChannelUntil, setChannelNotify, setTeamMute, type TeamActionError, type TeamChannel, type TeamSummary } from "@/lib/supabase/teams";
import { teamRoleCan } from "@/lib/teams";
import { cn } from "@/lib/utils";
import { InlineAlert } from "@/components/ui/inline-alert";

/**
 * Kanal bilgisi (docs/history/353-*; tam ekran panel: docs/history/489-*): Topluluk/Ekip bilgisiyle AYNI iskelet (`InfoPanelShell` — telefonda tam ekran, geniş ekranda sağdan panel).
 * A kimlik · B kim görür/yazar/üyeler/çevrimiçi · C bildirimler (dört seçenek + süreli sessiz + miras bandı) · D sabit · yıldızlı · ara · E Ekip bilgisi · F yönetim (Düzenle · Arşivle · Sil).
 * Yetkiyi yalnızca gizlemek yetmez: her işlem sunucuda yeniden yetkilendirilir.
 */
export function ChannelInfoSheet({
  team,
  channel,
  summary,
  projectRole,
  onlineCount,
  pinnedCount,
  starredCount,
  onShowPinned,
  onSearch,
  onOpenTeamInfo,
  onEdit,
  onClose,
  onChanged,
  onGone,
}: {
  team: { id: string; slug: string; name: string };
  channel: TeamChannel;
  summary: TeamSummary | null;
  /** Proje kanallarında çağıranın projedeki rolü: "lead" kanalı yönetir (ekip kanalında ekip yeteneği geçerlidir). */
  projectRole?: string | null;
  onlineCount: number;
  pinnedCount: number;
  starredCount: number;
  onShowPinned: () => void;
  onSearch: () => void;
  /** E bölümü: üst düzey bilgiye (Ekip bilgisi) geçiş. */
  onOpenTeamInfo: () => void;
  /** F bölümü "Düzenle": kanal ayarı penceresi sohbet ekranında açılır (Sohbet sekmesi kalktı, docs/history/488-*). */
  onEdit: () => void;
  onClose: () => void;
  /** Bildirim düzeyi/ayar değişti: üst bileşen kanal listesini yeniden okur. */
  onChanged: () => void;
  /** Kanal arşivlendi/silindi: sohbet başka bir kanala (ya da listeye) geçer. */
  onGone: () => void;
}) {
  const { t } = useTranslation();
  const [confirm, setConfirm] = useState<"archive" | "delete" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Proje kanalını proje lideri, ekip kanalını `manage_channels` yetkisi olan yönetir; sunucu her işlemde yeniden denetler.
  const canManage = channel.projectId ? projectRole === "lead" : teamRoleCan(summary?.myRole, "manage_channels");
  const locked = channel.isDefault || channel.projectMain === true;
  const inherited = channel.muteScope === "team" || channel.muteScope === "project" ? channel.muteScope : null;
  const seesKey = channel.mode === "private" ? "tm.chan.seesPrivate" : channel.mode === "project" ? "tp.chat.seesProject" : channel.mode === "space" ? "tm.chan.seesSpace" : "tm.chan.seesAll";

  async function run(action: () => Promise<void>, after: () => void) {
    setBusy(true);
    setError(null);
    try {
      await action();
      setConfirm(null);
      after();
    } catch (e) {
      setError((e as TeamActionError).message ?? t("tm.error.generic"));
    } finally {
      setBusy(false);
    }
  }

  const buttonClass = "flex h-11 flex-1 items-center justify-center rounded-sm border border-border text-small font-semibold text-text hover:bg-surface-soft disabled:opacity-50";

  return (
    <>
      <InfoPanelShell title={channel.name} titleId="channel-info-title" onClose={busy ? () => undefined : onClose} attrs={{ "data-channel-info": "" }}>
        <InfoIdentity
          media={
            <span className={cn("grid h-[104px] w-[104px] place-items-center rounded-xl", channel.mode === "private" ? "bg-warning-soft text-warning" : "bg-primary-soft text-primary-text")} aria-hidden>
              {channel.mode === "private" ? <Lock size={40} /> : <Hash size={40} />}
            </span>
          }
          name={channel.name}
          sub={t("tm.chan.title", { team: team.name })}
          description={channel.description || t("tm.chan.noDescription")}
        />

        <InfoFacts
          data-info-facts=""
          facts={[
            [t("tm.chan.whoSees"), t(seesKey)],
            [t("tm.chan.whoPosts"), channel.postingPolicy === "admins" ? t(channel.projectId ? "th.newChannel.postingLeads" : "tm.chan.postsAdmins") : t("tm.chan.postsAll")],
            [t("tm.chan.members"), t("tm.chat.memberCount", { count: channel.memberCount })],
            [t("tm.chan.online"), t("tm.chat.memberCount", { count: onlineCount })],
          ]}
        />

        <InfoCard>
          <div className="px-4 py-4">
            <NotifySection<NotifyPick>
              testId="channel"
              heading={t("th.notify.heading")}
              value={channelPickOf(channel.myNotifyLevel, channel.notifyLevel, channelDefaultLevel(channel.teamChatLevel, channel.notifyDefault))}
              disabled={busy}
              onChange={(next) => void run(() => setChannelNotify(channel.id, pickToServer(next)), onChanged)}
              mute={<NotifyMuteFor testId="channel" until={channel.mutedUntil} busy={busy} onPick={(h) => void run(() => muteChannelUntil(channel.id, muteUntilFromHours(h)), onChanged)} onClear={() => void run(() => muteChannelUntil(channel.id, null), onChanged)} />}
              banner={inherited ? <NotifyInheritBanner scope={inherited} busy={busy} onUnmute={() => void run(() => setTeamMute(team.id, inherited === "project" ? (channel.projectId ?? null) : null, false), onChanged)} /> : undefined}
              items={[
                { key: "default", description: t("notify.default.channel", { level: t(NOTIFY_PICK_LABEL[channelDefaultLevel(channel.teamChatLevel, channel.notifyDefault)]) }) },
                { key: "all", description: t(NOTIFY_CHANNEL_HINT.all) },
                { key: "mentions", description: t(NOTIFY_CHANNEL_HINT.mentions) },
                { key: "none", description: t(NOTIFY_CHANNEL_HINT.none) },
              ]}
            />
          </div>
        </InfoCard>

        <InfoCard>
          <InfoRow icon={<Pin size={20} />} onClick={pinnedCount > 0 ? onShowPinned : undefined} value={pinnedCount > 0 ? pinnedCount : t("messages.contact.none")} testId="pinned" attrs={{ "data-channel-info-row": "pinned" }}>
            {t("tm.chan.pinned")}
          </InfoRow>
          <InfoRow icon={<Star size={20} />} href="/messages/starred" value={starredCount > 0 ? starredCount : t("messages.contact.none")} testId="starred" attrs={{ "data-channel-info-row": "starred" }}>
            {t("messages.contact.starred")}
          </InfoRow>
          <InfoRow icon={<Search size={20} />} onClick={onSearch} testId="search" attrs={{ "data-channel-info-row": "search" }}>
            {t("tm.chan.search")}
          </InfoRow>
          <InfoRow icon={<ArrowUpRight size={20} />} onClick={onOpenTeamInfo} testId="team" attrs={{ "data-channel-info-row": "team" }}>
            {t("tm.info.title")}
          </InfoRow>
        </InfoCard>

        {canManage && (
          <div className="mx-4 mt-3 space-y-2" data-channel-admin>
            <p className="px-2 text-caption font-semibold text-text-muted">{t("tm.chan.adminHeading")}</p>
            <div className="flex gap-2">
              <button type="button" onClick={onEdit} data-channel-edit className={buttonClass}>
                {t("tm.chan.edit")}
              </button>
              {!locked && (
                <button type="button" data-channel-archive onClick={() => setConfirm("archive")} className={buttonClass}>
                  {t("tm.chan.archive")}
                </button>
              )}
              {!locked && (
                <button type="button" data-channel-delete onClick={() => setConfirm("delete")} className="flex h-11 flex-1 items-center justify-center rounded-sm border border-danger/40 text-small font-semibold text-danger hover:bg-danger-soft">
                  {t("tm.chan.delete")}
                </button>
              )}
            </div>
          </div>
        )}
        {error && !confirm && <InlineAlert className="mx-4 mt-3">{error}</InlineAlert>}
      </InfoPanelShell>

      {confirm && (
        <ConfirmDialog
          id="channel-confirm-title"
          overLayers
          title={t(confirm === "archive" ? "tm.chan.archiveTitle" : "tm.chan.deleteTitle", { name: channel.name })}
          body={t(confirm === "archive" ? "tm.chan.archiveBody" : "tm.chan.deleteBody")}
          confirmLabel={t(confirm === "archive" ? "tm.chan.archive" : "tm.chan.delete")}
          danger={confirm === "delete"}
          busy={busy}
          error={error}
          onCancel={() => setConfirm(null)}
          onConfirm={() => void run(() => (confirm === "archive" ? archiveTeamChannel(channel.id, true) : deleteTeamChannel(channel.id)), onGone)}
        />
      )}
    </>
  );
}
