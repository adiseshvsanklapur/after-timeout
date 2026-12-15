import { strict as assert } from "node:assert";
import test from "node:test";
import { createMatch } from "../src/engine.js";

const makeTeam = (name) => ({
  id: name,
  name,
  short: name,
  color: "#328476",
  players: Array.from({ length: 7 }, (_, i) => ({
    id: "player-" + i,
    name: name + " " + i,
    number: i + 1,
    shoot: 72,
    finish: 72,
    speed: 72,
    defense: 72,
  })),
});
const fixture = (options = {}) =>
  createMatch({
    home: makeTeam("Harbor"),
    away: makeTeam("Valley"),
    seed: 42,
    quarterSeconds: 45,
    quarters: 4,
    ...options,
  });
function ticks(m, n, controls = {}) {
  for (let i = 0; i < n; i++) m.update(1 / 60, controls);
}
function until(m, predicate, budget = 3600, controls = {}) {
  for (let i = 0; i < budget && !predicate(m.state); i++) m.update(1 / 60, controls);
  assert.ok(predicate(m.state), "condition was not reached within the tick budget");
}
const controlled = (m) => m.state.players.find((p) => p.id === m.state.controlled);
const withEvent = (s, type) => s.events.some((e) => e.type === type);

test("opening possession, team identity and starting five stay distinct across matching roster IDs", () => {
  const m = fixture();
  assert.equal(m.state.players.length, 10);
  assert.equal(new Set(m.state.players.map((p) => p.id)).size, 10);
  assert.equal(m.state.possession, 0);
  assert.equal(controlled(m).rosterId, "player-0");
  assert.equal(m.state.ball.holder, controlled(m).id);
  assert.equal(m.state.shotClock, 24);
});

test("movement, burst, aim pass, catch and player control work through live inputs", () => {
  const m = fixture();
  const start = controlled(m).x;
  ticks(m, 20, { x: 1, sprint: true });
  assert.ok(controlled(m).x > start + 1);
  m.update(1 / 60, { x: 1, action: true });
  assert.ok(controlled(m).burst > 0);
  const passer = controlled(m);
  m.update(1 / 60, { pass: true, z: 1 });
  assert.equal(m.state.ball.holder, null);
  assert.notEqual(m.state.controlled, passer.id);
  until(m, (s) => s.ball.holder !== null, 60);
  assert.equal(m.state.ball.holder, m.state.controlled);
  assert.ok(controlled(m).z > 0);
  assert.equal(m.state.players.find((p) => p.id === passer.id).assists, 0);
});

test("fixed-step simulation consumes an edge submitted between ticks exactly once", () => {
  const m = fixture();
  m.update(1 / 120, { pass: true });
  m.update(1 / 120, {});
  assert.equal(m.state.events.filter((e) => e.type === "pass").length, 1);
  ticks(m, 65, {});
  assert.equal(m.state.events.filter((e) => e.type === "pass").length, 1);
});

test("a called pick impedes the defender and leads the rolling big into a neutral pass", () => {
  const m = fixture({ seed: 17 }),
    comparison = fixture({ seed: 17 });
  assert.equal(m.state.playCall.available, true);
  m.update(1 / 120, { screen: true });
  m.update(1 / 120, {});
  ticks(comparison, 1);
  const { screenerId, defenderId } = m.state.playCall;
  const big = m.state.players.find((p) => p.id === screenerId);
  const defender = m.state.players.find((p) => p.id === defenderId);
  const unimpeded = comparison.state.players.find((p) => p.id === defenderId);
  assert.ok(big.slot >= 3 && big.team === 0 && defender.team === 1);
  assert.equal(m.state.playCall.available, false);
  for (let i = 0; i < 160 && !withEvent(m.state, "screen"); i++) {
    ticks(m, 1);
    ticks(comparison, 1);
  }
  assert.ok(withEvent(m.state, "screen"));
  ticks(m, 30, { x: 0.4, z: 1 });
  ticks(comparison, 30, { x: 0.4, z: 1 });
  assert.ok(unimpeded.moving > defender.moving * 2);
  until(m, (s) => s.playCall.stage === "roll", 160);
  const rollX = big.x;
  ticks(m, 1, { pass: true });
  assert.equal(m.state.controlled, screenerId);
  until(m, (s) => s.ball.holder === screenerId, 60);
  assert.ok(big.x > rollX + 0.5, "a lead pass should reach the big in stride");
  ticks(m, 1, { screen: true });
  assert.equal(m.state.playCall.stage, "used");
  assert.equal(m.state.events.filter((e) => e.type === "playcall").length, 1);
  assert.equal(m.state.teamStats[0].fga, 0);
});

test("an aimed outlet overrides the rolling big and ends the play", () => {
  const m = fixture({ seed: 17 });
  ticks(m, 1, { screen: true });
  until(m, (s) => s.playCall.stage === "roll", 240);
  const big = m.state.playCall.screenerId;
  ticks(m, 1, { pass: true, z: 1 });
  assert.notEqual(m.state.controlled, big);
  assert.equal(m.state.playCall.stage, "used");
  until(m, (s) => s.ball.holder === s.controlled, 60);
  assert.ok(controlled(m).z > 0);
});

test("a used call survives changes of possession and renews in overtime", () => {
  const m = fixture({ seed: 17, quarters: 1, quarterSeconds: 45 });
  const expirePossession = () => {
    m.state.shotClock = 0.01;
    ticks(m, 1);
    assert.equal(m.state.phase, "inbound");
    until(m, (s) => s.phase === "live", 80);
  };
  ticks(m, 1, { screen: true });
  expirePossession();
  assert.equal(m.state.possession, 1);
  expirePossession();
  assert.equal(m.state.possession, 0);
  ticks(m, 1, { screen: true });
  assert.equal(m.state.playCall.available, false);
  assert.equal(m.state.events.filter((e) => e.type === "playcall").length, 1);
  m.state.seconds = 0.01;
  until(m, (s) => s.quarter === 2 && s.phase === "live", 120);
  ticks(m, 1, { screen: true });
  assert.equal(m.state.possession, 1);
  assert.equal(m.state.playCall.stage, "ready");
  assert.equal(m.state.playCall.available, false);
  expirePossession();
  assert.equal(m.state.playCall.available, true);
  ticks(m, 1, { screen: true });
  assert.equal(m.state.playCall.stage, "setting");
  assert.equal(m.state.events.filter((e) => e.type === "playcall").length, 2);
});

test("identical seeded possessions and input sequences reproduce at different rendering cadences", () => {
  const a = fixture(),
    b = fixture();
  for (let i = 0; i < 900; i++) a.update(1 / 30, { auto: true });
  for (let i = 0; i < 3600; i++) b.update(1 / 120, { auto: true });
  assert.deepEqual(a.state.score, b.state.score);
  assert.deepEqual(a.state.events, b.state.events);
  assert.equal(a.state.seconds, b.state.seconds);
});

test("a released three counts when it lands after the final horn", () => {
  const m = fixture({ start: { quarter: 4, seconds: 0.77, homeScore: 74, awayScore: 76 } });
  const p = controlled(m);
  p.x = 4.7;
  p.z = 0;
  for (const other of m.state.players.filter((o) => o.team === 1)) {
    other.x = -10;
    other.z = 5;
  }
  ticks(m, 40, { shoot: true });
  assert.ok(Math.abs(m.state.shotPower - 0.74) < 0.02);
  m.update(1 / 60, { shoot: false });
  assert.equal(m.state.ball.holder, null);
  assert.equal(m.state.lastEvent.type, "shot");
  until(m, (s) => s.seconds === 0, 30);
  assert.equal(m.state.phase, "live");
  until(m, (s) => s.phase === "final", 90);
  assert.deepEqual(m.state.score, [77, 76]);
  assert.equal(p.points, 3);
  assert.equal(p.fga, 1);
  assert.equal(p.threes, 1);
  assert.equal(m.state.teamStats[0].points, 3);
});

test("a held ball expires at the shot clock and the opponent inbounds", () => {
  const m = fixture({ quarterSeconds: 60 });
  // Move the offense onto its own baseline away from the defense.
  for (let i = 0; i < 1480 && !withEvent(m.state, "violation"); i++) {
    for (const p of m.state.players.filter((p) => p.team === 1)) {
      p.x = 11;
      p.z = -5;
    }
    m.update(1 / 60, {});
  }
  assert.ok(withEvent(m.state, "violation"));
  assert.equal(m.state.possession, 1);
  assert.equal(m.state.teamStats[0].turnovers, 1);
  until(m, (s) => s.phase === "live", 80);
  assert.ok(m.state.ball.holder.startsWith("1:"));
  const previous = m.state.controlled;
  m.update(1 / 60, { switch: true });
  assert.notEqual(m.state.controlled, previous);
});

test("a tied final quarter enters overtime automatically", () => {
  const m = fixture({ start: { quarter: 4, seconds: 0.12, homeScore: 25, awayScore: 25 } });
  until(m, (s) => s.phase === "period", 30);
  until(m, (s) => s.phase === "live", 120);
  assert.equal(m.state.quarter, 5);
  assert.equal(m.state.seconds, 15);
  until(m, (s) => s.phase === "final", 60 * 150, { auto: true });
  assert.notEqual(m.state.score[0], m.state.score[1]);
});

test("full games yield either winner, real shot mixes, rebounds, assists and reconciled box scores", () => {
  const winners = new Set();
  for (const seed of [42, 17]) {
    const m = fixture({ seed });
    until(m, (s) => s.phase === "final", 60 * 350, { auto: true });
    const s = m.state;
    winners.add(s.score[0] > s.score[1] ? 0 : 1);
    assert.ok(s.quarter >= 4);
    assert.ok(s.teamStats.every((t) => t.fga >= t.fgm && t.rebounds > 0 && t.assists > 0));
    assert.ok(s.teamStats.some((t) => t.threes > 0));
    assert.ok(s.teamStats.some((t) => t.steals > 0));
    for (const [index, stats] of s.teamStats.entries()) {
      assert.equal(s.score[index], stats.points);
      for (const key of Object.keys(stats)) {
        assert.equal(
          s.players.filter((p) => p.team === index).reduce((sum, p) => sum + p[key], 0),
          stats[key],
        );
      }
      assert.equal(stats.points, stats.fgm * 2 + stats.threes);
    }
    const endTime = s.elapsed;
    m.update(0.12, { shoot: true, pass: true });
    assert.equal(s.elapsed, endTime);
  }
  assert.equal(winners.size, 2);
});

test("a made ball travels down through the rim before the next inbound", () => {
  const m = fixture();
  until(m, (s) => s.phase === "inbound" && s.lastEvent?.type === "score", 2000, { auto: true });
  const rimHeight = m.state.ball.y;
  assert.equal(rimHeight, 3.05);
  ticks(m, 15, { auto: true });
  assert.equal(m.state.phase, "inbound");
  assert.ok(m.state.ball.y < rimHeight);
  assert.equal(m.state.ball.holder, null);
});
