import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BOARD_MAX_INITIAL, BOARD_MAX_SCALE, BOARD_MIN_READABLE, BOARD_MIN_SCALE, clampBoardScale, pickBoardFit } from "./workflow-board-fit.ts";
import type { FlowStepLike } from "./workflow-flow-layout.ts";

const ALL = { showIo: true, showLinks: true, showRelations: true };

function steps(n: number): FlowStepLike[] {
  return Array.from({ length: n }, (_, i) => ({
    id: `s${i}`,
    inputs: i === 0 ? [] : [{ source: { stepId: `s${i - 1}`, outputId: `o${i - 1}` } }],
    outputs: [{ id: `o${i}`, label: "Oluşturulan görsel" }],
  }));
}

describe("pickBoardFit", () => {
  it("telefon genişliğinde tek sütun seçer ve yazı okunur ölçekte kalır", () => {
    const fit = pickBoardFit(steps(5), ALL, 354);
    assert.equal(fit.perRow, 1);
    assert.ok(fit.fit >= BOARD_MIN_READABLE);
    assert.ok(fit.fit <= BOARD_MAX_INITIAL);
    assert.ok(fit.layout.width * fit.fit <= 354 + 0.5, "içerik kapsayıcıdan taşmaz");
  });

  it("geniş ekranda en çok dört sütun kullanır", () => {
    const fit = pickBoardFit(steps(8), ALL, 1400);
    assert.equal(fit.perRow, 4);
    assert.ok(fit.layout.width * fit.fit <= 1400 + 0.5);
  });

  it("tablet genişliğinde okunur kalacak kadar az sütun seçer", () => {
    const fit = pickBoardFit(steps(8), ALL, 720);
    assert.ok(fit.perRow >= 2 && fit.perRow <= 3);
    assert.ok(fit.fit >= BOARD_MIN_READABLE);
  });

  it("sütun sayısı adım sayısını aşmaz; tek adım tek sütun", () => {
    assert.equal(pickBoardFit(steps(1), ALL, 1400).perRow, 1);
    assert.equal(pickBoardFit(steps(2), ALL, 1400).perRow, 2);
  });

  it("çok dar kapsayıcıda bile en az bir sütun ve alt ölçek sınırı", () => {
    const fit = pickBoardFit(steps(3), ALL, 40);
    assert.equal(fit.perRow, 1);
    assert.equal(fit.fit, BOARD_MIN_SCALE);
  });

  it("aynı satırdaki ok etiketi adımlar arası boşluğa sığar", () => {
    const fit = pickBoardFit(steps(4), ALL, 1400);
    const arrow = fit.layout.arrows[0];
    const gap = fit.layout.nodes[1].x - (fit.layout.nodes[0].x + fit.layout.nodes[0].w);
    assert.ok(arrow.labelMax <= gap);
  });

  it("adımsız workflow patlamaz", () => {
    const fit = pickBoardFit([], ALL, 354);
    assert.equal(fit.perRow, 1);
  });
});

describe("clampBoardScale", () => {
  it("sınırlara kırpar", () => {
    assert.equal(clampBoardScale(0.01), BOARD_MIN_SCALE);
    assert.equal(clampBoardScale(99), BOARD_MAX_SCALE);
    assert.equal(clampBoardScale(1.5), 1.5);
    assert.equal(clampBoardScale(Number.NaN), 1);
  });
});
