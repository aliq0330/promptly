import { forwardRef, type ButtonHTMLAttributes } from "react";
import type { IconComponent } from "@/components/icons/icon";
import { cn } from "@/lib/utils";
import { ScrollRow } from "@/components/ui/scroll-row";

/** Filter/selection chip — a real toggle button (`aria-pressed`). */
export const Chip = forwardRef<
  HTMLButtonElement,
  ButtonHTMLAttributes<HTMLButtonElement> & { selected?: boolean; icon?: IconComponent }
>(({ selected, icon: Icon, className, children, ...props }, ref) => (
  <button
    ref={ref}
    type="button"
    aria-pressed={selected}
    className={cn(
      "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-sm border px-3 text-label font-semibold whitespace-nowrap",
      "transition-[background-color,border-color,color,transform] duration-200 ease-soft active:scale-[0.96]",
      selected
        ? "border-transparent bg-primary-soft text-primary-text"
        : "border-border bg-surface text-text-secondary hover:border-border-strong hover:bg-surface-soft/60 hover:text-text",
      className,
    )}
    {...props}
  >
    {Icon && <Icon size={16} />}
    {children}
  </button>
));
Chip.displayName = "Chip";

/**
 * Horizontal chip row: wraps on desktop, scrolls edge-to-edge on mobile.
 * `overscroll-x-contain` keeps a horizontal swipe from chaining into the page at the edge; a chip row is a thin bar, so it is locked to sideways panning
 * (`touch-pan-x overflow-y-hidden`: nothing moves vertically under a finger that starts on it, docs/history/540-*).
 *
 * `scroll` opts a row out of the desktop wrap: it always stays a single,
 * horizontally scrollable line (the `Tabs` component's own behavior) —
 * for a row sitting next to other controls where wrapping to a second
 * line would push that layout down instead of just taking more height.
 */
export function ChipRow({
  className,
  scroll,
  children,
  "aria-label": ariaLabel,
}: {
  className?: string;
  scroll?: boolean;
  children: React.ReactNode;
  /** Names the group for assistive tech ("Filtreler"); the row is then exposed as `role="group"`. */
  "aria-label"?: string;
}) {
  const role = ariaLabel ? "group" : undefined;
  if (scroll) {
    // The wrapper takes the slot the row had in its parent (`className` often carries `min-w-0 flex-1`); the scroller keeps the gap and edge bleed.
    return (
      <ScrollRow axis="x" role={role} aria-label={ariaLabel} wrapperClassName={className} className="-mx-3 gap-2 px-3 sm:mx-0 sm:px-0">
        {children}
      </ScrollRow>
    );
  }
  return (
    <div
      role={role}
      aria-label={ariaLabel}
      className={cn("scrollbar-none -mx-3 flex touch-pan-x gap-2 overflow-x-auto overflow-y-hidden overscroll-x-contain px-3 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0", className)}
    >
      {children}
    </div>
  );
}
