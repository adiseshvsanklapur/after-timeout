import test from "node:test";
import assert from "node:assert/strict";
import { createMatch } from "../src/engine.js";
import { TEAMS } from "../src/franchise.js";
import {
  ATTRIBUTES,
  BUILDS,
  PLAYER_CAREER_KEY,
  PROSPECT_ID,
  STATIONS,
  createProspectStore,
  decodeProspect,
  draftPick,
  enterDraft,
  finishAppearance,
  issueAppearance,
  newProspect,
  nextAppearance,
  nextDrill,
  playerDevelopment,
  rankOf,
  scoreDrill,
} from "../src/player-career.js";

const prospect = () =>
  newProspect({
    name: "  Corey   West  ",
    build: "guard",
    difficulty: "hard",
    seed: 17,
  });
function finishCombine(makes = 9) {
  let p = prospect();
  for (let i = 0; i < 9; i++) p = scoreDrill(p, nextDrill(p).id, i < makes);
  return p;
}
function memory() {
  const map = new Map();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => map.set(k, v),
  };
}
test("combine issues exactly nine seeded real shot opportunities and resumes at the next one", () => {
  let p = prospect();
  assert.equal(p.name, "Corey West");
  assert.equal(draftPick(p), null);
  assert.equal(enterDraft(p), null);
  for (let i = 0; i < 9; i++) {
    const run = nextDrill(p),
      sim = createMatch(run);
    assert.equal(run.ordinal, i + 1);
    assert.equal(run.spot, STATIONS[Math.floor(i / 3)].spot);
    assert.equal(run.difficulty, "hard");
    assert.deepEqual(run, nextDrill(decodeProspect(JSON.stringify(p))));
    const handler = sim.state.players.find((player) => player.id === sim.state.ball.holder);
    assert.equal(handler.id, PROSPECT_ID);
    assert.equal(handler.name, p.name);
    assert.deepEqual([handler.x, handler.z], [run.practiceSpot.x, run.practiceSpot.z]);
    assert.equal(scoreDrill(p, run.id, 1), null);
    p = scoreDrill(p, run.id, i > 2);
    assert.equal(scoreDrill(p, run.id, true), null);
  }
  assert.equal(nextDrill(p), null);
  assert.equal(draftPick(p).pick, 3);
  assert.ok(enterDraft(p).drafted);
});

test("every displayed attribute matches the engine at each XP threshold and reaches its build’s potential", () => {
  const draft = enterDraft(finishCombine());
  const steps = [6, 12, 22, 32, 49, 65, 88, 110];
  for (const [build, baseline] of Object.entries(BUILDS)) {
    for (const xp of [0, ...steps.flatMap((value) => [value - 1, value]), 1000000]) {
      const p = { ...draft, build, xp };
      const development = playerDevelopment(p);
      const avatar = createMatch(nextAppearance(p)).state.players.find(
        (player) => player.id === PROSPECT_ID,
      );
      assert.equal(development.nextXp, steps.find((value) => value > xp) ?? null);
      for (const key of Object.keys(ATTRIBUTES)) {
        const gain = steps.filter((value) => value <= xp).length;
        assert.equal(avatar[key], development.current[key]);
        assert.equal(avatar[key], baseline[key] + gain);
        assert.equal(development.potential[key], baseline[key] + steps.length);
      }
    }
  }
});

test("draft position follows results, all scores earn a club, and every game uses a unique opponent in a five-game cycle", () => {
  const picks = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((makes) => draftPick(finishCombine(makes)).pick);
  assert.equal(picks[0], 6);
  assert.equal(picks.at(-1), 1);
  const signed = enterDraft(finishCombine(0));
  assert.ok(signed);
  assert.equal(enterDraft(signed), null);
  const opponents = new Set();
  for (let i = 0; i < 5; i++) {
    const g = nextAppearance({ ...signed, games: i }, "easy");
    assert.notEqual(g.away.id, g.home.id);
    opponents.add(g.away.id);
    assert.equal(g.home.players[0].name, signed.name);
    assert.notDeepEqual(g.home.players[0], TEAMS.find((team) => team.id === g.home.id).players[0]);
    assert.equal(g.start.seconds, 45);
  }
  assert.equal(opponents.size, 5);
});

test("only a completed issued appearance credits the prospect's line once, even on a replay", () => {
  const p = issueAppearance(enterDraft(finishCombine(5)), "easy");
  const fixture = nextAppearance(p, "hard");
  assert.equal(fixture.difficulty, "easy");
  assert.equal(issueAppearance(p, "medium"), null);
  const sim = createMatch(fixture);
  assert.equal(sim.state.controlled, PROSPECT_ID);
  assert.equal(finishAppearance(p, fixture.id, sim.state), null);
  const avatar = sim.state.players.find((pl) => pl.id === PROSPECT_ID);
  Object.assign(avatar, { points: 6, assists: 2, blocks: 1, steals: 1 });
  sim.state.players[1].points = 44;
  sim.state.phase = "final";
  sim.state.score = [82, 79];
  assert.equal(finishAppearance(p, fixture.id, { ...sim.state, seed: 0 }), null);
  const { next, result } = finishAppearance(p, fixture.id, sim.state);
  assert.deepEqual([next.games, next.wins, next.totals.points, next.totals.assists], [1, 1, 6, 2]);
  assert.equal(result.xp, 20);
  assert.equal(result.goalMet, true);
  assert.equal(result.rank, "Rotation player");
  assert.equal(result.promoted, true);
  const upgraded = nextAppearance(next, "hard");
  assert.equal(upgraded.home.players[0].defense, fixture.home.players[0].defense + 2);
  assert.equal(upgraded.difficulty, "hard");
  assert.equal(finishAppearance(next, fixture.id, sim.state), null);
  assert.deepEqual(decodeProspect(JSON.stringify(next)), next);
  assert.equal(rankOf(next).next.name, "Starter");
});

test("a v1 save with an equipped nameplate resumes normally, and meaningful finishes grow the player", () => {
  const signed = enterDraft(finishCombine(9));
  const old = { ...signed, plates: ["range"], equipped: "range" };
  const p = decodeProspect(JSON.stringify(issueAppearance(old, "medium"))),
    game = nextAppearance(p);
  assert.equal(p.gameMode, "medium");
  assert.deepEqual(p.shots, old.shots);
  assert.equal(p.build, old.build);
  assert.ok(!("nameplate" in game));
  const state = createMatch(game).state;
  state.phase = "final";
  state.score = [74, 76];
  assert.equal(finishAppearance(p, game.id, state).result.xp, 0);
  const player = state.players.find((player) => player.id === PROSPECT_ID);
  Object.assign(player, { points: 9, threes: 3, fga: 4, fgm: 3 });
  state.score = [83, 84];
  const finish = finishAppearance(p, game.id, state);
  assert.equal(finish.next.totals.points, 9);
  assert.equal(finish.next.equipped, "range");
  assert.deepEqual(decodeProspect(JSON.stringify(finish.next)), finish.next);
  assert.ok(playerDevelopment(finish.next).current.shoot > playerDevelopment(p).current.shoot);
});

test("unavailable storage keeps a career in session; other tabs cannot replace a committed rep", () => {
  const storage = memory(),
    one = createProspectStore(storage),
    two = createProspectStore(storage);
  assert.ok(one.commit(null, prospect()));
  const prev = one.read(),
    same = two.read();
  const run = nextDrill(prev);
  assert.ok(one.commit(prev, scoreDrill(prev, run.id, true)));
  assert.equal(two.commit(same, scoreDrill(same, run.id, false)), false);
  assert.deepEqual(two.read().shots, [true]);
  assert.equal(two.commit(null, prospect()), false);
  const denied = createProspectStore({
    getItem() {
      return null;
    },
    setItem() {
      throw Error("unavailable");
    },
  });
  assert.ok(denied.commit(null, prospect()));
  assert.equal(denied.sessionOnly, true);
  const before = denied.read();
  assert.ok(denied.commit(before, scoreDrill(before, nextDrill(before).id, false)));
  assert.deepEqual(denied.read().shots, [false]);
  for (const invalid of [
    false,
    { v: 1, name: "Sam" },
    { ...prospect(), shots: Array(10).fill(true) },
    { ...prospect(), drafted: true },
    { ...prospect(), gameMode: "hard" },
  ]) {
    storage.setItem(PLAYER_CAREER_KEY, JSON.stringify(invalid));
    assert.equal(one.read(), null);
  }
});

test("a new player replaces only the confirmed prospect and rejects old combine or appearance results", () => {
  const storage = memory(),
    first = createProspectStore(storage),
    stale = createProspectStore(storage);
  const prior = issueAppearance(enterDraft(finishCombine(2)), "medium");
  assert.ok(first.commit(null, prior));
  const snapshot = stale.read();
  const game = nextAppearance(snapshot);
  const replacement = newProspect({
    name: "Fresh Guard",
    build: "shooter",
    seed: 93,
    difficulty: "easy",
  });
  storage.setItem("rimwake.franchise.v2", "untouched");
  assert.ok(first.commit(snapshot, replacement));
  const reset = createProspectStore(storage).read();
  assert.deepEqual(
    [reset.name, reset.shots.length, reset.xp, reset.games, reset.drafted],
    ["Fresh Guard", 0, 0, 0, false],
  );
  assert.equal(storage.getItem("rimwake.franchise.v2"), "untouched");
  assert.equal(stale.commit(snapshot, replacement), false);
  assert.equal(finishAppearance(reset, game.id, createMatch(game).state), null);
  assert.equal(scoreDrill(reset, nextDrill(prospect()).id, true), null);
});

test("a custom face survives combine, a draft, a later edit and a reload while ratings and progress persist", () => {
  const slot = memory();
  const store = createProspectStore(slot);
  const custom = { skin: 6, hair: 2, beard: 2 };
  const p = { ...prospect(), appearance: custom };
  assert.ok(store.commit(null, p));
  let previous = store.read();
  for (let i = 0; i < 9; i++) {
    const drill = nextDrill(previous);
    const team = createMatch(drill).state.players;
    assert.deepEqual(team.find((p) => p.id === PROSPECT_ID).appearance, custom);
    assert.ok(team.filter((p) => p.id !== PROSPECT_ID).every((p) => p.appearance === undefined));
    assert.ok(store.commit(previous, scoreDrill(previous, drill.id, true)));
    previous = store.read();
  }
  assert.ok(store.commit(previous, enterDraft(previous)));
  const drafted = store.read();
  const appearance = { skin: 1, hair: 0, beard: 1 };
  assert.ok(store.commit(drafted, { ...drafted, appearance }));
  assert.equal(store.commit(drafted, { ...drafted, appearance: custom }), false);
  const current = createProspectStore(slot).read();
  assert.deepEqual(playerDevelopment(current), playerDevelopment(drafted));
  assert.deepEqual(current.shots, drafted.shots);
  assert.deepEqual(createMatch(nextAppearance(current)).state.players[0].appearance, appearance);
  const old = { ...current, appearance: undefined };
  const fallback = decodeProspect(JSON.stringify(old));
  assert.ok(fallback.drafted);
  assert.deepEqual(fallback.appearance, { skin: 3, hair: 1, beard: 0 });
  assert.deepEqual(
    decodeProspect(
      JSON.stringify({
        ...old,
        appearance: { skin: -1, hair: {}, beard: Infinity },
      }),
    ),
    fallback,
  );
});
