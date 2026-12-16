import test from "node:test";
import assert from "node:assert/strict";
import { aimShotGuide, createMatch, skillReleaseCue } from "../src/engine.js";
import {
  enterDraft,
  issueAppearance,
  newProspect,
  nextAppearance,
  nextDrill,
  scoreDrill,
} from "../src/player-career.js";

const both = { gameWinner: true, catchAndShoot: true };
let prospect = newProspect({ name: "Mia West", build: "shooter", seed: 81, difficulty: "medium" });
while (nextDrill(prospect)) prospect = scoreDrill(prospect, nextDrill(prospect).id, true);
const fixture = nextAppearance(issueAppearance(enterDraft(prospect), "medium"));
function game(careerPerks = both, context = {}) {
  const m = createMatch({ ...fixture, type: "playerGame", careerPerks, ...context });
  const s = m.state,
    p = s.players[0];
  p.x = 4.4;
  p.z = 0;
  s.seconds = 10;
  s.score.splice(0, 2, 74, 75);
  for (const opponent of s.players.filter((member) => member.team === 1)) {
    opponent.x = -8;
    opponent.z = 1;
  }
  return m;
}
function grade(s, power = 0.65, mode = "jump", shooter = s.players[0]) {
  return skillReleaseCue(s, shooter, mode, power, aimShotGuide(shooter, { power, aim: 0 }, mode));
}

test("only unlocked abilities appear for an actual solo career player and stay fixed after tipoff", () => {
  for (const context of [
    { type: "rivals" },
    { type: "career" },
    { type: "daily" },
    { type: "quick" },
    { type: "friend", multiplayer: true },
    { practiceSpot: { x: 7, z: 1 } },
    { lockedPlayerId: null },
    { lockedPlayerId: "0:" + fixture.home.players[1].id },
  ])
    assert.equal(game(both, context).state.careerPerks, undefined);
  assert.equal(game({ gameWinner: 1, catchAndShoot: false }).state.careerPerks, undefined);
  const flags = { gameWinner: true };
  const s = game(flags).state;
  flags.gameWinner = false;
  flags.catchAndShoot = true;
  assert.deepEqual(s.careerPerks, { gameWinner: true });
  assert.equal(grade(s, 0.65, "jump", s.players[1]).perk, undefined);
  assert.equal(grade(s, 0.65, "jump", s.players.at(-1)).perk, undefined);
});

test("Game Winner widens go-ahead threes, twos and layups in the last ten seconds of regulation or overtime", () => {
  const s = game().state;
  for (const [quarter, seconds, away, x, mode, active] of [
    [4, 10, 74, 4.4, "jump", true],
    [4, 10, 73, 4.4, "jump", false],
    [4, 10, 76, 4.4, "jump", true],
    [4, 10, 77, 4.4, "jump", false],
    [4, 10, 76, 8.2, "jump", false],
    [4, 10, 75, 8.2, "jump", true],
    [4, 10, 75, 11.8, "layup", true],
    [4, 10, 75, 11.8, "dunk", false],
    [3, 1, 74, 4.4, "jump", false],
    [4, 10.0001, 74, 4.4, "jump", false],
    [4, 0, 74, 4.4, "jump", false],
    [5, 0.01, 74, 4.4, "jump", true],
  ]) {
    Object.assign(s, { quarter, seconds });
    s.score[1] = away;
    s.players[0].x = x;
    const normal = grade({ ...s, careerPerks: undefined }, 0.65, mode);
    const boosted = grade(s, 0.65, mode);
    assert.equal(boosted.perk, active ? "Game Winner" : undefined);
    assert.equal(boosted.start, normal.start - (active ? 0.035 : 0));
    assert.equal(boosted.end, Math.min(1, normal.end + (active ? 0.035 : 0)));
  }
});

test("a real caught pass opens a two-second Catch & Shoot window and it never stacks with Game Winner", () => {
  const m = game();
  const s = m.state;
  const p = s.players[0];
  s.seconds = 30;
  function passAndCatch() {
    m.update(1 / 60, { pass: true });
    for (let i = 0; !s.ball.holder && i < 65; i++) m.update(1 / 60, {});
    assert.ok(s.ball.holder);
  }
  assert.equal(grade(s).perk, undefined);
  passAndCatch();
  assert.notEqual(s.ball.holder, p.id);
  assert.equal(grade(s).perk, undefined);
  passAndCatch();
  assert.equal(s.ball.holder, p.id);
  s.elapsed = s.assistCatchAt + 2;
  const normal = grade({ ...s, careerPerks: undefined });
  const boosted = grade(s);
  assert.equal(boosted.perk, "Catch & Shoot");
  assert.equal(boosted.start, normal.start - 0.02);
  assert.equal(boosted.end, Math.min(1, normal.end + 0.02));
  assert.equal(grade(s, 0.65, "layup").perk, undefined);
  s.seconds = 4;
  assert.equal(grade(s).perk, "Game Winner");
  assert.equal(grade(s).start, normal.start - 0.035);
  s.seconds = 30;
  s.elapsed += 0.001;
  assert.equal(grade(s).perk, undefined);
  s.elapsed = s.assistCatchAt;
  Object.assign(s.players[5], { x: p.x + 1, z: p.z });
  assert.equal(grade(s).perk, undefined);
});

test("the visible bonus makes a borderline live release but a bad aim or jumping defender still stops it", () => {
  function shoot(perks, aim, block) {
    const m = game(perks),
      s = m.state,
      p = s.players[0];
    const standard = grade({ ...s, careerPerks: undefined });
    const stroke = { power: standard.start - 0.017, kind: "jump", aim };
    if (block)
      Object.assign(s.players[5], {
        x: p.x + 0.5,
        z: p.z,
        anim: "block",
        actionTimer: 0.6,
        actionDuration: 0.75,
      });
    m.update(1 / 60, { pullShot: { ...stroke, phase: "aim" } });
    const preview = s.releaseCue;
    m.update(1 / 60, { pullShot: { ...stroke, phase: "release" } });
    const shot = s.events.find((event) => event.type === "shot");
    assert.equal(shot.release, preview.reason);
    assert.equal(shot.perk, preview.perk);
    for (
      let i = 0;
      i < 95 && !s.events.some((e) => ["score", "miss", "block"].includes(e.type));
      i++
    )
      m.update(1 / 60);
    const made = s.score[0] > 74;
    assert.equal(made, preview.ready);
    return { made, reason: preview.reason };
  }
  assert.deepEqual(shoot(both, 0, false), { made: true, reason: "On target" });
  assert.deepEqual(shoot({}, 0, false), { made: false, reason: "Short" });
  assert.equal(shoot(both, 1, false).made, false);
  assert.deepEqual(shoot(both, 0, true), { made: false, reason: "Blocked" });
});

test("CPU-controlled career play is identical for an unlocked and fresh profile", () => {
  const unlocked = game(),
    fresh = game({});
  for (let i = 0; i < 600; i++) {
    unlocked.update(1 / 60, { auto: true });
    fresh.update(1 / 60, { auto: true });
  }
  assert.ok(unlocked.state.events.some((e) => e.type === "shot"));
  assert.deepEqual(unlocked.state.events, fresh.state.events);
  assert.deepEqual(unlocked.state.score, fresh.state.score);
});
