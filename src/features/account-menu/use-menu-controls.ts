"use client";

import { useCallback, useEffect, useState } from "react";
import { useTheme, type ThemeMode } from "@/components/theme/theme-provider";
import { useMyPresence } from "@/features/presence/presence-provider";
import { setLiveToastsEnabled, useLiveToastsEnabled } from "@/features/notifications/live-toast-pref";
import { useQuietHours } from "@/features/notifications/quiet-hours-store";
import { useTranslation } from "@/lib/i18n/language-provider";
import { minutesToTime } from "@/lib/live-notification-prefs";
import { isSelfHidden } from "@/lib/presence";
import { fetchMyCallSettings, type MyCallSettings } from "@/lib/supabase/calls";

/**
 * «Sen» menüsünün satır içi denetimleri tek yerde (docs/history/529-*): çevrimiçi durumu, rahatsız etme saatleri, canlı bildirim kartı, görünüm, dil ve
 * «kim arayabilir» değeri. Her denetim mevcut ayar deposunu/sağlayıcısını kullanır (ikinci bir durum kaynağı yoktur); kayıt başarısız olursa depo kendi
 * değerini geri alır ve burada `failed` işaretlenir (satırın altında kısa uyarı).
 */
export interface MenuControls {
  presence: { available: boolean; online: boolean; hiddenByAudience: boolean; busy: boolean; failed: boolean; toggle: () => void };
  dnd: { loaded: boolean; enabled: boolean; range: string; busy: boolean; failed: boolean; toggle: () => void };
  liveToast: { on: boolean; toggle: () => void };
  theme: { mode: ThemeMode; set: (mode: ThemeMode) => void };
  language: { value: "tr" | "en"; set: (value: "tr" | "en") => void };
  callPrivacy: MyCallSettings["privacy"] | null;
}

let callSettingsCache: MyCallSettings | null = null;

export function useMenuControls(active: boolean): MenuControls {
  const { language, setLanguage } = useTranslation();
  const { mode, setMode } = useTheme();
  const { me, available, update } = useMyPresence();
  const { quiet, loaded, save } = useQuietHours();
  const liveOn = useLiveToastsEnabled();
  const [presenceBusy, setPresenceBusy] = useState(false);
  const [presenceFailed, setPresenceFailed] = useState(false);
  const [dndBusy, setDndBusy] = useState(false);
  const [dndFailed, setDndFailed] = useState(false);
  // İyimser değerler: dokunuşta anında görünür, sunucu cevabı gelince (ya da hata olunca) bırakılır.
  const [pendingInvisible, setPendingInvisible] = useState<boolean | null>(null);
  const [pendingDnd, setPendingDnd] = useState<boolean | null>(null);
  const [call, setCall] = useState<MyCallSettings | null>(callSettingsCache);

  // «Kim arayabilir» değeri yalnız menü açıkken, bir kez okunur (hata sessizdir: değer satırı gösterilmez).
  useEffect(() => {
    if (!active || callSettingsCache) return;
    let cancelled = false;
    fetchMyCallSettings().then(
      (value) => {
        callSettingsCache = value;
        if (!cancelled) setCall(value);
      },
      () => undefined,
    );
    return () => {
      cancelled = true;
    };
  }, [active]);

  const invisible = me?.mode === "invisible";
  const togglePresence = useCallback(async () => {
    if (presenceBusy || !me) return;
    setPresenceBusy(true);
    setPresenceFailed(false);
    setPendingInvisible(!invisible);
    try {
      await update({ mode: invisible ? "auto" : "invisible" });
    } catch {
      setPresenceFailed(true);
    } finally {
      setPendingInvisible(null);
      setPresenceBusy(false);
    }
  }, [presenceBusy, me, update, invisible]);

  const toggleDnd = useCallback(async () => {
    if (dndBusy) return;
    setDndBusy(true);
    setDndFailed(false);
    setPendingDnd(!quiet.enabled);
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || quiet.tz;
      await save({ ...quiet, enabled: !quiet.enabled, tz });
    } catch {
      setDndFailed(true);
    } finally {
      setPendingDnd(null);
      setDndBusy(false);
    }
  }, [dndBusy, save, quiet]);

  return {
    presence: {
      available: available && Boolean(me),
      online: Boolean(me) && (pendingInvisible !== null ? !pendingInvisible && me!.audience !== "nobody" : !isSelfHidden(me!.mode, me!.audience)),
      hiddenByAudience: Boolean(me) && (pendingInvisible !== null ? !pendingInvisible : me!.mode !== "invisible") && me!.audience === "nobody",
      busy: presenceBusy,
      failed: presenceFailed,
      toggle: () => void togglePresence(),
    },
    dnd: {
      loaded,
      enabled: pendingDnd ?? quiet.enabled,
      range: `${minutesToTime(quiet.startMinute)} – ${minutesToTime(quiet.endMinute)}`,
      busy: dndBusy,
      failed: dndFailed,
      toggle: () => void toggleDnd(),
    },
    liveToast: { on: liveOn, toggle: () => setLiveToastsEnabled(!liveOn) },
    theme: { mode, set: setMode },
    language: { value: language, set: setLanguage },
    callPrivacy: call?.privacy ?? null,
  };
}
