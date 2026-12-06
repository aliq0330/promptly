"use client";

import { useCallback, useContext, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import Link from "next/link";
import { ChevronDown } from "@/components/icons/chevron-down";
import { ChevronUp } from "@/components/icons/chevron-up";
import { Reply } from "@/components/icons/reply";
import { SlidersHorizontal } from "@/components/icons/sliders-horizontal";
import { Sparkles } from "@/components/icons/sparkles";
import { Avatar } from "@/components/ui/avatar";
import { useAuth } from "@/features/auth/auth-provider";
import type { PostFeedItem } from "@/features/feed/types";
import { feedItemKey } from "@/features/feed/types";
import { FollowButton } from "@/features/profile/follow-button";
import { CopyPromptButton } from "@/features/prompts/copy-prompt-button";
import { postMeta } from "@/features/prompts/post-header";
import { focusFeedPrimaryAction } from "@/lib/focus-feed";
import { FOCUS_PAGE_MS, FOCUS_SHEET_DRAG_SLOP, focusPageDrag, focusPageEase, focusPageRelease, focusPageVelocity, type FocusTabId } from "@/lib/focus-sheet";
import { useTranslation } from "@/lib/i18n/language-provider";
import { usePrefersReducedMotion } from "@/lib/motion";
import { presetParameterEntries } from "@/lib/preset-utils";
import { SKILL_COMPAT_LABEL, skillLabelText } from "@/lib/skills/categories";
import { cn, profileHref, workflowHref } from "@/lib/utils";
import { FocusSheetContext, HIDE_WHILE_FILL } from "./focus-context";
import type { PromptFill } from "./focus-fill";
import { FocusPageContent, FocusPageTabs } from "./focus-post-card";
import { itemHref, type SlideModel } from "./focus-structures";
import { FocusPromptLine } from "./focus-words";

/**
 * Odak's phone page (docs/history/527-*, the "tam sayfa" mockup in `docs/mockups/odak-tam-sayfa`): the prompt strip at the screen's foot IS the
 * page's header. Closed it shows the post's author, title, a one-line prompt and the kind's big action; the picture above it is never covered
 * by text. Opening (a tap, a drag up, the rail's comment button) carries the whole slide up as if the column scrolled: the strip lands at the top
 * of the screen as the header, the tabs take the prompt line's place, the post's own body and action bar are the page. Closing goes back the same
 * way (✕ ⌄, the header or the body's top pulled down, Esc).
 *
 * Progress `p` (0 closed … 1 open) is one number written to `--focus-p` on the active slide (and `--focus-bar-p` on the stage, which the top bar
 * follows); CSS (`globals.css`, `.focus-*`) turns it into the slide's travel, the strip's crossfade and the header's corner / padding — a drag
 * writes it directly, a release or a tap animates it. Only the ACTIVE post is interactive; the rest keep the closed strip.
 */

/** Keeps a drag from starting inside a text field / slider (they own their pointer), or on anything that opts out. */
const NO_DRAG = "input, textarea, select, [contenteditable='true'], [role='slider'], [data-no-sheet-drag]";

/** The nearest ancestor of `from` (inside `root`) that scrolls vertically and has something to scroll — the page's body, the comments list. */
function scrollerOf(from: Element | null, root: HTMLElement): HTMLElement | null {
  for (let el = from; el && el !== root; el = el.parentElement) {
    if (!(el instanceof HTMLElement)) continue;
    const overflow = getComputedStyle(el).overflowY;
    if ((overflow === "auto" || overflow === "scroll") && el.scrollHeight > el.clientHeight + 1) return el;
  }
  return null;
}

/** How far the on-screen keyboard covers the layout viewport (iOS Safari keeps fixed boxes behind it). */
function useKeyboardInset(enabled: boolean) {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!enabled || !viewport) return;
    const update = () => setInset(Math.max(0, Math.round(window.innerHeight - viewport.height - viewport.offsetTop)));
    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    return () => {
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
    };
  }, [enabled]);
  return enabled ? inset : 0;
}

interface MotionOptions {
  pageRef: RefObject<HTMLDivElement | null>;
  headRef: RefObject<HTMLDivElement | null>;
  /** Only the active post's page moves. */
  enabled: boolean;
  /** The page is (to be) open: the state's wish; the motion follows it. */
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** A finger touched the header: the page's body can mount now, ahead of the drag. */
  onEngage: () => void;
}

/**
 * The page's motion: progress `p`, its animation, and the gestures — drag the header (up opens, down closes; a tap on a quiet spot opens), pull
 * the body down while it is at its top. A release (or a flick) decides by speed; the state (`open`) is then told and the animation settles.
 */
function useFocusPageMotion({ pageRef, headRef, enabled, open, onOpenChange, onEngage }: MotionOptions) {
  const reduced = usePrefersReducedMotion();
  const progress = useRef(0);
  const target = useRef<0 | 1>(0);
  const frame = useRef(0);
  const animating = useRef(false);
  const dragging = useRef(false);
  const els = useRef<{ slide: HTMLElement | null; stage: HTMLElement | null }>({ slide: null, stage: null });
  const live = useRef({ open, reduced, onOpenChange, onEngage });
  useLayoutEffect(() => {
    live.current = { open, reduced, onOpenChange, onEngage };
  });

  const apply = useCallback((value: number) => {
    progress.current = value;
    const { slide, stage } = els.current;
    const text = value.toFixed(4);
    slide?.style.setProperty("--focus-p", text);
    if (stage) {
      stage.style.setProperty("--focus-bar-p", text);
      if (value > 0) stage.setAttribute("data-page-moving", "");
      else stage.removeAttribute("data-page-moving");
    }
    // Once the page covers the scene, nothing in it takes focus or a tap.
    slide?.querySelector(".focus-scene-box")?.toggleAttribute("inert", value >= 0.999);
  }, []);

  const animateTo = useCallback(
    (to: 0 | 1) => {
      cancelAnimationFrame(frame.current);
      target.current = to;
      const from = progress.current;
      const ms = live.current.reduced ? 0 : FOCUS_PAGE_MS * Math.max(0.4, Math.abs(to - from));
      if (ms === 0 || from === to) {
        animating.current = false;
        apply(to);
        return;
      }
      animating.current = true;
      const t0 = performance.now();
      const step = (now: number) => {
        const t = (now - t0) / ms;
        if (t >= 1) {
          animating.current = false;
          apply(to);
          return;
        }
        apply(from + (to - from) * focusPageEase(t));
        frame.current = requestAnimationFrame(step);
      };
      frame.current = requestAnimationFrame(step);
    },
    [apply],
  );

  // Capture the slide / stage once (the page never moves between them) and rest at the state's position.
  useLayoutEffect(() => {
    const page = pageRef.current;
    els.current = { slide: page?.closest<HTMLElement>("[data-slide-index]") ?? null, stage: page?.closest<HTMLElement>("[data-focus-feed]") ?? null };
    const { slide, stage } = els.current;
    return () => {
      cancelAnimationFrame(frame.current);
      if (progress.current !== 0) {
        slide?.style.removeProperty("--focus-p");
        slide?.querySelector(".focus-scene-box")?.removeAttribute("inert");
        stage?.style.removeProperty("--focus-bar-p");
        stage?.removeAttribute("data-page-moving");
        progress.current = 0;
      }
    };
  }, [pageRef]);

  // The post stopped being the active one: back to rest at once.
  useLayoutEffect(() => {
    if (enabled) return;
    cancelAnimationFrame(frame.current);
    animating.current = false;
    target.current = 0;
    if (progress.current !== 0) apply(0);
  }, [enabled, apply]);

  // The state changed (a tap, the rail's comment button, Esc, a filter change): the motion follows.
  useEffect(() => {
    if (!enabled || dragging.current) return;
    const to = open ? 1 : 0;
    if (target.current === to && (animating.current || progress.current === to)) return;
    animateTo(to);
  }, [enabled, open, animateTo]);

  const settle = useCallback(
    (to: 0 | 1) => {
      animateTo(to);
      if ((to === 1) !== live.current.open) live.current.onOpenChange(to === 1);
    },
    [animateTo],
  );

  useEffect(() => {
    const head = headRef.current;
    const page = pageRef.current;
    if (!enabled || !head || !page) return;
    const distance = () => page.offsetTop;

    let drag: { id: number; y0: number; p0: number; moved: boolean; samples: { y: number; t: number }[] } | null = null;
    let suppressClick = false;

    const onDown = (event: PointerEvent) => {
      if (event.button !== 0 || drag) return;
      if ((event.target as Element).closest(NO_DRAG)) return;
      live.current.onEngage();
      cancelAnimationFrame(frame.current);
      animating.current = false;
      drag = { id: event.pointerId, y0: event.clientY, p0: progress.current, moved: false, samples: [{ y: event.clientY, t: performance.now() }] };
      // A mouse leaves the header as soon as it moves up: follow it on the document (a touch keeps its target anyway). No pointer capture — it would
      // re-target the click of a button under the finger.
      document.addEventListener("pointermove", onMove);
      document.addEventListener("pointerup", onUp);
      document.addEventListener("pointercancel", onCancel);
      document.addEventListener("dragstart", onNativeDrag);
    };
    // A mouse drag over a picture / link would start the browser's own drag-and-drop (which cancels the pointer): the page's drag wins.
    const onNativeDrag = (event: Event) => event.preventDefault();
    const onMove = (event: PointerEvent) => {
      if (!drag || event.pointerId !== drag.id) return;
      const dy = event.clientY - drag.y0;
      if (!drag.moved) {
        if (Math.abs(dy) < FOCUS_SHEET_DRAG_SLOP) return;
        drag.moved = true;
        dragging.current = true;
      }
      drag.samples.push({ y: event.clientY, t: performance.now() });
      if (drag.samples.length > 6) drag.samples.shift();
      apply(focusPageDrag(drag.p0, dy, distance()));
    };
    const onEnd = (event: PointerEvent, cancelled: boolean) => {
      if (!drag || event.pointerId !== drag.id) return;
      const g = drag;
      drag = null;
      dragging.current = false;
      document.removeEventListener("dragstart", onNativeDrag);
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerup", onUp);
      document.removeEventListener("pointercancel", onCancel);
      if (!g.moved) {
        // A tap on a quiet spot of the closed strip opens the page (buttons and links keep their own meaning; the strip's own button opens on its click).
        const quiet = !(event.target as Element).closest("a, button, input, textarea, select, [role='tab']");
        if (!cancelled && quiet && progress.current < 0.5) live.current.onOpenChange(true);
        return;
      }
      // The click that follows a drag (a button under the finger) must not fire.
      suppressClick = true;
      window.setTimeout(() => {
        suppressClick = false;
      }, 60);
      settle(cancelled ? (progress.current > 0.5 ? 1 : 0) : focusPageRelease(progress.current, focusPageVelocity(g.samples)));
    };
    const onUp = (event: PointerEvent) => onEnd(event, false);
    const onCancel = (event: PointerEvent) => onEnd(event, true);
    const onClick = (event: MouseEvent) => {
      if (!suppressClick) return;
      event.stopPropagation();
      event.preventDefault();
    };

    // Body: with the page open, pulling down while the body is at its top carries the page back down (touch).
    let pull: { y0: number; active: boolean; scroller: HTMLElement | null; samples: { y: number; t: number }[] } | null = null;
    const onTouchStart = (event: TouchEvent) => {
      const target = event.target as Element;
      if (!live.current.open || event.touches.length !== 1 || head.contains(target) || target.closest(NO_DRAG)) {
        pull = null;
        return;
      }
      pull = { y0: event.touches[0].clientY, active: false, scroller: scrollerOf(target, page), samples: [] };
    };
    const onTouchMove = (event: TouchEvent) => {
      if (!pull) return;
      const y = event.touches[0].clientY;
      if (!pull.active) {
        const dy = y - pull.y0;
        if (dy > FOCUS_SHEET_DRAG_SLOP && (pull.scroller?.scrollTop ?? 0) <= 0) {
          pull.active = true;
          pull.y0 = y;
          dragging.current = true;
          cancelAnimationFrame(frame.current);
          animating.current = false;
        } else {
          if (dy < -FOCUS_SHEET_DRAG_SLOP) pull = null;
          return;
        }
      }
      event.preventDefault();
      pull.samples.push({ y, t: performance.now() });
      if (pull.samples.length > 6) pull.samples.shift();
      apply(focusPageDrag(1, y - pull.y0, distance()));
    };
    const onTouchEnd = () => {
      if (!pull) return;
      const g = pull;
      pull = null;
      if (!g.active) return;
      dragging.current = false;
      settle(focusPageRelease(progress.current, focusPageVelocity(g.samples)));
    };

    head.addEventListener("pointerdown", onDown);
    head.addEventListener("click", onClick, true);
    page.addEventListener("touchstart", onTouchStart, { passive: true });
    page.addEventListener("touchmove", onTouchMove, { passive: false });
    page.addEventListener("touchend", onTouchEnd);
    page.addEventListener("touchcancel", onTouchEnd);
    return () => {
      head.removeEventListener("pointerdown", onDown);
      document.removeEventListener("dragstart", onNativeDrag);
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerup", onUp);
      document.removeEventListener("pointercancel", onCancel);
      head.removeEventListener("click", onClick, true);
      page.removeEventListener("touchstart", onTouchStart);
      page.removeEventListener("touchmove", onTouchMove);
      page.removeEventListener("touchend", onTouchEnd);
      page.removeEventListener("touchcancel", onTouchEnd);
      dragging.current = false;
    };
  }, [enabled, headRef, pageRef, apply, settle]);
}

/* --------------------------------------------------------------------- strip */

/** The strip's big button — what the post's kind does (`focusFeedPrimaryAction`): copy the filled prompt, answer a request, try a preset, run a workflow, open a Skill. */
function PeekAction({ item, fill }: { item: PostFeedItem; fill: PromptFill | null }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const action = focusFeedPrimaryAction(item, user?.id ?? null);
  const pill = "inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-sm bg-primary px-5 text-body font-semibold text-primary-foreground transition-colors hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus";
  const attr = { "data-focus-peek-action": action };
  switch (action) {
    case "copy":
      return item.kind === "prompt" ? (
        <span {...attr}>
          <CopyPromptButton text={fill?.text ?? item.data.promptText} promptId={item.data.id} variant="primary" size="md" className="h-12 gap-2 whitespace-nowrap rounded-sm px-5 text-body font-semibold" />
        </span>
      ) : null;
    case "reply":
      return item.kind === "request" ? (
        <Link href={`/create?answerRequest=${item.data.id}`} className={pill} {...attr}>
          <Reply size={20} aria-hidden />
          {t("request.reply")}
        </Link>
      ) : null;
    case "detail":
      return (
        <Link href={itemHref(item)} className={pill} {...attr}>
          {t("focusFeed.openDetail")}
        </Link>
      );
    case "tryPreset":
      return item.kind === "preset" ? (
        <Link href={`/studio?preset=${encodeURIComponent(item.data.id)}`} className={pill} {...attr}>
          <SlidersHorizontal size={20} aria-hidden />
          {t("presetTry.button")}
        </Link>
      ) : null;
    case "runWorkflow":
      return item.kind === "workflow" ? (
        <Link href={`${workflowHref(item.data)}${workflowHref(item.data).includes("?") ? "&" : "?"}run=1`} className={pill} {...attr}>
          {t("workflow.run.start")}
        </Link>
      ) : null;
    case "openSkill":
      return (
        <Link href={itemHref(item)} className={pill} {...attr}>
          <Sparkles size={20} aria-hidden />
          {t("focusFeed.openSkill")}
        </Link>
      );
  }
}

/** A value chip of the strip: "ton: teknik" / "ton: boş" — the variable and what it is set to right now. */
function ValueChip({ name, value, empty }: { name: string; value: string; empty: string }) {
  return (
    <span className="inline-flex h-7 max-w-full min-w-0 shrink-0 items-center rounded-sm bg-secondary-soft px-3 text-caption font-semibold text-secondary">
      <span className="truncate">
        {name}: {value || empty}
      </span>
    </span>
  );
}

/** The strip's left side: what the page holds ("Prompt · 3 değişken ⌃") over a one-line summary — a tap on it opens the page. */
function PeekSummary({ item, model, fill, textScene }: { item: PostFeedItem; model: SlideModel; fill: PromptFill | null; textScene: boolean }) {
  const { t, language } = useTranslation();
  const prompt = item.kind === "prompt" ? item.data : null;
  const variableCount = fill?.variables.length ?? 0;
  const empty = t("focusFeed.varEmpty");
  const chips = fill?.variables.filter((variable) => fill.visible[variable.name] !== false) ?? [];

  const label = prompt ? (
    <span className="flex items-center gap-1.5 text-caption font-semibold text-on-art-muted">
      {textScene && variableCount > 0 ? t("focusFeed.variables") : t("focusFeed.promptLabel")}
      {!textScene && variableCount > 0 && <span className="text-secondary">· {t("focusFeed.variableCount", { count: String(variableCount) })}</span>}
      <ChevronUp size={16} aria-hidden />
    </span>
  ) : (
    <span className="flex items-center gap-1.5 text-caption font-semibold text-on-art-muted">
      {model.typeLabel}
      <ChevronUp size={16} aria-hidden />
    </span>
  );

  let line: ReactNode = null;
  if (prompt) {
    line =
      textScene && variableCount > 0 ? (
        <span className="flex min-w-0 gap-2 overflow-hidden">
          {chips.slice(0, 2).map((variable) => (
            <ValueChip key={variable.id} name={variable.name} value={fill?.values[variable.name] ?? ""} empty={empty} />
          ))}
          {chips.length > 2 && <ValueChip name="+" value={String(chips.length - 2)} empty={empty} />}
        </span>
      ) : textScene ? (
        <span className="text-caption text-on-art-muted">{t("focusFeed.readyToCopy", { count: prompt.promptText.length.toLocaleString() })}</span>
      ) : (
        <FocusPromptLine prompt={prompt} fill={fill} />
      );
  } else if (item.kind === "request") {
    line = <span className="text-caption text-on-art-muted">{t("focusFeed.repliesCount", { count: String(item.data.responseCount) })}</span>;
  } else if (item.kind === "preset") {
    const count = presetParameterEntries(item.data, language).length;
    line = count > 0 ? <span className="text-caption text-on-art-muted">{t("preset.paramCount", { count })}</span> : null;
  } else if (item.kind === "workflow") {
    line = <span className="text-caption text-on-art-muted">{t("focusFeed.workflowStrip", { count: String(item.data.stepCount) })}</span>;
  } else if (item.kind === "skill") {
    line = (
      <span className="truncate text-caption text-on-art-muted">
        {item.data.compat.map((tool) => skillLabelText(SKILL_COMPAT_LABEL[tool], t)).join(", ")}
        {` · v${item.data.version}`}
      </span>
    );
  }
  return (
    <>
      {label}
      {line}
    </>
  );
}

/* ---------------------------------------------------------------------- page */

/**
 * One post's phone page: the strip (header) + — for the active post — the body and the action bar. It sits right under the post's scene
 * inside the slide's track (`.focus-page`), so the slide's travel brings it up.
 */
export function FocusPhonePage({
  item,
  model,
  fill,
  textScene,
  active,
  near,
}: {
  item: PostFeedItem;
  model: SlideModel;
  fill: PromptFill | null;
  textScene: boolean;
  active: boolean;
  near: boolean;
}) {
  const { t, language } = useTranslation();
  const { user } = useAuth();
  const { open: opened, setTab, request } = useContext(FocusSheetContext);
  const titleId = useId();
  const pageRef = useRef<HTMLDivElement>(null);
  const headRef = useRef<HTMLDivElement>(null);
  const peekRef = useRef<HTMLButtonElement>(null);
  const key = feedItemKey(item);
  const open = active && opened?.key === key;

  // The tab stays on screen while the page slides shut (the state's tab is gone by then).
  const [shownTab, setShownTab] = useState<FocusTabId>("main");
  if (open && opened && opened.tab !== shownTab) setShownTab(opened.tab);

  // The body mounts when the page opens or a finger lands on the header (so a drag already has something under it), and stays while this post is active.
  const [engaged, setEngaged] = useState(false);
  if (!active && engaged) setEngaged(false);
  const mounted = active && (open || engaged);

  const keyboard = useKeyboardInset(active);
  const onOpenChange = useCallback((next: boolean) => request(item, next), [request, item]);
  const onEngage = useCallback(() => setEngaged(true), []);
  useFocusPageMotion({ pageRef, headRef, enabled: active, open, onOpenChange, onEngage });

  // Focus follows the page: into its tabs when it opens, back to the strip's button when it closes.
  const wasOpen = useRef(false);
  useEffect(() => {
    if (open === wasOpen.current) return;
    wasOpen.current = open;
    const page = pageRef.current;
    if (!page) return;
    if (open) page.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus({ preventScroll: true });
    else if (page.contains(document.activeElement)) peekRef.current?.focus({ preventScroll: true });
  }, [open]);

  const href = profileHref(model.author);
  return (
    <div
      ref={pageRef}
      data-focus-page=""
      data-focus-sheet={open ? "" : undefined}
      data-focus-sheet-state={open ? "full" : "closed"}
      role="region"
      aria-labelledby={titleId}
      onKeyDown={(event) => {
        // Esc inside the page (a comment box, a field) closes it unless something there already took the key (a reply in progress, an open dialog).
        if (event.key !== "Escape" || event.defaultPrevented || !open || document.querySelector('[aria-modal="true"]')) return;
        event.preventDefault();
        request(item, false);
      }}
      className={cn("focus-page", HIDE_WHILE_FILL)}
      style={keyboard > 0 ? ({ "--focus-kb": `${keyboard}px` } as CSSProperties) : undefined}
    >
      <div ref={headRef} data-focus-peek="" data-focus-sheet-head="" data-focus-card-header="" className="focus-head cursor-grab active:cursor-grabbing">
        <span aria-hidden className="focus-grab" />
        <div className="flex h-10 items-center gap-3">
          <Link href={href} tabIndex={-1} aria-hidden className="shrink-0 rounded-full">
            <Avatar src={model.author.avatarUrl} alt={model.author.displayName} size={40} />
          </Link>
          <div className="min-w-0 flex-1 leading-tight">
            <div className="flex min-w-0 items-center gap-2">
              <Link href={href} className="min-w-0 truncate text-label font-semibold text-text hover:underline">
                {model.author.displayName}
              </Link>
              {near && user?.id !== model.author.id && <FollowButton user={model.author} tone="art" className="shrink-0" />}
            </div>
            <p className="mt-0.5 truncate text-caption text-text-muted">{postMeta(model.author.username, model.createdAt, language)}</p>
          </div>
          <button
            type="button"
            data-no-sheet-drag=""
            data-focus-page-close=""
            onClick={() => request(item, false)}
            inert={!open}
            aria-label={t("common.close")}
            title={t("common.close")}
            className="focus-fade-in inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-sm bg-surface-soft text-text transition-colors hover:bg-surface-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            <ChevronDown size={20} aria-hidden />
          </button>
        </div>
        <h2 id={titleId} className="focus-title truncate font-display text-h2 font-bold text-text">
          {model.title}
        </h2>
        <div className="relative mt-3 h-14">
          <div className="focus-fade-out absolute inset-0 flex items-center gap-3" inert={open}>
            <button
              ref={peekRef}
              type="button"
              onClick={() => request(item, true)}
              aria-haspopup="dialog"
              aria-expanded={open}
              aria-label={t("focusFeed.openCard")}
              data-focus-peek-open=""
              className="flex h-14 min-w-0 flex-1 flex-col items-stretch justify-center gap-0.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              <PeekSummary item={item} model={model} fill={fill} textScene={textScene} />
            </button>
            <PeekAction item={item} fill={fill} />
          </div>
          <div className="focus-fade-in absolute inset-0 flex items-end" inert={!open}>
            {mounted && <FocusPageTabs item={item} tab={shownTab} onTab={setTab} />}
          </div>
        </div>
      </div>
      <div className="flex min-h-0 flex-1 flex-col bg-surface" inert={!open} data-focus-page-body="">
        {mounted && <FocusPageContent item={item} fill={fill} tab={shownTab} />}
      </div>
    </div>
  );
}
