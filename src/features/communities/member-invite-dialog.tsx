"use client";

import { useState } from "react";
import { Loader2 } from "@/components/icons/loader-2";
import { Button } from "@/components/ui/button";
import { DialogShell } from "@/components/ui/dialog-shell";
import { Input } from "@/components/ui/field";
import { InlineAlert } from "@/components/ui/inline-alert";
import { Modal } from "@/components/ui/modal";
import { useAsyncAction } from "@/features/groups/use-async-action";
import { useTranslation } from "@/lib/i18n/language-provider";
import type { TranslationKey } from "@/lib/i18n/translations";
import { GroupActionError, inviteToChatGroup } from "@/lib/supabase/chat-groups";
import { fetchProfileByUsername } from "@/lib/supabase/profiles";
import type { ChatGroup } from "@/types";

const problem = (message: string) => new GroupActionError(null, message);

/**
 * Kullanıcı adıyla davet gönderme mantığı: "Üye davet et" penceresi ve Üyeler yan sütunundaki davet kartı AYNI kuralı kullanır
 * (docs/history/517-*). Sunucu kişiyi atladıysa (zaten üye, engel, yasak, zaten davetli…) "davet edildi" DENMEZ: neden yazılır.
 */
export function useMemberInvite(group: ChatGroup, onToast: (message: string) => void, onSent?: () => void) {
  const { t } = useTranslation();
  const [username, setUsername] = useState("@");
  const invite = useAsyncAction();

  async function send() {
    const name = username.trim().replace(/^@/, "");
    if (!name) return;
    const done = await invite.run(async () => {
      const profile = await fetchProfileByUsername(name);
      if (!profile) throw problem(t("ay.invites.notFound"));
      const result = await inviteToChatGroup(group.id, [profile.id]);
      if (result.invitedCount === 0) {
        const reason = result.skipped[0]?.reason;
        throw problem(reason ? t(`groups.invite.skip.${reason}` as TranslationKey) : t("ay.invites.notFound"));
      }
      return true;
    });
    if (!done) return;
    onToast(t("communities.memberInvite.sent", { name }));
    setUsername("@");
    onSent?.();
  }
  return { username, setUsername, invite, send };
}

/**
 * Sıradan üyenin kullanıcı adıyla davet gönderdiği küçük pencere (docs/history/514-*). Açık ve kapalı toplulukta üye davet edebilir;
 * davetli kabul edince açık toplulukta doğrudan üye olur, kapalı toplulukta yöneticilere katılma isteği gider (karar sunucudadır —
 * `invite_to_chat_group` / `respond_chat_group_invitation`; burası yalnız ipucunu seçer). Yetkililerin tam davet sayfası (bağlantılar,
 * bekleyenler, iptal) ayrıdır ve değişmedi.
 */
export function MemberInviteDialog({ group, onClose, onToast }: { group: ChatGroup; onClose: () => void; onToast: (message: string) => void }) {
  const { t } = useTranslation();
  const { username, setUsername, invite, send } = useMemberInvite(group, onToast, onClose);

  return (
    <Modal onClose={onClose} labelledBy="member-invite-title" centered>
      <DialogShell className="w-full max-w-md space-y-4 p-5">
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void send();
          }}
        >
          <div className="space-y-1">
            <h2 id="member-invite-title" className="break-words text-body font-semibold text-text">
              {t("communities.memberInvite.title")}
            </h2>
            <p className="text-small text-text-muted" data-member-invite-hint={group.visibility}>
              {t(group.visibility === "restricted" ? "communities.memberInvite.closedHelp" : "communities.memberInvite.openHelp")}
            </p>
          </div>
          <Input
            dense
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            placeholder={t("communities.memberInvite.placeholder")}
            aria-label={t("ay.invites.username")}
            autoCapitalize="none"
            autoCorrect="off"
            invalid={Boolean(invite.error)}
            data-member-invite-input
          />
          {invite.error && <InlineAlert>{invite.error}</InlineAlert>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={onClose} disabled={invite.busy}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" size="sm" disabled={invite.busy} data-member-invite-send>
              {invite.busy ? <Loader2 size={16} className="animate-spin" aria-hidden /> : null}
              {t("ay.invites.send")}
            </Button>
          </div>
        </form>
      </DialogShell>
    </Modal>
  );
}
