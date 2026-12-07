/**
 * Guard (docs/history/533-*): a horizontally scrolling strip must not lock the touch gesture to one axis. `touch-pan-x` alone is
 * `touch-action: pan-x`, so a finger that lands on the strip can never scroll the page vertically (Keşfet: the cards fill the screen,
 * the page "froze" under the finger). Write `touch-pan-x touch-pan-y`, or better, use `ScrollRow` which already does.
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

test("no element is locked to horizontal panning (touch-pan-x needs touch-pan-y beside it)", () => {
  const offenders: string[] = [];
  for (const file of sourceFiles(ROOT)) {
    readFileSync(file, "utf8")
      .split("\n")
      .forEach((line, index) => {
        // Comments may name the class; only a class list or a style value counts.
        if (/^\s*(\*|\/\/|\/\*)/.test(line)) return;
        const lockedX = /\btouch-pan-x\b/.test(line) && !/\btouch-pan-y\b/.test(line);
        const lockedStyle = /touch-?[aA]ction["']?\s*[:=]\s*["']?pan-x\b/.test(line) && !/\bpan-y\b/.test(line);
        if (lockedX || lockedStyle) offenders.push(`${file.slice(ROOT.length)}:${index + 1}`);
      });
  }
  assert.deepEqual(offenders, [], `add touch-pan-y (or use ScrollRow): ${offenders.join(", ")}`);
});

test("the shared strips keep both axes open", () => {
  for (const file of ["components/ui/scroll-row.tsx", "components/ui/chip.tsx", "features/content/section-nav.tsx", "features/categories/category-view.tsx"]) {
    const source = readFileSync(join(ROOT, file), "utf8");
    assert.match(source, /touch-pan-x touch-pan-y/, `${file} must carry touch-pan-x touch-pan-y`);
  }
});
