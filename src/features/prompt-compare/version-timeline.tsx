"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useTranslation } from "@/lib/i18n/language-provider";
import type { TranslationKey } from "@/lib/i18n/translations";
import type { SlotRef } from "@/lib/prompt-compare/url-state";
import type { ChangedField, VersionOption } from "@/lib/prompt-compare/versions";
import { formatRelativeTime } from "@/lib/utils";
import { cn } from "@/lib/utils";

const SOURCE_KEY: Record<"initial" | "owner_edit" | "edit_suggestion_accepted", TranslationKey> = {
  initial: "promptHistory.sourceInitial",
  owner_edit: "promptHistory.sourceOwnerEdit",
  edit_suggestion_accepted: "promptHistory.sourceSuggestionAccepted",
};
const FIELD_KEY: Record<ChangedField, TranslationKey> = {
  title: "cmp.versions.field.title",
  description: "cmp.versions.field.description",
  promptText: "cmp.versions.field.promptText",
  tool: "cmp.versions.field.tool",
};

/**
 * Sürüm zaman çizelgesi: promptun mevcut sürüm geçmişi (yeni bir sürüm sistemi YOK). Her sürümde tarih, kaynak (ilk sürüm / sahibi düzenledi / öneri kabul
 * edildi), bir önceki sürüme göre hesaplanan değişiklik özeti ve "A yap / B yap". Seçili A/B satırda işaretlidir.
 */
export function VersionTimeline({
  options,
  a,
  b,
  onSelect,
  authorName,
}: {
  options: VersionOption[];
  a: SlotRef["version"];
  b: SlotRef["version"];
  onSelect: (slot: "a" | "b", version: SlotRef["version"]) => void;
  authorName: string;
}) {
  const { t, language } = useTranslation();
  const keyOf = (option: VersionOption) => (option.version === null ? "current" : String(option.version));
  return (
    <Card padding="md" className="space-y-3" data-compare-section="timeline">
      <div>
        <h2 className="text-h3 font-bold text-text">{t("cmp.versions.title")}</h2>
        <p className="text-small text-text-muted">{t("cmp.versions.help")}</p>
      </div>
      {options.length < 2 && <p className="rounded-md bg-surface-soft p-3 text-small text-text-secondary">{t("cmp.versions.none")}</p>}
      <ol className="space-y-2" aria-label={t("cmp.versions.title")}>
        {options.map((option) => {
          const isA = option.version === a;
          const isB = option.version === b;
          const change = option.change;
          const label = option.number === null ? t("cmp.current") : option.isCurrent ? t("cmp.versionCurrent", { n: String(option.number) }) : t("cmp.versionLabel", { n: String(option.number) });
          return (
            <li
              key={keyOf(option)}
              data-version-option={keyOf(option)}
              className={cn("flex flex-col gap-2 rounded-md border p-3 sm:flex-row sm:items-center", isA || isB ? "border-primary bg-primary-soft" : "border-border-soft")}
            >
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 text-label font-semibold text-text">
                  {label}
                  {isA && <Badge variant="accent">{t("cmp.versions.isA")}</Badge>}
                  {isB && <Badge variant="accent">{t("cmp.versions.isB")}</Badge>}
                </p>
                <p className="mt-0.5 text-caption text-text-muted">
                  {option.snapshot ? `${formatRelativeTime(option.snapshot.createdAt, language)} · ${t(SOURCE_KEY[option.snapshot.source])}` : t("cmp.current")}
                  {option.snapshot && ` · ${t("cmp.versions.byAuthor", { name: authorName })}`}
                </p>
                <p className="mt-1 flex flex-wrap items-center gap-1.5 text-caption text-text-secondary">
                  {change.fields.length === 0 && change.addedWords === 0 && change.removedWords === 0 ? (
                    <span>{t("cmp.versions.noChange")}</span>
                  ) : (
                    <>
                      <span>{t("cmp.versions.changeWords", { added: String(change.addedWords), removed: String(change.removedWords) })}</span>
                      {change.fields.length > 0 && <span>· {t("cmp.versions.changeFields", { fields: change.fields.map((field) => t(FIELD_KEY[field])).join(", ") })}</span>}
                    </>
                  )}
                </p>
              </div>
              <div className="flex shrink-0 gap-2">
                <Button type="button" size="sm" variant={isA ? "primary" : "outline"} aria-pressed={isA} onClick={() => onSelect("a", option.version)} data-version-set-a={keyOf(option)}>
                  {t("cmp.versions.setA")}
                </Button>
                <Button type="button" size="sm" variant={isB ? "primary" : "outline"} aria-pressed={isB} onClick={() => onSelect("b", option.version)} data-version-set-b={keyOf(option)}>
                  {t("cmp.versions.setB")}
                </Button>
              </div>
            </li>
          );
        })}
      </ol>
    </Card>
  );
}
