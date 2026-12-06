"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ChevronDown } from "@/components/icons/chevron-down";
import { LogIn } from "@/components/icons/log-in";
import { User } from "@/components/icons/user";
import { UserPlus } from "@/components/icons/user-plus";
import type { IconComponent } from "@/components/icons/icon";
import { Avatar } from "@/components/ui/avatar";
import { iconButtonClassName } from "@/components/ui/icon-button";
import { useAccountActions } from "@/features/account-menu/account-actions";
import { AccountPopoverPanel, PhoneYouPage } from "@/features/account-menu/menu-panels";
import { useTranslation } from "@/lib/i18n/language-provider";
import { useMediaQuery } from "@/lib/use-media-query";
import { cn } from "@/lib/utils";

/** Open/close state + outside-click, Escape (returns focus to the trigger) and route-change handling shared by the menus. */
function useDropdown() {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => setOpen(false), []);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: MouseEvent | TouchEvent) {
      // Telefondaki tam ekran «Sen» sayfası `body`'ye taşınır (kökün dışında) ama menünün parçasıdır.
      if ((event.target as Element | null)?.closest?.("[data-account-page]")) return;
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      // Tam ekran sayfa Esc'i kendi yönetir (önce düzenleme/arama, sonra kapanış).
      if (event.key === "Escape" && !document.querySelector("[data-account-page]")) {
        setOpen(false);
        triggerRef.current?.focus();
      }
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("touchstart", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("touchstart", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return { open, setOpen, close, rootRef, triggerRef };
}

/** Açılır menü yüzeyi (ziyaretçi menüsü): yüksekliği görünür alanı aşmaz. */
const PANEL_CLASS =
  "absolute z-40 max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain rounded-lg border border-border-soft bg-surface-elevated shadow-pop animate-pop-in";

const ITEM_CLASS =
  "flex min-h-9 w-full items-center gap-3 rounded-sm px-2.5 text-left md:min-h-11 md:gap-3 md:px-3 text-small font-medium text-text transition-colors duration-200 hover:bg-surface-soft focus-visible:bg-surface-soft";

function MenuLink({ href, icon: Icon, label, onNavigate }: { href: string; icon: IconComponent; label: string; onNavigate: () => void }) {
  return (
    <Link href={href} role="menuitem" onClick={onNavigate} className={ITEM_CLASS}>
      <Icon size={16} className="shrink-0 text-text-secondary" />
      <span className="truncate">{label}</span>
    </Link>
  );
}

/**
 * «Sen» — üst çubuğun SAĞINDAKİ avatar (docs/history/529-*; 387'de rayın/kenar çubuğunun altındaki kartı, 462'de yalnız telefonun avatarıydı). Her boyutta
 * aynı tetikleyici: telefonda (`< md`) TAM EKRAN «Sen» sayfasını (`PhoneYouPage`), tablet/masaüstünde (`md+`) avatarın altında perdesiz kompakt bir açılır
 * paneli (`AccountPopoverPanel`) açar. Avatarın köşesindeki küçük ok "menü açar" der; açıkken avatar turuncu halkalıdır.
 */
export function AccountMenu() {
  const { t } = useTranslation();
  const { open, setOpen, close, rootRef, triggerRef } = useDropdown();
  const actions = useAccountActions(close);
  const { profile } = actions;
  const wide = useMediaQuery("(min-width: 768px)");
  const panelRef = useRef<HTMLDivElement>(null);
  return (
    <div ref={rootRef} className="relative ml-1 shrink-0">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={t("nav.youAria")}
        aria-haspopup="dialog"
        aria-expanded={open}
        data-header-you=""
        className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
      >
        <Avatar src={profile?.avatarUrl} alt={profile?.displayName ?? ""} size={32} className={open ? "ring-2 ring-primary" : undefined} />
        <span aria-hidden className="absolute -bottom-0.5 -right-0.5 grid h-4.5 w-4.5 place-items-center rounded-full border border-border bg-surface text-text">
          <ChevronDown size={12} className={cn("transition-transform duration-200", open && "rotate-180")} />
        </span>
      </button>
      {open && profile && (wide ? <AccountPopoverPanel actions={actions} onClose={close} panelRef={panelRef} /> : <PhoneYouPage actions={actions} onClose={close} />)}
      {actions.switchModal}
    </div>
  );
}

/**
 * What a guest sees instead of an account menu: "Giriş Yap" and "Kayıt Ol"
 * side by side from `sm` up, and on phones a single button that opens a small
 * menu with the same two options (the header is too tight for both labels).
 */
export function GuestAuthMenu() {
  const { t } = useTranslation();
  const { open, setOpen, close, rootRef, triggerRef } = useDropdown();

  return (
    <>
      <div className="ml-1.5 hidden shrink-0 items-center gap-1.5 sm:flex">
        <Link
          href="/login"
          className="flex h-9 items-center gap-1.5 rounded-sm card-flat px-3 text-label font-semibold text-text transition-colors duration-200 hover:bg-surface-soft"
        >
          <LogIn size={16} />
          {t("header.login")}
        </Link>
        <Link
          href="/signup"
          className="flex h-9 items-center gap-1.5 rounded-sm bg-text px-3 text-label font-semibold text-background transition-opacity duration-200 hover:opacity-90"
        >
          <UserPlus size={16} />
          {t("auth.signUp")}
        </Link>
      </div>

      <div ref={rootRef} className="relative ml-1 shrink-0 sm:hidden">
        <button
          ref={triggerRef}
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          aria-label={t("account.guestMenuAriaLabel")}
          aria-haspopup="menu"
          aria-expanded={open}
          className={iconButtonClassName(open, "shrink-0")}
        >
          <User size={20} />
        </button>
        {open && (
          <div role="menu" aria-label={t("account.guestMenuAriaLabel")} className={cn(PANEL_CLASS, "right-0 top-11 w-52 origin-top-right p-1.5")}>
            <MenuLink href="/login" icon={LogIn} label={t("header.login")} onNavigate={close} />
            <MenuLink href="/signup" icon={UserPlus} label={t("auth.signUp")} onNavigate={close} />
          </div>
        )}
      </div>
    </>
  );
}
