"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeftRight } from "@/components/icons/arrow-left-right";
import { ChevronRight } from "@/components/icons/chevron-right";
import { LogOut } from "@/components/icons/log-out";
import { ShieldCheck } from "@/components/icons/shield-check";
import { Undo2 } from "@/components/icons/undo-2";
import { SwitchAccountModal } from "@/components/layout/switch-account-modal";
import { useAuth } from "@/features/auth/auth-provider";
import { useOwnProfile } from "@/features/auth/own-profile-provider";
import { useIsModerator } from "@/features/moderation/use-is-moderator";
import { useTranslation } from "@/lib/i18n/language-provider";
import { hasSwitchOrigin, returnToOwnAccount, SWITCH_OWNER_USERNAME } from "@/lib/supabase/account-switch";
import { cn } from "@/lib/utils";

/** Hesap eylemleri tek yerde (docs/history/387-*, 528-*): menü kapanınca bile yaşaması gereken durum (hesap değiştirme penceresi) sahibi bileşendedir. */
export function useAccountActions(close: () => void) {
  const router = useRouter();
  const { signOut } = useAuth();
  const { profile } = useOwnProfile();
  const isModerator = useIsModerator();
  const [signingOut, setSigningOut] = useState(false);
  const [switchOpen, setSwitchOpen] = useState(false);
  const [returning, setReturning] = useState(false);

  // Yalnız menüyü gizler; asıl yetki `switch-account` Edge Function'ındadır.
  const canSwitch = Boolean(profile) && isModerator && profile?.username === SWITCH_OWNER_USERNAME;
  const canReturn = hasSwitchOrigin() && !canSwitch;

  async function handleReturn() {
    setReturning(true);
    try {
      await returnToOwnAccount();
      close();
    } catch {
      close();
      router.push("/login");
    } finally {
      setReturning(false);
    }
  }

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await signOut();
      close();
      router.push("/");
    } finally {
      setSigningOut(false);
    }
  }

  const switchModal = switchOpen && profile ? <SwitchAccountModal currentUserId={profile.id} onClose={() => setSwitchOpen(false)} /> : null;
  return {
    profile,
    isModerator,
    canSwitch,
    canReturn,
    signingOut,
    returning,
    handleReturn,
    handleSignOut,
    openSwitch: () => {
      close();
      setSwitchOpen(true);
    },
    switchModal,
  };
}
export type AccountActions = ReturnType<typeof useAccountActions>;

const ROW = "flex w-full items-center gap-3 px-4 text-left text-text transition-colors duration-200 hover:bg-surface-soft focus-visible:bg-surface-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus disabled:opacity-50";

/** Rol bağlı satırlar (moderasyon / hesap değiştirme / kendi hesabına dön): sıradan üye bu kartı hiç görmez. */
export function RoleRows({ actions, close, compact }: { actions: AccountActions; close: () => void; compact?: boolean }) {
  const { t } = useTranslation();
  if (!(actions.isModerator || actions.canSwitch || actions.canReturn)) return null;
  const rowClass = cn(ROW, compact ? "min-h-10 text-small" : "min-h-12 text-body", "font-semibold");
  return (
    <div className={cn("divide-y divide-border-soft overflow-hidden card-flat", compact ? "rounded-md" : "rounded-lg")} data-menu-role-rows="">
      {actions.isModerator && (
        <Link href="/moderation" onClick={close} className={rowClass}>
          <ShieldCheck size={16} className="shrink-0 text-text-secondary" />
          <span className="flex-1 truncate">{t("nav.moderation")}</span>
          <ChevronRight size={16} className="shrink-0 text-text-muted" aria-hidden />
        </Link>
      )}
      {actions.canSwitch && (
        <button type="button" onClick={actions.openSwitch} className={rowClass}>
          <ArrowLeftRight size={16} className="shrink-0 text-text-secondary" />
          <span className="flex-1 truncate">{t("accountSwitch.menuItem")}</span>
        </button>
      )}
      {actions.canReturn && (
        <button type="button" onClick={actions.handleReturn} disabled={actions.returning} className={rowClass}>
          <Undo2 size={16} className="shrink-0 text-text-secondary" />
          <span className="flex-1 truncate">{t("accountSwitch.returnItem")}</span>
        </button>
      )}
    </div>
  );
}

/** Çıkış + sessiz bağlantı satırı (Geliştiriciler · Koşullar · Gizlilik). */
export function MenuFooter({ actions, close, compact }: { actions: AccountActions; close: () => void; compact?: boolean }) {
  const { t } = useTranslation();
  const link = "min-h-9 content-center text-caption text-text-muted underline-offset-2 transition-colors duration-200 hover:text-text hover:underline focus-visible:text-text focus-visible:underline";
  return (
    <div className="space-y-2" data-menu-footer="">
      <button
        type="button"
        onClick={actions.handleSignOut}
        disabled={actions.signingOut}
        data-menu-signout=""
        className={cn("flex w-full items-center justify-center gap-2 rounded-sm border border-border-soft font-semibold text-danger transition-colors duration-200 hover:bg-danger-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:opacity-50", compact ? "h-10 text-small" : "h-12 text-body")}
      >
        <LogOut size={16} className="shrink-0" />
        <span>{actions.signingOut ? t("settings.signingOut") : t("settings.signOut")}</span>
      </button>
      <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
        <Link href="/developers" onClick={close} className={link}>{t("dev.title")}</Link>
        <Link href="/terms" onClick={close} className={link}>{t("legal.termsTitle")}</Link>
        <Link href="/privacy" onClick={close} className={link}>{t("legal.privacyTitle")}</Link>
      </div>
    </div>
  );
}
