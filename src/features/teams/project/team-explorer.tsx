"use client";

import Link from "next/link";
import { useEffect, useId, useState } from "react";
import { ChevronDown } from "@/components/icons/chevron-down";
import { ChevronRight } from "@/components/icons/chevron-right";
import { Plus } from "@/components/icons/plus";
import { X } from "@/components/icons/x";
import { Portal } from "@/components/ui/portal";
import { SectionLabel } from "@/components/ui/section-label";
import { useTranslation } from "@/lib/i18n/language-provider";
import { listProjects, type ProjectDetail, type ProjectFileSummary, type ProjectSummary } from "@/lib/supabase/team-projects";
import { projectLink } from "@/lib/team-projects";
import { cn } from "@/lib/utils";

/**
 * Proje gezgini (docs/history/522-*): bulunduğun yer her zaman görünür. Masaüstünde (≥1280) kalıcı 230 px sol bölme, tablette "☰ Dosyalar"
 * ile soldan açılan çekmece, telefonda yok (üst çubuktaki yol ve geri düğmesi aynı işi görür). Projeler ve dosyaları tek ağaçtır: geçerli
 * proje açık, diğerleri ▸ ile açılır; "+ Yeni dosya" yalnız proje liderinde. Veri: `team_projects_list` (özet) + geçerli projenin ayrıntısı.
 */

interface ExplorerProject {
  id: string;
  title: string;
  archived: boolean;
  files: Pick<ProjectFileSummary, "id" | "title" | "itemCount">[];
}

function fromSummary(list: ProjectSummary[], current: ProjectDetail): ExplorerProject[] {
  const out: ExplorerProject[] = list.map((project) => ({ id: project.id, title: project.title, archived: Boolean(project.archivedAt), files: project.files.map((file) => ({ id: file.id, title: file.title, itemCount: file.itemCount })) }));
  // Geçerli projenin dosyaları ayrıntıdan gelir (liste özetinden daha güncel: yeni açılan dosya hemen görünür).
  const own = { id: current.project.id, title: current.project.title, archived: Boolean(current.project.archivedAt), files: current.files.map((file) => ({ id: file.id, title: file.title, itemCount: file.itemCount })) };
  const index = out.findIndex((project) => project.id === own.id);
  if (index >= 0) out[index] = own;
  else out.unshift(own);
  return out;
}

export function useExplorerProjects(teamId: string, current: ProjectDetail): ExplorerProject[] {
  const [list, setList] = useState<ProjectSummary[] | null>(null);
  useEffect(() => {
    let alive = true;
    listProjects(teamId).then(
      (data) => alive && setList(data),
      () => alive && setList([]),
    );
    return () => {
      alive = false;
    };
  }, [teamId]);
  return fromSummary(list ?? [], current);
}

export function TeamExplorer({ teamId, projects, currentProjectId, currentFileId, canCreateFile, onNewFile, onNavigate }: { teamId: string; projects: ExplorerProject[]; currentProjectId: string; currentFileId: string | null; canCreateFile: boolean; onNewFile: () => void; onNavigate?: () => void }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState<Set<string>>(() => new Set([currentProjectId]));
  const toggle = (id: string) =>
    setOpen((set) => {
      const next = new Set(set);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  return (
    <nav aria-label={t("tf.explorer.aria")} data-testid="team-explorer" className="space-y-1">
      <SectionLabel className="px-2 pb-1">{t("tf.explorer.projects")}</SectionLabel>
      <ul className="space-y-0.5">
        {projects
          .filter((project) => !project.archived || project.id === currentProjectId)
          .map((project) => {
            const expanded = open.has(project.id);
            const Chevron = expanded ? ChevronDown : ChevronRight;
            const isCurrent = project.id === currentProjectId;
            return (
              <li key={project.id} data-explorer-project={project.id}>
                <div className="flex items-center">
                  <button type="button" onClick={() => toggle(project.id)} aria-expanded={expanded} aria-label={t("tf.explorer.toggle", { name: project.title })} className="grid h-9 w-8 shrink-0 place-items-center rounded-sm text-text-secondary hover:bg-surface-soft max-md:h-11 max-md:w-11">
                    <Chevron size={16} aria-hidden />
                  </button>
                  <Link href={projectLink(teamId, project.id)} onClick={onNavigate} aria-current={isCurrent && !currentFileId ? "page" : undefined} className={cn("flex min-h-9 min-w-0 flex-1 items-center rounded-sm px-2 text-small font-semibold hover:bg-surface-soft max-md:min-h-11", isCurrent ? "text-text" : "text-text-secondary")}>
                    <span className="truncate">{project.title}</span>
                  </Link>
                </div>
                {expanded && (
                  <ul className="ml-8 space-y-0.5 border-l border-border-soft pl-2">
                    {project.files.map((file) => {
                      const active = isCurrent && file.id === currentFileId;
                      return (
                        <li key={file.id}>
                          <Link
                            href={projectLink(teamId, project.id, { view: "file", file: file.id })}
                            onClick={onNavigate}
                            aria-current={active ? "page" : undefined}
                            data-explorer-file={file.id}
                            className={cn("flex min-h-9 items-center gap-2 rounded-sm px-2 text-small hover:bg-surface-soft max-md:min-h-11", active ? "bg-primary-soft font-semibold text-primary-text" : "text-text")}
                          >
                            <span className="min-w-0 flex-1 truncate">{file.title}</span>
                            <span className="shrink-0 text-caption tabular-nums text-text-muted">{file.itemCount}</span>
                          </Link>
                        </li>
                      );
                    })}
                    {isCurrent && canCreateFile && (
                      <li>
                        <button type="button" onClick={() => { onNavigate?.(); onNewFile(); }} data-explorer-new-file className="flex min-h-9 w-full items-center gap-2 rounded-sm px-2 text-small font-semibold text-primary-text hover:bg-surface-soft max-md:min-h-11">
                          <Plus size={16} aria-hidden />
                          {t("tf.explorer.newFile")}
                        </button>
                      </li>
                    )}
                  </ul>
                )}
              </li>
            );
          })}
      </ul>
    </nav>
  );
}

/** Tablette soldan açılan çekmece (☰ Dosyalar): karartıya dokunmak ya da Esc kapatır. */
export function ExplorerDrawer({ onClose, children }: { onClose: () => void; children: React.ReactNode }) {
  const { t } = useTranslation();
  const id = useId();
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <Portal>
      <div className="fixed inset-0 z-(--z-popover)" data-testid="explorer-drawer">
        <button type="button" aria-label={t("common.close")} onClick={onClose} className="absolute inset-0 bg-scrim" />
        <aside role="dialog" aria-modal="true" aria-labelledby={id} className="absolute inset-y-0 left-0 flex w-[19rem] max-w-[85%] flex-col overflow-hidden bg-surface shadow-pop animate-fade-in">
          <div className="flex shrink-0 items-center gap-2 border-b border-border-soft px-4 py-3">
            <h2 id={id} className="min-w-0 flex-1 font-display text-h3 font-bold text-text">
              {t("tf.explorer.files")}
            </h2>
            <button type="button" onClick={onClose} aria-label={t("common.close")} className="grid h-11 w-11 place-items-center rounded-sm text-text-secondary hover:bg-surface-soft">
              <X size={20} aria-hidden />
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-3">{children}</div>
        </aside>
      </div>
    </Portal>
  );
}
