"use client";

import Link from "next/link";
import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { ArrowLeftRight } from "@/components/icons/arrow-left-right";
import { BarChart3 } from "@/components/icons/bar-chart-3";
import { BookmarkGlyph } from "@/components/icons/bookmark-glyph";
import { TeamGlyph } from "@/components/icons/team-glyph";
import { Eye } from "@/components/icons/eye";
import { EyeOff } from "@/components/icons/eye-off";
import { GripVertical } from "@/components/icons/grip-vertical";
import { Library } from "@/components/icons/library";
import { RotateCcw } from "@/components/icons/rotate-ccw";
import { SpaceGlyph } from "@/components/icons/space-glyph";
import { CommunityGlyph } from "@/components/icons/community-glyph";
import { UsersRound } from "@/components/icons/users-round";
import { StudioGlyph } from "@/components/icons/studio-glyph";
import type { IconComponent } from "@/components/icons/icon";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/field";
import { SectionLabel } from "@/components/ui/section-label";
import { StorageImage } from "@/components/ui/storage-media";
import { TILE_SIZES, TILE_SPAN, hiddenTiles, isDefaultTilePrefs, moveTile, moveTileTo, resetTilePrefs, setTileHidden, setTileSize, tileSize, visibleTiles, type TileId, type TilePrefs, type TileSize } from "@/lib/account-menu/shortcuts";
import { sparklinePoints } from "@/lib/account-menu/sparkline";
import { useTranslation } from "@/lib/i18n/language-provider";
import type { TranslationKey } from "@/lib/i18n/translations";
import { cn } from "@/lib/utils";
import type { MenuOverview } from "./use-menu-overview";

interface TileDef {
  href: string;
  icon: IconComponent;
  label: TranslationKey;
}

export const TILE_DEFS: Record<TileId, TileDef> = {
  communities: { href: "/communities", icon: CommunityGlyph, label: "nav.communities" },
  teams: { href: "/teams", icon: TeamGlyph, label: "nav.teams" },
  saved: { href: "/saved", icon: BookmarkGlyph, label: "nav.saved" },
  spaces: { href: "/spaces", icon: SpaceGlyph, label: "nav.spaces" },
  insights: { href: "/insights", icon: BarChart3, label: "nav.insights" },
  following: { href: "/following", icon: UsersRound, label: "nav.followingTile" },
  studio: { href: "/studio", icon: StudioGlyph, label: "nav.studio" },
  compare: { href: "/prompts/compare", icon: ArrowLeftRight, label: "am.tile.compare" },
  content: { href: "/my-content", icon: Library, label: "am.quick.contentButton" },
};

const SPAN_CLASS: Record<1 | 2 | 4, string> = { 1: "col-span-1", 2: "col-span-2", 4: "col-span-4" };
const SIZE_LABEL: Record<TileSize, TranslationKey> = { large: "am.edit.sizeLarge", wide: "am.edit.sizeWide", small: "am.edit.sizeSmall" };

function Sparkline({ series, label }: { series: number[]; label: string }) {
  const points = sparklinePoints(series, 120, 28);
  if (!points) return null;
  return (
    <svg viewBox="0 0 120 28" role="img" aria-label={label} className="h-7 w-full text-primary" preserveAspectRatio="none">
      <polyline points={points} fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function SavedThumbs({ thumbs }: { thumbs: (string | null)[] }) {
  if (thumbs.length === 0) return null;
  return (
    <span className="flex items-center" aria-hidden>
      {thumbs.map((src, index) => (
        <span key={index} className={cn("relative grid size-7 place-items-center overflow-hidden rounded-xs border-2 border-surface-soft bg-primary-soft text-primary-text", index > 0 && "-ml-2")}>
          {src ? <StorageImage src={src} alt="" fill sizes="28px" className="object-cover" /> : <BookmarkGlyph size={12} />}
        </span>
      ))}
    </span>
  );
}

function SpaceDots({ colors }: { colors: string[] }) {
  if (colors.length === 0) return null;
  return (
    <span className="flex items-center gap-1" aria-hidden>
      {colors.map((color) => (
        <span key={color} className="size-3 rounded-full border border-border-soft" style={{ backgroundColor: color }} />
      ))}
    </span>
  );
}

/** Bir kısayol kutusu. Küçük boyutta yalnız simge + ad; geniş/büyükte rozet, küçük resimler, palet noktaları ve çizgi de görünür. */
function Tile({ id, size, overview, onNavigate }: { id: TileId; size: TileSize; overview: MenuOverview; onNavigate: () => void }) {
  const { t } = useTranslation();
  const def = TILE_DEFS[id];
  const Icon = def.icon;
  const small = size === "small";
  const badge =
    id === "communities" && (overview.communityNew ?? 0) > 0
      ? t("am.tile.new", { count: overview.communityNew ?? 0 })
      : id === "teams" && (overview.teamApprovals ?? 0) > 0
        ? t("am.tile.approvals", { count: overview.teamApprovals ?? 0 })
        : null;
  const insights = id === "insights" ? overview.insights : null;
  return (
    <Link
      href={def.href}
      onClick={onNavigate}
      data-menu-tile={id}
      data-tile-size={size}
      className={cn(
        "relative flex min-h-21 rounded-lg card-soft p-3 text-text transition-colors duration-200 hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus",
        SPAN_CLASS[TILE_SPAN[size]],
        small ? "flex-col items-center justify-center gap-1 text-center" : "flex-col justify-between gap-2",
      )}
    >
      <span className={cn("flex items-center", small ? "justify-center" : "justify-between gap-2")}>
        <span className="grid size-9 shrink-0 place-items-center rounded-sm bg-surface text-primary-text">
          <Icon size={20} aria-hidden />
        </span>
        {!small && badge && <span className="rounded-xs bg-primary px-2 py-0.5 text-caption font-semibold text-primary-foreground" data-menu-badge="">{badge}</span>}
        {!small && id === "saved" && <SavedThumbs thumbs={overview.savedThumbs} />}
        {!small && id === "spaces" && <SpaceDots colors={overview.spaceColors} />}
      </span>
      <span className={cn("min-w-0 font-semibold", small ? "w-full truncate text-caption" : "text-body")}>{t(def.label)}</span>
      {!small && insights && (
        <span className="block min-w-0" data-menu-insights="">
          <span className="flex items-baseline justify-between gap-2">
            <span className="truncate text-caption text-text-muted">{t("am.tile.copies")}</span>
            <span className="text-h3 font-bold tabular-nums text-text" aria-label={t("am.tile.copiesAria", { count: insights.copies })}>{insights.copies}</span>
          </span>
          <Sparkline series={insights.series} label={t("am.tile.copiesAria", { count: insights.copies })} />
        </span>
      )}
    </Link>
  );
}

/** 4 sütunlu Bento ızgarası: görünen kutular kayıtlı sırayla ve boyutla. */
export function BentoGrid({ prefs, overview, onNavigate }: { prefs: TilePrefs; overview: MenuOverview; onNavigate: () => void }) {
  return (
    <nav className="grid grid-cols-4 gap-2" data-menu-bento="">
      {visibleTiles(prefs).map((id) => (
        <Tile key={id} id={id} size={tileSize(prefs, id)} overview={overview} onNavigate={onNavigate} />
      ))}
    </nav>
  );
}

function EditRow({ id, prefs, onChange, hidden, dragging, onDragStart, onDragEnd }: { id: TileId; prefs: TilePrefs; onChange: (next: TilePrefs) => void; hidden?: boolean; dragging?: boolean; onDragStart?: (event: PointerEvent<HTMLButtonElement>) => void; onDragEnd?: () => void }) {
  const { t } = useTranslation();
  const def = TILE_DEFS[id];
  const Icon = def.icon;
  const name = t(def.label);
  function onKey(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      event.preventDefault();
      onChange(moveTile(prefs, id, event.key === "ArrowUp" ? -1 : 1));
    }
  }
  return (
    <li data-tile-row={id} data-hidden-row={hidden ? "" : undefined} className={cn("flex min-h-14 items-center gap-2 px-2.5", dragging && "bg-primary-soft")}>
      {!hidden && (
        <button
          type="button"
          aria-label={t("am.edit.drag", { name })}
          data-tile-grip=""
          onKeyDown={onKey}
          onPointerDown={onDragStart}
          onPointerUp={onDragEnd}
          onPointerCancel={onDragEnd}
          className="tap-area grid size-9 shrink-0 touch-none place-items-center rounded-sm text-text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          <GripVertical size={20} aria-hidden />
        </button>
      )}
      <span className="grid size-9 shrink-0 place-items-center rounded-sm bg-surface-soft text-text-secondary">
        <Icon size={20} aria-hidden />
      </span>
      <span className={cn("min-w-0 flex-1 truncate text-body font-semibold", hidden ? "text-text-muted" : "text-text")}>{name}</span>
      {!hidden && (
        <Select
          dense
          aria-label={t("am.edit.size", { name })}
          value={tileSize(prefs, id)}
          onChange={(event) => onChange(setTileSize(prefs, id, event.target.value as TileSize))}
          className="w-24 shrink-0"
          data-tile-size-select=""
        >
          {TILE_SIZES.map((size) => (
            <option key={size} value={size}>
              {t(SIZE_LABEL[size])}
            </option>
          ))}
        </Select>
      )}
      <button
        type="button"
        aria-label={hidden ? t("am.edit.show", { name }) : t("am.edit.hide", { name })}
        data-tile-eye=""
        onClick={() => onChange(setTileHidden(prefs, id, !hidden))}
        className="grid size-9 shrink-0 place-items-center rounded-sm text-text-secondary hover:bg-surface-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
      >
        {hidden ? <EyeOff size={20} aria-hidden /> : <Eye size={20} aria-hidden />}
      </button>
    </li>
  );
}

/**
 * «Kısayolları düzenle»: sürükle (tutamak) ya da tutamakta ↑/↓ ile sırala, göz ile gizle/göster, açılırdan boyut seç, varsayılana dön.
 * Sürükleme işaretçiyi izler: parmak hangi satırın üstündeyse kutu o sıraya taşınır.
 */
export function EditShortcuts({ prefs, onChange }: { prefs: TilePrefs; onChange: (next: TilePrefs) => void }) {
  const { t } = useTranslation();
  const listRef = useRef<HTMLUListElement>(null);
  const [dragId, setDragId] = useState<TileId | null>(null);
  const visible = visibleTiles(prefs);
  const hidden = hiddenTiles(prefs);

  function startDrag(id: TileId) {
    return (event: PointerEvent<HTMLButtonElement>) => {
      event.preventDefault();
      setDragId(id);
      const move = (e: globalThis.PointerEvent) => {
        const rows = listRef.current ? [...listRef.current.querySelectorAll<HTMLElement>("[data-tile-row]")] : [];
        const index = rows.findIndex((row) => {
          const rect = row.getBoundingClientRect();
          return e.clientY >= rect.top && e.clientY <= rect.bottom;
        });
        if (index >= 0) latest = moveTileTo(latest, id, index);
        onChange(latest);
      };
      let latest = prefs;
      const stop = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", stop);
        window.removeEventListener("pointercancel", stop);
        setDragId(null);
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", stop);
      window.addEventListener("pointercancel", stop);
    };
  }

  return (
    <div className="space-y-4" data-menu-edit="">
      <p className="text-small text-text-secondary">{t("am.edit.hint")}</p>
      <section>
        <SectionLabel className="mb-1.5">{t("am.edit.visible")}</SectionLabel>
        <ul ref={listRef} className="divide-y divide-border-soft overflow-hidden rounded-lg card-flat">
          {visible.map((id) => (
            <EditRow key={id} id={id} prefs={prefs} onChange={onChange} dragging={dragId === id} onDragStart={startDrag(id)} />
          ))}
        </ul>
      </section>
      <section>
        <SectionLabel className="mb-1.5">{t("am.edit.hidden")}</SectionLabel>
        {hidden.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border-strong px-3 py-4 text-center text-small text-text-muted">{t("am.edit.hiddenEmpty")}</p>
        ) : (
          <ul className="divide-y divide-border-soft overflow-hidden rounded-lg card-flat">
            {hidden.map((id) => (
              <EditRow key={id} id={id} prefs={prefs} onChange={onChange} hidden />
            ))}
          </ul>
        )}
      </section>
      <Button type="button" variant="outline" size="md" className="w-full" disabled={isDefaultTilePrefs(prefs)} onClick={() => onChange(resetTilePrefs())} data-menu-reset="">
        <RotateCcw size={16} aria-hidden />
        {t("am.edit.reset")}
      </Button>
    </div>
  );
}
