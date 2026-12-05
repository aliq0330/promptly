"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Check } from "@/components/icons/check";
import { ChevronDown } from "@/components/icons/chevron-down";
import { Pencil } from "@/components/icons/pencil";
import { Archive } from "@/components/icons/archive";
import { Search } from "@/components/icons/search";
import { PopoverMenu } from "@/components/ui/popover-menu";
import { SearchField } from "@/components/ui/search-field";
import { Button } from "@/components/ui/button";
import { useToast } from "@/features/groups/use-toast";
import { useTranslation } from "@/lib/i18n/language-provider";
import { archiveFile, fetchArchivedFiles, type ArchivedFile, type ProjectDetail } from "@/lib/supabase/team-projects";
import type { TeamActionError } from "@/lib/supabase/teams";
import { projectLink } from "@/lib/team-projects";
import { formatRelativeTime, cn } from "@/lib/utils";
import { fileUpdatedAt, matchesFileQuery, reviewShares, sortProjectFiles, type ProjectFileSort } from "@/lib/team-project-files";
import { toneClass } from "../team-ui";
import { RenameFileDialog } from "./project-dialogs";

/** Tablo sütunları (xl+): ad · öğe · pano · onay · güncelleme · ⋮ — mockup `ProjectPage.dc.html` (docs/history/523-*). */
const TABLE_COLUMNS = "xl:grid xl:grid-cols-[minmax(0,1fr)_3.75rem_3.75rem_12rem_6.5rem_2.75rem] xl:items-center xl:gap-3";
const FILE_TONES = ["primary", "plum", "success", "warning"] as const;

type SortKey = ProjectFileSort;
type FileSummary = ProjectDetail["files"][number];

/**
 * Proje ana ekranındaki dosya listesi (docs/history/523-*, mockup `ProjectPage.dc.html`): başlık sayısı + arama + sıralama; telefon/tablette
 * satırlar (küçük kolaj · ad + durum çipi · özet · onay çubuğu · ⋮), xl+'da tablo; liderde "Arşivlenenler". Satırın tamamı bağlantıdır (uzayan bağlantı), ⋮ üstte kalır.
 */
export function ProjectFilesList({
  teamId,
  detail,
  lead,
  legacy,
  onChanged,
}: {
  teamId: string;
  detail: ProjectDetail;
  lead: boolean;
  legacy: { href: string; itemCount: number } | null;
  onChanged: () => void;
}) {
  const { t, language } = useTranslation();
  const toast = useToast();
  const { project } = detail;
  const manage = lead && !project.archivedAt;
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [sort, setSort] = useState<SortKey>("updated");
  const [renaming, setRenaming] = useState<FileSummary | null>(null);
  const [archivedOpen, setArchivedOpen] = useState(false);
  const [archived, setArchived] = useState<ArchivedFile[] | null>(null);

  const rows = useMemo(() => {
    const mapped = detail.files.map((file, index) => ({ file, index, title: file.title, updatedAt: fileUpdatedAt(detail, file.id) }));
    return sortProjectFiles(mapped, sort).filter((row) => matchesFileQuery(row.title, query));
  }, [detail, sort, query]);

  const loadArchived = useCallback(() => {
    fetchArchivedFiles(project.id).then(setArchived, () => setArchived([]));
  }, [project.id]);
  useEffect(() => {
    if (archivedOpen) loadArchived();
  }, [archivedOpen, loadArchived, detail.files.length]);

  const run = async (action: () => Promise<void>, message: string) => {
    try {
      await action();
      toast.show(message);
      onChanged();
    } catch (error) {
      toast.show((error as TeamActionError).message || t("tm.error.generic"));
    }
  };
  const archive = (file: FileSummary) => {
    if ((file.pendingCount ?? 0) > 0) {
      toast.show(t("tm.error.file_has_pending"));
      return;
    }
    void run(() => archiveFile(file.id, true), t("tp.home.archivedToast", { title: file.title }));
  };
  const restore = (file: ArchivedFile) => void run(() => archiveFile(file.id, false), t("tp.home.restoredToast", { title: file.title }));

  const sortItems = (["updated", "name"] as const).map((key) => ({
    key,
    label: t(key === "updated" ? "tp.home.sort.updated" : "tp.home.sort.name"),
    icon: sort === key ? Check : undefined,
    onSelect: () => setSort(key),
  }));
  const sortTrigger = (
    <span className="inline-flex h-11 items-center gap-1.5 rounded-sm border border-border px-3 text-small text-text md:h-10">
      {t(sort === "updated" ? "tp.home.sort.updated" : "tp.home.sort.name")}
      <ChevronDown size={16} aria-hidden />
    </span>
  );
  const total = detail.files.length;

  return (
    <section className="space-y-3" data-testid="project-files-section">
      <div className="flex items-center gap-2 xl:hidden">
        <h2 className="min-w-0 flex-1 font-display text-h3 font-bold text-text" data-project-files-title>
          {t("tp.home.filesCount", { count: total })}
        </h2>
        <button
          type="button"
          onClick={() => setSearchOpen((open) => !open)}
          aria-pressed={searchOpen}
          aria-label={t("tp.home.searchOpen")}
          data-project-search-toggle=""
          className="grid h-11 w-11 shrink-0 place-items-center rounded-sm border border-border text-text hover:bg-surface-soft md:hidden"
        >
          <Search size={20} aria-hidden />
        </button>
        <span data-project-sort="phone">
          <PopoverMenu items={sortItems} label={t("tp.home.sort.aria")} trigger={sortTrigger} triggerClassName="rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus" />
        </span>
      </div>

      <div className={cn("items-center gap-2 md:flex", searchOpen ? "flex" : "hidden")}>
        <SearchField value={query} onChange={setQuery} placeholder={t("tp.home.search")} aria-label={t("tp.home.search")} wrapperClassName="min-w-0 flex-1" data-project-search="" />
        <span className="hidden xl:inline-flex" data-project-sort="desktop">
          <PopoverMenu items={sortItems} label={t("tp.home.sort.aria")} trigger={sortTrigger} triggerClassName="rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus" />
        </span>
      </div>

      {total === 0 && !legacy ? (
        <p className="rounded-xl border border-dashed border-border-soft p-5 text-small text-text-muted">{t(lead ? "tp.files.emptyLead" : "tp.files.empty")}</p>
      ) : (
        <ul className="divide-y divide-border-soft border-y border-border-soft xl:overflow-hidden xl:rounded-xl xl:border" data-testid="project-files">
          <li className={cn("hidden bg-surface-soft px-3 py-2 text-caption font-semibold text-text-secondary", TABLE_COLUMNS)} aria-hidden>
            <span>{t("tp.home.col.name")}</span>
            <span>{t("tp.home.col.items")}</span>
            <span>{t("tp.home.col.boards")}</span>
            <span>{t("tp.home.col.review")}</span>
            <span>{t("tp.home.col.updated")}</span>
            <span />
          </li>
          {legacy && (
            <li className={cn("relative flex min-h-[4.5rem] items-center gap-3 px-1 py-3 xl:min-h-14 xl:px-3 xl:py-2.5", TABLE_COLUMNS)}>
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <Thumb tone="plum" />
                <div className="min-w-0 flex-1 space-y-1">
                  <Link href={legacy.href} data-project-main-area="" data-small-target="" className="block truncate text-body font-semibold text-text after:absolute after:inset-0">
                    {t("tb.file.legacyTitle")}
                  </Link>
                  <p className="text-small text-text-secondary xl:hidden">{t("tp.home.sharedSub", { items: legacy.itemCount })}</p>
                </div>
              </div>
              <span className="hidden xl:block">{legacy.itemCount}</span>
              <span className="hidden xl:block">–</span>
              <span className="hidden xl:block">
                <Chip tone="primary">{t("tc.proj.projectWide")}</Chip>
              </span>
              <span className="hidden xl:block">–</span>
              <span className="hidden xl:block" />
            </li>
          )}
          {rows.map(({ file, index, updatedAt }) => {
            const pending = lead ? (file.pendingCount ?? 0) : 0;
            const reviewing = file.reviewRequired;
            const chipText = !reviewing ? t("tc.proj.directPublish") : pending > 0 ? t("tp.home.reviewPending", { count: pending }) : t("tp.file.reviewOn");
            const chipTone = reviewing && pending > 0 ? "warning" : "neutral";
            const updated = updatedAt ? formatRelativeTime(updatedAt, language) : null;
            const meta = [t("tp.file.counts", { items: file.itemCount, boards: file.boardCount ?? 0 }), updated].filter(Boolean).join(" · ");
            const showBar = reviewing && lead && file.pendingCount !== null && file.itemCount > 0;
            const bar = showBar ? <ReviewBar total={file.itemCount} pending={pending} /> : null;
            return (
              <li key={file.id} className={cn("relative flex min-h-[4.5rem] items-center gap-1 px-1 py-3 hover:bg-surface-soft/60 xl:min-h-14 xl:px-3 xl:py-2.5", TABLE_COLUMNS)} data-project-file-row={file.id}>
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <Thumb tone={FILE_TONES[index % FILE_TONES.length]} />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2">
                      <Link
                        href={projectLink(teamId, project.id, { file: file.id })}
                        data-file-card={file.id}
                        data-project-file-card=""
                        data-small-target=""
                        className="min-w-0 truncate text-body font-semibold text-text after:absolute after:inset-0"
                      >
                        {file.title}
                      </Link>
                      <span className="xl:hidden">
                        <Chip tone={chipTone}>{chipText}</Chip>
                      </span>
                    </div>
                    <p className="text-small text-text-secondary xl:hidden">{meta}</p>
                    <div className="xl:hidden">{bar}</div>
                  </div>
                </div>
                <span className="hidden text-small xl:block">{file.itemCount}</span>
                <span className="hidden text-small xl:block">{file.boardCount ?? 0}</span>
                <div className="hidden space-y-1 xl:block">
                  <Chip tone={chipTone}>{chipText}</Chip>
                  {bar}
                </div>
                <span className="hidden text-small text-text-secondary xl:block">{updated ?? "–"}</span>
                <div className="relative z-10 flex w-11 shrink-0 justify-center">
                  {manage && (
                    <PopoverMenu
                      label={t("tp.home.menu.aria")}
                      triggerClassName="flex h-11 w-11 items-center justify-center rounded-sm text-text-muted transition-colors hover:bg-surface-soft hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                      items={[
                        { key: "rename", label: t("tp.home.menu.rename"), icon: Pencil, onSelect: () => setRenaming(file) },
                        { key: "archive", label: t("tp.home.menu.archive"), icon: Archive, onSelect: () => archive(file) },
                      ]}
                    />
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {total > 0 && rows.length === 0 && <p className="px-1 text-small text-text-muted" data-project-no-match="">{t("tp.home.noMatch")}</p>}

      {manage && (
        <div className="pt-1" data-testid="project-archived">
          <button
            type="button"
            onClick={() => setArchivedOpen((open) => !open)}
            aria-expanded={archivedOpen}
            data-project-archived-toggle=""
            className="inline-flex min-h-11 items-center gap-1.5 text-small font-semibold text-text-secondary hover:text-text"
          >
            <ChevronDown size={16} aria-hidden className={archivedOpen ? "" : "-rotate-90"} />
            {t("tp.home.archived")}
            {archived ? ` · ${archived.length}` : ""}
          </button>
          {archivedOpen && (
            <ul className="divide-y divide-border-soft" data-project-archived-list="">
              {archived === null && <li className="px-1 py-3 text-small text-text-muted">…</li>}
              {archived?.length === 0 && <li className="px-1 py-3 text-small text-text-muted">{t("tp.home.archivedEmpty")}</li>}
              {archived?.map((file) => (
                <li key={file.id} className="flex min-h-14 items-center gap-3 px-1 py-2" data-project-archived-row={file.id}>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-body text-text">{file.title}</span>
                    <span className="block text-caption text-text-muted">{formatRelativeTime(file.archivedAt, language)}</span>
                  </span>
                  <Button type="button" variant="outline" size="sm" className="h-11 md:h-9" onClick={() => restore(file)} data-project-restore={file.id}>
                    {t("tp.home.restore")}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {renaming && (
        <RenameFileDialog
          file={renaming}
          onClose={() => setRenaming(null)}
          onDone={() => {
            setRenaming(null);
            onChanged();
          }}
        />
      )}
      {toast.node}
    </section>
  );
}

function Thumb({ tone }: { tone: string }) {
  return (
    <span aria-hidden className={cn("grid size-14 shrink-0 grid-cols-2 gap-1 rounded-md p-1.5", toneClass(tone))}>
      <span className="rounded-xs bg-current" />
      <span className="rounded-xs bg-surface" />
      <span className="rounded-xs bg-current opacity-45" />
      <span className="rounded-xs bg-surface/60" />
    </span>
  );
}

function Chip({ tone, children }: { tone: "primary" | "warning" | "neutral"; children: React.ReactNode }) {
  return (
    <span className={cn("inline-flex h-6 items-center whitespace-nowrap rounded-xs px-2 text-caption font-semibold", tone === "warning" ? "bg-warning-soft text-warning" : tone === "primary" ? "bg-primary-soft text-primary-text" : "bg-surface-soft text-text-secondary")}>
      {children}
    </span>
  );
}

/** Onaylı / bekleyen oranı: yalnız onay açık dosyada, lider için (bekleyen sayısını yalnız lider bilir). */
function ReviewBar({ total, pending }: { total: number; pending: number }) {
  const shares = reviewShares(total, pending);
  return (
    <span aria-hidden className="flex h-1.5 w-36 overflow-hidden rounded-full bg-surface-soft" data-project-review-bar="">
      <span className="bg-success" style={{ flex: shares.approved }} />
      <span className="bg-warning" style={{ flex: shares.pending }} />
    </span>
  );
}
