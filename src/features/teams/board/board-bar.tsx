"use client";

import Link from "next/link";
import { ListChecks } from "@/components/icons/list-checks";
import { ChevronLeft } from "@/components/icons/chevron-left";
import { Info } from "@/components/icons/info";
import { CommentGlyph } from "@/components/icons/comment-glyph";
import { ShareGlyph } from "@/components/icons/share-glyph";
import { Avatar } from "@/components/ui/avatar";
import { ProjectRoleChip } from "@/features/teams/project/project-ui";
import { useTranslation } from "@/lib/i18n/language-provider";
import { cn } from "@/lib/utils";
import type { TeamBoardConfig } from "./board-types";

/**
 * Pano yol çubuğu (docs/history/367-*): geri · üst konum + dosya/proje adı · kişiler · yorumlar · Paylaş · rolün · bilgi.
 * Telefonda aynı öğeler sıkışık satırdır (kişiler ve rol çipi gizli). Uygulama menüleri bu çubuğun dışında, yerinde kalır.
 */
export function TeamBoardBar({
  team,
  commentCount,
  commentsActive,
  onComments,
  onShare,
  onInfo,
}: {
  team: TeamBoardConfig;
  commentCount: number;
  commentsActive: boolean;
  onComments: () => void;
  onShare: () => void;
  onInfo: () => void;
}) {
  const { t } = useTranslation();
  const people = team.people.filter((person) => person.type === "member");
  const shown = people.slice(0, 3);
  const more = people.length - shown.length;
  return (
    <header className="flex h-16 shrink-0 items-center gap-3 border-b border-border-soft bg-surface px-3 md:gap-3 md:px-4" data-testid="team-board-bar">
      <Link href={team.backHref} aria-label={t("tp.page.back")} className="grid h-10 w-10 shrink-0 place-items-center rounded-sm border border-border-soft bg-surface text-text hover:bg-surface-soft" data-board-back="">
        <ChevronLeft size={20} aria-hidden />
      </Link>
      <div className="min-w-0 flex-1 leading-tight">
        <p className="truncate text-caption text-text-secondary">{team.fileTitle ? `${team.projectTitle} › ${team.teamName}` : team.teamName}</p>
        <h1 className="truncate font-display text-h3 font-extrabold text-text md:text-h2" data-board-title="">
          {team.fileTitle ?? team.projectTitle}
        </h1>
      </div>
      {shown.length > 0 && (
        <div className="hidden items-center md:flex" aria-hidden>
          {shown.map((person, index) => (
            <Avatar key={person.id} src={person.avatarUrl} alt="" size={32} className={cn("border-2 border-surface", index > 0 && "-ml-2")} />
          ))}
          {more > 0 && <span className="-ml-2 grid h-[30px] min-w-[30px] place-items-center rounded-sm border-2 border-surface bg-text-secondary px-1 text-caption font-semibold text-background">+{more}</span>}
        </div>
      )}
      {team.fileTitle && (
        <Link href={team.backHref} data-board-to-list="" className="hidden h-10 shrink-0 items-center gap-1.5 rounded-sm border border-border-soft bg-surface px-3 text-small font-semibold text-text hover:bg-surface-soft md:flex">
          <ListChecks size={16} aria-hidden />
          {t("tf.viewMode.list")}
        </Link>
      )}
      <button
        type="button"
        onClick={onComments}
        aria-pressed={commentsActive}
        aria-label={t("tb.comments.title")}
        data-testid="board-comments-toggle"
        className={cn("flex h-10 shrink-0 items-center gap-1.5 rounded-sm border px-3 text-small font-semibold", commentsActive ? "border-warning/40 bg-warning-soft text-text" : "border-border-soft bg-surface text-text hover:bg-surface-soft")}
      >
        <CommentGlyph size={20} aria-hidden />
        <span className="tabular-nums" data-board-comment-count="">{commentCount}</span>
      </button>
      <button type="button" onClick={onShare} data-testid="board-share-button" className="flex h-10 shrink-0 items-center gap-1.5 rounded-sm bg-primary px-4 text-small font-semibold text-primary-foreground hover:bg-primary-hover max-sm:w-10 max-sm:justify-center max-sm:px-0" aria-label={t("tb.share.button")}>
        <ShareGlyph size={20} aria-hidden />
        <span className="max-sm:hidden">{t("tb.share.button")}</span>
      </button>
      {team.role && <ProjectRoleChip role={team.role} className="hidden lg:inline-flex" />}
      <button type="button" onClick={onInfo} aria-label={t("tp.info.open")} data-path-info="" className="grid h-10 w-10 shrink-0 place-items-center rounded-sm border border-border-soft bg-surface text-primary-text hover:bg-surface-soft">
        <Info size={20} aria-hidden />
      </button>
    </header>
  );
}
