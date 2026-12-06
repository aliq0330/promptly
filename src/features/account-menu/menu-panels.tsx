"use client";

import Link from "next/link";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Library } from "@/components/icons/library";
import { Settings } from "@/components/icons/settings";
import { SlidersHorizontal } from "@/components/icons/sliders-horizontal";
import { X } from "@/components/icons/x";
import { buttonClassName } from "@/components/ui/button";
import { lockBodyScroll, unlockBodyScroll } from "@/components/ui/modal";
import { useTranslation } from "@/lib/i18n/language-provider";
import { MenuFooter, RoleRows, type AccountActions } from "./account-actions";
import { EditShortcuts, BentoGrid } from "./menu-bento";
import { useMenuEntries } from "./menu-entries";
import { AttentionStrip, MenuChips, MenuProfileRow, OffRailRow, QuickSettings, SettingsIndex } from "./menu-sections";
import { MenuSearchBox, SearchFocusView, SearchResults, useMenuSearch } from "./menu-search";
import { useMenuControls } from "./use-menu-controls";
import { useMenuOverview } from "./use-menu-overview";
import { useTilePrefs } from "./use-tile-prefs";

/**
 * Telefonda «Sen» TAM EKRAN sayfasıdır (docs/history/528-*; 462'deki alttan açılan kartın yerini aldı): üstte «Sen · Düzenle · ✕», arama, hero
 * (profil + çevrimiçi/rahatsız etme), dikkat şeridi, Bento kısayollar, hızlı ayarlar, ayar dizini, çıkış. Aramada gövde yerini «odak» görünümü
 * (son aramalar, sık kullanılan ayarlar) ya da sonuçlar alır; Düzenle kısayol kutularını sıralar/gizler/boyutlar. `body`'ye taşınır (başlığın
 * yığın bağlamından çıkmak için), açıkken sayfa kaymaz, Esc kapatır, kapanınca odak tetikleyiciye döner.
 */
export function PhoneYouPage({ actions, onClose }: { actions: AccountActions; onClose: () => void }) {
  const { t } = useTranslation();
  const titleId = useId();
  const entries = useMenuEntries("phone");
  const controls = useMenuControls(true);
  const overview = useMenuOverview(true);
  const search = useMenuSearch(entries);
  const { prefs, update } = useTilePrefs();
  const [editing, setEditing] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    lockBodyScroll();
    closeRef.current?.focus();
    return unlockBodyScroll;
  }, []);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      if (editing) setEditing(false);
      else if (search.active) search.cancel();
      else onClose();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [editing, search, onClose]);

  const searching = !editing && search.active;
  const showResults = searching && search.query.trim().length > 0;
  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      data-account-page=""
      className="fixed inset-0 z-(--z-overlay) flex flex-col bg-background text-text animate-fade-in"
    >
      <div className="flex shrink-0 items-center gap-2 px-4 pb-2 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <h2 id={titleId} className="min-w-0 flex-1 truncate font-display text-h2 text-text">
          {editing ? t("am.edit.title") : t("am.title")}
        </h2>
        {editing ? (
          <button type="button" onClick={() => setEditing(false)} data-menu-edit-done="" className={buttonClassName({ size: "sm" })}>
            {t("am.done")}
          </button>
        ) : (
          <>
            <button type="button" onClick={() => setEditing(true)} data-menu-edit-open="" className={buttonClassName({ variant: "ghost", size: "sm" })}>
              <SlidersHorizontal size={16} aria-hidden />
              {t("am.edit")}
            </button>
            <button ref={closeRef} type="button" onClick={onClose} aria-label={t("am.close")} data-menu-close="" className="grid size-10 place-items-center rounded-sm text-text hover:bg-surface-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus">
              <X size={20} aria-hidden />
            </button>
          </>
        )}
      </div>

      {!editing && (
        <div className="shrink-0 px-4 pb-3">
          <MenuSearchBox search={search} placeholder={t("am.searchPh")} />
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]" data-menu-scroll="">
        {editing ? (
          <EditShortcuts prefs={prefs} onChange={update} />
        ) : showResults ? (
          <SearchResults search={search} controls={controls} onNavigate={onClose} />
        ) : searching ? (
          <SearchFocusView search={search} entries={entries} controls={controls} onNavigate={onClose} />
        ) : (
          <div className="space-y-4">
            <section className="space-y-3 rounded-xl bg-primary-soft p-4" data-menu-hero="">
              <MenuProfileRow onNavigate={onClose} large />
              <MenuChips controls={controls} />
            </section>
            <AttentionStrip overview={overview} onNavigate={onClose} />
            <BentoGrid prefs={prefs} overview={overview} onNavigate={onClose} />
            <QuickSettings controls={controls} />
            <SettingsIndex onNavigate={onClose} />
            <RoleRows actions={actions} close={onClose} />
            <MenuFooter actions={actions} close={onClose} />
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}

/** İki düğme: İçeriklerim ve Ayarlar (masaüstü/tablet panelinde profilin altında). */
function PanelButtons({ onNavigate }: { onNavigate: () => void }) {
  const { t } = useTranslation();
  const cls = buttonClassName({ variant: "outline", size: "md", className: "flex-1" });
  return (
    <div className="flex gap-2">
      <Link href="/my-content" onClick={onNavigate} className={cls} data-menu-content="">
        <Library size={16} aria-hidden />
        {t("account.myContent")}
      </Link>
      <Link href="/settings" onClick={onNavigate} className={cls} data-menu-settings-link="">
        <Settings size={16} aria-hidden />
        {t("nav.settings")}
      </Link>
    </div>
  );
}

/**
 * Tablet ve masaüstünde avatarın açtığı kompakt açılır panel (docs/history/528-*): üst çubuğun sağında, perdesiz, tek sütun. Kenar çubuğunda/rayda
 * zaten olan hedefler (Topluluklar, Ekipler, Spaces, Studio, Kaydedilenler…) burada TEKRARLANMAZ; arama yalnız ayarları + İçeriklerim/Profilim'i arar.
 * Tablet (`md–lg`) ayrıca dikkat şeridi ve rayda olmayan dört hedefi taşır (`lg:hidden`). Panel açıkken ⌘/Ctrl+K aramaya odaklanır.
 */
export function AccountPopoverPanel({ actions, onClose, panelRef }: { actions: AccountActions; onClose: () => void; panelRef: React.RefObject<HTMLDivElement | null> }) {
  const { t } = useTranslation();
  const entries = useMenuEntries("popover");
  const controls = useMenuControls(true);
  const overview = useMenuOverview(true);
  const search = useMenuSearch(entries);
  const searchWrap = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        searchWrap.current?.querySelector("input")?.focus();
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  const showResults = search.query.trim().length > 0;
  const close = useCallback(() => onClose(), [onClose]);
  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-label={t("am.menuAria")}
      data-account-popover=""
      className="absolute -right-3 top-full z-(--z-popover) mt-2 max-h-[calc(100dvh-5rem)] w-100 max-w-[calc(100vw-1.5rem)] overflow-y-auto overscroll-contain rounded-xl border border-border-soft bg-surface-elevated p-3 shadow-pop animate-pop-in lg:-right-4 lg:w-90"
    >
      <div className="space-y-3">
        <div className="space-y-3">
          <MenuProfileRow onNavigate={close} />
          <MenuChips controls={controls} />
        </div>
        <div ref={searchWrap} className="space-y-1.5">
          <MenuSearchBox
            search={search}
            placeholder={t("am.searchPhDesktop")}
            compact
            hint={!search.active ? <kbd className="hidden shrink-0 rounded-xs border border-border-soft bg-surface-soft px-1.5 py-0.5 font-sans text-caption text-text-muted md:inline">⌘K</kbd> : undefined}
          />
          <p className="px-1 text-caption text-text-muted">{t("am.search.pagesHint")}</p>
        </div>
        {showResults ? (
          <SearchResults search={search} controls={controls} compact onNavigate={close} />
        ) : search.active ? (
          <SearchFocusView search={search} entries={entries} controls={controls} compact onNavigate={close} />
        ) : (
          <>
            <AttentionStrip overview={overview} onNavigate={close} className="lg:hidden" />
            <PanelButtons onNavigate={close} />
            <OffRailRow onNavigate={close} />
            <QuickSettings controls={controls} compact />
            <SettingsIndex onNavigate={close} compact />
            <RoleRows actions={actions} close={close} compact />
            <MenuFooter actions={actions} close={close} compact />
          </>
        )}
      </div>
    </div>
  );
}

