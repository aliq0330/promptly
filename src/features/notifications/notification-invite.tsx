"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight } from "@/components/icons/arrow-right";
import { Check } from "@/components/icons/check";
import { Loader2 } from "@/components/icons/loader-2";
import { Button, buttonClassName } from "@/components/ui/button";
import { InlineAlert } from "@/components/ui/inline-alert";
import { useAuth } from "@/features/auth/auth-provider";
import { RulesAcceptModal } from "@/features/communities/rules-accept";
import { GroupAvatar } from "@/features/groups/group-avatar";
import { useAsyncAction } from "@/features/groups/use-async-action";
import { useRealMessages } from "@/features/messages/real-messages-provider";
import { useNotifications } from "./notifications-provider";
import { fetchInvitationById, type InvitationDetail } from "@/lib/supabase/chat-groups";
import { respondToCommunityInvitation } from "@/lib/supabase/communities";
import { communityHref } from "@/lib/communities";
import { memberCountText } from "@/lib/group-labels";
import { announceNotice } from "@/lib/app-notice";
import { useTranslation } from "@/lib/i18n/language-provider";
import type { TranslationKey } from "@/lib/i18n/translations";
import type { NotificationCard } from "@/types";

interface LoadState {
  key: string;
  invitation: InvitationDetail | null;
  failed: boolean;
}

/**
 * Topluluk daveti bildiriminin Ayrıntı gövdesi (docs/history/514-*): topluluk özeti + Kabul / Reddet. Davetin durumu sunucudan okunur
 * (`fetchInvitationById`; yalnız davetli görür), bu yüzden ayrıntı yeniden açılınca ya da başka yerden yanıtlanmış davette doğru sonucu gösterir.
 * Kabul: açık toplulukta (ya da yetkili davetinde) doğrudan üyelik, kapalı toplulukta ÜYE davetinde yöneticilere katılma isteği — karar sunucudadır
 * (`respond_community_invitation`), burası yalnız ipucunu ve düğme etiketini buna göre yazar. Kuralı kabul zorunlu topluluk önce kural penceresini açar.
 */
export function CommunityInviteActions({ card, invitationId }: { card: NotificationCard; invitationId: string }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { markRead } = useNotifications();
  const { refresh } = useRealMessages();
  const action = useAsyncAction();
  const [reloadKey, setReloadKey] = useState(0);
  const [state, setState] = useState<LoadState | null>(null);
  const [rulesOpen, setRulesOpen] = useState(false);

  const userId = user?.id ?? null;
  const key = `${userId}|${invitationId}|${reloadKey}`;
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    fetchInvitationById(invitationId, userId)
      .then((invitation) => {
        if (!cancelled) setState({ key, invitation, failed: false });
      })
      .catch((err) => {
        console.error("invitation load", err);
        if (!cancelled) setState({ key, invitation: null, failed: true });
      });
    return () => {
      cancelled = true;
    };
  }, [userId, invitationId, key]);

  const current = state && state.key === key ? state : null;
  const invitation = current?.invitation ?? null;

  const respond = useCallback(
    async (accept: boolean, acceptRules: boolean): Promise<boolean> => {
      if (!invitation) return false;
      const result = await action.run(() => respondToCommunityInvitation(invitation.id, accept, acceptRules));
      if (!result) {
        // Zaten yanıtlanmış / süresi dolmuş olabilir: gerçek durumu yeniden oku.
        setReloadKey((n) => n + 1);
        return false;
      }
      const name = invitation.group?.name ?? "";
      if (result.outcome === "expired") announceNotice(t("groups.invites.expiredToast"));
      else if (result.outcome === "requested") announceNotice(t("communities.invite.requestedToast"));
      else if (result.outcome === "declined") announceNotice(t("groups.invites.declinedToast"));
      else announceNotice(t("groups.page.joinedToast", { name }));
      if (accept) void refresh();
      void markRead(card);
      setReloadKey((n) => n + 1);
      return true;
    },
    [invitation, action, t, refresh, markRead, card],
  );

  if (!current) {
    return (
      <p role="status" className="flex items-center gap-2 text-small text-text-muted" data-community-invite="loading">
        <Loader2 size={16} className="animate-spin" aria-hidden /> {t("nc.invite.loading")}
      </p>
    );
  }
  if (current.failed) {
    return (
      <p role="alert" className="text-small text-danger" data-community-invite="error">
        {t("nc.invite.loadFailed")}
      </p>
    );
  }
  if (!invitation || !invitation.group) {
    return (
      <p className="text-small text-text-muted" data-community-invite="gone">
        {t("nc.invite.gone")}
      </p>
    );
  }

  const { group } = invitation;
  // Kapalı topluluk + yetkisiz üyenin daveti: kabul = katılma isteği (sunucudaki `requires_approval` bayrağı).
  const asRequest = invitation.requiresApproval && group.visibility === "restricted";
  const busy = action.busy;

  const resultKey: TranslationKey | null =
    invitation.status === "accepted"
      ? invitation.joined
        ? "nc.invite.joined"
        : invitation.requested
          ? "nc.invite.requested"
          : null
      : invitation.status === "declined"
        ? "nc.invite.declined"
        : invitation.status === "expired"
          ? "nc.invite.expired"
          : invitation.status === "cancelled"
            ? "nc.invite.cancelled"
            : null;

  return (
    <div className="space-y-4 rounded-lg bg-surface-soft p-4.5" data-community-invite={invitation.status}>
      <div className="flex items-center gap-3">
        <GroupAvatar name={group.name} avatarUrl={group.avatarUrl} size={48} badge />
        <div className="min-w-0 flex-1">
          <p className="break-words text-h3 font-semibold text-text">{group.name}</p>
          <p className="text-small text-text-muted">{memberCountText(t, group.memberCount)}</p>
        </div>
      </div>
      {group.description && <p className="line-clamp-3 break-words text-small text-text-secondary">{group.description}</p>}

      {invitation.status === "pending" ? (
        <>
          <p className="text-small text-text-secondary" data-invite-hint={asRequest ? "closed" : "open"}>
            {t(asRequest ? "communities.invite.hintClosed" : "communities.invite.hintOpen")}
          </p>
          {action.error && !rulesOpen && <InlineAlert>{action.error}</InlineAlert>}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              className="h-11"
              disabled={busy}
              onClick={() => (group.rulesRequired && group.rules ? setRulesOpen(true) : void respond(true, false))}
              data-action="invite-accept"
            >
              {busy ? <Loader2 size={16} className="animate-spin" aria-hidden /> : null}
              {t(asRequest ? "communities.invite.acceptClosed" : "nc.accept")}
            </Button>
            <Button variant="outline" className="h-11" disabled={busy} onClick={() => void respond(false, false)} data-action="invite-decline">
              {t("nc.reject")}
            </Button>
          </div>
        </>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          {resultKey && (
            <span className="inline-flex min-h-11 items-center gap-2 text-small font-semibold text-success" data-invite-result={invitation.status}>
              <Check size={16} aria-hidden />
              {t(resultKey)}
            </span>
          )}
          {(invitation.joined || invitation.status === "accepted") && (
            <Link href={communityHref(invitation.groupId)} className={buttonClassName({ variant: "outline", className: "h-11" })} data-action="open-community">
              {t("nc.invite.openCommunity")}
              <ArrowRight size={16} aria-hidden />
            </Link>
          )}
        </div>
      )}

      {rulesOpen && group.rules && (
        <RulesAcceptModal
          name={group.name}
          rules={group.rules}
          confirmLabel={t(asRequest ? "communities.invite.acceptClosed" : "communities.rules.acceptAndJoin")}
          busy={busy}
          error={action.error}
          onClose={() => setRulesOpen(false)}
          onConfirm={() => void respond(true, true).then((ok) => ok && setRulesOpen(false))}
        />
      )}
    </div>
  );
}
