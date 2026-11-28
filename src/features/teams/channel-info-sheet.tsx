"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight } from "@/components/icons/arrow-up-right";
import { Hash } from "@/components/icons/hash";
import { Lock } from "@/components/icons/lock";
import { Pin } from "@/components/icons/pin";
import { Search } from "@/components/icons/search";
import { Star } from "@/components/icons/star";
import { X } from "@/components/icons/x";
import { Modal } from "@/components/ui/modal";
import { ConfirmDialog } from "@/features/groups/confirm-dialog";
import { NOTIFY_CHANNEL_HINT, NOTIFY_PICK_LABEL, NotifyInheritBanner, NotifyMuteFor, NotifySection } from "@/features/notify/notify-section";
import { channelDefaultLevel, channelPickOf, muteUntilFromHours, pickToServer, type NotifyPick } from "@/lib/notify-standard";
import { useTranslation } from "@/lib/i18n/language-provider";
import { archiveTeamChannel, deleteTeamChannel, muteChannelUntil, setChannelNotify, setTeamMute, type TeamActionError, type TeamChannel, type TeamSummary } from "@/lib/supabase/teams";
import { teamRoleCan } from "@/lib/teams";
import { cn } from "@/lib/utils";
import { InlineAlert } from "@/components/ui/inline-alert";
import { DialogShell } from "@/components/ui/dialog-shell";

/**
 * Kanal bilgisi (Yön A, mockup "Ekip 4", docs/history/353-*): ekip sohbetinin ⋮ menüsünden ya da bilgi sayfasındaki kanal satırından açılan alttan sayfa.
 * Kim görür · Kim yazar · Üyeler · Çevrimiçi, bu kanaldaki bildirim düzeyi, sabit mesajlar · ara · ekip sayfası ve (kanal yönetimi yetkisine) Düzenle · Arşivle · Sil.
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

  const facts: [string, string][] = [
    [t("tm.chan.whoSees"), t(seesKey)],
    [t("tm.chan.whoPosts"), channel.postingPolicy === "admins" ? t(channel.projectId ? "th.newChannel.postingLeads" : "tm.chan.postsAdmins") : t("tm.chan.postsAll")],
    [t("tm.chan.members"), t("tm.chat.memberCount", { count: channel.memberCount })],
    [t("tm.chan.online"), t("tm.chat.memberCount", { count: onlineCount })],
  ];
  const rows: { key: string; label: string; hint?: string; icon: React.ReactNode; onClick?: () => void; href?: string; disabled?: boolean; tone?: string }[] = [
    { key: "pinned", label: t("tm.chan.pinned"), hint: String(pinnedCount), icon: <Pin size={20} />, onClick: pinnedCount > 0 ? onShowPinned : undefined, disabled: pinnedCount === 0 },
    { key: "starred", label: t("messages.contact.starred"), hint: String(starredCount), icon: <Star size={20} />, href: "/messages/starred" },
    { key: "search", label: t("tm.chan.search"), icon: <Search size={20} />, onClick: onSearch },
    { key: "team", label: t("tm.info.title"), icon: <ArrowUpRight size={20} />, onClick: onOpenTeamInfo, tone: "text-primary-text" },
  ];

  return (
    <>
      <Modal onClose={busy ? () => undefined : onClose} labelledBy="channel-info-title">
        <DialogShell data-channel-info className="flex max-h-[85dvh] w-full max-w-md flex-col rounded-t-xl border border-border-soft bg-surface shadow-pop sm:rounded-lg">
          <div className="flex shrink-0 items-center gap-3 px-5 pb-2 pt-5">
            <span className={cn("grid h-11 w-11 shrink-0 place-items-center rounded-lg", channel.mode === "private" ? "bg-warning-soft text-warning" : "bg-primary-soft text-primary-text")} aria-hidden>
              {channel.mode === "private" ? <Lock size={20} /> : <Hash size={20} />}
            </span>
            <div className="min-w-0 flex-1 leading-tight">
              <h2 id="channel-info-title" className="truncate font-display text-h3 font-bold text-text">
                {channel.name}
              </h2>
              <p className="truncate text-small text-text-muted">{t("tm.chan.title", { team: team.name })}</p>
            </div>
            <button type="button" onClick={onClose} aria-label={t("common.close")} className="grid h-9 w-9 shrink-0 place-items-center rounded-sm bg-surface-soft text-text-secondary hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus">
              <X size={20} aria-hidden />
            </button>
          </div>

          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 pb-4">
            <p className="text-small leading-relaxed text-text-secondary">{channel.description || t("tm.chan.noDescription")}</p>

            <dl className="overflow-hidden rounded-lg border border-border-soft">
              {facts.map(([label, value]) => (
                <div key={label} className="flex items-baseline justify-between gap-3 border-b border-border-soft px-4 py-2.5 text-small last:border-b-0">
                  <dt className="text-text-muted">{label}</dt>
                  <dd className="text-right font-semibold text-text">{value}</dd>
                </div>
              ))}
            </dl>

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

            <div className="overflow-hidden rounded-lg border border-border-soft">
              {rows.map((row) => {
                const inner = (
                  <>
                    <span className={cn("shrink-0", row.tone ?? "text-text")} aria-hidden>
                      {row.icon}
                    </span>
                    <span className={cn("min-w-0 flex-1 text-small font-semibold", row.tone ?? "text-text")}>{row.label}</span>
                    {row.hint && <span className="text-small text-text-muted">{row.hint}</span>}
                  </>
                );
                const cls = "flex min-h-12 w-full items-center gap-3 border-b border-border-soft px-4 text-left last:border-b-0 hover:bg-surface-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus disabled:opacity-50";
                return row.href ? (
                  <Link key={row.key} href={row.href} data-channel-info-row={row.key} className={cls}>
                    {inner}
                  </Link>
                ) : (
                  <button key={row.key} type="button" data-channel-info-row={row.key} disabled={row.disabled} onClick={row.onClick} className={cls}>
                    {inner}
                  </button>
                );
              })}
            </div>

            {canManage && (
              <div className="space-y-2" data-channel-admin>
                <p className="text-caption font-semibold text-text-muted">{t("tm.chan.adminHeading")}</p>
                <div className="flex gap-2">
                  <button type="button" onClick={onEdit} data-channel-edit className="flex h-11 flex-1 items-center justify-center rounded-sm border border-border text-small font-semibold text-text hover:bg-surface-soft">
                    {t("tm.chan.edit")}
                  </button>
                  {!locked && (
                    <button type="button" data-channel-archive onClick={() => setConfirm("archive")} className="flex h-11 flex-1 items-center justify-center rounded-sm border border-border text-small font-semibold text-text hover:bg-surface-soft">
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
            {error && !confirm && (
              <InlineAlert>
                {error}
              </InlineAlert>
            )}
          </div>
        </DialogShell>
      </Modal>

      {confirm && (
        <ConfirmDialog
          id="channel-confirm-title"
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
