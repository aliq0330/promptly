import { test } from "node:test";
import assert from "node:assert/strict";
import {
  FOCUS_PAGE_FLICK,
  focusActiveIndex,
  focusKeyAction,
  focusPageClamp,
  focusPageDrag,
  focusPageEase,
  focusPageRelease,
  focusPageVelocity,
  focusResultStep,
  focusTabs,
} from "./focus-sheet.ts";

test("dragging the strip up opens the page in proportion to the distance it travels; down closes it; the ends hold", () => {
  assert.equal(focusPageDrag(0, -325, 650), 0.5);
  assert.equal(focusPageDrag(0, -650, 650), 1);
  assert.equal(focusPageDrag(0, -900, 650), 1, "past the top stays open");
  assert.equal(focusPageDrag(0, 80, 650), 0, "pulling a closed page down stays closed");
  assert.equal(focusPageDrag(1, 325, 650), 0.5, "dragging the open page down closes it back");
  assert.equal(focusPageDrag(0.4, -65, 0), 0.4, "no distance measured yet: nothing moves");
  assert.equal(focusPageClamp(-3), 0);
  assert.equal(focusPageClamp(7), 1);
});

test("a fast flick decides the direction; a slow release settles on the nearer end", () => {
  assert.equal(focusPageRelease(0.1, FOCUS_PAGE_FLICK + 0.1), 1, "flick up from nearly closed opens");
  assert.equal(focusPageRelease(0.9, -(FOCUS_PAGE_FLICK + 0.1)), 0, "flick down from nearly open closes");
  assert.equal(focusPageRelease(0.6, 0), 1);
  assert.equal(focusPageRelease(0.4, 0), 0);
  assert.equal(focusPageRelease(0.5, 0), 0, "exactly half stays closed");
  assert.equal(focusPageRelease(0.6, -0.2), 1, "a slow downward drift past half still opens");
});

test("velocity is px/ms from the first to the last sample, positive upward", () => {
  assert.equal(focusPageVelocity([]), 0);
  assert.equal(focusPageVelocity([{ y: 500, t: 0 }]), 0);
  assert.equal(focusPageVelocity([{ y: 500, t: 0 }, { y: 400, t: 100 }]), 1);
  assert.equal(focusPageVelocity([{ y: 400, t: 0 }, { y: 500, t: 100 }]), -1);
  assert.equal(focusPageVelocity([{ y: 400, t: 50 }, { y: 300, t: 50 }]), 0, "no time elapsed");
});

test("the opening curve starts at rest, ends at rest, and only ever moves forward", () => {
  assert.equal(focusPageEase(0), 0);
  assert.equal(focusPageEase(1), 1);
  let last = 0;
  for (let t = 0.05; t <= 1; t += 0.05) {
    const v = focusPageEase(t);
    assert.ok(v >= last, `monotonic at ${t}`);
    last = v;
  }
  assert.ok(focusPageEase(0.5) > 0.5, "ease-out: more than half done by half time");
});

test("only a prompt has results and versions; the other kinds have their own tab + comments", () => {
  assert.deepEqual(focusTabs("prompt", false), ["main", "comments", "results"]);
  assert.deepEqual(focusTabs("prompt", true), ["main", "comments", "results", "versions"]);
  for (const kind of ["request", "workflow", "preset", "skill"] as const) assert.deepEqual(focusTabs(kind, true), ["main", "comments"]);
});

test("results step sideways and stop at the ends", () => {
  assert.equal(focusResultStep(0, 4, 1), 1);
  assert.equal(focusResultStep(3, 4, 1), 3);
  assert.equal(focusResultStep(0, 4, -1), 0);
  assert.equal(focusResultStep(2, 0, 1), 0);
});

test("the active post is the screen the vertical scroller rests on", () => {
  assert.equal(focusActiveIndex(0, 800, 10), 0);
  assert.equal(focusActiveIndex(799, 800, 10), 1);
  assert.equal(focusActiveIndex(2400, 800, 10), 3);
  assert.equal(focusActiveIndex(99999, 800, 10), 9, "never past the last post");
  assert.equal(focusActiveIndex(100, 0, 10), 0);
  assert.equal(focusActiveIndex(100, 800, 0), 0);
});

test("keys: ↑ ↓ move between posts, ← → between results, P panel, C copy, Esc close", () => {
  assert.equal(focusKeyAction("ArrowDown"), "next");
  assert.equal(focusKeyAction("j"), "next");
  assert.equal(focusKeyAction("PageUp"), "prev");
  assert.equal(focusKeyAction("ArrowRight"), "resultNext");
  assert.equal(focusKeyAction("h"), "resultPrev");
  assert.equal(focusKeyAction("p"), "panel");
  assert.equal(focusKeyAction("C"), "copy");
  assert.equal(focusKeyAction("Escape"), "close");
  assert.equal(focusKeyAction("Home"), "first");
  assert.equal(focusKeyAction("x"), null);
});
