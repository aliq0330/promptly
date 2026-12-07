"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { BarChart3 } from "@/components/icons/bar-chart-3";
import { BellGlyph } from "@/components/icons/bell-glyph";
import { ChevronDown } from "@/components/icons/chevron-down";
import { ChevronRight } from "@/components/icons/chevron-right";
import { Code2 } from "@/components/icons/code-2";
import { Lock } from "@/components/icons/lock";
import { Moon } from "@/components/icons/moon";
import { Palette } from "@/components/icons/palette";
import { Phone } from "@/components/icons/phone";
import { UserCog } from "@/components/icons/user-cog";
import { ArrowLeftRight } from "@/components/icons/arrow-left-right";
import { Languages } from "@/components/icons/languages";
import { UsersRound } from "@/components/icons/users-round";
import { StudioGlyph } from "@/components/icons/studio-glyph";
import type { IconComponent } from "@/components/icons/icon";
import { Avatar } from "@/components/ui/avatar";
import { ChoiceGroup } from "@/components/ui/choice-group";
import { SectionLabel } from "@/components/ui/section-label";
import { SwitchRow } from "@/components/ui/switch";
import { OwnPresenceDot } from "@/features/presence/presence-menu";
import { useOwnProfile } from "@/features/auth/own-profile-provider";
import { useTranslation } from "@/lib/i18n/language-provider";
import type { TranslationKey } from "@/lib/i18n/translations";
import { cn, profileHref } from "@/lib/utils";
import { attentionHref, type MenuOverview } from "./use-menu-overview";
import type { MenuControls } from "./use-menu-controls";

/** Profil satırı (avatar + ad + «@kullanıcı · Profilini gör»). Telefonda `primary-soft` kartın içinde, panelde düz. */
export function MenuProfileRow({ onNavigate, large }: { onNavigate: () => void; large?: boolean }) {
  const { t } = useTranslation();
  const { profile } = useOwnProfile();
  if (!profile) return null;
  const size = large ? 56 : 40;
  return (
    <Link
      href={profileHref(profile)}
      onClick={onNavigate}
      aria-label={t("account.myProfile")}
      data-menu-profile=""
      className="flex items-center gap-3 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
    >
      <Avatar src={profile.avatarUrl} alt={profile.displayName} size={size} badge={<OwnPresenceDot avatarSize={size} />} />
      <span className="min-w-0 flex-1">
        <span className={cn("block truncate font-semibold text-text", large ? "text-h3" : "text-body")}>{profile.displayName}</span>
        <span className="block truncate text-small text-text-secondary">{t("am.handleLine", { username: profile.username })}</span>
      </span>
      <ChevronRight size={20} className="shrink-0 text-text-muted" aria-hidden />
    </Link>
  );
}

const CHIP = "inline-flex h-9 items-center gap-1.5 rounded-sm border px-3 text-small font-semibold transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus aria-busy:cursor-progress disabled:opacity-50 aria-busy:disabled:opacity-100";

/** «● Çevrimiçi ▾» ve «☾ Rahatsız etme» hızlı anahtarları. */
export function MenuChips({ controls }: { controls: MenuControls }) {
  const { t } = useTranslation();
  const { presence, dnd } = controls;
  const stateLabel = presence.online ? t("am.chip.online") : presence.hiddenByAudience ? t("am.chip.hidden") : t("am.chip.invisible");
  return (
    <div className="flex flex-wrap items-center gap-2" data-menu-chips="">
      {presence.available && (
        <button
          type="button"
          onClick={presence.toggle}
          aria-busy={presence.busy}
          aria-label={t("am.chip.presenceAria", { state: stateLabel })}
          data-menu-presence=""
          className={cn(CHIP, "border-border-strong bg-surface text-text")}
        >
          <span aria-hidden className={cn("size-2 rounded-full transition-colors duration-200", presence.online ? "bg-success" : "bg-border-strong")} />
          {presence.failed ? t("am.chip.failed") : stateLabel}
          <ChevronDown size={12} className="text-text-muted" aria-hidden />
        </button>
      )}
      <button
        type="button"
        onClick={dnd.toggle}
        disabled={!dnd.loaded}
        aria-busy={dnd.busy}
        aria-pressed={dnd.enabled}
        aria-label={t("am.chip.dndAria", { state: dnd.enabled ? dnd.range : t("account.off") })}
        data-menu-dnd=""
        className={cn(CHIP, dnd.enabled ? "border-primary bg-primary-soft text-primary-text" : "border-border-strong bg-surface text-text-secondary")}
      >
        <Moon size={16} aria-hidden />
        {dnd.failed ? t("am.chip.failed") : t("am.chip.dnd")}
      </button>
    </div>
  );
}

/** Tek satırlık dikkat şeridi: «2 davet · 1 onay seni bekliyor». Hiçbiri yoksa çizilmez; okunamayan sayı yok sayılır. */
export function AttentionStrip({ overview, onNavigate, className }: { overview: MenuOverview; onNavigate: () => void; className?: string }) {
  const { t } = useTranslation();
  const invites = overview.invites ?? 0;
  const approvals = overview.teamApprovals ?? 0;
  if (invites + approvals === 0) return null;
  const text = invites > 0 && approvals > 0 ? t("am.attn.both", { invites, approvals }) : invites > 0 ? t("am.attn.invites", { invites }) : t("am.attn.approvals", { approvals });
  return (
    <Link
      href={attentionHref(overview)}
      onClick={onNavigate}
      data-menu-attention=""
      className={cn("flex min-h-11 items-center gap-2 rounded-md border border-primary bg-primary-soft px-3 text-small font-semibold text-primary-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus", className)}
    >
      <BellGlyph size={16} className="shrink-0" aria-hidden />
      <span className="min-w-0 flex-1 truncate">{text}</span>
      <ChevronRight size={16} className="shrink-0" aria-hidden />
    </Link>
  );
}

function QuickRow({ icon: Icon, label, children, compact }: { icon: IconComponent; label: string; children: ReactNode; compact?: boolean }) {
  return (
    <div className={cn("flex items-center gap-3", compact ? "min-h-11 px-3" : "min-h-14 px-4")}>
      <span className={cn("grid shrink-0 place-items-center rounded-sm bg-surface-soft text-text-secondary", compact ? "size-7" : "size-9")}>
        <Icon size={compact ? 16 : 20} aria-hidden />
      </span>
      <span className={cn("min-w-0 flex-1 truncate font-semibold text-text", compact ? "text-small" : "text-body")}>{label}</span>
      {children}
    </div>
  );
}

/** «Hızlı ayarlar» kartı: Görünüm (Açık/Koyu/Sistem), Dil, Rahatsız etme saatleri, Canlı bildirim kartı. */
export function QuickSettings({ controls, compact }: { controls: MenuControls; compact?: boolean }) {
  const { t } = useTranslation();
  return (
    <section data-menu-quick="">
      <SectionLabel className="mb-1.5">{t("am.quick.title")}</SectionLabel>
      <div className={cn("divide-y divide-border-soft overflow-hidden card-flat", compact ? "rounded-md" : "rounded-lg")}>
        <QuickRow icon={Palette} label={t("account.appearance")} compact={compact}>
          <ChoiceGroup<"light" | "dark" | "system">
            variant="segmented"
            ariaLabel={t("account.appearance")}
            className="w-auto shrink-0"
            value={controls.theme.mode}
            onChange={controls.theme.set}
            options={[
              { key: "light", label: t("am.theme.light") },
              { key: "dark", label: t("am.theme.dark") },
              { key: "system", label: t("am.theme.system") },
            ]}
          />
        </QuickRow>
        <QuickRow icon={Languages} label={t("settings.languageTitle")} compact={compact}>
          <ChoiceGroup<"tr" | "en">
            variant="segmented"
            ariaLabel={t("settings.languageTitle")}
            className="w-auto shrink-0"
            value={controls.language.value}
            onChange={controls.language.set}
            options={[
              { key: "tr", label: "TR" },
              { key: "en", label: "EN" },
            ]}
          />
        </QuickRow>
        <SwitchRow checked={controls.dnd.enabled} onChange={() => controls.dnd.toggle()} disabled={!controls.dnd.loaded} label={t("am.dnd.title")} data-menu-quick-dnd="" className={cn("hover:bg-surface-soft", compact ? "min-h-11 px-3" : "min-h-14 px-4")}>
          <span className={cn("grid shrink-0 place-items-center rounded-sm bg-surface-soft text-text-secondary", compact ? "size-7" : "size-9")}>
            <Moon size={compact ? 16 : 20} aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className={cn("block truncate font-semibold text-text", compact ? "text-small" : "text-body")}>{t("am.dnd.title")}</span>
            <span className={cn("block truncate text-caption", controls.dnd.failed ? "text-danger" : "text-text-muted")}>{controls.dnd.failed ? t("am.switchFailed") : controls.dnd.range}</span>
          </span>
        </SwitchRow>
        <SwitchRow checked={controls.liveToast.on} onChange={() => controls.liveToast.toggle()} label={t("am.live.title")} data-menu-quick-live="" className={cn("hover:bg-surface-soft", compact ? "min-h-11 px-3" : "min-h-14 px-4")}>
          <span className={cn("grid shrink-0 place-items-center rounded-sm bg-surface-soft text-text-secondary", compact ? "size-7" : "size-9")}>
            <BellGlyph size={compact ? 16 : 20} aria-hidden />
          </span>
          <span className={cn("min-w-0 flex-1 truncate font-semibold text-text", compact ? "text-small" : "text-body")}>{t("am.live.title")}</span>
        </SwitchRow>
      </div>
    </section>
  );
}

interface SettingsLink {
  href: string;
  icon: IconComponent;
  label: TranslationKey;
}

const SETTINGS_LINKS: SettingsLink[] = [
  { href: "/settings/account", icon: UserCog, label: "settings.groupAccount" },
  { href: "/settings/privacy", icon: Lock, label: "settings.privacyTitle" },
  { href: "/settings/notifications", icon: BellGlyph, label: "nc.settings.title" },
  { href: "/settings/calls", icon: Phone, label: "calls.settings.title" },
  { href: "/settings/preferences", icon: Palette, label: "settings.groupPreferences" },
  { href: "/settings/developer", icon: Code2, label: "settings.groupDeveloper" },
];

/** «Ayarlar» dizini: telefonda altı satırlık liste, masaüstü/tablet panelinde 3×2 karo; «Tümü» ayarlar ana sayfasına gider. */
export function SettingsIndex({ onNavigate, compact }: { onNavigate: () => void; compact?: boolean }) {
  const { t } = useTranslation();
  return (
    <section data-menu-settings="">
      <div className="mb-1.5 flex items-center justify-between">
        <SectionLabel>{compact ? t("am.settings.pages") : t("am.settings.title")}</SectionLabel>
        <Link href="/settings" onClick={onNavigate} className="rounded-sm px-1 text-caption font-semibold text-primary-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus">
          {t("am.settings.all")}
        </Link>
      </div>
      {compact ? (
        <ul className="grid grid-cols-3 gap-2">
          {SETTINGS_LINKS.map((item) => (
            <li key={item.href}>
              <Link href={item.href} onClick={onNavigate} className="flex min-h-16 flex-col items-center justify-center gap-1 rounded-md card-soft px-1 text-center text-caption font-semibold text-text hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus">
                <item.icon size={20} className="text-primary-text" aria-hidden />
                <span className="max-w-full truncate">{t(item.label)}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <ul className="divide-y divide-border-soft overflow-hidden rounded-lg card-flat">
          {SETTINGS_LINKS.map((item) => (
            <li key={item.href}>
              <Link href={item.href} onClick={onNavigate} className="flex min-h-12 items-center gap-3 px-4 text-body font-semibold text-text hover:bg-surface-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus">
                <span className="grid size-9 shrink-0 place-items-center rounded-sm bg-surface-soft text-text-secondary">
                  <item.icon size={20} aria-hidden />
                </span>
                <span className="flex-1 truncate">{t(item.label)}</span>
                <ChevronRight size={16} className="shrink-0 text-text-muted" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const OFF_RAIL: { href: string; icon: IconComponent; label: TranslationKey }[] = [
  { href: "/following", icon: UsersRound, label: "nav.followingTile" },
  { href: "/insights", icon: BarChart3, label: "nav.insightsTile" },
  { href: "/studio", icon: StudioGlyph, label: "nav.studio" },
  { href: "/prompts/compare", icon: ArrowLeftRight, label: "am.tile.compare" },
];

/** Tabletin rayında olmayan dört hedef (Takip, Panel, Studio, Karşılaştır); yalnız `md–lg` panelinde görünür, kenar çubuğu olan `lg+`'ta gizlidir. */
export function OffRailRow({ onNavigate }: { onNavigate: () => void }) {
  const { t } = useTranslation();
  return (
    <section className="lg:hidden" data-menu-offrail="">
      <SectionLabel className="mb-1.5">{t("am.offRail")}</SectionLabel>
      <ul className="grid grid-cols-4 gap-2">
        {OFF_RAIL.map((item) => (
          <li key={item.href}>
            <Link href={item.href} onClick={onNavigate} className="flex min-h-16 flex-col items-center justify-center gap-1 rounded-md card-soft px-1 text-center text-caption font-semibold text-text hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus">
              <item.icon size={20} className="text-primary-text" aria-hidden />
              <span className="max-w-full truncate">{t(item.label)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
