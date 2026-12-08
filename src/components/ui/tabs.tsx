"use client";

import Link from "next/link";
import { useLayoutEffect, useRef, useState } from "react";
import type { IconComponent } from "@/components/icons/icon";
import { CountBadge } from "@/components/ui/badge";
import { ScrollRow } from "@/components/ui/scroll-row";
import { nextRovingIndex } from "@/lib/modal-focus";
import { cn } from "@/lib/utils";

export interface TabItem<K extends string> {
  key: K;
  label: string;
  count?: number;
  icon?: IconComponent;
  /** Link sekmesi (ekip sayfası): verilirse sekme bir `<Link>` olur (aynı görünüm; `onChange` çağrılmaz). */
  href?: string;
  /** Sekmenin kök öğesine eklenen veri öznitelikleri (testler ve işaretleme için). */
  attrs?: Record<`data-${string}`, string>;
}

/**
 * The tab styles of the design system, all real `role="tab"` buttons
 * inside a `role="tablist"`:
 *   - `underline` — section navigation inside a page (profile sections).
 *   - `segmented` — switching the view of one list (feed: Takip/Popüler/Sana Özel).
 *   - `pill` — Meydan's separate pills (community sections, docs/history/190-*);
 *     the selected pill is filled, so it needs no sliding indicator.
 *   - `hub` — the three hub homes (Topluluklar · Ekipler · Spaces, docs/history/474-*): 44 px text tabs, a dark 2 px underline under the selected one,
 *     an orange count bubble only where something waits for the reader.
 * Both scroll horizontally on narrow screens instead of wrapping. The row (`ScrollRow`) keeps `overscroll-x-contain` so the horizontal scroll
 * does not chain into the page at an edge, and is a thin bar, so it is locked to sideways panning (`axis="x"` → `touch-pan-x overflow-y-hidden`: a vertical drag that starts on
 * the row moves neither the tabs nor the page, docs/history/540-*; tall card strips keep both axes, 533-*). The row is a `ScrollRow`, so a desktop mouse reaches the hidden tabs too (wheel, drag, arrows;
 * docs/history/219-*), and the chosen tab is brought into view when it changes (a deep link can select a tab past the edge).
 */
export function Tabs<K extends string>({
  items,
  active,
  onChange,
  ariaLabel,
  variant = "underline",
  className,
  fill,
}: {
  items: TabItem<K>[];
  active: K;
  onChange: (key: K) => void;
  ariaLabel: string;
  variant?: "underline" | "segmented" | "pill" | "hub";
  className?: string;
  /** `segmented` only: the control takes the full width of its slot and the segments share it equally (Ana Sayfa, docs/history/499-*); the chosen segment is `primary-soft` + `text-primary-text` (the design system's selected state). */
  fill?: boolean;
}) {
  const listRef = useRef<HTMLElement>(null);
  const [indicator, setIndicator] = useState<{ left: number; width: number } | null>(null);
  const activeIndex = items.findIndex((item) => item.key === active);
  const labelsKey = items.map((item) => `${item.key}:${item.count ?? ""}`).join("|");

  // The active tab's box inside the (scrollable) list. The list is the
  // offset parent, so the indicator scrolls with the tabs; a ResizeObserver
  // keeps it right through font loading, count changes and rotation.
  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const measure = () => {
      const tab = list.querySelectorAll<HTMLElement>('[role="tab"]')[activeIndex];
      setIndicator(tab ? { left: tab.offsetLeft, width: tab.offsetWidth } : null);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(list);
    list.querySelectorAll('[role="tab"]').forEach((tab) => observer.observe(tab));
    return () => observer.disconnect();
  }, [activeIndex, labelsKey, variant]);

  // Only when the chosen tab changes: a resize or a new count must not yank a row the reader has scrolled.
  useLayoutEffect(() => {
    const list = listRef.current;
    const tab = list?.querySelectorAll<HTMLElement>('[role="tab"]')[activeIndex];
    if (!list || !tab) return;
    const gutter = 16;
    const right = tab.offsetLeft + tab.offsetWidth;
    if (tab.offsetLeft < list.scrollLeft + gutter) list.scrollLeft = Math.max(0, tab.offsetLeft - gutter);
    else if (right > list.scrollLeft + list.clientWidth - gutter) list.scrollLeft = right - list.clientWidth + gutter;
  }, [activeIndex]);

  return (
    <ScrollRow
      ref={listRef}
      axis="x"
      role="tablist"
      aria-label={ariaLabel}
      onKeyDown={(event) => {
        // WAI-ARIA tablist: oklar sekmeler arasında odağı taşır (etkinleştirme Enter/Space ile; roving tabindex).
        const tabs = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]'));
        const next = nextRovingIndex(tabs.length, tabs.indexOf(document.activeElement as HTMLElement), event.key);
        if (next === null) return;
        event.preventDefault();
        tabs[next].focus();
      }}
      wrapperClassName={className}
      className={cn(
        "relative",
        variant === "underline"
          ? "gap-1 border-b border-border-soft"
          : variant === "hub"
            ? "border-b border-border-soft"
            : variant === "pill"
            ? "gap-2 py-0.5"
            : cn("max-w-full gap-0.5 rounded-sm card-soft p-0.5", fill ? "w-full" : "w-fit"),
      )}
    >
      {indicator && variant !== "pill" && (
        <span
          aria-hidden
          data-tab-indicator
          className={cn(
            "pointer-events-none absolute transition-[transform,width] duration-[var(--motion-normal)] ease-soft",
            variant === "underline"
              ? "bottom-0 left-0 h-0.5 rounded-full bg-primary"
              : variant === "hub"
                ? "bottom-0 left-0 h-0.5 rounded-full bg-text"
              : fill
                ? "bottom-0.5 left-0 top-0.5 rounded-sm bg-primary-soft"
                : "bottom-0.5 left-0 top-0.5 rounded-sm bg-surface shadow-sm ring-1 ring-border-soft",
          )}
          style={{ width: indicator.width, transform: `translateX(${indicator.left}px)` }}
        />
      )}
      {items.map((item, index) => {
        const selected = item.key === active;
        const tabStop = selected || (activeIndex < 0 && index === 0);
        const Icon = item.icon;
        const tabClassName = cn(
              "relative inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-label font-semibold transition-[color,background-color,border-color,box-shadow] duration-200 ease-soft",
              variant === "hub"
                ? cn(
                    "-mb-px mr-[0.625rem] h-11 border-b-2 px-0.5 text-body max-sm:mr-[0.875rem]",
                    selected ? cn("font-semibold text-text", indicator ? "border-transparent" : "border-text") : "border-transparent font-medium text-text-muted hover:text-text",
                  )
                : variant === "underline"
                ? cn(
                    "-mb-px border-b-2 px-3 py-3",
                    // Until the indicator is measured (first paint) the tab draws its own mark.
                    selected ? cn("text-text", indicator ? "border-transparent" : "border-primary") : "border-transparent text-text-muted hover:text-text",
                  )
                : variant === "pill"
                  ? cn(
                      "h-9 rounded-sm px-4 font-semibold",
                      selected ? "bg-primary-soft text-primary-text" : "bg-surface-soft text-text-secondary hover:bg-border-soft hover:text-text",
                    )
                  : cn(
                    "h-9 rounded-sm px-3",
                    fill && "flex-1 justify-center",
                    selected
                      ? fill
                        ? cn("text-primary-text", !indicator && "bg-primary-soft")
                        : cn("text-text", !indicator && "bg-surface shadow-sm ring-1 ring-border-soft")
                      : "text-text-muted hover:text-text",
                  ),
        );
        const content = (
          <>
            {Icon && <Icon size={16} className={selected ? "text-primary-text" : undefined} />}
            {item.label}
            {item.count !== undefined &&
              (variant === "hub" ? (
                <CountBadge tone="primary" className="ml-1.5">
                  {item.count}
                </CountBadge>
              ) : (
                <span
                  className={cn(
                    "rounded-xs px-1.5 text-caption tabular-nums",
                    variant === "pill"
                      ? selected
                        ? "bg-background/20 text-background"
                        : "bg-surface text-text-muted"
                      : selected
                        ? "bg-primary-soft text-primary-text"
                        : "bg-surface-soft text-text-muted",
                  )}
                >
                  {item.count}
                </span>
              ))}
          </>
        );
        if (item.href) {
          return (
            <Link key={item.key} href={item.href} replace role="tab" tabIndex={tabStop ? 0 : -1} aria-selected={selected} aria-current={selected ? "page" : undefined} className={tabClassName} {...item.attrs}>
              {content}
            </Link>
          );
        }
        return (
          <button key={item.key} type="button" role="tab" tabIndex={tabStop ? 0 : -1} aria-selected={selected} onClick={() => onChange(item.key)} className={tabClassName} {...item.attrs}>
            {content}
          </button>
        );
      })}
    </ScrollRow>
  );
}
