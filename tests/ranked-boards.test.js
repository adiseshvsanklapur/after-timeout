import assert from "node:assert/strict";
import { test } from "node:test";
import { createWorldService } from "../backend/world.js";
import { openWorldDatabase } from "../backend/sqlite.js";
import { gradeMatch, rankedGame } from "../backend/match-grading.js";
import { createMatch } from "../src/engine.js";
import { dailyFixture } from "../src/challenge.js";
import { MATCH_RULES, newTape, recordStep, STEP } from "../src/checkpoint.js";
import { comebackAward, rankedFixture } from "../src/ranked.js";
import {
  TEAMS,
  createCityFranchise,
  nextFixture,
  recordResult,
  rotatePlayer,
  trainPlayer,
} from "../src/franchise.js";
import {
  PROSPECT_ID,
  appearanceReward,
  nextAppearance,
  newProspect,
} from "../src/player-career.js";

const date = "2026-12-16";
const A = "a".repeat(64),
  B = "b".repeat(64);
const daily = (id = "1".repeat(24), difficulty = "medium") => ({
  ...dailyFixture(date, TEAMS),
  quarterSeconds: 45,
  difficulty,
  receiptId: id,
  type: "daily",
});
const prospect = {
  ...newProspect({
    name: "Private Name",
    build: "guard",
    seed: 3,
    difficulty: "hard",
  }),
  shots: [true, true, true, false, false, false, false, false, false],
  drafted: true,
  gameMode: "medium",
};
function api(t) {
  const db = openWorldDatabase(":memory:");
  t.after(() => db.close());
  let time = Date.parse(date + "T23:58:00Z");
  const handler = createWorldService(db, { now: () => time });
  const req = async (method, path, token, body) => {
    const res = await handler(
      new Request("https://world.example/v1/" + path, {
        method,
        headers: {
          ...(token ? { Authorization: "Bearer " + token } : {}),
          ...(body ? { "Content-Type": "application/json" } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      }),
      "home",
    );
    return { status: res.status, ...(await res.json()) };
  };
  return { db, req, advance: (n) => (time += n) };
}

function play(game, idle = false) {
  const tape = newTape(game, { revision: 0 });
  const match = createMatch(game);
  const s = match.state;
  while (s.phase !== "final" && tape.tick < 28_800) {
    const holder = s.players.find((p) => p.id === s.ball.holder);
    const shoots = holder?.team === 0 && (!s.lockedPlayerId || holder.id === s.lockedPlayerId);
    const input = idle
      ? {}
      : {
          x: tape.tick % 600 < 15 ? 1 : 0,
          pass: !shoots && tape.tick % 76 === 0,
          shoot: shoots && tape.tick % 63 < 26,
          contest: tape.tick % 133 === 0,
          steal: tape.tick % 130 === 0,
        };
    match.update(STEP, recordStep(tape, input));
  }
  assert.equal(s.phase, "final");
  return { state: s, body: { tick: tape.tick, changes: tape.changes } };
}

// At the far baseline this exact stroke missed in the v9 game and counted
// in the published v10 game, changing the time and box score at the horn.
for (const [rules, tick, expectedXP] of [[9, 2750, 14], [10, 2850, 13]]) {
  test("a pending v" + rules + " ticket survives an upgrade and is scored with the rules issued at tipoff", async t => {
    const e = api(t);
    const { self } = await e.req("POST", "players", A);
    const game = daily(), current = rankedFixture(game);
    const oldSpec = rankedFixture(game, rules);
    const oldId = "d".repeat(32), started = Date.parse(date + "T23:58:00Z");
    e.db.exec("INSERT INTO match_tickets (id,player_id,kind,day,fixture_id,spec,started) VALUES (?,?,?,?,?,?,?)",
      oldId, self.id, "comeback", date, oldSpec.id, JSON.stringify(oldSpec), started);
    const retry = await e.req("POST", "matches", A, { kind: "comeback", fixture: oldSpec });
    assert.equal(retry.id, oldId);
    assert.equal(retry.rules, rules);
    assert.equal((await e.req("POST", "matches", A, { kind: "comeback", fixture: current })).code, "MATCH_IN_PROGRESS");
    const played = { tick, changes: [[0, -100, 0, 16], [110, 0, 0, 0, 2, 0.82, 0], [111, 0, 0, 0]] };
    e.advance(110_000);
    const receipt = await e.req("POST", "matches/" + oldId, A, { ...played, rules: MATCH_RULES });
    assert.equal(receipt.status, 200);
    assert.equal(receipt.self.margin, -3);
    assert.equal(receipt.gained, expectedXP);
    assert.equal((await e.req("POST", "matches/" + oldId, A, played)).self.games, 1);
    const next = { ...oldSpec, id: "f".repeat(24) };
    assert.equal((await e.req("POST", "matches", A, { kind: "comeback", fixture: next })).code, "UPDATE_REQUIRED");
    assert.equal((await e.req("POST", "matches", A, { kind: "comeback", fixture: { ...next, rules: current.rules } })).rules, MATCH_RULES);
  });
}

test("a verified comeback uses margin, teamwork, difficulty and turnover penalties, counting each real repeat once", async (t) => {
  const e = api(t),
    q = e.req;
  assert.deepEqual((await q("GET", "boards/comeback")).rows, []);
  await q("POST", "players", A);
  await q("POST", "players", B);
  assert.equal((await q("GET", "boards/comeback", A)).self.rank, null);
  assert.equal((await q("PATCH", "me", A, { name: "Rook", avatar: 3 })).self.avatar, 3);
  assert.equal((await q("PATCH", "me", A, { name: "Rook Two" })).self.avatar, 3);
  assert.equal((await q("PATCH", "me", B, { avatar: 11 })).status, 400);
  const game = daily(),
    spec = rankedFixture(game),
    input = play(game);
  const award = comebackAward(input.state, game.difficulty);
  const begin = (token, descriptor = spec) =>
    q("POST", "matches", token, { kind: "comeback", fixture: descriptor });
  const { id } = await begin(A),
    other = await begin(B);
  assert.ok(id && other.id);
  const two = await begin(A, { ...spec, id: "2".repeat(24) });
  assert.equal((await begin(A)).id, id);
  assert.equal((await q("POST", "matches/" + id, B, input.body)).status, 404);
  assert.equal((await q("POST", "matches/" + id, A, input.body)).code, "TOO_EARLY");
  e.advance(90_000);
  assert.equal(
    (
      await q("POST", "matches/" + id, A, {
        ...input.body,
        tick: input.body.tick - 1,
        xp: 5_000,
      })
    ).code,
    "INVALID_MATCH",
  );
  const scored = await q("POST", "matches/" + id, A, {
    ...input.body,
    xp: 999_999,
    score: [100, 0],
  });
  assert.equal(scored.gained, award.xp);
  assert.equal(scored.self.margin, input.state.score[0] - input.state.score[1]);
  assert.equal(scored.self.xp, award.xp);
  assert.equal(scored.self.avatar, 3);
  assert.equal((await q("POST", "matches/" + id, A, input.body)).replayed, true);
  e.advance(20);
  assert.equal((await q("POST", "matches/" + other.id, B, input.body)).self.rank, 2);
  const tied = await q("GET", "boards/comeback", A);
  assert.deepEqual(
    tied.rows.map((row) => row.rank),
    [1, 2],
  );
  assert.equal(tied.rows[0].name, "Rook Two");
  assert.equal(tied.self.rank, 1);
  assert.equal(
    (await q("POST", "matches/" + two.id, A, input.body)).code,
    "TOO_EARLY",
    "parallel tickets cannot multiply the XP rate",
  );
  e.advance(90_000);
  assert.equal((await q("POST", "matches/" + two.id, A, input.body)).self.xp, 2 * award.xp);
  assert.equal((await q("GET", "boards/comeback", A)).day, "2026-12-17");
  assert.equal((await q("GET", "boards/comeback", A)).self.rank, null);
  assert.equal((await q("GET", "boards/comeback?day=" + date, A)).self.games, 2);
  assert.equal((await begin(A, { ...spec, id: "3".repeat(24) })).code, "COURSE_DATE");
  assert.equal((await q("GET", "boards/career", A)).self.xp, 0);
  assert.equal((await q("GET", "board", A)).self.xp, 0);
  const summary = (margin, level, assists, stops, turnovers) =>
    comebackAward(
      {
        score: [77 + margin, 77],
        teamStats: [{ assists, steals: stops, blocks: 0, turnovers }],
      },
      level,
    ).xp;
  assert.ok(summary(-1, "medium", 2, 0, 0) > summary(-5, "medium", 2, 0, 0));
  assert.ok(summary(1, "hard", 2, 0, 0) > summary(1, "medium", 2, 0, 0));
  assert.ok(summary(5, "medium", 2, 1, 0) > summary(5, "medium", 2, 0, 1));
});

test("career XP follows the drafted guard and franchise wins/losses give league points, rejecting invalid starts and duplicate fixtures", async (t) => {
  const e = api(t),
    q = e.req;
  await q("POST", "players", A);
  const match = {
    ...nextAppearance(prospect),
    type: "playerGame",
    careerPerks: { gameWinner: true, catchAndShoot: false },
  };
  const club = createCityFranchise("backspin", 123);
  const trained = trainPlayer(club, club.rotation[6], "finish");
  const team = rotatePlayer(trained, trained.rotation[0], trained.rotation[6]);
  const fixture = {
    ...nextFixture(team),
    type: "career",
    difficulty: "hard",
    quarterSeconds: 45,
  };
  for (const [kind, game] of [
    ["career", match],
    ["franchise", fixture],
  ]) {
    const spec = rankedFixture(game);
    assert.ok(!JSON.stringify(spec).includes("Private Name"));
    const bad =
      kind === "career"
        ? { ...spec, ratings: [99, 99, 99, 99] }
        : { ...spec, starters: spec.starters.map(() => spec.starters[0]) };
    assert.equal((await q("POST", "matches", A, { kind, fixture: bad })).code, "INVALID_FIXTURE");
    const ticket = await q("POST", "matches", A, { kind, fixture: spec });
    assert.ok(ticket.id, JSON.stringify(ticket));
    const raw = play(game),
      stop = Date.now();
    e.advance(500_000);
    const result = await q("POST", "matches/" + ticket.id, A, raw.body);
    assert.equal(result.status, 200, JSON.stringify(result));
    const won = raw.state.score[0] > raw.state.score[1];
    const line = raw.state.players.find((p) => p.id === PROSPECT_ID);
    const expected = kind === "career" ? appearanceReward(0, line, won).xp : won ? 3 : 1;
    assert.equal(result.gained, expected);
    assert.equal(result.self.margin, raw.state.score[0] - raw.state.score[1]);
    assert.equal(result.self.games, 1);
    const reissued = await q("POST", "matches", A, { kind, fixture: spec });
    assert.equal(reissued.id, ticket.id);
    assert.equal((await q("POST", "matches/" + ticket.id, A, raw.body)).self.games, 1);
    assert.equal((await q("GET", "boards/" + kind, A)).self.rank, 1);
    t.diagnostic(kind + " " + raw.body.tick + " ticks graded in " + (Date.now() - stop) + " ms");
  }
  assert.equal((await q("GET", "boards/comeback", A)).rows.length, 0);
  assert.equal((await q("GET", "boards/unknown")).status, 404);
});

test("ranking rejects an idle full replay and invalid start intervals, physics and input ranges", () => {
  const game = daily(),
    spec = rankedFixture(game),
    raw = play(game, true).body;
  assert.throws(() => gradeMatch("comeback", spec, raw), {
    code: "INVALID_MATCH",
  });
  for (const body of [
    { tick: 500_000, changes: [[0, 100, 0, 1]] },
    { tick: raw.tick, changes: [[0, 0, 0, 999]] },
    {
      tick: raw.tick,
      changes: [
        [0, 0, 0, 0],
        [0, 0, 0, 0],
      ],
    },
  ])
    assert.throws(() => gradeMatch("comeback", spec, body), {
      code: "INVALID_MATCH",
    });
});

test("eligible city playoff fixtures rebuild with the same seed in every round", () => {
  let club = createCityFranchise("backspin", 42);
  const stages = new Set();
  while (club.stage !== "offseason") {
    const f = nextFixture(club),
      game = { ...f, type: "career", difficulty: "easy" };
    const rebuilt = rankedGame("franchise", rankedFixture(game));
    assert.equal(rebuilt.seed, game.seed);
    assert.deepEqual(
      rebuilt.home.players.slice(0, 5).map((p) => p.id),
      game.home.players.slice(0, 5).map((p) => p.id),
    );
    assert.equal(rebuilt.away.id, game.away.id);
    stages.add(club.stage);
    club = recordResult(club, f.id, { homeScore: 90, awayScore: 70 });
  }
  assert.deepEqual([...stages], ["regular", "quarterfinal", "semifinal", "final"]);
});

test("a pre-release Daily Five database gains avatars and isolated boards without moving existing identities or XP", async (t) => {
  const db = openWorldDatabase(":memory:");
  t.after(() => db.close());
  db.exec(
    "CREATE TABLE players (id TEXT PRIMARY KEY,secret_hash TEXT UNIQUE NOT NULL,name TEXT NOT NULL,xp INTEGER NOT NULL DEFAULT 0)",
  );
  db.exec("INSERT INTO players VALUES ('known','x','Original name',435)");
  for (let i = 0; i < 2; i++) {
    const serve = createWorldService(db);
    const old = await (await serve(new Request("https://world.example/v1/board"), "test")).json();
    assert.equal(old.rows[0].xp, 435);
    assert.deepEqual(
      (await (await serve(new Request("https://world.example/v1/boards/career"), "test")).json())
        .rows,
      [],
    );
  }
});

test("the signed-in player keeps a unique performance rank beyond the top 50", async (t) => {
  const e = api(t);
  const member = await e.req("POST", "players", A);
  const seed = (id, margin, assists, stops, turnovers, achieved) =>
    e.db.exec(
      "INSERT INTO mode_scores VALUES('career','',?,100,5,9,?,?,?,?,?)",
      id,
      margin,
      assists,
      stops,
      turnovers,
      achieved,
    );
  seed(member.self.id, 12, 8, 7, 5, 50);
  for (let i = 0; i < 57; i++) {
    const id = "fixture-" + String(i).padStart(3, "0");
    e.db.exec("INSERT INTO players(id,secret_hash,name) VALUES(?,?,?)", id, id, id);
    const tuple =
      i < 50
        ? [13, 0, 0, 30, 60]
        : [
            [12, 9, 0, 30, 60],
            [12, 8, 8, 30, 60],
            [12, 8, 7, 4, 60],
            [12, 8, 7, 5, 40],
            [12, 8, 6, 0, 10],
            [12, 7, 9, 0, 10],
            [11, 20, 20, 0, 10],
          ][i - 50];
    seed(id, ...tuple);
  }
  const board = await e.req("GET", "boards/career", A);
  assert.equal(board.rows.length, 50);
  assert.deepEqual(
    board.rows.map((row) => row.rank),
    Array.from({ length: 50 }, (_, i) => i + 1),
  );
  assert.equal(board.self.rank, 55);
  assert.deepEqual(board.ahead, { id: "fixture-053", name: "fixture-053", xp: 100, rank: 54 });
  assert.equal((await e.req("GET", "boards/career")).ahead, undefined);
});

test("match tickets enforce elapsed time, receipt size and expiry before replay", async (t) => {
  const e = api(t);
  await e.req("POST", "players", A);
  const spec = rankedFixture(daily()),
    start = await e.req("POST", "matches", A, { kind: "comeback", fixture: spec });
  assert.equal(
    (await e.req("POST", "matches/" + start.id, A, { tick: 0, changes: [] })).code,
    "INVALID_MATCH",
  );
  assert.equal(
    (
      await e.req("POST", "matches/" + start.id, A, {
        tick: 1,
        changes: [],
        padding: "x".repeat(1_500_000),
      })
    ).status,
    413,
  );
  e.advance(86_400_000);
  assert.equal(
    (await e.req("POST", "matches/" + start.id, A, { tick: 2000, changes: [[0, 0, 0, 2]] })).code,
    "TICKET_EXPIRED",
  );
  assert.equal((await e.req("GET", "boards/comeback?day=" + date, A)).self.rank, null);
});
