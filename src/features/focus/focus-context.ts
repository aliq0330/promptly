"use client";

import { createContext } from "react";
import type { PostFeedItem } from "@/features/feed/types";
import type { FocusTabId } from "@/lib/focus-sheet";

/**
 * Odak's one sound switch (top bar) is the SITE-WIDE preference (`lib/media-sound.ts`, docs/history/483-*), not a state of its own:
 * `muted` is what is heard now (the choice AND the browser allowing sound — a fresh page load with sound chosen stays silent until the
 * first tap), `setMuted(false)` turns the preference on for the post cards too, `setMuted(true)` turns it off everywhere. Videos start
 * silent by default (browsers only autoplay silently); an audio post waits on its button until sound is on.
 */
export const FocusPlaybackContext = createContext<{ muted: boolean; setMuted: (muted: boolean) => void }>({ muted: true, setMuted: () => undefined });

/**
 * What a post's face can ask of Odak's screen (docs/history/436-*): open the prompt page (a phone's full page under the post, a desktop's side
 * panel) on a tab, or edit one `{variable}` of the active text prompt (a phone's picker, a desktop's field in the panel). `desktop` = the
 * side-panel layout (`md`+): the phone's page is not built there at all.
 */
export interface FocusPanelApi {
  openSheet: (item: PostFeedItem, tab?: FocusTabId) => void;
  editVariable: (item: PostFeedItem, name: string) => void;
  desktop: boolean;
}

export const FocusPanelContext = createContext<FocusPanelApi>({ openSheet: () => undefined, editVariable: () => undefined, desktop: false });

/**
 * The phone's prompt page state (docs/history/527-*): which post's page is open (`key` = `feedItemKey`) and on which tab. Kept apart from
 * `FocusPanelContext` so that opening / closing re-renders only the pages, not every slide.
 */
export interface FocusSheetApi {
  open: { key: string; tab: FocusTabId } | null;
  setTab: (tab: FocusTabId) => void;
  /** Open (`true`, on the main tab) or close (`false`) the page of `item`. */
  request: (item: PostFeedItem, open: boolean) => void;
}

export const FocusSheetContext = createContext<FocusSheetApi>({ open: null, setTab: () => undefined, request: () => undefined });

/**
 * Faded out on a phone while the variable picker is up (`data-sheet="fill"` on Odak's stage): the picker takes the strip's place, so the strip
 * and the action rail step aside.
 */
export const HIDE_WHILE_FILL =
  "transition-opacity duration-200 ease-soft max-md:group-data-[sheet=fill]/stage:pointer-events-none max-md:group-data-[sheet=fill]/stage:opacity-0";
