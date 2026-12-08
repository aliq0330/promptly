import { test } from "node:test";
import assert from "node:assert/strict";
import { advanceBusy, busyProgress, busyStepState, startBusy } from "./compose-busy.ts";

const steps = [
  { key: "save", label: "Kaydediliyor" },
  { key: "details", label: "Ayrıntılar" },
  { key: "open", label: "Açılıyor" },
];

test("starts on the first step", () => {
  const busy = startBusy("share", steps);
  assert.equal(busy.current, 0);
  assert.deepEqual([0, 1, 2].map((i) => busyStepState(busy, i)), ["now", "todo", "todo"]);
});

test("advances forward only", () => {
  let busy = startBusy("share", steps);
  busy = advanceBusy(busy, "open")!;
  assert.equal(busy.current, 2);
  assert.deepEqual([0, 1, 2].map((i) => busyStepState(busy, i)), ["done", "done", "now"]);
  assert.equal(advanceBusy(busy, "save")!.current, 2, "no going back");
  assert.equal(advanceBusy(busy, "unknown")!.current, 2, "unknown key ignored");
  assert.equal(advanceBusy(null, "save"), null);
});

test("progress follows completed steps, never below 8", () => {
  const first = startBusy("save", steps);
  assert.equal(busyProgress(first), 17);
  assert.equal(busyProgress(advanceBusy(first, "open")!), 83);
  assert.equal(busyProgress(startBusy("save", [{ key: "a", label: "a" }, ...Array.from({ length: 30 }, (_, i) => ({ key: `k${i}`, label: "x" }))])), 8);
});
