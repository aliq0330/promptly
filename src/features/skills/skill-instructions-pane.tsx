"use client";

import { useMemo } from "react";
import { InlineAlert } from "@/components/ui/inline-alert";
import { useTranslation } from "@/lib/i18n/language-provider";
import { renderSkillMd } from "@/lib/skills/skill-md";
import type { SkillLicense } from "@/types";

export const INSTRUCTIONS_MAX = 60000;

/** SKILL.md'nin üst bilgi satırları: ad, açıklama, lisans ve sürüm formdaki alanlardan ÜRETİLİR (elle yazılmaz). */
export function useSkillFrontmatter({ slug, summary, license, version }: { slug: string; summary: string; license: SkillLicense; version: string }): string[] {
  return useMemo(() => renderSkillMd({ slug: slug || "skill-adi", summary, instructions: "", license, version: version || "1.0.0" }).trimEnd().split("\n"), [slug, summary, license, version]);
}

/**
 * SKILL.md'nin gövdesinin TEK düzenleyicisi (docs/history/505-*): hem editörün "Talimat" adımı hem de dosya gezgininde SKILL.md satırı bunu çizer
 * (aynı `instructions` durumunu okurlar). `frontmatter` verilirse üretilen üst bilgi satırları ve açıklaması gövdenin üstünde görünür.
 */
export function SkillInstructionsPane({
  id,
  instructions,
  onChange,
  error,
  frontmatter,
  className,
}: {
  id: string;
  instructions: string;
  onChange: (value: string) => void;
  error: string | null;
  frontmatter?: string[];
  className?: string;
}) {
  const { t } = useTranslation();
  return (
    <div className={className ?? "flex min-h-full flex-col"}>
      {frontmatter && (
        <>
          <div className="p-3">
            <InlineAlert tone="info">{t("skill.pkg.frontmatterNotice")}</InlineAlert>
          </div>
          <div className="prompt-text bg-surface-soft py-1 text-small text-text-secondary" data-skill-frontmatter="">
            {frontmatter.map((line, index) => (
              <div key={index} className="flex gap-3 px-3 leading-6">
                <span className="w-6 shrink-0 select-none text-right text-text-muted" aria-hidden>
                  {index + 1}
                </span>
                <span className="min-w-0 flex-1 whitespace-pre-wrap break-words">{line || " "}</span>
              </div>
            ))}
          </div>
        </>
      )}
      <textarea
        id={id}
        value={instructions}
        onChange={(event) => onChange(event.target.value)}
        maxLength={INSTRUCTIONS_MAX}
        aria-label={t("skill.instructionsLabel")}
        aria-invalid={Boolean(error)}
        placeholder={t("skill.instructionsPlaceholder")}
        spellCheck={false}
        className="prompt-text min-h-64 w-full flex-1 resize-none bg-surface px-4 py-3 text-small text-text focus-ring-inset"
      />
      <div className="flex items-center justify-between gap-2 border-t border-border-soft px-4 py-1.5 text-caption">
        <span className={error ? "text-danger" : "text-text-muted"}>{error ?? t("skill.instructionsHint")}</span>
        <span className="shrink-0 text-text-muted">
          {instructions.length} / {INSTRUCTIONS_MAX}
        </span>
      </div>
    </div>
  );
}
