import assert from "node:assert/strict";
import test from "node:test";
import { dailyFixture } from "../src/challenge.js";
import { comebackSlip, comebackTask, comebackWeek, createComeback } from "../src/comeback.js";
import { createMatch } from "../src/engine.js";
import { TEAMS } from "../src/franchise.js";
import { readChallengeDifficulty, readChallengeTarget } from "../src/invite.js";
import { createAttendance, shareSlip } from "../src/score-slip.js";

const day = "2026-12-17";
const noon = Date.parse(day + "T12:00:00Z");
const game = { ...dailyFixture(day, TEAMS), type: "daily", difficulty: "hard", quarterSeconds: 45 };
const owner = "one";
const final = {
  players: [
    { team: 0, points: 3 }, { team: 0, points: 2 }, { team: 0, points: 2 }, { team: 1, points: 2 },
  ],
  score: [81, 79],
  elapsed: 45,
  teamStats: [{ threes: 1, fgm: 3, steals: 0, blocks: 0, assists: 2 }],
};

test("each daily objective measures basketball actions from the player's side", () => {
  const checks = [
    ["2026-12-15", { threes: 1 }, { threes: 2 }],
    ["2026-12-16", { assists: 1 }, { assists: 2 }],
    ["2026-12-18", { steals: 0, blocks: 0 }, { steals: 0, blocks: 1 }],
    ["2026-12-19", { fgm: 4, threes: 2 }, { fgm: 4, threes: 1 }],
    ["2026-12-20", { fgm: 2, threes: 2 }, { fgm: 2, threes: 1 }],
  ];
  for (const [date, before, after] of checks) {
    assert.equal(comebackTask(date, { teamStats: [before, after] }).met, false);
    assert.equal(comebackTask(date, { teamStats: [after, before] }).met, true);
  }
  assert.equal(comebackTask(day).objective, "Score with three players");
  const two = { ...final, players: final.players.slice(1) };
  assert.equal(comebackTask(day, two).progress, "2/3");
  assert.equal(comebackTask(day, final).met, true);
  assert.equal(comebackTask(day, final).objective, comebackTask(day).objective);
  assert.equal(comebackTask("2026-12-20", { teamStats: [{ fgm: 2, threes: 2 }] }).hud, "☆ Make a two");
});

test("a returning home club gets a new objective on each visit", () => {
  const tasks = new Set();
  for (let i = 0; i < 6; i++) {
    const date = new Date(noon + i * 6 * 86400000).toISOString().slice(0, 10);
    assert.equal(dailyFixture(date, TEAMS).home.id, game.home.id);
    tasks.add(comebackTask(date).objective);
  }
  assert.equal(tasks.size, 6);
});

test("a daily star needs both a win and its objective in one played game, once per date", () => {
  const attendance = createAttendance(null);
  const finish = (state, participated = true) =>
    createComeback(game, owner, noon).finish(state, participated, attendance, noon + 60000);
  assert.equal(finish({ ...final, score: [81, 82] }).starred, false);
  assert.equal(finish({ ...final, players: final.players.slice(1) }).starred, false);
  assert.equal(finish(final, false).starred, false);
  const win = finish(final);
  assert.equal(win.earned, true);
  assert.equal(win.week.filter((d) => d.played).length, 1);
  assert.equal(finish(final).earned, false);
  const retry = finish({ ...final, score: [81, 82] });
  assert.equal(retry.starred, true);
  assert.equal(retry.accomplished, false);
  assert.equal(comebackWeek(attendance, "other", day).at(-1).played, false);
  assert.equal(attendance.week(owner, day).at(-1).played, false, "Daily Five has separate marks");
  assert.equal(comebackWeek(attendance, owner, "2026-12-24").some((d) => d.played), false);
});

test("an on-date tipoff can finish after midnight while replaying an old link earns no mark", () => {
  const attendance = createAttendance(null);
  const midnight = Date.parse("2026-12-18T00:00Z");
  const replay = createComeback(game, owner, midnight).finish(final, true, attendance, midnight + 60000);
  assert.equal(replay.week.length, 0);
  assert.equal(comebackWeek(attendance, owner, day).at(-1).played, false);
  const late = createComeback(game, owner, midnight - 10000).finish(final, true, attendance, midnight + 60000);
  assert.equal(late.earned, true);
  assert.equal(comebackWeek(attendance, owner, "2026-12-18").at(-2).played, true);
  assert.equal(comebackWeek(attendance, owner, "2026-12-18").at(-1).played, false);
});

test("the lead chart follows the game's scoring plays through the horn", () => {
  const match = createMatch(game);
  const run = createComeback(game, owner, noon);
  let eventId = 0;
  for (let tick = 0; tick < 14000 && match.state.phase !== "final"; tick++) {
    match.update(1 / 60, { auto: true });
    for (const event of match.state.events) {
      if (event.id <= eventId) continue;
      if (event.type === "score") run.basket(event);
      eventId = event.id;
    }
  }
  const s = match.state;
  assert.equal(s.phase, "final");
  const { trace } = run.finish(s, true, createAttendance(null), noon + 120000);
  assert.equal(trace.length, 2 + s.teamStats[0].fgm + s.teamStats[1].fgm);
  assert.deepEqual(trace[0], { time: 0, margin: -3 });
  assert.ok(trace.every((point, i) => !i || point.time >= trace[i - 1].time));
  assert.equal(trace.at(-2).margin, s.score[0] - s.score[1]);
  assert.equal(trace.at(-1).time, s.elapsed);
});

test("the share slip carries the swing and links to the same date, difficulty and final", async () => {
  const result = createComeback(game, owner, noon).finish(final, true, createAttendance(null), noon + 60000);
  const slip = comebackSlip(game, final, result, "https://example.org/game/play.html?mode=comeback#old");
  assert.equal(readChallengeDifficulty(slip.url), "hard");
  assert.deepEqual(readChallengeTarget(slip.url, day), final.score);
  assert.equal(new URL(slip.url).pathname, "/game/play.html");
  assert.match(slip.text, /74–77 → 81–79 · Won by 2/);
  assert.match(slip.text, /★ Score with three players/);
  let copied;
  await shareSlip(slip, { clipboard: { writeText: (text) => { copied = text; } } });
  assert.equal(copied, slip.text + "\n" + slip.url);
});
