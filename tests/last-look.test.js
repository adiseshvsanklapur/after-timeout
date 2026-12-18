import test from "node:test";
import assert from "node:assert/strict";
import { createMatch, shotCenter, shotMode } from "../src/engine.js";
import { dailyFixture } from "../src/challenge.js";
import { TEAMS } from "../src/franchise.js";
import { createLastLook, lastLookFixture } from "../src/last-look.js";

const day = (n = 0) => new Date(Date.UTC(2026, 11, 18 + n)).toISOString().slice(0, 10);
const look = (n = 0) => createLastLook(lastLookFixture(day(n)));
const tick = 1 / 60;
function advance(game, count, input) {
  for (let i = 0; i < count; i++) game.update(tick, input);
}
function pass(game, direction = {}) {
  game.update(tick, { pass: true, ...direction });
  for (let n = 0; n < 40 && !game.state.ball.holder && !game.result; n++) game.update(tick);
  assert.ok(game.state.ball.holder, "pass did not reach its target");
}
function screen(game) {
  const { state } = game;
  assert.equal(state.players[5].tightOn, state.controlled);
  assert.equal(state.players[5].anim, "block");
  game.update(tick, { screen: true });
  for (let n = 0; n < 160 && !game.result && state.lastEvent.type !== "screen"; n++) game.update(tick);
  assert.equal(state.lastEvent.type, "screen");
  assert.equal(state.players[5].tightOn, undefined);
}
function stroke(game, { power, kind, aim, gather = 30 } = {}) {
  const p = game.state.players.find((player) => player.id === game.state.ball.holder);
  kind ??= shotMode(p);
  aim ??= shotCenter(p, kind);
  power ??= kind === "dunk" ? 0.82 : 0.638;
  for (let i = 0; i < gather; i++) {
    game.update(tick, { pullShot: { phase: "aim", power: i / gather * power, kind, aim } });
  }
  game.update(tick, { pullShot: { phase: "release", power, kind, aim } });
}
function resolve(game) {
  for (let i = 0; i < 8 && !game.result; i++) game.update(0.25);
  assert.ok(game.result);
  assert.equal(game.state.phase, "lastLookResult");
  assert.equal(game.state.quarter, 4);
  assert.ok(!game.state.events.some((e) => ["period", "rebound", "final"].includes(e.type)));
  return game.result;
}

test("each UTC date has one repeatable half-court set independent of ranked Comeback", () => {
  const first = lastLookFixture(day());
  assert.equal(first.number, 1);
  assert.equal(first.title, "Top of the Key");
  assert.equal(first.start.formation.press, false);
  assert.deepEqual(first, lastLookFixture(day()));
  assert.throws(() => lastLookFixture("2027-02-29"), RangeError);
  const ranked = dailyFixture(day(), TEAMS);
  assert.equal(ranked.start.seconds, 45);
  assert.equal(createMatch(ranked).state.players[0].x, -1.5);
  assert.equal(createMatch({ ...first, type: "daily" }).state.players[0].x, -1.5);
  assert.equal(createLastLook({ ...first, difficulty: "easy" }).state.difficulty, "medium");
  const week = new Set();
  for (let i = 0; i < 7; i++) week.add(lastLookFixture(day(i)).title);
  assert.equal(week.size, 7);
  assert.notEqual(lastLookFixture(day(7)).title, first.title);
});

test("a full year of daily positions can be beaten with normal movement, passing and shooting", () => {
  for (let i = 0; i < 365; i++) {
    const fixture = lastLookFixture(day(i));
    const game = createLastLook(fixture), { state } = game;
    assert.equal(fixture.number, i + 1);
    assert.ok([2, 3].includes(fixture.need));
    assert.equal(state.score[1] - state.score[0], fixture.need - 1);
    assert.ok(state.seconds >= 5 && state.seconds <= 8);
    assert.equal(state.players.length, 10);
    assert.ok(state.players.every(p => p.x > 0 && p.x < 14 && Math.abs(p.z) < 7.1));
    const guard = state.players[0];
    assert.ok(Math.hypot(guard.x - state.ball.x, guard.z - state.ball.z) < 0.5);
    assert.ok(Math.hypot(12.4 - guard.x, guard.z) < 8);
    if (fixture.start.formation.press) screen(game);
    else if (fixture.title === "Kick Out") pass(game);
    else if (fixture.title === "Step Back") advance(game, 17, { x: -1 });
    stroke(game);
    assert.equal(game.result, null);
    const result = resolve(game);
    assert.equal(result.won, true, fixture.dateKey);
    assert.equal(result.reason, "score");
    assert.equal(result.points, fixture.need);
    assert.equal(result.assisted, fixture.title === "Kick Out");
    assert.equal(result.passes, result.assisted ? 1 : 0);
    assert.equal(state.teamStats[0].fga, 1);
  }
});

test("a made two down two ties the score and ends the attempt without overtime", () => {
  const game = look(2);
  stroke(game);
  const result = resolve(game);
  assert.equal(result.reason, "short");
  assert.equal(result.won, false);
  assert.equal(result.points, 2);
  assert.equal(game.state.score[0], game.state.score[1]);
  const snapshot = structuredClone(game.state);
  advance(game, 600, { shoot: true, pass: true, x: 1 });
  assert.equal(result, game.result);
  assert.deepEqual(game.state, snapshot);
});

test("every set also supports earning Playmaker with a clean catch-and-shoot", () => {
  for (let i = 0; i < 365; i++) {
    const fixture = lastLookFixture(day(i)), game = createLastLook(fixture);
    // Both of these sets have a tempting receiver inside the arc.
    if (fixture.title === "Corner Pocket") pass(game, { x: -1 });
    else if (fixture.title === "Step Back") pass(game, { z: Math.sign(game.state.players[0].z) });
    else pass(game);
    stroke(game);
    const result = resolve(game);
    assert.ok(result.won && result.assisted, fixture.dateKey);
    assert.equal(result.passes, 1);
  }
});

test("a hand in the guard’s face blocks a centered release, and a screen changes the read", () => {
  const blocked = look(5);
  assert.equal(blocked.state.players[5].tightOn, blocked.state.controlled);
  stroke(blocked);
  assert.equal(resolve(blocked).reason, "block");
  const screened = look(5);
  screen(screened);
  stroke(screened);
  assert.equal(resolve(screened).points, 2);
  const openWing = look(5);
  pass(openWing);
  stroke(openWing);
  assert.ok(resolve(openWing).assisted);
});

test("Step Back punishes an automatic inside pass but accepts a directed pass on either wing", () => {
  for (const z of [0, -1, 1]) {
    const game = look(6);
    pass(game, { z });
    stroke(game);
    const result = resolve(game);
    assert.equal(result.reason, z ? "score" : "short");
    assert.equal(result.points, z ? 3 : 2);
  }
});

test("the same half-second shot and unsteered pass cannot solve every daily read", () => {
  const closeouts = new Set();
  let standing = 0, automaticPass = 0;
  for (let i = 0; i < 365; i++) {
    const fixture = lastLookFixture(day(i));
    if (fixture.start.formation.press) {
      closeouts.add(fixture.title);
      assert.deepEqual(fixture, lastLookFixture(day(i)));
    }
    for (const passing of [false, true]) {
      const game = createLastLook(fixture);
      if (passing) {
        game.update(tick, { pass: true });
        for (let n = 0; n < 40 && !game.state.ball.holder && !game.result; n++) game.update(tick);
        if (game.result) continue;
      }
      const p = game.state.players.find(player => player.id === game.state.ball.holder);
      stroke(game, { kind: shotMode(p) === "dunk" ? "layup" : "jump", power: 0.5 / 0.78 });
      const result = resolve(game);
      if (!passing && fixture.start.formation.press) assert.equal(result.reason, "block");
      if (result.won) passing ? automaticPass++ : standing++;
    }
  }
  assert.deepEqual(closeouts, new Set(["Top of the Key", "At the Elbow", "Short Corner", "Corner Pocket"]));
  assert.equal(standing, 163);
  assert.equal(automaticPass, 260);
});

test("the last legal release plays through the horn, while a late shot gets no attempt", () => {
  const f = lastLookFixture(day());
  f.start.seconds = 0.5;
  const game = createLastLook(f);
  stroke(game, { gather: 29 });
  assert.equal(game.state.seconds, 0);
  assert.equal(game.result, null);
  assert.equal(resolve(game).secondsLeft, 0);
  assert.equal(game.result.won, true);
  const early = createLastLook(f);
  stroke(early, { gather: 14 });
  assert.equal(resolve(early).secondsLeft, 0.25);
  const late = createLastLook(f);
  advance(late, 30);
  late.update(tick, { pullShot: { phase: "release", kind: "jump", power: 0.64, aim: 0 } });
  assert.equal(late.result.reason, "clock");
  assert.equal(late.result.kind, null);
  assert.equal(late.state.teamStats[0].fga, 0);
});

test("off-line shots, short strokes and blocks carry distinct feedback without rebounds", () => {
  for (const [input, feedback] of [[{ aim: 0.8 }, "Right of rim"], [{ power: 0.2 }, "Short"]]) {
    const game = look();
    stroke(game, input);
    const result = resolve(game);
    assert.equal(result.reason, "miss");
    assert.equal(result.release, feedback);
    assert.equal(result.points, 0);
    assert.equal(result.range, 7.2);
  }
  const game = look();
  const guard = game.state.players[0], defender = game.state.players[5];
  Object.assign(defender, { x: guard.x + 0.8, z: guard.z, anim: "block", actionTimer: 0.5, actionDuration: 0.57 });
  stroke(game, { gather: 0 });
  assert.equal(resolve(game).reason, "block");
  assert.equal(game.state.teamStats[1].blocks, 1);
});

test("interceptions, strips and expired gathers end possession without counting a completed pass", () => {
  const pick = look(1);
  pick.update(0.25, { pass: true, x: -1 });
  assert.equal(pick.state.lastEvent.interception, true);
  assert.equal(pick.result.reason, "turnover");
  assert.equal(pick.result.passes, 0);
  assert.equal(pick.state.teamStats[1].steals, 1);
  const strip = look();
  advance(strip, 130, { pullShot: { phase: "aim", kind: "jump", power: 0.3, aim: 0 } });
  assert.equal(strip.result.reason, "turnover");
  assert.equal(strip.result.passes, 0);
  assert.equal(strip.state.lastEvent.type, "steal");
  const held = look();
  for (const p of held.state.players) if (p.team === 1) p.x = -12;
  advance(held, 130, { pullShot: { phase: "aim", kind: "jump", power: 0.3, aim: 0 } });
  assert.equal(held.result.reason, "turnover");
  assert.equal(held.state.lastEvent.type, "violation");
});

test("a player can finish at the rim either way, or step out for three on a two-point day", () => {
  for (const kind of ["layup", "dunk"]) {
    const game = look(1);
    stroke(game, { kind });
    const result = resolve(game);
    assert.equal(result.kind, kind);
    assert.equal(result.points, 2);
    assert.equal(result.won, true);
  }
  const game = look(1);
  advance(game, 56, { x: -1 });
  stroke(game);
  assert.equal(resolve(game).points, 3);
});

test("identical inputs produce identical outcomes even with grouped frame updates", () => {
  const fast = look(), slow = look();
  advance(fast, 35, { shoot: true });
  for (let i = 0; i < 7; i++) slow.update(tick * 5, { shoot: true });
  advance(fast, 70);
  for (let i = 0; i < 14; i++) slow.update(tick * 5);
  assert.equal(fast.result.won, true);
  assert.deepEqual(fast.result, slow.result);
  assert.deepEqual(fast.state, slow.state);
});
