import assert from "node:assert/strict";
import test from "node:test";
import { createMatch, viewForSide } from "../src/engine.js";
import { TEAMS } from "../src/franchise.js";
import { applyCourt, courtPacket } from "../src/friend-match.js";
import { clockReading, createClockDisplay, createClockSignals, periodName } from "../src/game-clock.js";

const step = 1 / 60;
const match = (options = {}) => createMatch({
  home: TEAMS[0], away: TEAMS[1], seed: 42, multiplayer: true, quarterSeconds: 45, ...options,
});
function openLane(s) {
  Object.assign(s.players.find(p => p.id === s.ball.holder), { x: 11.3, z: 0 });
  for (const p of s.players.filter(p => p.team === 1)) Object.assign(p, { x: -10, z: -5 });
}

test("both screens count five beats and one horn per quarter and overtime, even on repeated snapshots", () => {
  const fixture = { quarters: 2, quarterSeconds: 6 };
  const host = match(fixture), s = host.state;
  const guest = viewForSide(match(fixture).state, 1);
  const cues = createClockSignals(), heard = [], breaks = [];
  for (let tick = 0; tick < 2000 && s.quarter < 4; tick++) {
    host.update(step);
    if (tick % 3) continue;
    const packet = courtPacket(viewForSide(s, 1), guest.lastEvent?.id ?? 0);
    assert.ok(applyCourt(guest, JSON.parse(JSON.stringify(packet))));
    const read = clockReading(guest);
    assert.equal(read.key, clockReading(s).key);
    const cue = cues(guest, read);
    assert.equal(cues(guest, read), "", "same frame cannot replay a cue");
    if (cue === "tick") heard.push(read.digit);
    if (cue === "horn") {
      assert.equal(read.digit, 0);
      breaks.push([read.breakTitle, read.next]);
    }
  }
  assert.deepEqual(heard, Array(3).fill([5, 4, 3, 2, 1]).flat());
  assert.deepEqual(breaks, [
    ["End of Q1", "Quarter 2"], ["Tied at the horn", "Overtime"], ["Tied at the horn", "Overtime 2"],
  ]);
  assert.equal(periodName(s), "OT2");
  assert.equal(s.seconds, 15);
  assert.equal(clockReading(s).clock, "");
});

test("the shot timer runs through a pass, shows zero during the violation and resets for the inbound", () => {
  const game = match(), s = game.state, cues = createClockSignals(), heard = [];
  s.shotClock = 5.01;
  assert.equal(clockReading(s).clock, "");
  for (let i = 0; i < 310 && s.phase === "live"; i++) {
    game.update(step, i === 0 ? { pass: true, z: 1 } : {});
    if (i === 0) {
      assert.equal(s.ball.holder, null);
      assert.equal(s.lastEvent.type, "pass");
    }
    const read = clockReading(s);
    assert.equal(read.clock, "shot");
    if (cues(s, read) === "tick") heard.push(read.digit);
  }
  assert.deepEqual(heard, [5, 4, 3, 2, 1]);
  assert.equal(s.phase, "inbound");
  assert.equal(s.shotClock, 24);
  assert.equal(clockReading(s).shotReadout, "0");
  for (let i = 0; i < 60 && s.phase === "inbound"; i++) game.update(step);
  assert.equal(clockReading(s).shotReadout, "24");
  assert.equal(clockReading(s).clock, "");
});

test("period beats take precedence over shot beats, including a frozen inbound", () => {
  const game = match({ start: { seconds: 4.5 } }), s = game.state, cue = createClockSignals();
  s.shotClock = .05;
  const read = clockReading(s);
  assert.equal(read.clock, "game");
  assert.equal(read.digit, 5);
  assert.equal(read.shotReadout, "1");
  assert.equal(cue(s, read), "tick");
  for (let i = 0; i < 60; i++) {
    game.update(step);
    assert.equal(clockReading(s).key, read.key);
    assert.equal(cue(s, clockReading(s)), "");
  }
  assert.equal(s.lastEvent.type, "violation");
  assert.equal(s.phase, "live");
  assert.equal(s.possession, 1);
});

test("a made basket crossing the five-second mark plays the new beat once during the inbound", () => {
  const game = match({ start: { seconds: 5.5 } }), s = game.state, cue = createClockSignals();
  openLane(s);
  game.update(step, { pullShot: { phase: "release", kind: "layup", power: .9, aim: 0 } });
  assert.equal(cue(s, clockReading(s)), "");
  // The next paint follows the score, when the clock has already stopped.
  for (let i = 0; i < 60 && s.phase === "live"; i++) game.update(step);
  assert.equal(s.lastEvent.type, "score");
  assert.equal(s.phase, "inbound");
  assert.equal(clockReading(s).digit, 5);
  assert.equal(cue(s, clockReading(s)), "tick");
  for (let i = 0; i < 60; i++) {
    game.update(step);
    assert.equal(cue(s, clockReading(s)), "");
  }
  assert.equal(s.phase, "live");
});

test("a long gather, an airborne shot and a loose rebound do not fake shot-clock expiry", () => {
  const hold = match();
  openLane(hold.state);
  for (let i = 0; i < 140 && hold.state.phase === "live"; i++) hold.update(step, { shoot: true });
  assert.equal(hold.state.lastEvent.type, "violation");
  assert.equal(clockReading(hold.state).clock, "");
  const miss = match(), s = miss.state;
  openLane(s);
  s.shotClock = 1;
  miss.update(step, { pullShot: { phase: "release", kind: "layup", power: .01, aim: 1 } });
  assert.equal(s.lastEvent.type, "shot");
  assert.equal(clockReading(s).clock, "");
  for (let i = 0; i < 60 && s.lastEvent.type === "shot"; i++) miss.update(step);
  assert.equal(s.lastEvent.type, "miss");
  assert.equal(clockReading(s).shotRunning, false);
  assert.equal(clockReading(s).clock, "");
});

test("a legal shot in flight sounds the horn once at zero, then changes the winner", () => {
  const game = match({ start: { quarter: 4, seconds: .1, homeScore: 79, awayScore: 80 } });
  const s = game.state, cues = createClockSignals();
  openLane(s);
  game.update(step, { pullShot: { phase: "release", kind: "layup", power: .9, aim: 0 } });
  assert.equal(cues(s, clockReading(s)), "tick");
  for (let i = 0; i < 10 && s.seconds > 0; i++) game.update(step);
  assert.equal(s.phase, "live");
  assert.equal(clockReading(s).digit, 0);
  assert.equal(clockReading(s).inAir, true);
  assert.equal(clockReading(s).breakTitle, "");
  assert.equal(cues(s, clockReading(s)), "horn");
  for (let i = 0; i < 60 && s.phase === "live"; i++) {
    game.update(step);
    assert.equal(cues(s, clockReading(s)), "");
  }
  assert.equal(s.phase, "final");
  assert.deepEqual(s.score, [81, 80]);
});

test("reduced motion keeps the visual countdown and accessible label, and reset silences practice", () => {
  const nodes = {}, heard = [];
  const el = id => nodes[id] ??= {
    dataset: {}, style: {}, classList: { toggle() {} },
    setAttribute(key, value) { this[key] = value; },
    animate() { assert.fail("reduced motion should disable the pulse"); },
  };
  const display = createClockDisplay(el, {
    event: e => heard.push(e.type), clockTick: (kind, digit) => heard.push([kind, digit]),
  }, { matches: true });
  const game = match({ start: { seconds: 1 } });
  display.update(game.state);
  assert.equal(el("countdown").hidden, false);
  assert.equal(el("countdown")["aria-label"], "Q1 · 1 second");
  for (let i = 0; i < 60; i++) game.update(step);
  display.update(game.state);
  assert.equal(el("periodBreak").hidden, false);
  assert.equal(el("stage").dataset.horn, "true");
  display.reset();
  for (const type of ["practice", "heat", "rivals", "combine"]) {
    const { state } = match({ type, practiceSpot: { x: 4, z: 0 }, start: { seconds: 1 } });
    assert.equal(clockReading(state), null);
    display.update(state);
  }
  assert.equal(el("countdown").hidden, true);
  assert.equal(el("periodBreak").hidden, true);
  assert.equal(el("stage").dataset.horn, undefined);
  assert.deepEqual(heard, [["game", 1], "period"]);
});
