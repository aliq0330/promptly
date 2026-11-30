import assert from "node:assert/strict";
import test from "node:test";
import { FLING_MIN_DISTANCE, isHorizontalScroller, shouldDismiss, windowedVelocity } from "./sheet-gesture.ts";

test("isHorizontalScroller: yalnız taşan ve kaydırılabilen şerit", () => {
  assert.equal(isHorizontalScroller({ scrollWidth: 600, clientWidth: 300, overflowX: "auto" }), true);
  assert.equal(isHorizontalScroller({ scrollWidth: 600, clientWidth: 300, overflowX: "scroll" }), true);
  assert.equal(isHorizontalScroller({ scrollWidth: 300, clientWidth: 300, overflowX: "auto" }), false);
  assert.equal(isHorizontalScroller({ scrollWidth: 600, clientWidth: 300, overflowX: "hidden" }), false);
  assert.equal(isHorizontalScroller({ scrollWidth: 600, clientWidth: 300, overflowX: "visible" }), false);
});

test("windowedVelocity: son 100 ms'den hesaplanır, tek son örnek aldatmaz", () => {
  // Yavaş yatay hareket + son 5 ms'de 3 px aşağı kayma: tek örnekle 0.6 px/ms görünürdü.
  const samples = [
    { y: 100, t: 0 },
    { y: 104, t: 50 },
    { y: 107, t: 100 },
    { y: 110, t: 195 },
    { y: 113, t: 200 },
  ];
  assert.ok(windowedVelocity(samples) < 0.1);
});

test("windowedVelocity: gerçek hızlı aşağı fırlatma yüksek çıkar; örnek azsa 0", () => {
  const fling = [
    { y: 0, t: 0 },
    { y: 40, t: 40 },
    { y: 90, t: 80 },
    { y: 150, t: 120 },
  ];
  assert.ok(windowedVelocity(fling) > 1);
  assert.equal(windowedVelocity([{ y: 0, t: 0 }]), 0);
  assert.equal(windowedVelocity([]), 0);
});

test("shouldDismiss: eşik aşılınca kapanır, altında kapanmaz", () => {
  assert.equal(shouldDismiss(141, 600, 0), true);
  assert.equal(shouldDismiss(100, 600, 0), false);
  // Kısa kartta eşik yüksekliğin %30'udur.
  assert.equal(shouldDismiss(61, 200, 0), true);
  assert.equal(shouldDismiss(59, 200, 0), false);
});

test("shouldDismiss: fırlatma yalnız yeterince yol alınmışsa kapatır", () => {
  assert.equal(shouldDismiss(FLING_MIN_DISTANCE + 1, 600, 0.9), true);
  assert.equal(shouldDismiss(FLING_MIN_DISTANCE - 1, 600, 0.9), false);
  assert.equal(shouldDismiss(80, 600, 0.3), false);
});
