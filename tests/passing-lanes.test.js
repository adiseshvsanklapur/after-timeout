import test from "node:test";
import assert from "node:assert/strict";
import { createMatch, viewForSide } from "../src/engine.js";
import { courtPacket, applyCourt } from "../src/friend-match.js";
import { TEAMS } from "../src/franchise.js";
import { runFixture } from "../src/run.js";

// A nine-metre wing pass. All other defenders start well behind the passer.
// Two human controllers keep the potential interceptor and receiver planted.
function playPass(seed, {
  offset = 0, along = 0.5, reaching = false, team = 0, defense = 70,
  run = false, legacyAtRelease = false,
} = {}) {
  const fixture = run ? runFixture(1) : { home: TEAMS[0], away: TEAMS[1], multiplayer: true };
  const m = createMatch({ ...fixture, seed });
  const s = m.state;
  const step = (offense = {}, defense = {}) =>
    m.update(1 / 60, team ? defense : offense, team ? offense : defense);
  if (team === 1) {
    s.shotClock = 0.001;
    step();
    while (s.phase !== "live") step();
  }
  const [passer, receiver] = s.players.filter(p => p.team === team);
  const defender = s.players.find(p => p.id === (team ? s.controlled : s.awayControlled));
  const direction = team ? -1 : 1;
  for (const p of s.players) {
    p.x = -11 * direction;
    p.z = 6;
    p.vx = p.vz = 0;
  }
  passer.x = -3 * direction;
  passer.z = receiver.z = 0;
  receiver.x = 6 * direction;
  defender.x = (-3 + 9 * along) * direction;
  defender.z = offset;
  defender.defense = defense;
  step(); // Move the ball into the passer's hand before throwing.
  s.shotClock = 11;
  s.chemistry[team].value = 16;
  step({ pass: true, x: direction, legacyPassing: legacyAtRelease });
  assert.equal(s.lastEvent.type, "pass");
  assert.equal(s.ball.holder, null);
  assert.equal(s.possession, team);
  let ticks = 0;
  while (s.phase === "live" && !s.ball.holder && ticks < 70) {
    step({}, { steal: reaching && ticks === 0 });
    ticks++;
  }
  return { s, passer, receiver, defender, step, interrupted: s.lastEvent.interception === true };
}

test("interceptions happen in flight and exchange possession, stats and chemistry exactly once", () => {
  for (const [team, seed] of [[0, 1], [1, 2]]) {
    const { s, passer, receiver, defender, interrupted, step } = playPass(seed, { team });
    assert.ok(interrupted);
    const e = s.lastEvent;
    assert.ok(e.time > s.events.find(it => it.type === "pass").time + 0.1);
    assert.equal(e.playerId, defender.id);
    assert.equal(e.passerId, passer.id);
    assert.equal(e.receiverId, receiver.id);
    assert.equal(s.ball.holder, defender.id);
    assert.equal(s.possession, 1 - team);
    assert.equal(s.shotClock, 24);
    assert.equal(s.assistCatchAt, null);
    assert.deepEqual(s.chemistry.map(m => m.value), team ? [0, 8] : [8, 0]);
    assert.equal(s.chemistry[team].lastChange.reason, "Turnover");
    step();
    assert.equal(passer.turnovers, 1);
    assert.equal(defender.steals, 1);
    assert.equal(s.teamStats[team].turnovers, 1);
    assert.equal(s.teamStats[1 - team].steals, 1);
    assert.equal(s.events.filter(it => it.type === "steal").length, 1);
    const guest = viewForSide(createMatch({ home: TEAMS[0], away: TEAMS[1], multiplayer: true }).state, 1);
    assert.ok(applyCourt(guest, courtPacket(viewForSide(s, 1), 0)));
    assert.equal(guest.lastEvent.playerId, defender.id);
    assert.equal(guest.lastEvent.team, team);
  }
  const stopped = playPass(1, { run: true });
  assert.equal(stopped.s.phase, "inbound");
  assert.equal(stopped.s.ball.holder, null);
  while (stopped.s.phase === "inbound") stopped.step();
  assert.equal(stopped.s.possession, 1);
  assert.equal(stopped.s.shotClock, 24);
});

test("a passing-lane defender has one seeded chance; a reach or a strong defender wins more", () => {
  const outcomes = opts => Array.from({ length: 100 }, (_, i) => playPass(i + 1, opts).interrupted);
  const casual = outcomes({});
  const count = samples => samples.filter(Boolean).length;
  assert.deepEqual(outcomes({}), casual);
  assert.ok(count(casual) > 20 && count(casual) < 70);
  assert.ok(count(outcomes({ reaching: true })) > count(casual));
  assert.ok(count(outcomes({ defense: 99 })) > count(outcomes({ defense: 25 })));
  assert.equal(count(outcomes({ offset: 0.9 })), 0);
  assert.ok(count(outcomes({ offset: 0.9, reaching: true })) > 20);
  for (const opts of [{ offset: 2 }, { along: -0.22 }, { along: 1.2 }, { legacyAtRelease: true }]) {
    for (let i = 1; i <= 40; i++) {
      const { s, receiver, interrupted } = playPass(i, opts);
      assert.equal(interrupted, false);
      assert.equal(s.ball.holder, receiver.id);
      assert.equal(s.chemistry[0].value, 24);
      assert.equal(s.teamStats[0].turnovers, 0);
      assert.equal(s.teamStats[1].steals, 0);
    }
  }
});
