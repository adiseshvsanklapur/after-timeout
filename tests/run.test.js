import test from "node:test";
import assert from "node:assert/strict";
import { createRunStore, runFixture, runMarks, runSelection, runSituation, RUN_PREFIX, RUN_RESET_KEY } from "../src/run.js";
import { createMatch } from "../src/engine.js";

const db = () => {
  const data = new Map();
  return {
    getItem: (k) => data.get(k), setItem: (k, v) => data.set(k, v),
    removeItem: (k) => data.delete(k), key: (i) => [...data.keys()][i],
    get length() { return data.size; },
  };
};
const win = (fixture) => {
  const s = createMatch(fixture).state;
  s.score = [81, 80];
  return s;
};

test("each circuit has six real fourth quarters, fixed competitive conditions and unique opponents", () => {
  const fields = Array.from({ length: 6 }, (_, i) => runFixture(i + 1));
  assert.equal(new Set(fields.map((f) => f.away.id)).size, 6);
  assert.equal(new Set(fields.map((f) => f.objective)).size, 6);
  assert.equal(new Set(fields.map((f) => f.venue)).size, 6);
  assert.equal(fields[5].away.players.length, 5);
  for (const f of fields) {
    const s = createMatch(f).state;
    assert.equal(s.players.length, 10);
    assert.equal(new Set(s.players.map((p) => p.name)).size, 10);
    assert.equal(s.quarter, 4);
    assert.equal(s.seconds, f.start.seconds);
    assert.equal(s.possession, 0);
    assert.equal(s.score[1] - s.score[0], f.start.awayScore - f.start.homeScore);
  }
  assert.match(runSituation(fields[0]), /Tie game/);
  assert.deepEqual(runFixture(6), runFixture(6));
  assert.notEqual(runFixture(7).seed, fields[0].seed);
  assert.notEqual(runFixture(7).objective, fields[0].objective);
  const late = runFixture(600000);
  assert.ok(late.start.awayScore - late.start.homeScore <= 6);
  assert.ok(late.winMargin <= 5);
  assert.throws(() => runFixture(0));
});

test("wins unlock sequentially, merge marks from two tabs and preserve progress on retry", () => {
  const disk = db(),
    a = createRunStore(disk),
    b = createRunStore(disk);
  const one = runFixture(1),
    two = runFixture(2),
    s = win(one);
  a.finish(two, win(two), true);
  a.finish(one, s, false);
  assert.equal(a.next(), 1);
  s.teamStats[0].assists = 1;
  a.finish(one, s, true);
  assert.equal(b.next(), 2);
  const retry = win(one);
  retry.score = [84, 80];
  b.finish(one, retry, true);
  assert.deepEqual(a.marks(1), [true, true, true]);
  retry.score = [74, 78];
  a.finish(one, retry, true);
  assert.deepEqual(a.marks(1), [true, true, true]);
  for (let n = 2; n <= 18; n++) {
    const f = runFixture(n);
    b.finish(f, win(f), true);
  }
  assert.equal(a.next(), 19);
  assert.equal(createRunStore(disk).next(), 19);
});

test("the first Run briefing is remembered on tipoff and respects earlier wins and offline sessions", () => {
  const storage = db();
  const fresh = createRunStore(storage);
  assert.equal(fresh.needsBriefing(), true);
  assert.equal(createRunStore(storage).needsBriefing(), true);
  fresh.rememberBriefing();
  assert.equal(createRunStore(storage).needsBriefing(), false);
  assert.equal(fresh.next(), 1);

  const legacy = db();
  legacy.setItem("rimwake.run.v1.1.0", "1");
  assert.equal(createRunStore(legacy).needsBriefing(), false);

  const offline = createRunStore(null);
  assert.equal(offline.needsBriefing(), true);
  offline.rememberBriefing();
  assert.equal(offline.needsBriefing(), false);
});

test("restart removes just the Run, rejects an in-flight game's old marks and resets the first briefing", () => {
  const disk = db(), a = createRunStore(disk), b = createRunStore(disk);
  disk.setItem("rimwake.profile.v1.name", "Robin");
  const stale = b.generation();
  a.rememberBriefing();
  for (let i = 1; i <= 7; i++) a.finish(runFixture(i), win(runFixture(i)), true);
  assert.equal(b.next(), 8);
  assert.ok(b.reset());
  assert.equal(a.next(), 1);
  assert.equal(a.needsBriefing(), true);
  a.finish(runFixture(1), win(runFixture(1)), true, stale);
  assert.equal(a.next(), 1);
  assert.equal(disk.getItem("rimwake.run.v1.1.0"), undefined);
  assert.equal(disk.getItem("rimwake.profile.v1.name"), "Robin");
  a.finish(runFixture(1), win(runFixture(1)), true, a.generation());
  assert.equal(createRunStore(disk).next(), 2);
  const blocked = createRunStore(null);
  blocked.finish(runFixture(1), win(runFixture(1)), true);
  assert.ok(blocked.reset());
  assert.equal(blocked.next(), 1);
});

test("resetting while another tab awards a winning play keeps every old mark out of the new circuit", () => {
  const disk = db(), before = createRunStore(disk), other = createRunStore(disk);
  const fixture = runFixture(1), state = win(fixture);
  state.teamStats[0].assists = 1;
  state.score = [84, 80];
  const setItem = disk.setItem;
  disk.setItem = (key, value) => {
    setItem(key, value);
    if (key === RUN_PREFIX + "1.1") assert.ok(other.reset());
  };
  before.finish(fixture, state, true, before.generation());
  assert.deepEqual(other.marks(1), [false, false, false]);
  assert.equal(other.next(), 1);
});

test("an unwritable save protects durable marks and a session-only restart keeps its new generation", () => {
  const disk = db(), fixture = runFixture(1), state = win(fixture);
  const locked = () => { throw Error("Quota exceeded"); };
  const saved = createRunStore(disk);
  saved.finish(fixture, state, true);
  disk.setItem = locked;
  assert.equal(saved.reset(), false);
  assert.equal(disk.getItem(RUN_RESET_KEY), undefined);
  assert.equal(createRunStore(disk).next(), 2);

  const empty = db();
  empty.setItem = locked;
  const local = createRunStore(empty), old = local.generation();
  local.finish(fixture, state, true, old);
  assert.equal(local.next(), 2);
  assert.ok(local.reset());
  assert.notEqual(local.generation(), old);
  local.finish(fixture, state, true, old);
  assert.equal(local.next(), 1);
  local.finish(fixture, state, true, local.generation());
  assert.equal(local.next(), 2);
});

test("tactical marks use home team box stats and persist in session when storage is blocked", () => {
  const store = createRunStore(null);
  const f = runFixture(1),
    s = win(f);
  s.teamStats[1].assists = 3;
  assert.deepEqual(
    runMarks(f, s).map((m) => m.earned),
    [true, false, false],
  );
  assert.equal(store.finish(f, s, true).sessionOnly, true);
  assert.equal(store.next(), 2);
  for (let i = 2; i <= 6; i++) {
    const f = runFixture(i),
      s = win(f);
    Object.assign(s.teamStats[0], { threes: 1, fgm: 3, steals: 1, assists: 2 });
    s.players[0].points = s.players[1].points = 2;
    assert.equal(runMarks(f, s)[1].earned, true);
  }
});

test("a replay link restores an unlocked court and cannot skip the local frontier", () => {
  const parse = (q) => runSelection(new URLSearchParams(q), "stage", 8);
  assert.equal(parse("stage=3"), 3);
  for (const q of [
    "",
    "stage=0",
    "stage=9",
    "stage=-2",
    "stage=3.5",
    "stage=1&stage=2",
    "stage=9007199254740992",
  ]) {
    assert.equal(parse(q), 8);
  }
});

test("the Run checks after a defensive stop and keeps an offensive board live with its 14 seconds", () => {
  for (const [seed, power, aim, offense] of [[1, 0.16, 0, false], [76, 0.66, 0.65, true]]) {
    const m = createMatch({ ...runFixture(1), seed }), s = m.state;
    m.update(1 / 60, { pullShot: { phase: "release", power, aim } });
    for (let i = 0; i < 180 && s.lastEvent.type !== "rebound"; i++) m.update(1 / 60);
    const board = s.lastEvent;
    assert.equal(board.type, "rebound");
    assert.equal(s.teamStats[board.team].rebounds, 1);
    if (offense) {
      assert.equal(board.team, 0);
      assert.equal(s.phase, "live");
      assert.equal(s.ball.holder, board.playerId);
      assert.equal(s.shotClock, 14);
    } else {
      assert.equal(board.team, 1);
      assert.equal(s.phase, "inbound");
      assert.equal(s.ball.holder, null);
      for (let i = 0; i < 60 && !s.ball.holder; i++) m.update(1 / 60);
      const check = s.players.find(player => player.id === s.ball.holder);
      assert.equal(check.team, 1);
      assert.equal(check.x, -5.2);
      assert.equal(s.shotClock, 24);
    }
  }
  const m = createMatch(runFixture(1)), s = m.state;
  for (let i = 0; i < 160 && !s.teamStats[1].steals; i++) m.update(1 / 60, { shoot: true });
  assert.equal(s.teamStats[1].steals, 1);
  assert.equal(s.teamStats[0].turnovers, 1);
  assert.equal(s.phase, "inbound");
  assert.equal(s.possession, 1);
});
