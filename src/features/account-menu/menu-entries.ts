"use client";

import { useMemo } from "react";
import { useOwnProfile } from "@/features/auth/own-profile-provider";
import { MENU_ENTRIES, type MenuEntryDef } from "@/lib/account-menu/search-index";
import { useTranslation } from "@/lib/i18n/language-provider";
import type { TranslationKey } from "@/lib/i18n/translations";
import { profileHref } from "@/lib/utils";
import { MENU_ICONS } from "./menu-icons";
import type { IconComponent } from "@/components/icons/icon";

export type MenuVariant = "phone" | "popover";

/** Bir giriş için görünen metinler + simge + gerçek bağlantı. */
export interface MenuEntry extends MenuEntryDef {
  label: string;
  path: string;
  kw: string;
  Icon: IconComponent;
}

/** Satırın altındaki yol bilgisi (çeviri anahtarı). */
const PATH_KEY: Record<string, TranslationKey> = {
  saved: "am.p.library",
  following: "am.p.library",
  insights: "am.p.library",
  spaces: "am.p.work",
  teams: "am.p.work",
  studio: "am.p.work",
  compare: "am.p.work",
  communities: "am.p.main",
  content: "am.p.you",
  profile: "am.p.you",
  notifications: "am.p.notifications",
  account: "am.p.settingsAccount",
  privacy: "am.p.settingsPrivacy",
  presence: "am.p.settingsPrivacy",
  blocked: "am.p.settingsPrivacy",
  notifSettings: "am.p.settingsNotifications",
  dnd: "am.p.settingsNotifications",
  liveToast: "am.p.settingsNotifications",
  muted: "am.p.settingsNotifications",
  snoozed: "am.p.settingsNotifications",
  callPrivacy: "am.p.settingsCalls",
  theme: "am.p.settingsPreferences",
  language: "am.p.settingsPreferences",
  apiKeys: "am.p.settingsDeveloper",
  telegram: "am.p.settingsDeveloper",
  extension: "am.p.settingsDeveloper",
  aiTools: "am.p.settingsDeveloper",
  terms: "am.p.settingsLegal",
  privacyPolicy: "am.p.settingsLegal",
  deleteAccount: "am.p.settingsDanger",
};

/** Menüde aranabilir girişler: telefonda hepsi, masaüstü/tablet panelinde yalnız `desktop` işaretliler (sayfalar kenar çubuğunda/rayda zaten var). */
export function useMenuEntries(variant: MenuVariant): MenuEntry[] {
  const { t } = useTranslation();
  const { profile } = useOwnProfile();
  const profilePath = profile ? profileHref(profile) : "/profile";
  return useMemo(
    () =>
      MENU_ENTRIES.filter((entry) => variant === "phone" || entry.desktop).map((entry) => ({
        ...entry,
        href: entry.id === "profile" ? profilePath : entry.href,
        label: t(`am.s.${entry.id}` as TranslationKey),
        path: t(PATH_KEY[entry.id]),
        kw: t(`am.k.${entry.id}` as TranslationKey),
        Icon: MENU_ICONS[entry.icon],
      })),
    [variant, profilePath, t],
  );
}
