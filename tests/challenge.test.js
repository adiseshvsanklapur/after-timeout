import { strict as assert } from "node:assert";
import test from "node:test";
import { dailyFixture, challengeUrl, downloadScorecard } from "../src/challenge.js";
import { TEAMS } from "../src/franchise.js";

test("the same UTC date yields the same clubs, seed and fourth-quarter deficit", () => {
  const a = dailyFixture("2026-12-15", TEAMS);
  const b = dailyFixture("2026-12-15", [...TEAMS].reverse());
  assert.deepEqual(a, b);
  assert.deepEqual(a.start, { quarter: 4, seconds: 45, homeScore: 74, awayScore: 77 });
  assert.notEqual(a.home.id, a.away.id);
  assert.ok(Number.isInteger(a.seed));
  assert.deepEqual([a.home.id, a.away.id, a.seed], ["backspin", "slipstream", 2062766330]);
  const oldInvite = dailyFixture("2026-11-17", TEAMS);
  assert.deepEqual(
    [oldInvite.home.id, oldInvite.away.id, oldInvite.seed],
    ["upshift", "highrail", 1163531925],
  );
});

test("one six-club cycle includes every home and away pairing exactly once", () => {
  const matches = new Set(),
    seeds = new Set();
  for (let i = 0; i < 30; i++) {
    const date = new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);
    const f = dailyFixture(date, TEAMS);
    matches.add(f.home.id + "-" + f.away.id);
    seeds.add(f.seed);
  }
  assert.equal(matches.size, 30);
  assert.equal(seeds.size, 30);
});

test("invalid dates and duplicate clubs fail; real leap days and UTC default work", () => {
  assert.equal(dailyFixture("2028-02-29", TEAMS).dateKey, "2028-02-29");
  for (const bad of [
    null,
    "2026-02-29",
    "2026-02-30",
    "2026-13-01",
    "1/2/26",
    "2026-2-01",
    "2026-01-01T00:00:00Z",
  ]) {
    assert.throws(() => dailyFixture(bad, TEAMS), RangeError);
  }
  assert.throws(() => dailyFixture("2026-12-15", [TEAMS[0], TEAMS[0]]), RangeError);
  assert.equal(dailyFixture(undefined, TEAMS).dateKey, new Date().toISOString().slice(0, 10));
});

test("shared challenges preserve project Pages path and replace a previous fixture", () => {
  const url = new URL(
    challengeUrl(
      "2026-12-15",
      "https://adi.github.io/after-timeout/?mute=1&clutch=2026-12-13#scores",
    ),
  );
  assert.equal(url.pathname, "/after-timeout/");
  assert.deepEqual(
    [...url.searchParams.entries()],
    [
      ["mute", "1"],
      ["clutch", "2026-12-15"],
    ],
  );
  assert.equal(url.hash, "");
  assert.throws(() => challengeUrl("2026-04-31", "https://adi.github.io/after-timeout/"));
});

test("invalid scores cannot produce bogus exports", () => {
  assert.throws(() => downloadScorecard({ score: [-1, 2] }), TypeError);
  assert.throws(() => downloadScorecard({ score: [1.5, 2] }), TypeError);
});

test("a completed game's scorecard draws both kits and downloads the PNG", (t) => {
  const previousDocument = globalThis.document;
  const previousPath = globalThis.Path2D;
  t.after(() => {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
    if (previousPath === undefined) delete globalThis.Path2D;
    else globalThis.Path2D = previousPath;
  });
  const printed = [];
  const ctx = {
    save() {},
    translate() {},
    scale() {},
    stroke() {},
    restore() {},
    fillRect() {},
    measureText: () => ({ width: 16 }),
    fillText(value) {
      printed.push([value, this.fillStyle]);
    },
  };
  const link = { click: t.mock.fn(), remove() {} };
  globalThis.Path2D = class {};
  globalThis.document = {
    createElement: (type) =>
      type === "canvas" ? { getContext: () => ctx, toDataURL: () => "data:image/png,image" } : link,
    body: { appendChild() {} },
  };
  const name = downloadScorecard({
    home: "Backspin",
    away: "Crosscut",
    score: [81, 79],
    dateKey: "2026-12-15",
    chemistry: [40, 16],
  });
  assert.equal(link.download, "rimwake-2026-12-15-81-79.png");
  assert.equal(name, link.download);
  assert.equal(link.click.mock.callCount(), 1);
  assert.deepEqual(
    printed.filter(([value]) => value === "81" || value === "79"),
    [
      ["81", "#ffbb47"],
      ["79", "#191917"],
    ],
  );
});

test("the deciding basket belongs to the player who took the final lead", async () => {
  const { decidingBasket } = await import("../src/challenge.js");
  const state = {score:[8,5],players:[{id:"a",name:"Ames Ward"},{id:"b",name:"Pax Flores"}],events:[
    {type:"score",team:0,playerId:"a",points:3},
    {type:"score",team:1,playerId:"x",points:2},
    {type:"score",team:0,playerId:"b",points:2},
  ]};
  assert.match(decidingBasket(state),/Ames Ward hit a three/);
  state.score = [20,5];
  assert.equal(decidingBasket(state),"");
});
