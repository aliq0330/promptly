"use client";

import type { ReactNode } from "react";
import { ChoiceGroup } from "@/components/ui/choice-group";
import { OptionGroup, type OptionItem } from "@/components/ui/option-group";
import { useTranslation } from "@/lib/i18n/language-provider";
import type { TranslationKey } from "@/lib/i18n/translations";
import { NOTIFY_MUTE_HOURS, type NotifyChatLevel, type NotifyPick } from "@/lib/notify-standard";

/** Bildirim standardı (docs/history/485-*): Topluluk odası ve ekip kanalı AYNI "Bildirimler" bölümünü kullanır; seçenekler ve sözcükler tek yerde. */

export const NOTIFY_PICK_LABEL: Record<NotifyPick, TranslationKey> = {
  default: "notify.level.default",
  all: "notify.level.all",
  mentions: "notify.level.mentions",
  none: "notify.level.none",
};

/** Kanal (ekip) düzeylerinin açıklamaları; oda sohbetlerinde bildirim üretilmediği için odanın kendi açıklamaları vardır (`notify.room.*`). */
export const NOTIFY_CHANNEL_HINT: Record<NotifyChatLevel, TranslationKey> = {
  all: "th.notify.all",
  mentions: "th.notify.mentions",
  none: "th.notify.none",
};

/** Üst kademe (ekip/proje) sessizken: bu sohbetten bildirim gelmez, alttaki seçim saklıdır ama etkisizdir. Tek dokunuşla üstün sesi açılır. */
export function NotifyInheritBanner({ scope, busy, onUnmute }: { scope: "team" | "project"; busy?: boolean; onUnmute: () => void }) {
  const { t } = useTranslation();
  return (
    <div data-channel-inherited={scope} className="space-y-1.5 rounded-xl border border-warning/40 bg-warning/5 px-3 py-2.5">
      <p className="text-small font-semibold text-text">{t(scope === "team" ? "th.inherit.team" : "th.inherit.project")}</p>
      <p className="text-caption text-text-secondary">{t("th.inherit.note")}</p>
      <button
        type="button"
        data-channel-unmute-parent
        disabled={busy}
        onClick={onUnmute}
        className="text-small font-semibold text-primary-text hover:underline disabled:opacity-50"
      >
        {t(scope === "team" ? "th.inherit.unmuteTeam" : "th.inherit.unmuteProject")}
      </button>
    </div>
  );
}

/**
 * Süreli sessizlik (docs/history/486-*): her kademede (topluluk, oda, ekip, proje, kanal) AYNI süreler ve cümle. Seçince `onPick(saat)`, etkinse bitişi
 * ve "Sesi aç" görünür. Süre bitince sunucu kendiliğinden eski düzeye döner (zamanlayıcı yok).
 */
export function NotifyMuteFor({ until, busy, hint, onPick, onClear, testId }: { until: string | null | undefined; busy?: boolean; hint?: string; onPick: (hours: number) => void; onClear: () => void; testId?: string }) {
  const { t, language } = useTranslation();
  // Sunucu yalnız GELECEKTEKİ bitişi döner (dolmuş süre null gelir); render içinde saat okunmaz.
  const active = Boolean(until);
  return (
    <div className="space-y-2" data-notify-mute={testId}>
      <p className="text-caption font-semibold text-text-muted">{t("notify.muteFor")}</p>
      <ChoiceGroup<string>
        variant="pill"
        ariaLabel={t("notify.muteFor")}
        value={null}
        disabled={busy}
        onChange={(key) => onPick(Number(key))}
        options={NOTIFY_MUTE_HOURS.map((h) => ({ key: String(h), label: t(`communities.notify.hours.${h}` as "communities.notify.hours.1") }))}
      />
      {active && until && (
        <p className="text-small text-text-secondary" data-notify-muted-until>
          {t("notify.mutedUntil", { until: new Date(until).toLocaleString(language === "en" ? "en-GB" : "tr-TR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) })}{" "}
          <button type="button" disabled={busy} onClick={onClear} className="font-semibold text-primary-text hover:underline disabled:opacity-50">
            {t("notify.unmute")}
          </button>
        </p>
      )}
      {hint && <p className="text-caption text-text-muted">{hint}</p>}
    </div>
  );
}

/**
 * "Bildirimler" bölümü: seçenek kartları (Varsayılan · Tüm mesajlar · Bahsetmeler · Sessiz; kademe hangilerini sunuyorsa onlar) + isteğe bağlı miras bandı.
 * Seçenekleri çağıran kurar (`items`); sıra ve etiketler `NOTIFY_PICK_LABEL`'dan gelir.
 */
export function NotifySection<K extends NotifyPick>({
  heading,
  value,
  items,
  onChange,
  disabled,
  testId,
  banner,
  mute,
}: {
  heading: string;
  value: K;
  items: { key: K; description: ReactNode }[];
  onChange: (next: K) => void;
  disabled?: boolean;
  /** Testler ve çözümleme için kademe adı: "room" | "channel". */
  testId: string;
  banner?: ReactNode;
  /** Altta "Geçici sessize al" satırı (`NotifyMuteFor`). */
  mute?: ReactNode;
}) {
  const { t } = useTranslation();
  const options: OptionItem<K>[] = items.map((item) => ({ key: item.key, label: t(NOTIFY_PICK_LABEL[item.key]), description: item.description }));
  return (
    <div className="space-y-2" data-notify-section={testId}>
      <p className="text-caption font-semibold text-text-muted">{heading}</p>
      {banner}
      <OptionGroup<K> value={value} options={options} onChange={onChange} ariaLabel={heading} disabled={disabled} />
      {mute}
    </div>
  );
}
