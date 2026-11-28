import assert from "node:assert/strict";
import { test } from "node:test";
import { channelDefaultLevel, channelPick, channelPickOf, isMuteActive, muteSourceKey, muteUntilFromHours, NOTIFY_MUTE_HOURS, NOTIFY_PICK_ORDER, pickLevel, pickToServer, roomPick, roomPickOf } from "./notify-standard.ts";

test("etkin düzey kanal varsayılanına eşitse 'Varsayılan' seçili görünür", () => {
  assert.equal(channelPick("mentions", "mentions"), "default");
  assert.equal(channelPick("all", "mentions"), "all");
  assert.equal(channelPick("none", "mentions"), "none");
  assert.equal(channelPick("none", "none"), "default");
});

test("'Varsayılan' sunucuya null yazar, diğerleri aynen", () => {
  assert.equal(pickToServer("default"), null);
  assert.equal(pickToServer("all"), "all");
  assert.equal(pickToServer("mentions"), "mentions");
  assert.equal(pickToServer("none"), "none");
});

test("pickLevel: 'Varsayılan' kanalın varsayılan düzeyini verir", () => {
  assert.equal(pickLevel("default", "mentions"), "mentions");
  assert.equal(pickLevel("all", "mentions"), "all");
});

test("gidiş-dönüş: sunucudan gelen seçim aynı seçime döner", () => {
  for (const def of ["all", "mentions", "none"] as const) {
    for (const own of ["all", "mentions", "none"] as const) {
      const pick = channelPick(own, def);
      assert.equal(pickLevel(pick, def), own);
    }
  }
});

test("oda iki düzeyli", () => {
  assert.equal(roomPick(true), "none");
  assert.equal(roomPick(false), "all");
});

test("seçenek sırası ve sessizlik kaynağı", () => {
  assert.deepEqual([...NOTIFY_PICK_ORDER], ["default", "all", "mentions", "none"]);
  assert.equal(muteSourceKey("team"), "team");
  assert.equal(muteSourceKey("project"), "project");
  assert.equal(muteSourceKey(undefined), null);
  assert.equal(muteSourceKey(null), null);
});

test("roomPickOf: v2 kendi seçimimi söyler; eski sunucuda yalnız muted bilinir", () => {
  assert.equal(roomPickOf("mentions", true, false), "mentions");
  assert.equal(roomPickOf(null, true, false), "default");
  assert.equal(roomPickOf(null, true, true), "default"); // v2: muted süreli/üst sessizlikten gelebilir, kendi seçimim yok
  assert.equal(roomPickOf(null, false, true), "none"); // eski sunucu
  assert.equal(roomPickOf(null, false, false), "default");
});

test("channelPickOf: kendi seçimim biliniyorsa kesin; bilinmiyorsa tahmin", () => {
  assert.equal(channelPickOf(null, "all", "mentions"), "default"); // v2: seçimim yok → Varsayılan (etkin düzey ekip sohbet düzeyinden gelmiş olabilir)
  assert.equal(channelPickOf("mentions", "mentions", "mentions"), "mentions"); // v2: açıkça seçilmiş, varsayılana eşit olsa da görünür
  assert.equal(channelPickOf(undefined, "mentions", "mentions"), "default"); // eski sunucu
  assert.equal(channelPickOf(undefined, "all", "mentions"), "all");
});

test("channelDefaultLevel: ekip sohbet düzeyi kanal varsayılanını ezer", () => {
  assert.equal(channelDefaultLevel("all", "mentions"), "all");
  assert.equal(channelDefaultLevel(null, "mentions"), "mentions");
  assert.equal(channelDefaultLevel(undefined, "none"), "none");
});

test("süreli sessizlik: aktiflik ve bitiş hesabı", () => {
  const now = Date.parse("2026-11-28T12:00:00Z");
  assert.equal(isMuteActive("2026-11-28T13:00:00Z", now), true);
  assert.equal(isMuteActive("2026-11-28T11:59:59Z", now), false);
  assert.equal(isMuteActive(null, now), false);
  assert.equal(isMuteActive("bozuk", now), false);
  assert.equal(muteUntilFromHours(8, now), "2026-11-28T20:00:00.000Z");
  assert.deepEqual([...NOTIFY_MUTE_HOURS], [1, 8, 24, 168]);
});
