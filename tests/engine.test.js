import { strict as assert } from "node:assert";
import test from "node:test";
import {
  createMatch,
  DIFFICULTIES,
  normalizeDifficulty,
  pullShotGuide,
  aimShotGuide,
  shotMode,
  releaseCueFor,
  viewForSide,
} from "../src/engine.js";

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
    home: makeTeam("Backspin"),
    away: makeTeam("Crosscut"),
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

function passTo(m, slot) {
  const holder = controlled(m);
  const target = m.state.players.find((p) => p.team === holder.team && p.slot === slot);
  // Place the requested receiver alone on the right wing to make the pass unambiguous.
  for (const p of m.state.players) {
    p.x = p.team === holder.team ? 0 : -10;
    p.z = p === holder ? 0 : p === target ? 5 : -5;
  }
  m.update(1 / 60, { pass: true, z: 1 });
  assert.equal(m.state.controlled, target.id);
  assert.equal(m.state.ball.holder, null);
  let travel = 0;
  while (!m.state.ball.holder && travel < 60) {
    ticks(m, 1);
    travel++;
  }
  assert.equal(m.state.ball.holder, target.id);
  return travel;
}

test("team chemistry rewards new receivers on the catch, caps each possession, and falls on turnovers", () => {
  const m = fixture();
  const [home, away] = m.state.chemistry;
  ticks(m, 1, { pass: true, z: 1 });
  assert.equal(home.value, 0);
  until(m, (s) => s.ball.holder !== null, 60);
  assert.equal(home.value, 8);
  assert.equal(home.lastChange.reason, "Pass completed");
  const wing = controlled(m).slot;
  passTo(m, 0);
  passTo(m, wing);
  assert.equal(home.value, 8);
  for (const mate of m.state.players.filter(
    (p) => p.team === 0 && p.slot !== 0 && p.slot !== wing,
  )) {
    passTo(m, mate.slot);
  }
  assert.equal(home.value, 24);
  assert.equal(away.value, 0);
  m.state.shotClock = 0.001;
  ticks(m, 1);
  assert.equal(home.value, 16);
  assert.equal(home.lastChange.delta, -8);
  assert.equal(home.lastChange.reason, "Turnover");
  assert.equal(m.state.teamStats[0].turnovers, 1);
  until(m, (s) => s.phase === "live", 80);
  m.state.shotClock = 0.001;
  ticks(m, 1);
  assert.equal(away.value, 0);
  until(m, (s) => s.phase === "live", 80);
  passTo(m, wing);
  assert.equal(home.value, 24);
  assert.equal(fixture({ practiceSpot: { x: 9, z: 1 } }).state.chemistry, null);
});

test("chemistry speeds actual pass flight and credits an assisted make once at the rim", () => {
  const base = fixture({ seed: 1 }),
    boosted = fixture({ seed: 1 });
  boosted.state.chemistry[0].value = 100;
  assert.ok(passTo(boosted, 2) < passTo(base, 2));
  assert.equal(boosted.state.chemistry[0].value, 100);
  const shooter = controlled(base);
  shooter.x = 9;
  shooter.z = 0;
  for (const p of base.state.players.filter((p) => p.team === 1)) {
    p.x = -10;
    p.z = -6;
  }
  ticks(base, 31, { pullShot: { phase: "aim", power: 0.427, aim: 0 } });
  ticks(base, 1, { pullShot: { phase: "release", power: 0.427, aim: 0 } });
  assert.equal(base.state.chemistry[0].value, 8);
  until(base, (s) => s.teamStats[0].fgm === 1, 90);
  assert.equal(base.state.teamStats[0].assists, 1);
  assert.equal(base.state.chemistry[0].value, 12);
  assert.equal(base.state.chemistry[0].lastChange.reason, "Assisted basket");
  ticks(base, 55);
  assert.equal(base.state.chemistry[0].value, 12);
});

test("open catch-and-shoot attempts gain a bounded chemistry bonus while isolation shots do not", () => {
  function attempt(seed, value, afterPass) {
    const m = fixture({ seed });
    if (afterPass) passTo(m, 2);
    const p = controlled(m);
    p.x = 5.5;
    p.z = 0;
    for (const defender of m.state.players.filter((p) => p.team === 1)) {
      defender.x = -10;
      defender.z = 0;
    }
    m.state.chemistry[0].value = value;
    // A marginal pull leaves room for a probability bonus while a badly missed draw stays a miss.
    ticks(m, 1, { pullShot: { phase: "release", power: 0.53, aim: 0 } });
    until(m, (s) => withEvent(s, "score") || withEvent(s, "miss"), 100);
    return m.state.teamStats[0].fgm;
  }
  let extraMakes = 0;
  for (let seed = 1; seed <= 120; seed++) {
    const neutral = attempt(seed, 0, true),
      full = attempt(seed, 100, true);
    assert.ok(full >= neutral);
    extraMakes += full - neutral;
    if (seed <= 8) assert.equal(attempt(seed, 0, false), attempt(seed, 100, false));
  }
  assert.ok(extraMakes > 0 && extraMakes < 24);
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
  assert.equal(m.state.releaseCue.phase, "set");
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

test("Open Court lets one guard dribble and drive across the court without an opponent or clocks", () => {
  const m = fixture({ practiceSpot: { x: 4.9, z: 0, openCourt: true } });
  const s = m.state,
    p = controlled(m);
  const clocks = [s.seconds, s.shotClock];
  const others = s.players.filter((player) => player !== p);
  const benches = others.map(({ x, z }) => [x, z]);
  assert.equal(s.practiceShooterId, p.id);
  ticks(m, 28, { z: 1 });
  assert.ok(p.z > 2);
  assert.ok(s.bounceAt > 0);
  ticks(m, 1, { x: 1, action: true, pass: true, screen: true });
  assert.ok(p.burst > 0);
  assert.equal(s.playCall.available, false);
  ticks(m, 400, { x: -1, z: -1, sprint: true });
  assert.deepEqual([p.x, p.z], [-13.52, -7.03]);
  ticks(m, 400, { x: 1, z: 1, sprint: true });
  assert.deepEqual([p.x, p.z], [13.52, 7.03]);
  assert.deepEqual(
    others.map(({ x, z }) => [x, z]),
    benches,
  );
  assert.deepEqual([s.seconds, s.shotClock], clocks);
  assert.equal(s.ball.holder, p.id);
  assert.deepEqual(
    s.events.map((e) => e.type),
    ["tip"],
  );
});

test("Open Court returns misses and makes to a moving shooter who can immediately shoot again", () => {
  const m = fixture({
    seed: 2,
    difficulty: "easy",
    practiceSpot: { x: 4.9, z: 0, openCourt: true },
  });
  const s = m.state,
    p = controlled(m),
    firstCatch = s.catchId;
  const shoot = (kind, aim) => ticks(m, 1, { pullShot: { phase: "release", kind, power: 1, aim } });
  shoot("jump", 1);
  assert.equal(s.lastEvent.aimGrade, "wide");
  assert.equal(s.lastEvent.points, 3);
  until(m, (s) => s.lastEvent.type === "miss", 90, { x: 1 });
  const rimX = p.x,
    height = s.ball.y;
  assert.ok(rimX > 8);
  ticks(m, 1, { x: 1, action: true });
  assert.ok(p.burst > 0);
  ticks(m, 19, { x: 1 });
  assert.ok(s.ball.y < height);
  assert.equal(s.ball.holder, null);
  until(m, (s) => s.ball.holder === p.id, 120, { x: 1 });
  assert.ok(p.x > rimX + 2);
  assert.equal(s.catchId, firstCatch + 1);
  assert.ok(Math.hypot(s.ball.x - p.x, s.ball.z - p.z) < 0.5);
  assert.equal(shotMode(p), "dunk");
  shoot("dunk", 0);
  assert.equal(s.lastEvent.dunkStyle, "tomahawk");
  assert.equal(s.lastEvent.highlight, undefined);
  until(m, (s) => s.lastEvent.type === "score", 90);
  const landing = p.x;
  until(m, (s) => s.ball.holder === p.id, 120, { x: -1 });
  assert.ok(p.x < landing - 2);
  assert.equal(s.catchId, firstCatch + 2);
  assert.equal(shotMode(p), "jump");
  shoot("jump", 0);
  assert.equal(s.lastEvent.type, "shot");
  assert.equal(p.fga, 3);
  assert.equal(p.fgm, 1);
  assert.equal(p.assists, 0);
  assert.equal(p.rebounds, 0);
  assert.deepEqual(s.score, [2, 0]);
});

test("one comfortable straight pull finds the rim from every practice spot", () => {
  for (const x of [10.05, 7.5, 4.2, -1]) {
    const m = fixture({ practiceSpot: { x, z: 0 } });
    const p = controlled(m);
    const clocks = [m.state.seconds, m.state.shotClock];
    const spots = m.state.players.map(({ x, z }) => [x, z]);
    ticks(m, 1, { pullShot: { phase: "aim", power: 0.5, aim: 0 } });
    const guide = m.state.shotGuide;
    assert.equal(guide.target, pullShotGuide(p).target);
    assert.equal(guide.aligned, true);
    assert.deepEqual([guide.targetX, guide.targetY, guide.targetZ], [12.4, 3.05, 0]);
    ticks(m, 120, { x: 1, z: 1, sprint: true, pass: true, screen: true });
    assert.deepEqual([m.state.seconds, m.state.shotClock], clocks);
    assert.deepEqual(
      m.state.players.map(({ x, z }) => [x, z]),
      spots,
    );
    assert.equal(m.state.playCall.available, false);
    assert.equal(m.state.ball.holder, p.id);
    assert.equal(p.fga, 0);
    assert.equal(m.state.shotGuide, null);
  }
});

function practicePull(x, z, power, aim, hold, seed = 42) {
  const m = fixture({ seed, practiceSpot: { x, z } });
  ticks(m, hold, { pullShot: { phase: "aim", power, aim } });
  const guide = m.state.shotGuide;
  ticks(m, 1, { pullShot: { phase: "release", power, aim } });
  const shot = m.state.lastEvent;
  assert.equal(shot.type, "shot");
  assert.equal(shot.method, "pull");
  assert.equal(m.state.shotGuide, null);
  until(m, (s) => s.phase === "practiceResult", 180);
  return { m, guide, shot };
}

test("an immediate flick and a deliberate pull both release cleanly while an overhold goes late", () => {
  const short = practicePull(6, 0, 0.59, 0, 2),
    long = practicePull(6, 0, 0.59, 0, 240);
  assert.deepEqual(short.guide, long.guide);
  assert.equal(short.shot.release, "On target");
  assert.equal(long.shot.release, "Late release");
  assert.equal(practicePull(6, 0, 0.59, 0, 32).shot.release, "On target");
  const p = controlled(short.m);
  ticks(short.m, 90, { pullShot: { phase: "release", power: 0.59, aim: 0 } });
  assert.equal(p.fga, 1);
  assert.ok(["score", "miss"].includes(short.m.state.lastEvent.type));
  assert.equal(short.m.state.ball.holder, null);
});

test("short and wide misses follow the preview, and a full straight stroke stays on line", () => {
  const cases = [
    [0.13, 0, "Short pull"],
    [0.59, -0.88, "Left of rim"],
    [0.59, 0.88, "Right of rim"],
  ];
  for (const [power, aim, label] of cases) {
    let attempt;
    for (let seed = 1; seed <= 40; seed++) {
      attempt = practicePull(6, 0, power, aim, 8, seed);
      if (attempt.m.state.lastEvent.type === "miss") break;
    }
    const { m, guide, shot } = attempt;
    assert.equal(shot.release, label);
    assert.equal(m.state.lastEvent.type, "miss");
    assert.equal(controlled(m).fga, 1);
    assert.ok(Math.abs(m.state.ball.x - guide.targetX) < 1e-9);
    assert.ok(Math.abs(m.state.ball.z - guide.targetZ) < 1e-9);
    if (label === "Short pull") assert.ok(m.state.ball.x < 12);
    if (aim) assert.equal(Math.sign(m.state.ball.z), Math.sign(aim));
  }
  const full = practicePull(6, 0, 1, 0, 3);
  assert.equal(full.guide.aligned, true);
  assert.equal(full.shot.release, "On target");
});

test("pull release submitted between simulation ticks is consumed exactly once", () => {
  const m = fixture({ practiceSpot: { x: 6, z: 0 } });
  m.update(1 / 120, { pullShot: { phase: "release", power: 0.59, aim: 0 } });
  assert.equal(controlled(m).fga, 0);
  m.update(1 / 120, {});
  assert.equal(controlled(m).fga, 1);
  assert.equal(m.state.lastEvent.method, "pull");
  assert.equal(m.state.ball.holder, null);
});

test("a touch draw cannot transfer to a receiver when the ball is passed", () => {
  const m = fixture(),
    startCatch = m.state.catchId;
  const draw = { pullShot: { phase: "aim", power: 0.7, aim: 0 } };
  ticks(m, 6, draw);
  ticks(m, 1, { ...draw, pass: true });
  until(m, (s) => s.catchId > startCatch, 90, draw);
  assert.equal(m.state.shotGuide, null);
  ticks(m, 1, { pullShot: { phase: "release", power: 0.7, aim: 0 } });
  assert.equal(m.state.teamStats[0].fga, 0);
});

function opponentBall(seed = 42) {
  const m = fixture({ seed });
  m.state.shotClock = 0.01;
  ticks(m, 1);
  until(m, (s) => s.phase === "live", 90);
  const defender = controlled(m),
    holder = m.state.players.find((p) => p.id === m.state.ball.holder);
  assert.equal(holder.team, 1);
  defender.x = holder.x;
  defender.z = holder.z;
  return { m, defender, holder };
}

test("an explicit contest cannot steal, and a missed steal commits a grounded reach", () => {
  let successes = 0,
    misses = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const { m, holder, defender } = opponentBall(seed);
    m.update(1 / 120, { contest: true });
    m.update(1 / 120, {});
    assert.equal(m.state.ball.holder, holder.id);
    assert.equal(defender.steals, 0);
    assert.equal(defender.anim, "block");

    const attempt = opponentBall(seed);
    ticks(attempt.m, 1, { steal: true });
    assert.notEqual(attempt.defender.anim, "block");
    if (attempt.m.state.possession === 0) {
      assert.equal(attempt.defender.steals, 1);
      successes++;
    } else {
      assert.equal(attempt.defender.anim, "reach");
      assert.equal(attempt.defender.jump, 0);
      assert.ok(attempt.defender.cooldown > 0.8);
      ticks(attempt.m, 1, { contest: true });
      assert.equal(attempt.defender.anim, "reach");
      misses++;
    }
  }
  assert.ok(successes > 0 && misses > 0);
});

test("only the contest can block a nearby shot after the ball leaves the hand", () => {
  for (const intent of ["steal", "contest"]) {
    const { m, holder, defender } = opponentBall(7);
    m.state.shotClock = 1.7;
    holder.x = -8;
    holder.z = 0;
    until(m, (s) => s.lastEvent?.type === "shot", 80);
    defender.x = holder.x;
    defender.z = holder.z;
    ticks(m, 1, { [intent]: true });
    until(m, (s) => s.events.some((e) => ["score", "miss", "block"].includes(e.type)), 110);
    assert.equal(defender.blocks, intent === "contest" ? 1 : 0);
    assert.equal(defender.steals, 0);
  }
});

const aim = { pullShot: { phase: "aim", power: 0.7, aim: 0 } };
const release = { pullShot: { ...aim.pullShot, phase: "release" } };

function guardAt(m, gap) {
  const p = controlled(m),
    defender = m.state.players.find((p) => p.id === m.state.awayControlled);
  defender.x = p.x + gap;
  defender.z = p.z;
  return defender;
}

test("holding a gather too long under pressure gives the defender a live steal", () => {
  const m = fixture({ multiplayer: true });
  const defender = guardAt(m, 1.15),
    holder = controlled(m);
  m.state.chemistry[0].value = 24;
  ticks(m, 1, aim);
  assert.equal(m.state.shotPressure.limit, 1.6);
  assert.equal(m.state.shotPressure.warning, false);
  ticks(m, 74, aim);
  const warning = m.state.shotPressure;
  assert.ok(warning.warning && warning.remaining > 0);
  m.update(0, aim);
  assert.deepEqual(m.state.shotPressure, warning);
  ticks(m, 21, aim);
  assert.equal(m.state.ball.holder, defender.id);
  assert.equal(m.state.possession, 1);
  assert.equal(m.state.lastEvent.type, "steal");
  assert.equal(m.state.phase, "live");
  assert.equal(m.state.shotPressure, null);
  assert.equal(m.state.shotGuide, null);
  assert.equal(defender.steals, 1);
  assert.equal(holder.turnovers, 1);
  assert.equal(m.state.chemistry[0].value, 16);
  m.update(1 / 60, release);
  assert.equal(holder.fga, 0);
});

test("an open keyboard gather has a longer limit and the opponent inbounds an overhold", () => {
  const m = fixture({ multiplayer: true });
  guardAt(m, 6);
  ticks(m, 1, { shoot: true });
  assert.equal(m.state.shotPressure.limit, 2.1);
  ticks(m, 123, { shoot: true });
  assert.ok(m.state.shotPressure.warning);
  ticks(m, 2, { shoot: true });
  assert.equal(m.state.shotPressure, null);
  assert.equal(m.state.phase, "inbound");
  assert.equal(m.state.lastEvent.type, "violation");
  assert.equal(m.state.teamStats[0].turnovers, 1);
  assert.equal(m.state.teamStats[1].steals, 0);
  until(m, (s) => s.phase === "live", 60);
  assert.equal(m.state.awayControlled, m.state.ball.holder);
});

test("cancelling stops a gather, dribbling recovers it, and either passing or releasing beats pressure", () => {
  for (const outlet of [release, { ...aim, pass: true }]) {
    const m = fixture({ multiplayer: true });
    guardAt(m, 1.15);
    ticks(m, 70, aim);
    const remaining = m.state.shotPressure.remaining;
    ticks(m, 1);
    assert.equal(m.state.shotPressure, null);
    ticks(m, 1, aim);
    assert.ok(Math.abs(m.state.shotPressure.remaining - remaining) < 0.02);
    ticks(m, 180);
    ticks(m, 1, aim);
    assert.ok(m.state.shotPressure.remaining > 1.55);
    ticks(m, 89, aim);
    assert.ok(m.state.shotPressure.warning);
    m.update(1 / 60, outlet);
    assert.equal(m.state.shotPressure, null);
    assert.equal(m.state.lastEvent.type, outlet.pass ? "pass" : "shot");
    assert.equal(m.state.teamStats[0].turnovers, 0);
    if (outlet.pass) {
      until(m, (s) => s.ball.holder !== null, 90);
      ticks(m, 1, aim);
      assert.ok(m.state.shotPressure.remaining > 1.55);
    }
  }
});

test("two controllers move independently and keep defensive, screen and pass edges on their own side", () => {
  const m = fixture({ multiplayer: true });
  const guestDefender = m.state.players.find((p) => p.id === m.state.awayControlled);
  const guestStart = guestDefender.z;
  for (let i = 0; i < 12; i++) m.update(1 / 60, { x: 1 }, { z: -1 });
  assert.ok(controlled(m).x > -1.0 && guestDefender.z < guestStart - 0.5);
  m.update(1 / 120, { screen: true }, { switch: true, pass: true, screen: true });
  m.update(1 / 120, {}, {});
  assert.notEqual(m.state.awayControlled, guestDefender.id);
  assert.equal(m.state.playCall.stage, "setting");
  assert.equal(m.state.awayPlayCall.stage, "ready");
  assert.ok(m.state.ball.holder);
  m.state.shotClock = 0.001;
  m.update(1 / 60);
  until(m, (s) => s.phase === "live", 70);
  const guestGuard = m.state.players.find((p) => p.id === m.state.awayControlled);
  const position = [guestGuard.x, guestGuard.z];
  // An idle guest stays still even if the host's controller is active.
  ticks(m, 80, { x: 0.4, z: -0.2 });
  assert.deepEqual([guestGuard.x, guestGuard.z], position);
  m.update(1 / 60, { pass: true, screen: true }, { screen: true });
  assert.equal(m.state.awayPlayCall.stage, "setting");
  assert.equal(m.state.playCall.stage, "used");
  assert.equal(m.state.ball.holder, guestGuard.id);
  m.update(1 / 120, {}, { pass: true, z: 0.9 });
  m.update(1 / 120, {}, { z: 0.9 });
  assert.notEqual(m.state.awayControlled, guestGuard.id);
  assert.equal(m.state.lastEvent.type, "pass");
  assert.equal(m.state.lastEvent.team, 1);
  until(m, (s) => s.ball.holder === s.awayControlled, 80);
  assert.equal(m.state.chemistry[1].value, 8);
  assert.equal(m.state.chemistry[0].value, 0);
});

test("away shot pressure, shot guide, score, stats and events appear in the guest's court coordinates", () => {
  const m = fixture({ multiplayer: true, seed: 1 });
  const s = m.state;
  s.shotClock = 0.001;
  m.update(1 / 60);
  until(m, (s) => s.phase === "live", 70);
  const shooter = s.players.find((p) => p.id === s.ball.holder);
  shooter.x = -8.8;
  shooter.z = 1.2;
  for (const p of s.players.filter((p) => p.team === 0)) {
    p.x = 9;
    p.z = -3;
  }
  const power = pullShotGuide(shooter).target;
  const aimAtHoop = aimShotGuide(shooter, { power, aim: 0 }).idealAim;
  for (let i = 0; i < 32; i++)
    m.update(1 / 60, i % 2 ? {} : aim, { pullShot: { phase: "aim", power, aim: aimAtHoop } });
  const guest = viewForSide(s, 1);
  assert.equal(guest.possession, 0);
  assert.equal(guest.controlled, s.ball.holder);
  assert.equal(guest.teams[0], s.teams[1]);
  assert.equal(guest.playCall, s.awayPlayCall);
  assert.deepEqual(
    guest.players.map((p) => p.id),
    s.players.map((p) => p.id),
  );
  assert.deepEqual(
    guest.players.map((p) => [p.team, p.x, p.z, p.vx, p.vz, p.heading]),
    s.players.map((p) => [1 - p.team, -p.x, -p.z, -p.vx, -p.vz, p.heading + Math.PI]),
  );
  assert.equal(guest.ball.x, -s.ball.x);
  assert.equal(guest.ball.z, -s.ball.z);
  assert.ok(guest.shotPressure.remaining < guest.shotPressure.limit);
  assert.equal(guest.shotGuide.releaseX, -s.shotGuide.releaseX);
  assert.equal(guest.shotGuide.targetZ, -s.shotGuide.targetZ);
  m.update(1 / 120, release, { pullShot: { phase: "release", power, aim: aimAtHoop } });
  m.update(1 / 120);
  assert.equal(viewForSide(s, 1).shotFeedback.text, "On target");
  assert.equal(s.shotFeedback, null);
  until(m, (s) => s.lastEvent.type === "score", 90);
  assert.deepEqual(s.score, [0, 2]);
  const result = viewForSide(s, 1);
  assert.deepEqual(result.score, [2, 0]);
  assert.equal(result.events.at(-1).team, 0);
  assert.equal(result.lastEvent.playerId, shooter.id);
  assert.equal(result.teamStats[0].points, 2);
  assert.equal(s.events.at(-1).team, 1);
});

test("an away-side overhold gives the host the ball and displays the warning on the guest", () => {
  const m = fixture({ multiplayer: true });
  m.state.shotClock = 0.001;
  m.update(1 / 60);
  until(m, (s) => s.phase === "live", 70);
  const shooter = m.state.players.find((p) => p.id === m.state.awayControlled);
  const defender = controlled(m);
  defender.x = shooter.x - 1.1;
  defender.z = shooter.z;
  for (let i = 0; i < 90; i++) m.update(1 / 60, {}, aim);
  assert.ok(viewForSide(m.state, 1).shotPressure.warning);
  for (let i = 0; i < 6; i++) m.update(1 / 60, {}, aim);
  assert.equal(m.state.ball.holder, defender.id);
  assert.equal(m.state.teamStats[1].turnovers, 1);
  assert.equal(viewForSide(m.state, 1).shotFeedback.text, "Held too long · stripped");
});

function shootingTrial(
  seed,
  {
    gap = 5,
    hold = 35,
    rating = 76,
    power = 0.62,
    aim = 0,
    x = 5.4,
    keyboard = false,
    practice = false,
    difficulty = "medium",
  } = {},
) {
  const home = makeTeam("Backspin");
  home.players[0].shoot = home.players[0].finish = rating;
  const m = fixture({
    home,
    seed,
    difficulty,
    multiplayer: !practice,
    ...(practice ? { practiceSpot: { x, z: 0 } } : {}),
  });
  const p = controlled(m);
  p.x = x;
  p.z = 0;
  for (const d of m.state.players.filter((p) => p.team === 1)) {
    d.x = -11;
    d.z = -5;
  }
  const defender = guardAt(m, 0);
  defender.z += gap;
  const stroke = { power, aim, kind: shotMode(p) };
  ticks(m, hold, keyboard ? { shoot: true } : { pullShot: { phase: "aim", ...stroke } });
  ticks(m, 1, keyboard ? {} : { pullShot: { phase: "release", ...stroke } });
  assert.equal(m.state.teamStats[0].fga, 1);
  until(m, (s) => withEvent(s, "score") || withEvent(s, "miss"), 110);
  return m.state.teamStats[0].fgm;
}

test("open jumpers and dunks track each difficulty across swipe lengths, speeds, ratings and input methods", (t) => {
  for (const value of [undefined, null, {}, ["hard"], "toString", "expert"]) {
    assert.equal(normalizeDifficulty(value), "medium");
    assert.equal(fixture({ difficulty: value }).state.difficulty, "medium");
  }
  const attempts = 1000;
  for (const [difficulty, target] of Object.entries(DIFFICULTIES)) {
    for (const mode of ["jump", "dunk"]) {
      let makes = 0;
      for (let i = 0; i < attempts; i++) {
        const keyboard = i % 5 === 0;
        makes += shootingTrial(i + 1 + (mode === "dunk" ? attempts : 0), {
          difficulty,
          x: mode === "dunk" ? [10.4, 11.3, 12][i % 3] : [5.1, 5.6, 7, 9.5][i % 4],
          rating: [58, 71, 78, 83, 89][i % 5],
          power: [0.28, 0.38, 0.55, 0.8, 0.96, 1][i % 6],
          aim: (mode === "dunk" ? 0.65 : 0.025) * ((i % 5) - 2),
          hold: Math.max(keyboard ? 1 : 0, [0, 2, 6, 12, 22, 34, 48][i % 7]),
          practice: i % 2 === 0,
          keyboard,
        });
      }
      t.diagnostic(difficulty + " " + mode + ": " + makes + " / " + attempts);
      assert.ok(Math.abs(makes / attempts - target) < 0.035);
    }
  }
});

test("defense, very deep shots and poor direction cost makes while natural quick releases keep their odds", () => {
  function makes(options) {
    let count = 0;
    for (let seed = 1; seed <= 160; seed++) count += shootingTrial(seed, options);
    return count;
  }
  const open = makes({}),
    rushed = makes({ hold: 3 }),
    smothered = makes({ gap: 0.6 }),
    wide = makes({ aim: 1 }),
    scrub = makes({ rating: 50 }),
    specialist = makes({ rating: 94 }),
    deep = makes({ x: 0.7 }),
    keyboard = makes({ keyboard: true });
  assert.equal(open, rushed);
  assert.equal(open, keyboard);
  assert.ok(open - smothered > 16 && open - wide > 30);
  assert.ok(specialist - scrub > 6 && open - deep > 15);
});

function dunkAttempt(power, side, hold = 27, seed = 1) {
  const m = fixture({ seed, practiceSpot: { x: 11, z: 0.2 } });
  const p = controlled(m);
  const pull = { kind: "dunk", aim: side, power };
  ticks(m, hold, { pullShot: { ...pull, phase: "aim" } });
  const cue = m.state.releaseCue;
  if (hold) {
    const expected = releaseCueFor(p, "dunk", hold / 60);
    assert.equal(cue.phase, expected.phase);
    assert.ok(Math.abs(cue.progress - expected.progress) < 1e-10);
  }
  assert.equal(m.state.shotGuide, null);
  ticks(m, 1, { pullShot: { ...pull, phase: "release" } });
  const shot = m.state.lastEvent;
  assert.equal(shot.method, "dunk");
  const anim = p.anim;
  ticks(m, 9);
  const mid = { ...m.state.ball };
  until(m, (s) => s.phase === "practiceResult", 40);
  return { m, shot, anim, mid };
}

test("the rim gather selects three distinct finish animations, transfers the ball and can miss", () => {
  const power = dunkAttempt(0.4, 0, 0),
    overhand = dunkAttempt(0.94, 0, 1),
    reverse = dunkAttempt(0.4, 0.6, 2);
  for (const [attempt, style, anim] of [
    [power, "power", "dunkPower"],
    [overhand, "tomahawk", "dunkTomahawk"],
    [reverse, "reverse", "dunkReverse"],
  ]) {
    assert.equal(attempt.shot.dunkStyle, style);
    assert.equal(attempt.shot.release, "Strong takeoff");
    assert.equal(attempt.anim, anim);
    assert.equal(attempt.shot.points, 2);
    assert.equal(attempt.m.state.lastEvent.dunkStyle, style);
    const p = controlled(attempt.m);
    assert.ok(Math.abs(Math.hypot(12.4 - p.x, p.z) - 0.42) < 1e-9);
    assert.equal(p.fga, 1);
    assert.equal(attempt.m.state.score[0], p.fgm * 2);
  }
  assert.ok(overhand.mid.y > power.mid.y && power.mid.y > reverse.mid.y);
  assert.ok(Math.abs(power.mid.z - reverse.mid.z) > 0.3);
});

test("rim input cannot arm outside the paint, switch modes mid-draw, fire after cancel or ignore a block", () => {
  const m = fixture({ multiplayer: true }),
    s = m.state,
    p = controlled(m),
    d = guardAt(m, 4);
  const dunk = (phase) => ({ pullShot: { kind: "dunk", phase, power: 0.93, aim: 0 } });
  assert.equal(shotMode(p), "jump");
  ticks(m, 5, dunk("aim"));
  p.x = 11;
  p.z = 0;
  ticks(m, 1, dunk("release"));
  assert.equal(p.fga, 0);
  ticks(m, 1);
  ticks(m, 15, dunk("aim"));
  assert.equal(s.releaseCue.mode, "dunk");
  ticks(m, 1);
  assert.equal(s.releaseCue, null);
  assert.equal(p.fga, 0);
  ticks(m, 6, { shoot: true });
  ticks(m, 1, { cancelShot: true });
  assert.equal(p.fga, 0);
  ticks(m, 25, { shoot: true });
  ticks(m, 1, { sprint: true });
  assert.equal(p.fga, 1);
  assert.equal(s.lastEvent.dunkStyle, "tomahawk");
  d.x = p.x + 0.31;
  d.z = p.z;
  m.update(1 / 60, {}, { contest: true });
  until(m, (s) => withEvent(s, "block"), 90);
  assert.equal(p.fgm, 0);
  assert.equal(d.blocks, 1);
});

test("a guest can plant, reverse dunk, and see the same release in its own court coordinates", () => {
  const m = fixture({ multiplayer: true }),
    s = m.state;
  s.shotClock = 0.001;
  ticks(m, 1);
  until(m, (s) => s.phase === "live", 80);
  const p = s.players.find((p) => p.id === s.ball.holder);
  p.x = -11.1;
  p.z = -0.6;
  for (const d of s.players.filter((p) => p.team === 0)) {
    d.x = 7;
    d.z = 6;
  }
  const input = { kind: "dunk", power: 0.84, aim: -0.7 };
  for (let i = 0; i < 27; i++) m.update(1 / 60, {}, { pullShot: { ...input, phase: "aim" } });
  const guest = viewForSide(s, 1);
  assert.equal(guest.releaseCue.phase, "set");
  assert.equal(shotMode(guest.players.find((p) => p.id === guest.controlled)), "dunk");
  m.update(1 / 60, {}, { pullShot: { ...input, phase: "release" } });
  assert.equal(s.lastEvent.team, 1);
  assert.equal(viewForSide(s, 1).lastEvent.dunkStyle, "reverse");
  assert.equal(s.teamStats[1].fga, 1);
});

test("same-tick human contests use the same block rule at either basket", () => {
  function blocks(side, range) {
    let total = 0;
    for (let seed = 1; seed <= 120; seed++) {
      const m = fixture({ multiplayer: true, seed }),
        s = m.state;
      if (side === 1) {
        s.shotClock = 0.001;
        ticks(m, 1);
        until(m, (s) => s.phase === "live", 80);
      }
      const p = s.players.find((p) => p.id === s.ball.holder),
        sign = side === 0 ? 1 : -1;
      p.x = sign * (12.4 - range);
      p.z = 0;
      for (const a of s.players.filter((a) => a.team !== side)) {
        a.x = -6 * sign;
        a.z = 6;
      }
      const defender = s.players.find(
        (p) => p.id === (side === 0 ? s.awayControlled : s.controlled),
      );
      defender.x = p.x + 0.55 * sign;
      defender.z = p.z;
      const pull =
        range < 2
          ? { kind: "dunk", power: 0.83, aim: 0 }
          : { power: pullShotGuide(p).target, aim: 0 };
      function step(phase, d = {}) {
        const a = { pullShot: { ...pull, phase } };
        m.update(1 / 60, side === 0 ? a : d, side === 1 ? a : d);
      }
      for (let i = 0; i < 28; i++) step("aim");
      step("release", { contest: true });
      until(m, (s) => s.events.some((e) => ["score", "miss", "block"].includes(e.type)), 100);
      total += defender.blocks;
    }
    return total;
  }
  for (const range of [1.15, 6.8]) {
    const home = blocks(0, range),
      away = blocks(1, range);
    assert.ok(home > 32 && home < 108 && away > 32 && away < 108);
    assert.ok(Math.abs(home - away) < 23);
  }
});

test("a wing jumper can be steered through both sides of the rim before releasing the final line", () => {
  const spot = { x: 5.5, z: 4.3 };
  for (const z of [-spot.z, spot.z]) {
    const m = fixture({ practiceSpot: { ...spot, z } });
    const p = controlled(m);
    const aim = (input) => {
      ticks(m, 1, { pullShot: { phase: "aim", power: 0.52, aim: input } });
      return m.state.shotGuide;
    };
    const neutral = aim(0);
    assert.equal(Math.sign(neutral.targetZ), Math.sign(z));
    assert.equal(neutral.aimGrade, "edge");
    const target = neutral.idealAim;
    const center = aim(target);
    assert.equal(center.aimGrade, "center");
    assert.deepEqual([center.targetX, center.targetZ], [12.4, 0]);
    const slight = aim(target + 0.02);
    assert.ok(slight.targetZ > center.targetZ && slight.targetZ < 0.13);
    // The guide moves even while the line remains within central tolerance.
    assert.equal(slight.aimGrade, "center");
    const wide = aim(Math.sign(z));
    assert.equal(wide.aimGrade, "wide");
    ticks(m, 1, { pullShot: { phase: "release", power: 0.52, aim: target } });
    assert.equal(m.state.lastEvent.aimGrade, "center", "pointerup carries the final correction");
    assert.equal(m.state.lastEvent.aimError, 0);
    const opponentView = aimShotGuide({ ...p, x: -p.x, z: -p.z, team: 1 }, { power: 0.52, aim: 0 });
    assert.equal(opponentView.idealAim, neutral.idealAim);
    assert.equal(opponentView.targetZ, -neutral.targetZ);
  }
});

test("keyboard aim can adjust a stationary jumper and carries the same target into release", () => {
  const m = fixture({ practiceSpot: { x: 5.5, z: 4.3 } });
  const p = controlled(m);
  ticks(m, 1, { shoot: true });
  assert.equal(m.state.shotGuide.aimGrade, "edge");
  ticks(m, 10, { shoot: true, z: -1 });
  const preview = m.state.shotGuide;
  assert.equal(preview.aimGrade, "center");
  assert.equal(p.z, 4.3);
  ticks(m, 2, { shoot: true });
  assert.equal(m.state.shotGuide.aimError, preview.aimError);
  ticks(m, 1);
  assert.equal(m.state.lastEvent.method, "key");
  assert.equal(m.state.lastEvent.aimGrade, "center");
  assert.equal(m.state.lastEvent.aimError, preview.aimError);
});

test("visible aim alignment drives open jumper conversion across independent seeds", (t) => {
  for (const [difficulty, target] of Object.entries(DIFFICULTIES)) {
    const counts = [];
    for (const aim of [0, 0.26, 0.82]) {
      let makes = 0;
      for (let seed = 1; seed <= 500; seed++)
        makes += shootingTrial(seed, { difficulty, aim, practice: true, hold: 1 });
      counts.push(makes);
    }
    t.diagnostic(difficulty + " open center, edge and wide makes per 500: " + counts.join(", "));
    assert.ok(Math.abs(counts[0] / 500 - target) < 0.05);
    assert.ok(counts[1] > 0 && counts[0] - counts[1] > 65);
    assert.equal(counts[2], 0);
  }
});
