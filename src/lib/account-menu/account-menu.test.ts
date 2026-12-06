import assert from "node:assert/strict";
import test from "node:test";
import {
  FREQUENT_SETTING_IDS,
  MENU_ENTRIES,
  SEARCHABLE_HINTS,
  highlightParts,
  matchesQuery,
  normalizeQuery,
  parseRecentSearches,
  pushRecentSearch,
  queryWords,
  searchItems,
} from "./search-index.ts";
import {
  DEFAULT_TILE_SIZES,
  TILE_IDS,
  TILE_SPAN,
  hiddenTiles,
  isDefaultTilePrefs,
  moveTile,
  moveTileTo,
  normalizeTilePrefs,
  parseTilePrefs,
  resetTilePrefs,
  serializeTilePrefs,
  setTileHidden,
  setTileSize,
  tileSize,
  visibleTiles,
} from "./shortcuts.ts";

test("dizin: 30 giriş, benzersiz kimlik, 11 gidilecek yer + 19 ayar", () => {
  assert.equal(MENU_ENTRIES.length, 30);
  assert.equal(new Set(MENU_ENTRIES.map((e) => e.id)).size, 30);
  assert.equal(MENU_ENTRIES.filter((e) => e.kind === "go").length, 11);
  assert.equal(MENU_ENTRIES.filter((e) => e.kind === "set").length, 19);
  for (const id of FREQUENT_SETTING_IDS) assert.ok(MENU_ENTRIES.some((e) => e.id === id && e.kind === "set"), id);
  assert.equal(SEARCHABLE_HINTS.length, 4);
});

test("dizin: masaüstü paneli yalnız ayarlar + İçeriklerim + Profilim arar", () => {
  const desktop = MENU_ENTRIES.filter((e) => e.desktop);
  assert.ok(desktop.every((e) => e.kind === "set" || e.id === "content" || e.id === "profile"));
  for (const id of ["saved", "spaces", "communities", "teams", "following", "insights", "studio", "compare"]) {
    assert.equal(MENU_ENTRIES.find((e) => e.id === id)?.desktop, false, `${id} kenar çubuğunda zaten var`);
  }
});

test("dizin: satır içi denetimler (anahtar / segment / değer / tehlike)", () => {
  const by = (id: string) => MENU_ENTRIES.find((e) => e.id === id)!.control;
  assert.deepEqual(by("presence"), { t: "switch", key: "presence" });
  assert.deepEqual(by("dnd"), { t: "switch", key: "dnd" });
  assert.deepEqual(by("liveToast"), { t: "switch", key: "liveToast" });
  assert.deepEqual(by("theme"), { t: "seg", key: "theme" });
  assert.deepEqual(by("language"), { t: "seg", key: "language" });
  assert.deepEqual(by("callPrivacy"), { t: "value", key: "callPrivacy" });
  assert.deepEqual(by("deleteAccount"), { t: "danger" });
});

test("arama: büyük/küçük harf ve Türkçe İ/ı duyarsız", () => {
  const item = { label: "Çevrimiçi durumu", path: "Ayarlar › Gizlilik", kw: "görünmez son görülme" };
  assert.ok(matchesQuery(item, "ÇEVRİMİÇİ"));
  assert.ok(matchesQuery(item, "gizlilik"));
  assert.ok(matchesQuery(item, "GİZLİLİK"));
  assert.ok(matchesQuery(item, "görünmez"));
  assert.ok(!matchesQuery(item, "tema"));
  assert.ok(!matchesQuery(item, "   "));
  assert.equal(normalizeQuery("  ÇEVRİMİÇİ   Durum "), "çevrimiçi durum");
  assert.deepEqual(queryWords(" a  b "), ["a", "b"]);
});

test("arama: çok sözcük VE; başlığı eşleşen önce gelir", () => {
  const items = [
    { label: "Bildirim ayarları", path: "Ayarlar", kw: "" },
    { label: "Rahatsız etme saatleri", path: "Ayarlar › Bildirimler", kw: "sessiz" },
    { label: "Canlı bildirim kartı", path: "Ayarlar › Bildirimler", kw: "" },
  ];
  assert.deepEqual(searchItems(items, "bildirim").map((i) => i.label), ["Bildirim ayarları", "Canlı bildirim kartı", "Rahatsız etme saatleri"]);
  assert.deepEqual(searchItems(items, "saatleri sessiz").map((i) => i.label), ["Rahatsız etme saatleri"]);
  assert.deepEqual(searchItems(items, "yok"), []);
  assert.deepEqual(searchItems(items, ""), []);
});

test("vurgu: eşleşen parçalar bölünür, örtüşenler birleşir", () => {
  assert.deepEqual(highlightParts("Bildirim ayarları", "bildirim"), [
    { text: "Bildirim", match: true },
    { text: " ayarları", match: false },
  ]);
  assert.deepEqual(highlightParts("abcd", "ab bc"), [
    { text: "abc", match: true },
    { text: "d", match: false },
  ]);
  assert.deepEqual(highlightParts("Gizlilik", "xyz"), [{ text: "Gizlilik", match: false }]);
  assert.deepEqual(highlightParts("İlk İş", "iş"), [
    { text: "İlk ", match: false },
    { text: "İş", match: true },
  ]);
});

test("son aramalar: başa eklenir, tekrarlar taşınır, en çok 5, kısa kaydedilmez", () => {
  let list: string[] = [];
  for (const q of ["bildirim", "gizlilik", "api", "tema", "dil", "Bildirim"]) list = pushRecentSearch(list, q);
  assert.deepEqual(list, ["Bildirim", "dil", "tema", "api", "gizlilik"]);
  assert.deepEqual(pushRecentSearch(list, "a"), list);
  assert.deepEqual(parseRecentSearches('["x1","X1","  ","b2", 4]'), ["x1", "b2"]);
  assert.deepEqual(parseRecentSearches("bozuk"), []);
  assert.deepEqual(parseRecentSearches(null), []);
});

test("kısayol: varsayılan düzen ve boyutlar", () => {
  const prefs = resetTilePrefs();
  assert.deepEqual(visibleTiles(prefs), [...TILE_IDS]);
  assert.equal(tileSize(prefs, "insights"), "large");
  assert.equal(tileSize(prefs, "communities"), "wide");
  assert.equal(tileSize(prefs, "studio"), "small");
  assert.equal(TILE_SPAN.large, 4);
  assert.ok(isDefaultTilePrefs(prefs));
  assert.deepEqual(DEFAULT_TILE_SIZES.content, "small");
});

test("kısayol: sıra değiştirme kenarda durur ve gizlilere dokunmaz", () => {
  let p = resetTilePrefs();
  p = moveTile(p, "teams", -1);
  assert.deepEqual(visibleTiles(p).slice(0, 2), ["teams", "communities"]);
  p = moveTile(p, "teams", -5);
  assert.equal(visibleTiles(p)[0], "teams");
  p = setTileHidden(p, "spaces", true);
  p = moveTile(p, "content", -100);
  assert.equal(visibleTiles(p)[0], "content");
  assert.deepEqual(hiddenTiles(p), ["spaces"]);
  assert.ok(!visibleTiles(p).includes("spaces"));
  assert.deepEqual(visibleTiles(moveTileTo(resetTilePrefs(), "content", 0))[0], "content");
});

test("kısayol: gizle/göster, boyut, varsayılana dön", () => {
  let p = setTileHidden(resetTilePrefs(), "studio", true);
  assert.deepEqual(hiddenTiles(p), ["studio"]);
  p = setTileHidden(p, "studio", false);
  assert.equal(visibleTiles(p).at(-1), "studio");
  assert.deepEqual(hiddenTiles(p), []);
  assert.equal(setTileHidden(p, "studio", false), p);
  p = setTileSize(p, "saved", "large");
  assert.equal(tileSize(p, "saved"), "large");
  p = setTileSize(p, "saved", "wide");
  assert.deepEqual(p.sizes, {});
  assert.ok(!isDefaultTilePrefs(p));
  assert.ok(isDefaultTilePrefs(resetTilePrefs()));
});

test("kısayol: saklama gidiş-dönüş; bozuk/eski veri onarılır", () => {
  let p = setTileHidden(resetTilePrefs(), "teams", true);
  p = setTileSize(p, "spaces", "small");
  p = moveTile(p, "insights", -3);
  assert.deepEqual(parseTilePrefs(serializeTilePrefs(p)), p);
  const fixed = normalizeTilePrefs({ order: ["saved", "yok", "saved", "teams"], hidden: ["yok", "teams", "teams"], sizes: { saved: "huge", spaces: "large", yok: "wide" } });
  assert.equal(fixed.order.length, TILE_IDS.length);
  assert.deepEqual(fixed.order.slice(0, 2), ["saved", "teams"]);
  assert.deepEqual(fixed.hidden, ["teams"]);
  assert.deepEqual(fixed.sizes, { spaces: "large" });
  assert.ok(isDefaultTilePrefs(parseTilePrefs("{bozuk")));
  assert.ok(isDefaultTilePrefs(parseTilePrefs(null)));
});

test("çizgi: boş seri boş, sıfır seri düz, tepe noktası üstte", async () => {
  const { sparklinePoints } = await import("./sparkline.ts");
  assert.equal(sparklinePoints([], 100, 20), "");
  assert.equal(sparklinePoints([0, 0, 0], 100, 20), "2,18 50,18 98,18");
  assert.equal(sparklinePoints([0, 5, 10], 100, 20), "2,18 50,10 98,2");
  assert.equal(sparklinePoints([4], 100, 20), "50,2");
  assert.equal(sparklinePoints([-3, Number.NaN, 2], 100, 20), "2,18 50,18 98,2");
});
