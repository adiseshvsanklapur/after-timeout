import test from "node:test";
import assert from "node:assert/strict";
import { STEP } from "../src/checkpoint.js";
import { shotCenter } from "../src/engine.js";
import { createLastLook, lastLookFixture } from "../src/last-look.js";
import { createLookReplay } from "../src/look-replay.js";

function attempt(date = "2026-12-18") {
  const fixture = lastLookFixture(date);
  const game = createLastLook(fixture), replay = createLookReplay(fixture);
  const tick = (input = {}) => replay.record(input, game.update(STEP, input));
  function shoot() {
    const shooter = game.state.players.find(p => p.id === game.state.ball.holder);
    const pullShot = { phase: "aim", kind: "jump", aim: shotCenter(shooter), power: 0 };
    tick({ pullShot });
    pullShot.power = 0.638;
    tick({ pullShot });
    pullShot.phase = "release";
    tick({ pullShot });
    for (let i = 0; i < 90 && !game.result; i++) tick();
    assert.ok(game.result);
  }
  return { fixture, replay, game, tick, shoot };
}

test("replaying the real controls reproduces movement, gather, flight and final state in either direction", () => {
  const { game, replay, tick, shoot } = attempt();
  const states = [structuredClone(game.state)];
  const input = { x: 0.03141, z: -0.1173 };
  for (let i = 0; i < 12; i++) {
    tick(input);
    states.push(structuredClone(game.state));
    assert.deepEqual(replay.frame(i + 1), states.at(-1));
  }
  input.x = -1;
  shoot();
  assert.ok(game.result.won);
  assert.equal(replay.frame(13).shotPower, 0);
  assert.equal(replay.frame(14).shotPower, 0.638);
  assert.equal(replay.frame(15).lastEvent.type, "shot");
  assert.deepEqual(replay.frame(replay.length), game.state);
  const length = replay.length;
  tick();
  assert.equal(replay.length, length);
  for (const i of [12, 4, 0, 6, 9]) assert.deepEqual(replay.frame(i), states[i]);
  assert.deepEqual(replay.frame(length), game.state);
});

test("returned frames and prefixes share no writable references with the game or future seeks", () => {
  const { fixture, game, replay, tick } = attempt();
  tick({ z: 0.31 });
  const copy = replay.frame(1), prefix = replay.takeover(1);
  copy.players[0].x = 400;
  copy.teams[0].players[0].name = "Edited";
  copy.lastEvent.text = "Edited";
  prefix.controls[0].z = 1;
  fixture.start.formation.offense[0][0] = 400;
  assert.deepEqual(replay.frame(1), game.state);
  assert.equal(replay.frame(0).players[0].x, 5.2);
  assert.deepEqual(replay.takeover(1), { tick: 1, controls: [{ z: 0.31 }] });
  assert.deepEqual(replay.frame(1), game.state);
});

test("a pass rewinds to the previous dribble until the receiver has clean control", () => {
  const { game, tick, replay } = attempt("2026-12-20");
  tick({ x: 0.15 });
  tick({ pass: true });
  assert.equal(game.state.ball.holder, null);
  assert.equal(replay.takeover(2).tick, 1);
  for (let i = 0; i < 40 && !game.state.ball.holder; i++) tick();
  assert.equal(game.state.ball.holder, game.state.controlled);
  assert.equal(replay.takeover(replay.length - 1).tick, 1);
  assert.equal(replay.takeover(replay.length).tick, replay.length);
});

test("a blocked shot can branch into a winning pass without changing the original replay", () => {
  const date = "2026-12-23";
  const start = attempt(date);
  for (let i = 0; i < 4; i++) start.tick({ z: 0.05 });
  start.shoot();
  const { replay } = start;
  assert.equal(start.game.result.reason, "block");
  for (const t of [5, 6, 7, replay.length]) assert.equal(replay.takeover(t).tick, 4);
  const branch = attempt(date);
  for (const control of replay.takeover(replay.length).controls) branch.tick(control);
  assert.deepEqual(branch.game.state, replay.frame(4));
  branch.tick({ pass: true });
  for (let i = 0; i < 40 && !branch.game.state.ball.holder; i++) branch.tick();
  branch.shoot();
  assert.ok(branch.game.result.won && branch.game.result.assisted);
  assert.equal(replay.frame(replay.length).lastEvent.type, "block");
});

test("the opening tick is always available and scrubber values cannot seek beyond recorded play", () => {
  const { replay, game, tick } = attempt();
  const opening = replay.frame(0);
  assert.deepEqual(opening, game.state);
  assert.deepEqual(replay.takeover(20), { tick: 0, controls: [] });
  tick({ x: -0.25 });
  tick({ shoot: true });
  for (const value of [undefined, NaN, Infinity, -Infinity, -1, "1", null]) {
    assert.deepEqual(replay.frame(value), opening);
    assert.equal(replay.takeover(value).tick, 0);
  }
  assert.deepEqual(replay.frame(1.9), replay.frame(1));
  assert.deepEqual(replay.frame(1e9), game.state);
  assert.equal(replay.takeover(1e9).tick, 1);
});
