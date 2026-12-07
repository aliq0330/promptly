"use client";

import { BellGlyph } from "@/components/icons/bell-glyph";
import { BellOff } from "@/components/icons/bell-off";
import { useTranslation } from "@/lib/i18n/language-provider";
import { cn } from "@/lib/utils";
import { ChoiceGroup } from "@/components/ui/choice-group";
import { Badge } from "@/components/ui/badge";

/** Bildirim standardı (docs/history/487-*): anahtar yerine aynı sözlük — Tümü | Sessiz (ekip merkezindeki "Yalnız önemli" Bildirimler sayfasındadır). */
function MuteChoice({ muted, label, onToggle }: { muted: boolean; label: string; onToggle: (muted: boolean) => void }) {
  const { t } = useTranslation();
  return (
    <ChoiceGroup<"all" | "none">
      variant="segmented"
      ariaLabel={label}
      value={muted ? "none" : "all"}
      onChange={(next) => onToggle(next === "none")}
      options={[{ key: "all", label: t("notify.hub.all") }, { key: "none", label: t("notify.level.none") }]}
    />
  );
}

/**
 * Ekip / proje sessize alma kartı (docs/history/369-*): ekip ve proje sayfalarında AYNI görünüm. Sessizlik ekip → proje → kanal birleşimidir; bu kart
 * yalnız KENDİ düzeyini değiştirir ve neyi kapattığını açıkça yazar. Proje kartı, ekip de sessizse bunu ayrıca söyler (proje ayarı saklanır ama etkisizdir).
 */
export function MuteCard({
  scope,
  muted,
  teamMuted = false,
  busy,
  error,
  onToggle,
  compact = false,
}: {
  scope: "team" | "project" | "community";
  muted: boolean;
  /** Proje kartı için: ekibin tamamı sessiz mi (proje ayrıca sessiz değilse bile bildirim gelmez). */
  teamMuted?: boolean;
  busy: boolean;
  error: string | null;
  onToggle: (muted: boolean) => void;
  /** Kanal listesi sütununda tek satır (docs/history/381-*): yalnız başlık ve anahtar; açıklama cümlesi kalkar, uyarılar (proje için "ekip de sessiz", hata) altında kalır. */
  compact?: boolean;
}) {
  const { t } = useTranslation();
  const prefix = scope === "team" ? "th.mute.team" : scope === "community" ? "th.mute.community" : "th.mute.project";
  const effective = muted || (scope === "project" && teamMuted);
  if (compact) {
    return (
      <div data-mute-card={scope} data-muted={muted ? "true" : "false"} data-mute-compact="" className={cn("rounded-sm border px-4 py-1.5", effective ? "border-warning/40 bg-warning/5" : "border-border-soft bg-surface")}>
        <div className="flex items-center gap-3">
          <span aria-hidden className={cn("shrink-0", effective ? "text-warning" : "text-text-secondary")}>
            {effective ? <BellOff size={16} /> : <BellGlyph size={16} />}
          </span>
          <p className="min-w-0 flex-1 truncate text-small font-semibold text-text">{t(`${prefix}.title` as "th.mute.team.title")}</p>
          {/* min-w-max + nowrap: "Sessiz" satıra kırılmasın (docs/history/490-*). */}
          <span className={cn("min-w-max shrink-0 [&_[data-segment]]:whitespace-nowrap [&_[data-segment]_span]:[overflow-wrap:normal]", busy && "pointer-events-none opacity-60")}>
            <MuteChoice muted={muted} label={t(`${prefix}.title` as "th.mute.team.title")} onToggle={onToggle} />
          </span>
        </div>
        {scope === "project" && teamMuted && <p className="pb-1 pt-0.5 text-caption font-medium text-warning">{t("th.mute.project.teamMuted")}</p>}
        {error && (
          <p role="alert" className="pb-1 pt-0.5 text-caption text-danger">
            {error}
          </p>
        )}
      </div>
    );
  }
  return (
    <div data-mute-card={scope} data-muted={muted ? "true" : "false"} className={cn("rounded-lg border px-4 py-3", effective ? "border-warning/40 bg-warning/5" : "border-border-soft bg-surface")}>
      <div className="flex items-center gap-3">
        <span aria-hidden className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-full", effective ? "bg-warning-soft text-warning" : "bg-surface-soft text-text-secondary")}>
          {effective ? <BellOff size={20} /> : <BellGlyph size={20} />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-body font-semibold text-text">{t(`${prefix}.title` as "th.mute.team.title")}</p>
          <p className="text-caption text-text-secondary">{t(`${prefix}.${muted ? "on" : "off"}` as "th.mute.team.on")}</p>
        </div>
        <span className={cn("shrink-0", busy && "pointer-events-none opacity-60")}>
          <MuteChoice muted={muted} label={t(`${prefix}.title` as "th.mute.team.title")} onToggle={onToggle} />
        </span>
      </div>
      {scope === "project" && teamMuted && <p className="mt-2 text-caption font-medium text-warning">{t("th.mute.project.teamMuted")}</p>}
      {error && (
        <p role="alert" className="mt-2 text-caption text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

/** Satırlarda sessizliğin KAYNAĞINI söyleyen küçük etiket ("Sessiz", "Sessiz · proje", "Sessiz · ekip"). */
export function MuteChip({ scope }: { scope: "team" | "project" | "channel" | null | undefined }) {
  const { t } = useTranslation();
  if (!scope) return null;
  return (
    <Badge variant="neutral" size="sm" data-mute-chip={scope} className="shrink-0 text-text-muted">
      <BellOff size={12} aria-hidden />
      {t(`th.chip.${scope}` as "th.chip.team")}
    </Badge>
  );
}
