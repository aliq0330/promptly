/**
 * Panel standard (docs/history/524-*): how many panels a page shows depends ONLY on the viewport width, never on the page.
 *
 *   < md   (<768)       1 panel   content (bottom nav)
 *   md–lg  (768–1023)   2 panels  84 px rail + content
 *   lg–xl  (1024–1279)  2 panels  248 px sidebar + content           <- the aside / second pane is NOT here
 *   xl+    (≥1280)      3 panels  sidebar + content + right aside (`--aside-w`)
 *
 * A right helper column, a list + detail split or any other "second pane beside the content" appears at `xl` — never at `lg`,
 * because `lg` already spends 248 px on the sidebar. Below `xl` the extra pane drops (or stacks under the content / opens as a sheet).
 * Full-screen work surfaces that hide the app chrome (Odak, boards, the compose form) and the Messages workspace have their own rules.
 * `scripts/design-metrics.mjs` (`lgSecondPane`) fails the build when a page puts an aside or a two-column split at `lg`.
 */

/** Same as Tailwind's `xl`: the width from which the second pane is shown. JS-side twin of the `xl:` classes below. */
export const SECOND_PANE_MIN_WIDTH = 1280;
export const SECOND_PANE_QUERY = `(min-width: ${SECOND_PANE_MIN_WIDTH}px)`;

/** Content + right helper column (`--aside-w`). Before `xl` the grid is a plain block, so the children simply stack. */
export const ASIDE_GRID_CLASS = "xl:grid xl:grid-cols-[minmax(0,1fr)_var(--aside-w)] xl:items-start xl:gap-7";

/** The helper column itself: hidden below `xl`. Add `xl:sticky xl:top-20` where it should follow the scroll. */
export const ASIDE_COLUMN_CLASS = "hidden min-w-0 xl:block";
