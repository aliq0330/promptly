import test from "node:test";
import assert from "node:assert/strict";
import { composeCommunityShareBody, parseCommunityShareBody } from "./community-share-format.ts";
import { parseQuoteShareBody } from "./quote-share-format.ts";

const ID = "0f0f0f0f-1111-4222-8333-444444444444";

test("a community share block round-trips: note, name and id", () => {
  const body = composeCommunityShareBody("Bakmanı öneririm", "Tasarım Atölyesi", ID);
  assert.deepEqual(parseCommunityShareBody(body), { note: "Bakmanı öneririm", id: ID, title: "Tasarım Atölyesi" });
});

test("without a note the block is just name + link, with a site root the link is absolute", () => {
  assert.deepEqual(parseCommunityShareBody(composeCommunityShareBody("", "Tasarım Atölyesi", ID)), { note: null, id: ID, title: "Tasarım Atölyesi" });
  assert.match(composeCommunityShareBody("", "T", ID, (path) => `https://x.test/promptly${path}`), /^T\nhttps:\/\/x\.test\/promptly\/communities\/local\?id=/);
});

test("other text, other share blocks and a bare link are not community shares", () => {
  assert.equal(parseCommunityShareBody("merhaba"), null);
  assert.equal(parseCommunityShareBody(null), null);
  assert.equal(parseCommunityShareBody(`Başlık\nhttps://x.test/quotes/local?id=${ID}`), null);
  assert.equal(parseCommunityShareBody(`Başlık\nhttps://x.test/communities/post/local?id=${ID}`), null);
  assert.equal(parseCommunityShareBody(`https://x.test/communities/local?id=${ID}`), null);
  // a community block is not mistaken for a quote block either
  assert.equal(parseQuoteShareBody(composeCommunityShareBody("", "Tasarım Atölyesi", ID)), null);
});
