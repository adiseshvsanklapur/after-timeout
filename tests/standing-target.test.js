import test from "node:test";
import assert from "node:assert/strict";
import { standingSlip, standingTarget } from "../src/profile-menu.js";

const player = (rank, xp) => ({ id: String(rank), name: "Guard " + rank, rank, xp });

test("a chase names the player above and the XP for a strict lead, including ties and ranks below 50", () => {
  const rows = [player(1, 60), player(2, 25), player(3, 25)];
  assert.match(standingTarget("career", { self: rows[2], rows }), /1 XP to outscore #2 .*Guard 2/);
  assert.match(standingTarget("career", { self: rows[1], rows }), /36 XP to outscore #1/);
  assert.match(standingTarget("career", { self: rows[0], rows }), /lead .*Guard 2.* by 35 XP/);
  assert.match(standingTarget("comeback", { self: null, rows: [] }), /first place/);
  assert.match(standingTarget("comeback", { self: null, rows }), /join the board/);
  const self = player(61, 12);
  const top = Array.from({ length: 50 }, (_, i) => player(i + 1, 200 - i));
  assert.match(standingTarget("franchise", { self, rows: top, ahead: player(60, 12) }), /1 league point to outscore #60/);
  assert.match(standingTarget("career", { self, rows: top }), /140 XP to outscore #50/);
});

test("a sole or tied leader gets an accurate target on both unique- and shared-rank boards", () => {
  const self = player(1, 40);
  assert.match(standingTarget("comeback", { self, rows: [self] }), /first score/);
  assert.match(standingTarget("comeback", { self, rows: [self, player(2, 40)] }), /lead on tiebreaks/);
  const tied = { ...player(2, 40), rank: 1 };
  const third = player(3, 20);
  assert.match(standingTarget("dailyFive", { self: tied, rows: [self, tied, third] }), /for first place/);
  assert.match(standingTarget("dailyFive", { self: third, rows: [self, tied, third] }), /21 XP to outscore #1/);
});

test("a share contains a dated verified result and clean playable URL across both web and file launchers", () => {
  const result = { day: "2026-12-16", self: player(3, 34) };
  const href = "https://example.org/game/?clutch=today&beat=95-94#room";
  const slip = standingSlip("comeback", result, href);
  assert.equal(slip.url, "https://example.org/game/?mode=leaderboard");
  assert.match(slip.text, /2026-12-16 UTC\nGuard 3 reached #3 with 34 XP/);
  assert.equal(standingSlip("franchise", result, "file:///tmp/game/index.html").url, "https://rimwake.adivsanklapur.workers.dev/?mode=leaderboard&board=franchise");
  assert.match(standingSlip("franchise", result, href).text, /All time.*34 league points/s);
  assert.equal(standingSlip("career", { self: null }, href), null);
  assert.equal(standingSlip("dailyFive", result, href), null);
});
