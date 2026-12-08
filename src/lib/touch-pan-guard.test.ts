/**
 * Guard (docs/history/533-*, 540-*): horizontal strips and the touch axes.
 * 1. A tall strip (cards, stories) must leave both axes open — `touch-action: pan-x` alone froze the page under a finger that landed on it (533).
 *    Only a THIN bar (tabs, chips, filters) may be locked to sideways panning, and it says so by pairing `touch-pan-x` with `overflow-y-hidden`
 *    (or by being a `ScrollRow axis="x"`).
 * 2. Every `overflow-x-auto` strip also carries `overflow-y-hidden`: `overflow-x: auto` makes `overflow-y` auto, so content a few px taller than the
 *    box scrolled inside the strip and its labels were clipped (534). Scrollable boxes that are meant to scroll both ways are listed below.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const ROOT = new URL("../", import.meta.url).pathname;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "generated" ? [] : sourceFiles(path);
    return /\.(tsx?|css)$/.test(path) && !path.endsWith(".test.ts") ? [path] : [];
  });
}

const BOTH_WAYS_BY_DESIGN = [
  "components/ui/code-block.tsx",
  "features/skills/markdown-view.tsx",
  "features/moderation/admin/site-stats-panel.tsx",
  "features/settings/api-keys-section.tsx",
  "features/workflows/workflow-board-view.tsx",
];

function codeLines(file: string): { line: number; text: string }[] {
  return readFileSync(file, "utf8")
    .split("\n")
    .map((text, index) => ({ line: index + 1, text }))
    // Comments may name the class; only a class list or a style value counts.
    .filter(({ text }) => !/^\s*(\*|\/\/|\/\*)/.test(text));
}

test("touch-pan-x without touch-pan-y is only for a thin bar that is also overflow-y-hidden", () => {
  const offenders: string[] = [];
  for (const file of sourceFiles(ROOT)) {
    for (const { line, text } of codeLines(file)) {
      const lockedX = /\btouch-pan-x\b/.test(text) && !/\btouch-pan-y\b/.test(text) && !/\boverflow-y-hidden\b/.test(text);
      const lockedStyle = /touch-?[aA]ction["']?\s*[:=]\s*["']?pan-x\b/.test(text) && !/\bpan-y\b/.test(text);
      if (lockedX || lockedStyle) offenders.push(`${file.slice(ROOT.length)}:${line}`);
    }
  }
  assert.deepEqual(offenders, [], `add touch-pan-y (tall strip) or overflow-y-hidden (thin bar): ${offenders.join(", ")}`);
});

test("every overflow-x-auto strip also carries overflow-y-hidden", () => {
  const offenders: string[] = [];
  for (const file of sourceFiles(ROOT)) {
    if (!file.endsWith(".tsx") || BOTH_WAYS_BY_DESIGN.some((allowed) => file.endsWith(allowed))) continue;
    for (const { line, text } of codeLines(file)) {
      if (/\boverflow-x-auto\b/.test(text) && !/\boverflow-y-hidden\b/.test(text)) offenders.push(`${file.slice(ROOT.length)}:${line}`);
    }
  }
  assert.deepEqual(offenders, [], `add overflow-y-hidden (or list the file in BOTH_WAYS_BY_DESIGN): ${offenders.join(", ")}`);
});

test("ScrollRow owns both axes by default, axis=\"x\" locks a thin bar, and the thin-bar components use it", () => {
  const row = readFileSync(join(ROOT, "components/ui/scroll-row.tsx"), "utf8");
  assert.match(row, /overflow-y-hidden/);
  assert.match(row, /"touch-pan-x touch-pan-y"/);
  assert.match(row, /axis === "x" \? "touch-pan-x"/);
  for (const file of ["components/ui/tabs.tsx", "features/content/section-nav.tsx", "features/search/search-chip-strip.tsx", "features/content/list-toolbar.tsx"]) {
    assert.match(readFileSync(join(ROOT, file), "utf8"), /<ScrollRow[^>]*\baxis="x"/, `${file} must pass axis="x"`);
  }
  for (const file of ["components/ui/chip.tsx", "features/categories/category-view.tsx"]) {
    const source = readFileSync(join(ROOT, file), "utf8");
    assert.match(source, /touch-pan-x/, `${file} keeps its thin bar locked to sideways panning`);
    assert.match(source, /overflow-y-hidden/, `${file} must carry overflow-y-hidden`);
  }
});
