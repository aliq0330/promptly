import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  MAX_BOOSTS_PER_REQUEST,
  MAX_COMPARE_RESPONSES,
  MAX_SELECTION_NOTE,
  applyBoost,
  boostsLeft,
  boostsUsed,
  canBoost,
  canCompare,
  normalizeSelectionNote,
  pruneCompare,
  reconcileBoost,
  selectionNoteTooLong,
  sortResponses,
  toggleCompare,
  type BoostMap,
} from "./request-responses.ts";
import { MAX_SLOTS } from "./prompt-compare/url-state.ts";

const migration = readFileSync(new URL("../../supabase/migrations/20261228100000_request_response_boosts.sql", import.meta.url), "utf8");

test("sınırlar migration ve karşılaştırma sayfasıyla aynı", () => {
  assert.match(migration, /request_boost_limit\(\)[\s\S]*?select\s+3\s+\$\$/);
  assert.equal(MAX_BOOSTS_PER_REQUEST, 3);
  assert.match(migration, new RegExp(`char_length\\(selection_note\\) <= ${MAX_SELECTION_NOTE}`));
  assert.match(migration, new RegExp(`char_length\\(v_note\\) > ${MAX_SELECTION_NOTE}`));
  assert.equal(MAX_COMPARE_RESPONSES, MAX_SLOTS, "karşılaştırma sayfası kaç yuva destekliyorsa o kadar yanıt eklenebilir");
});

const map = (entries: Record<string, { count: number; mine?: boolean }>): BoostMap =>
  new Map(Object.entries(entries).map(([id, e]) => [id, { count: e.count, mine: e.mine === true }]));

test("hak sayımı: kullandığım oylar sınırdan düşer, geri alınan hak geri gelir", () => {
  const none = map({});
  assert.equal(boostsUsed(none), 0);
  assert.equal(boostsLeft(none), 3);
  let boosts: BoostMap = none;
  for (const id of ["a", "b", "c"]) boosts = applyBoost(boosts, id, true);
  assert.equal(boostsUsed(boosts), 3);
  assert.equal(boostsLeft(boosts), 0);
  assert.equal(canBoost(boosts, "d"), false, "hak bitti: yeni yanıta oy verilemez");
  assert.equal(canBoost(boosts, "a"), true, "oy verdiğim yanıtta geri alma hep açık");
  boosts = applyBoost(boosts, "a", false);
  assert.equal(boostsLeft(boosts), 1);
  assert.equal(canBoost(boosts, "d"), true);
});

test("applyBoost idempotenttir ve sayıyı eksiye düşürmez", () => {
  const once = applyBoost(map({ a: { count: 4 } }), "a", true);
  assert.deepEqual(once.get("a"), { count: 5, mine: true });
  assert.deepEqual(applyBoost(once, "a", true).get("a"), { count: 5, mine: true });
  assert.deepEqual(applyBoost(map({}), "x", false).get("x"), undefined, "oy yokken geri almak hiçbir şey eklemez");
  assert.deepEqual(applyBoost(map({ a: { count: 0, mine: true } }), "a", false).get("a"), { count: 0, mine: false });
});

test("reconcileBoost sunucunun kesin sayısını yazar, girdiyi değiştirmez", () => {
  const before = map({ a: { count: 1, mine: true } });
  const after = reconcileBoost(before, "a", { count: 7, mine: true });
  assert.deepEqual(after.get("a"), { count: 7, mine: true });
  assert.deepEqual(before.get("a"), { count: 1, mine: true });
});

const items = [
  { id: "1", createdAt: "2026-01-01T00:00:00Z", copyCount: 10 },
  { id: "2", createdAt: "2026-01-03T00:00:00Z", copyCount: 5 },
  { id: "3", createdAt: "2026-01-02T00:00:00Z", copyCount: 50 },
  { id: "4", createdAt: "2026-01-04T00:00:00Z", copyCount: 0 },
];
const ids = (list: { id: string }[]) => list.map((i) => i.id).join(",");

test("topluluk sırası: seçilen önce, sonra oy, eşitse kopyalama, sonra yenilik", () => {
  const boosts = map({ "1": { count: 5 }, "2": { count: 5 }, "4": { count: 9 } });
  assert.equal(ids(sortResponses(items, boosts, "community")), "4,1,2,3");
  assert.equal(ids(sortResponses(items, boosts, "community", "3")), "3,4,1,2", "seçilen yanıt oyundan bağımsız hep ilk");
});

test("en yeni ve en çok kopyalanan sıraları", () => {
  assert.equal(ids(sortResponses(items, map({}), "newest")), "4,2,3,1");
  assert.equal(ids(sortResponses(items, map({}), "copied")), "3,1,2,4");
  assert.equal(ids(sortResponses(items, map({}), "newest", "1")), "1,4,2,3");
});

test("eşitlikte sıra kararlıdır (kimlikle bozulur) ve girdi dizisi değişmez", () => {
  const same = [
    { id: "b", createdAt: "2026-01-01T00:00:00Z" },
    { id: "a", createdAt: "2026-01-01T00:00:00Z" },
  ];
  assert.equal(ids(sortResponses(same, map({}), "community")), "a,b");
  assert.equal(ids(same), "b,a");
});

test("karşılaştırma seçimi: en çok iki, dolunca yenisi eklenmez, çıkarılabilir", () => {
  let sel: string[] = [];
  ({ ids: sel } = toggleCompare(sel, "a"));
  assert.equal(canCompare(sel), false);
  ({ ids: sel } = toggleCompare(sel, "b"));
  assert.equal(canCompare(sel), true);
  const full = toggleCompare(sel, "c");
  assert.deepEqual(full, { ids: ["a", "b"], full: true });
  assert.deepEqual(toggleCompare(sel, "a"), { ids: ["b"], full: false });
});

test("silinen yanıt karşılaştırma seçiminden düşer", () => {
  assert.deepEqual(pruneCompare(["a", "b"], new Set(["b", "c"])), ["b"]);
});

test("seçim notu: kırpılır, boşsa yok, 300'ü aşarsa uzun sayılır", () => {
  assert.equal(normalizeSelectionNote("  Harika  "), "Harika");
  assert.equal(normalizeSelectionNote("   "), null);
  assert.equal(selectionNoteTooLong("a".repeat(300)), false);
  assert.equal(selectionNoteTooLong("a".repeat(301)), true);
  assert.equal(selectionNoteTooLong(`  ${"a".repeat(300)}  `), false, "kenar boşlukları sayılmaz (sunucu da kırpar)");
});
