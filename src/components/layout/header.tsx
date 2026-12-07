"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { FullLoadLink } from "@/components/ui/full-load-link";
import { FocusGlyph } from "@/components/icons/focus-glyph";
import { Languages } from "@/components/icons/languages";
import { MessagesSquare } from "@/components/icons/messages-square";
import { Search } from "@/components/icons/search";
import { iconButtonClassName } from "@/components/ui/icon-button";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { useAuthStatus } from "@/features/auth/use-auth-status";
import { useRealMessages } from "@/features/messages/real-messages-provider";
import { useMessageDock, useMessageDockEnabled } from "@/features/messages/message-dock-provider";
import { hasUnreadInInbox } from "@/lib/conversation-lists";
import { NotificationBell } from "@/features/notifications/notification-bell";
import { useTranslation } from "@/lib/i18n/language-provider";
import { cn } from "@/lib/utils";
import { IconButton } from "@/components/ui/icon-button";
import { BrandMark, BrandWordmark } from "@/components/layout/brand-mark";
import { AccountMenu, GuestAuthMenu } from "@/components/layout/account-menu";
import { phoneTitleKey } from "@/lib/phone-chrome";

/**
 * Üst çubuk. Tablet/masaüstü (md+) = DURUM, gezinme değil (docs/history/387-*): arama · Odak · bildirim · mesajlar · avatar («Sen» açılır paneli, docs/history/529-*).
 * TELEFON (<md, docs/history/462-*): solda logo + sayfanın adı, sağda avatar («Sen» tam ekran sayfasını açar). Odak, Mesajlar, Bildirimler ve arama (Keşfet)
 * alt çubuğa taşındı; üst çubukta tekrarlanmaz. Misafir "Giriş Yap" / "Kayıt Ol" (`GuestAuthMenu`) görür.
 */
export function Header() {
  const status = useAuthStatus();
  const { conversations: realConversations } = useRealMessages();
  const { t, language, setLanguage } = useTranslation();
  const hasUnreadMessages = hasUnreadInInbox(realConversations);
  // Büyük ekranda mesaj simgesi sayfaya gitmez, sağ alttaki Mesajlar panelini açar/kapatır (docs/history/328-*); dar ekranda ve /messages'ta eskisi gibi bağlantıdır.
  const dock = useMessageDock();
  const dockEnabled = useMessageDockEnabled();
  // Discover and Search carry their own (richer) search box — a second one in the header would just be a link back to the same page.
  const pathname = usePathname() ?? "";
  const hasOwnSearch = /^\/(discover|search)(\/|$)/.test(pathname);
  // Telefonda logonun yanında sayfanın adı; başlığı olmayan rotalarda (ayrıntı sayfaları) logo yazısı.
  const titleKey = phoneTitleKey(pathname);
  // Açık sohbette telefonda üst menü yok: sohbet paneli ekranın üstüne kadar uzanır (alt menüyle aynı kural, docs/history/194-*).
  const inChat = pathname.startsWith("/messages/local");

  return (
    <header data-app-chrome data-app-header className={cn("sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-border-soft bg-surface px-3 sm:px-6 lg:px-8", inChat && "max-md:hidden")}>
      <Link
        href="/"
        aria-label={t("header.homeAriaLabel")}
        data-header-brand=""
        className="flex h-10 min-w-0 shrink items-center gap-2 rounded-md md:hidden"
      >
        <BrandMark size={30} className="shrink-0" />
        {titleKey ? (
          <span data-header-title="" className="truncate font-display text-h2 text-text">{t(titleKey)}</span>
        ) : (
          <BrandWordmark className="text-h2 max-[359px]:hidden" />
        )}
      </Link>

      <div className="hidden min-w-0 flex-1 items-center md:flex">
        {!hasOwnSearch && (
        <Link
          href="/discover"
          className="group flex h-10 w-full max-w-lg items-center gap-3 rounded-sm border border-border-soft bg-surface px-4 text-small text-text-muted shadow-xs transition-[border-color,box-shadow,color] duration-200 hover:border-border hover:text-text-secondary hover:shadow-sm"
        >
          <Search size={16} className="shrink-0" />
          <span className="truncate">{t("header.searchPlaceholder")}</span>
        </Link>
        )}
      </div>

      <div className="flex flex-1 items-center justify-end gap-0.5 md:flex-none">
        {/* Odak (docs/history/387-*): her boyutta üst çubukta — telefon/tablette ikon, masaüstünde ikon + yazı. Tam sayfa yüklemesi, istemci geçişi değil (docs/history/249-*). */}
        <FullLoadLink
          href="/focus"
          aria-label={t("nav.focus")}
          title={t("nav.focus")}
          data-header-focus=""
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center gap-2 rounded-sm text-text-muted max-md:hidden transition-colors duration-200 hover:bg-surface-soft hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus lg:mr-1 lg:w-auto lg:border lg:border-border lg:px-4 lg:text-label lg:font-semibold lg:text-text"
        >
          <FocusGlyph size={20} aria-hidden />
          <span className="max-lg:sr-only">{t("nav.focus")}</span>
        </FullLoadLink>
        {status === "authenticated" && (
          <div className="flex items-center gap-0.5 max-md:hidden">
            <NotificationBell />
            {dockEnabled ? (
              <button
                type="button"
                onClick={dock.toggle}
                aria-label={t("header.messagesAriaLabel")}
                aria-expanded={dock.open}
                title={t("header.messagesAriaLabel")}
                data-header-messages=""
                className={iconButtonClassName(dock.open, "shrink-0 relative")}
              >
                <MessagesSquare size={20} />
                {hasUnreadMessages && <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-primary" />}
              </button>
            ) : (
              <Link
                href="/messages"
                aria-label={t("header.messagesAriaLabel")}
                title={t("header.messagesAriaLabel")}
                data-header-messages=""
                className={iconButtonClassName(false, "shrink-0 relative")}
              >
                <MessagesSquare size={20} />
                {hasUnreadMessages && (
                  <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-primary" />
                )}
              </Link>
            )}
          </div>
        )}
        {/* «Sen» (docs/history/529-*): her boyutta üst çubuğun en sağında — telefonda tam ekran sayfa, tablet/masaüstünde açılır panel. */}
        {status === "authenticated" && <AccountMenu />}
        {/* Members change the theme from the account menu; guests (no menu) keep the quick toggle here. */}
        {status === "unauthenticated" && <ThemeToggle />}
        {status === "unauthenticated" && (
          <>
            {/* Guests can't reach /settings, so the language switch lives here for them. */}
            <IconButton
              label={t("header.switchLanguage")}
              onClick={() => setLanguage(language === "tr" ? "en" : "tr")}
              className="shrink-0"
            >
              <Languages size={20} />
            </IconButton>
            <GuestAuthMenu />
          </>
        )}
        {/* While the session is still resolving, hold the bell + messages space so nothing shifts. */}
        {status === "loading" && <span aria-hidden className="h-10 w-20 shrink-0" />}
      </div>
    </header>
  );
}
