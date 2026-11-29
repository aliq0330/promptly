import test from "node:test";
import assert from "node:assert/strict";
import { composeQuoteShareBody, parseQuoteShareBody } from "./quote-share-format.ts";

const ID = "0f0f0f0f-1111-4222-8333-444444444444";

test("a quote share block round-trips: note, title and id", () => {
  const body = composeQuoteShareBody("Bunu gör", "Karanlık Tema", ID);
  assert.deepEqual(parseQuoteShareBody(body), { note: "Bunu gör", id: ID, title: "Karanlık Tema" });
});

test("without a note the block is just title + link, with a site root the link is absolute", () => {
  assert.deepEqual(parseQuoteShareBody(composeQuoteShareBody("", "Karanlık Tema", ID)), { note: null, id: ID, title: "Karanlık Tema" });
  assert.match(composeQuoteShareBody("", "T", ID, (path) => `https://x.test/promptly${path}`), /^T\nhttps:\/\/x\.test\/promptly\/quotes\/local\?id=/);
});

test("other text, other share blocks and a bare link are not quote shares", () => {
  assert.equal(parseQuoteShareBody("merhaba"), null);
  assert.equal(parseQuoteShareBody(null), null);
  assert.equal(parseQuoteShareBody(`Başlık\nhttps://x.test/skills/local?id=${ID}`), null);
  assert.equal(parseQuoteShareBody(`https://x.test/quotes/local?id=${ID}`), null);
});
