import test from "node:test";
import assert from "node:assert/strict";
import { createSignatureBook } from "../src/signature-book.js";
const score = { type: "score", team: 0, playerId: "0:rw-prospect", highlight: "eastbay" };
test("only completed personal signatures unlock and survive separate tabs", () => {
  const data = new Map(),
    storage = { getItem: (k) => data.get(k), setItem: (k, v) => data.set(k, v) };
  const a = createSignatureBook(storage),
    b = createSignatureBook(storage);
  for (const change of [
    { type: "shot" },
    { team: 1 },
    { highlight: "constructor" },
    { playerId: "cpu" },
  ]) {
    assert.deepEqual(a.record({ ...score, ...change }, score.playerId), []);
  }
  assert.deepEqual(a.record(score, score.playerId), ["eastbay"]);
  assert.ok(b.has("eastbay"));
  assert.deepEqual(b.record(score), []);
  assert.deepEqual(b.record({ ...score, highlight: null, celebration: "nightNight" }), [
    "nightNight",
  ]);
  assert.ok(a.has("nightNight"));
  assert.ok(createSignatureBook(storage).has("eastbay"));
});
