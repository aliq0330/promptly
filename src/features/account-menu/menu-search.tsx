"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { ChevronRight } from "@/components/icons/chevron-right";
import { History } from "@/components/icons/history";
import { Search } from "@/components/icons/search";
import { ChoiceGroup } from "@/components/ui/choice-group";
import { SearchField } from "@/components/ui/search-field";
import { SectionLabel } from "@/components/ui/section-label";
import { SwitchRow } from "@/components/ui/switch";
import { useAuth } from "@/features/auth/auth-provider";
import {
  FREQUENT_SETTING_IDS,
  SEARCHABLE_HINTS,
  highlightParts,
  parseRecentSearches,
  pushRecentSearch,
  searchItems,
} from "@/lib/account-menu/search-index";
import { RECENT_SEARCH_KEY } from "@/lib/account-menu/shortcuts";
import { useTranslation } from "@/lib/i18n/language-provider";
import { cn } from "@/lib/utils";
import { MENU_ICONS } from "./menu-icons";
import type { MenuEntry } from "./menu-entries";
import type { MenuControls } from "./use-menu-controls";

/** Eşleşen parçayı işaretler (arama sonuçlarında başlık ve yol). */
export function Highlight({ text, query }: { text: string; query: string }) {
  return (
    <>
      {highlightParts(text, query).map((part, index) =>
        part.match ? (
          <mark key={index} className="rounded-xs bg-primary-soft px-0.5 text-primary-text">
            {part.text}
          </mark>
        ) : (
          <span key={index}>{part.text}</span>
        ),
      )}
    </>
  );
}

/** Arama durumu: sorgu, odak, son aramalar (kişi başına cihazda). */
export function useMenuSearch(entries: MenuEntry[]) {
  const { user } = useAuth();
  const storageKey = user ? `${RECENT_SEARCH_KEY}:${user.id}` : null;
  const [query, setQuery] = useState("");
  const [focused, setFocused] = useState(false);
  const [recent, setRecent] = useState<string[]>([]);

  useEffect(() => {
    if (!storageKey) return;
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setRecent(parseRecentSearches(window.localStorage.getItem(storageKey)));
    } catch {
      // Depolama yok: son aramalar bu oturumda bellekte kalır.
    }
  }, [storageKey]);

  const persist = useCallback(
    (next: string[]) => {
      setRecent(next);
      if (!storageKey) return;
      try {
        if (next.length === 0) window.localStorage.removeItem(storageKey);
        else window.localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        // Yazılamadı: bellekte kalır.
      }
    },
    [storageKey],
  );

  const results = useMemo(() => searchItems(entries, query), [entries, query]);
  const commit = useCallback(() => persist(pushRecentSearch(recent, query)), [persist, recent, query]);
  const cancel = useCallback(() => {
    setQuery("");
    setFocused(false);
  }, []);
  const active = focused || query.trim().length > 0;
  return { query, setQuery, focused, setFocused, active, results, recent, commit, cancel, clearRecent: () => persist([]) };
}
export type MenuSearch = ReturnType<typeof useMenuSearch>;

/** Arama kutusu: `SearchField` + (etkinken) «Vazgeç». Enter son aramalara yazar. */
export function MenuSearchBox({ search, placeholder, compact, hint }: { search: MenuSearch; placeholder: string; compact?: boolean; hint?: ReactNode }) {
  const { t } = useTranslation();
  return (
    <div className="flex items-center gap-2" role="search">
      <SearchField
        value={search.query}
        onChange={search.setQuery}
        placeholder={placeholder}
        dense={compact}
        clearLabel={t("am.searchClear")}
        wrapperClassName="flex-1"
        data-menu-search=""
        onFocus={() => search.setFocused(true)}
        onKeyDown={(event) => {
          if (event.key === "Enter") search.commit();
        }}
      />
      {hint}
      {search.active && (
        <button
          type="button"
          data-menu-search-cancel=""
          onClick={search.cancel}
          className="h-10 shrink-0 rounded-sm px-2 text-label font-semibold text-primary-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          {t("am.search.cancel")}
        </button>
      )}
    </div>
  );
}

const ROW_BASE = "flex w-full items-center text-left text-text transition-colors duration-200 hover:bg-surface-soft focus-visible:bg-surface-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus";

function IconSquare({ Icon, compact, danger }: { Icon: MenuEntry["Icon"]; compact?: boolean; danger?: boolean }) {
  return (
    <span className={cn("grid shrink-0 place-items-center rounded-sm", compact ? "size-7" : "size-9", danger ? "bg-danger-soft text-danger" : "bg-surface-soft text-text-secondary")}>
      <Icon size={compact ? 16 : 20} aria-hidden />
    </span>
  );
}

/**
 * Bir arama sonucu / sık kullanılan ayar satırı. Denetimi olan satırlar (anahtar, segment) menüden çıkmadan çalışır; değer/ok/tehlike satırı ilgili ayar
 * sayfasına gider. Telefonda geniş (36 px karo), masaüstü panelinde kompakt (28 px karo).
 */
export function EntryRow({ entry, query, controls, compact, onNavigate }: { entry: MenuEntry; query?: string; controls: MenuControls; compact?: boolean; onNavigate: () => void }) {
  const { t } = useTranslation();
  const { control, Icon } = entry;
  const pad = compact ? "min-h-11 gap-3 px-3 py-1.5" : "min-h-14 gap-3 px-4 py-2";
  const danger = control.t === "danger";

  const text = (sub?: string, subTone?: "danger") => (
    <span className="min-w-0 flex-1">
      <span className={cn("block truncate font-semibold", compact ? "text-small" : "text-body", danger && "text-danger")}>{query ? <Highlight text={entry.label} query={query} /> : entry.label}</span>
      <span className={cn("block truncate text-caption", subTone === "danger" ? "text-danger" : "text-text-muted")}>{sub ?? (query ? <Highlight text={entry.path} query={query} /> : entry.path)}</span>
    </span>
  );

  if (control.t === "switch") {
    const state =
      control.key === "presence"
        ? { on: controls.presence.online, disabled: !controls.presence.available || controls.presence.busy, onChange: controls.presence.toggle, failed: controls.presence.failed, sub: undefined as string | undefined }
        : control.key === "dnd"
          ? { on: controls.dnd.enabled, disabled: !controls.dnd.loaded || controls.dnd.busy, onChange: controls.dnd.toggle, failed: controls.dnd.failed, sub: controls.dnd.range }
          : { on: controls.liveToast.on, disabled: false, onChange: controls.liveToast.toggle, failed: false, sub: undefined };
    return (
      <SwitchRow checked={state.on} onChange={() => state.onChange()} disabled={state.disabled} label={entry.label} data-menu-entry={entry.id} className={cn(ROW_BASE, pad)}>
        <IconSquare Icon={Icon} compact={compact} />
        {text(state.failed ? t("am.switchFailed") : state.sub, state.failed ? "danger" : undefined)}
      </SwitchRow>
    );
  }

  if (control.t === "seg") {
    const label = (
      <Link href={entry.href} onClick={onNavigate} className="flex min-w-0 flex-1 items-center gap-3 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus">
        <IconSquare Icon={Icon} compact={compact} />
        {text()}
      </Link>
    );
    return (
      <div data-menu-entry={entry.id} className={cn("flex w-full items-center text-text", pad)}>
        {label}
        {control.key === "theme" ? (
          <ChoiceGroup<"light" | "dark" | "system">
            variant="segmented"
            ariaLabel={entry.label}
            className="w-auto shrink-0"
            value={controls.theme.mode}
            onChange={controls.theme.set}
            options={[
              { key: "light", label: t("am.theme.light") },
              { key: "dark", label: t("am.theme.dark") },
              { key: "system", label: t("am.theme.system") },
            ]}
          />
        ) : (
          <ChoiceGroup<"tr" | "en">
            variant="segmented"
            ariaLabel={entry.label}
            className="w-auto shrink-0"
            value={controls.language.value}
            onChange={controls.language.set}
            options={[
              { key: "tr", label: "TR" },
              { key: "en", label: "EN" },
            ]}
          />
        )}
      </div>
    );
  }

  const value =
    control.t === "value" && controls.callPrivacy
      ? t(controls.callPrivacy === "everyone" ? "calls.settings.who.everyone" : controls.callPrivacy === "following" ? "calls.settings.who.following" : "calls.settings.who.nobody")
      : null;
  return (
    <Link href={entry.href} onClick={onNavigate} data-menu-entry={entry.id} className={cn(ROW_BASE, pad)}>
      <IconSquare Icon={Icon} compact={compact} danger={danger} />
      {text()}
      {value && <span className="shrink-0 text-small font-medium text-text-muted">{value}</span>}
      <ChevronRight size={16} className={cn("shrink-0", danger ? "text-danger" : "text-text-muted")} aria-hidden />
    </Link>
  );
}

function RowGroup({ children, compact }: { children: ReactNode; compact?: boolean }) {
  return <div className={cn("overflow-hidden card-flat", compact ? "rounded-md" : "rounded-lg", "divide-y divide-border-soft")}>{children}</div>;
}

/** Sonuçlar: «Gidilecek yerler» ve «Ayarlar» grupları, sayı satırı; hiç yoksa boş durum. */
export function SearchResults({ search, controls, compact, onNavigate }: { search: MenuSearch; controls: MenuControls; compact?: boolean; onNavigate: () => void }) {
  const { t } = useTranslation();
  const go = search.results.filter((entry) => entry.kind === "go");
  const set = search.results.filter((entry) => entry.kind === "set");
  if (search.results.length === 0) {
    return (
      <div className="px-4 py-8 text-center" data-menu-empty="">
        <Search size={24} className="mx-auto text-text-muted" aria-hidden />
        <p className="mt-2 text-body font-semibold text-text">{t("am.search.none", { query: search.query.trim() })}</p>
        <p className="mt-0.5 text-small text-text-muted">{t("am.search.noneHint")}</p>
      </div>
    );
  }
  return (
    <div className="space-y-3" role="region" aria-label={t("am.search.resultsAria")} aria-live="polite">
      <p className="text-caption font-semibold text-text-muted" data-menu-count="">
        {t("am.search.count", { count: search.results.length })}
      </p>
      {go.length > 0 && (
        <section>
          <SectionLabel className="mb-1.5">{t("am.search.go", { count: go.length })}</SectionLabel>
          <RowGroup compact={compact}>
            {go.map((entry) => (
              <EntryRow key={entry.id} entry={entry} query={search.query} controls={controls} compact={compact} onNavigate={() => { search.commit(); onNavigate(); }} />
            ))}
          </RowGroup>
        </section>
      )}
      {set.length > 0 && (
        <section>
          <SectionLabel className="mb-1.5">{t("am.search.settings", { count: set.length })}</SectionLabel>
          <RowGroup compact={compact}>
            {set.map((entry) => (
              <EntryRow key={entry.id} entry={entry} query={search.query} controls={controls} compact={compact} onNavigate={() => { search.commit(); onNavigate(); }} />
            ))}
          </RowGroup>
        </section>
      )}
    </div>
  );
}

/** Kutu odaktayken ve boşken: son aramalar, sık kullanılan ayarlar, neleri arayabilirsin. */
export function SearchFocusView({ search, entries, controls, compact, onNavigate }: { search: MenuSearch; entries: MenuEntry[]; controls: MenuControls; compact?: boolean; onNavigate: () => void }) {
  const { t } = useTranslation();
  const frequent = FREQUENT_SETTING_IDS.map((id) => entries.find((entry) => entry.id === id)).filter((entry): entry is MenuEntry => Boolean(entry));
  const hintLabel: Record<string, string> = {
    notifications: t("am.hint.notifications"),
    privacy: t("am.hint.privacy"),
    developer: t("am.hint.developer"),
    appearance: t("am.hint.appearance"),
  };
  return (
    <div className="space-y-4" data-menu-focus="">
      {search.recent.length > 0 && (
        <section>
          <div className="mb-1.5 flex items-center justify-between">
            <SectionLabel>{t("am.search.recent")}</SectionLabel>
            <button type="button" onClick={search.clearRecent} className="rounded-sm px-1 text-caption font-semibold text-primary-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus">
              {t("am.search.clearRecent")}
            </button>
          </div>
          <ul className="flex flex-wrap gap-2">
            {search.recent.map((item) => (
              <li key={item}>
                <button
                  type="button"
                  onClick={() => search.setQuery(item)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-sm border border-border-strong bg-surface px-3 text-small font-medium text-text-secondary hover:bg-surface-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                >
                  <History size={16} aria-hidden />
                  {item}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section>
        <SectionLabel className="mb-1.5">{t("am.search.frequent")}</SectionLabel>
        <RowGroup compact={compact}>
          {frequent.map((entry) => (
            <EntryRow key={entry.id} entry={entry} controls={controls} compact={compact} onNavigate={onNavigate} />
          ))}
        </RowGroup>
      </section>
      <section>
        <SectionLabel className="mb-1.5">{t("am.search.canSearch")}</SectionLabel>
        <ul className="grid grid-cols-2 gap-2">
          {SEARCHABLE_HINTS.map((hint) => {
            const Icon = MENU_ICONS[hint.icon];
            return (
              <li key={hint.id}>
                <button
                  type="button"
                  onClick={() => search.setQuery(hint.query)}
                  className="flex min-h-12 w-full items-center gap-3 rounded-md card-soft px-3 text-left text-small font-semibold text-text hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                >
                  <Icon size={16} className="shrink-0 text-primary-text" aria-hidden />
                  <span className="truncate">{hintLabel[hint.id]}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
