import assert from "node:assert/strict";
import test from "node:test";
import { fileUpdatedAt, matchesFileQuery, reviewShares, sortProjectFiles } from "./team-project-files.ts";

test("fileUpdatedAt: dosyanın alanlarının en yeni zamanı; alan/zaman yoksa null", () => {
  const detail = {
    areas: [
      { id: "m", fileId: "f1", updatedAt: "2026-12-01T10:00:00Z" },
      { id: "b", fileId: "f1", updatedAt: "2026-12-03T10:00:00Z" },
      { id: "x", fileId: "f2", updatedAt: "2026-12-09T10:00:00Z" },
      { id: "n", fileId: "f3", updatedAt: null },
    ],
  } as never;
  assert.equal(fileUpdatedAt(detail, "f1"), "2026-12-03T10:00:00Z");
  assert.equal(fileUpdatedAt(detail, "f3"), null);
  assert.equal(fileUpdatedAt(detail, "yok"), null);
  assert.equal(fileUpdatedAt({} as never, "f1"), null, "eski sunucuda `areas` yok");
});

test("sortProjectFiles: updated = yeni üstte, zamansız sonda, eşitlikte sunucu sırası", () => {
  const rows = [
    { title: "A", updatedAt: null },
    { title: "B", updatedAt: "2026-12-01T00:00:00Z" },
    { title: "C", updatedAt: "2026-12-03T00:00:00Z" },
    { title: "D", updatedAt: "2026-12-01T00:00:00Z" },
  ];
  assert.deepEqual(sortProjectFiles(rows, "updated").map((r) => r.title), ["C", "B", "D", "A"]);
  assert.deepEqual(rows.map((r) => r.title), ["A", "B", "C", "D"], "girdi değişmez");
});

test("sortProjectFiles: name = aksan/harf duyarsız A–Z", () => {
  const rows = ["çatı", "Zemin", "araba", "Çizim"].map((title) => ({ title, updatedAt: null }));
  assert.deepEqual(sortProjectFiles(rows, "name").map((r) => r.title), ["araba", "çatı", "Çizim", "Zemin"]);
});

test("matchesFileQuery: aksan ve harf duyarsız, boş sorgu hepsi", () => {
  assert.equal(matchesFileQuery("Mutfak Çizimi", "cizim"), true);
  assert.equal(matchesFileQuery("Mutfak Çizimi", "  MUT "), true);
  assert.equal(matchesFileQuery("Mutfak", "salon"), false);
  assert.equal(matchesFileQuery("Mutfak", ""), true);
});

test("reviewShares: bekleyen toplamı aşamaz, negatif olmaz", () => {
  assert.deepEqual(reviewShares(8, 2), { approved: 6, pending: 2 });
  assert.deepEqual(reviewShares(3, 9), { approved: 0, pending: 3 });
  assert.deepEqual(reviewShares(3, -1), { approved: 3, pending: 0 });
});
