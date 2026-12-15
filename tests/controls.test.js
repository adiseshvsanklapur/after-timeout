import { strict as assert } from "node:assert";
import test from "node:test";
import { screenToCourt } from "../src/inputs.js";
import { createMatch } from "../src/engine.js";
import { TEAMS } from "../src/franchise.js";

test("up attacks the far hoop and right tracks screen-right on both possessions", () => {
  for (const [team, direction] of [
    [0, 1],
    [1, -1],
  ]) {
    assert.deepEqual(screenToCourt({ x: 0, z: -1, shoot: true }, team), {
      x: direction,
      z: 0,
      shoot: true,
    });
    assert.deepEqual(screenToCourt({ x: 1, z: 0, pass: true }, team), {
      x: 0,
      z: direction,
      pass: true,
    });
  }
});

test("the ball starts on the hip and close finishes use a layup pose", () => {
  const match = createMatch({ home: TEAMS[0], away: TEAMS[1], seed: 73 });
  const s = match.state,
    p = s.players.find((player) => player.id === s.controlled);
  assert.ok(Math.hypot(s.ball.x - p.x, s.ball.z - p.z) > 0.32);
  p.x = 9.5;
  p.z = 0;
  for (let i = 0; i < 12; i++) match.update(1 / 60, { shoot: true });
  const low = s.ball.y;
  for (let i = 0; i < 9; i++) match.update(1 / 60, { shoot: true });
  assert.ok(s.ball.y > low);
  match.update(1 / 60, { shoot: false });
  assert.equal(p.anim, "layup");
  assert.equal(s.ball.holder, null);
  assert.ok(s.ball.y > 2.1);
});
