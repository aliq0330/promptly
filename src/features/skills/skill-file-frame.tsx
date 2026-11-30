"use client";

import { useState, type ReactNode } from "react";
import { List } from "@/components/icons/list";
import { X } from "@/components/icons/x";
import { IconButton } from "@/components/ui/icon-button";
import { useTranslation } from "@/lib/i18n/language-provider";
import { cn } from "@/lib/utils";

/**
 * Dosya gezgini çerçevesi (editör ve detay sayfası ortak, docs/history/407-*): düzen ekrana değil ÇERÇEVENİN kendi genişliğine bakar (docs/history/505-*:
 * editörde çerçeve 760 px'lik adım sütununa girer). ≥ 32rem'de solda ağaç, ortada dosya; ≥ 56rem'de sağda isteğe bağlı önizleme, daha darda önizleme
 * "Düzenle | Önizleme" anahtarıyla dosya alanının yerini alır. Dar çerçevede ağaç ayrı bir kart DEĞİL, aynı kartın ikinci hâlidir: ☰ ağacı açar
 * (dosya görünümünün yerini alır), dosya seçilince ya da ✕ ile dosya görünümü geri gelir. Hangi hâlde olduğunu üst bileşen tutar (`treeOpen`).
 */
export function SkillFileFrame({
  tree,
  treeTitle,
  treeActions,
  treeFooter,
  path,
  viewerActions,
  viewer,
  preview,
  treeOpen,
  onTreeOpenChange,
  className,
}: {
  tree: ReactNode;
  treeTitle: string;
  treeActions?: ReactNode;
  treeFooter?: ReactNode;
  path: string;
  viewerActions?: ReactNode;
  viewer: ReactNode;
  preview?: ReactNode;
  treeOpen: boolean;
  onTreeOpenChange: (open: boolean) => void;
  className?: string;
}) {
  const { t } = useTranslation();
  const [compactView, setCompactView] = useState<"edit" | "preview">("edit");
  const showCompactPreview = Boolean(preview) && compactView === "preview";
  return (
    <div className={cn("@container flex h-[34rem] overflow-hidden rounded-lg card-flat md:h-[36rem]", className)} data-skill-file-frame="" data-tree-open={treeOpen ? "true" : "false"}>
      <div className={cn("flex min-h-0 flex-col @lg:w-60 @lg:shrink-0 @lg:border-r @lg:border-border-soft", treeOpen ? "@max-lg:flex-1" : "@max-lg:hidden")}>
        <div className="flex h-11 shrink-0 items-center gap-1 border-b border-border-soft pl-3 pr-1.5">
          <span className="min-w-0 flex-1 truncate text-small font-semibold text-text">{treeTitle}</span>
          {treeActions}
          <IconButton label={t("skill.pkg.closeTree")} className="h-9 w-9 @lg:hidden" onClick={() => onTreeOpenChange(false)} data-skill-tree-close="">
            <X size={20} />
          </IconButton>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-2">{tree}</div>
        {treeFooter && <div className="shrink-0 border-t border-border-soft px-3 py-2">{treeFooter}</div>}
      </div>

      <div className={cn("flex min-h-0 min-w-0 flex-1 flex-col", treeOpen && "@max-lg:hidden")}>
        <div className="flex h-11 shrink-0 items-center gap-1 border-b border-border-soft pl-1.5 pr-1.5 @lg:pl-4">
          <IconButton label={t("skill.pkg.openTree")} className="h-9 w-9 @lg:hidden" onClick={() => onTreeOpenChange(true)} data-skill-tree-open="">
            <List size={20} />
          </IconButton>
          <span className="min-w-0 flex-1 truncate font-mono text-caption font-medium text-text" data-skill-frame-path="">
            {path}
          </span>
          {preview && (
            <div role="group" aria-label={t("skill.pkg.viewToggle")} className="flex shrink-0 gap-0.5 @4xl:hidden" data-skill-preview-toggle="">
              {(["edit", "preview"] as const).map((view) => (
                <button
                  key={view}
                  type="button"
                  aria-pressed={compactView === view}
                  onClick={() => setCompactView(view)}
                  className={cn(
                    "h-9 rounded-sm px-2.5 text-caption font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
                    compactView === view ? "bg-primary-soft text-primary-text" : "text-text-muted hover:bg-surface-soft",
                  )}
                >
                  {view === "edit" ? t("cs.edit") : t("cs.preview")}
                </button>
              ))}
            </div>
          )}
          {viewerActions}
        </div>
        <div className={cn("min-h-0 flex-1 overflow-y-auto", showCompactPreview && "@max-4xl:hidden")}>{viewer}</div>
        {showCompactPreview && <div className="min-h-0 flex-1 overflow-y-auto bg-background @4xl:hidden">{preview}</div>}
      </div>

      {preview && <div className="hidden min-h-0 min-w-0 flex-1 flex-col border-l border-border-soft bg-background @4xl:flex">{preview}</div>}
    </div>
  );
}
