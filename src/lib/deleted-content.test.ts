import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { markContentDeleted, withoutDeleted } from "./deleted-content.ts";

const item = (id: string) => ({ kind: "prompt" as const, data: { id } });

describe("deleted-content", () => {
  it("silinmemişse aynı diziyi döndürür", () => {
    const items = [item("a-1"), item("a-2")];
    assert.equal(withoutDeleted(items), items);
  });

  it("silinen gönderiyi listeden çıkarır, sırayı korur", () => {
    markContentDeleted("b-2");
    const out = withoutDeleted([item("b-1"), item("b-2"), item("b-3")]);
    assert.deepEqual(out.map((entry) => entry.data.id), ["b-1", "b-3"]);
  });
});
