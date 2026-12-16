import test from "node:test";
import assert from "node:assert/strict";
import { createMatch } from "../src/engine.js";
import { TEAMS } from "../src/franchise.js";

test("a prospect can pass, run off-ball, receive a called pass and defend as the same player", () => {
  const home = TEAMS[0],
    away = TEAMS[1],
    id = "0:" + home.players[0].id;
  const m = createMatch({ home, away, lockedPlayerId: id, seed: 1203, quarterSeconds: 45 });
  const tick = (cmd = {}) => m.update(1 / 60, cmd);
  assert.equal(m.state.ball.holder, id);
  tick({ pass: true, x: 1 });
  for (let i = 0; i < 50 && !m.state.ball.holder; i++) {
    tick({ z: 1 });
    assert.equal(m.state.controlled, id);
  }
  assert.ok(m.state.ball.holder && m.state.ball.holder !== id);
  assert.ok(m.state.players[0].z > 0);
  tick({ pass: true });
  for (let i = 0; i < 50 && !m.state.ball.holder; i++) tick();
  assert.equal(m.state.ball.holder, id);
  for (let i = 0; i < 1700 && m.state.possession === 0; i++) tick();
  assert.equal(m.state.possession, 1);
  tick({ switch: true });
  assert.equal(m.state.controlled, id);
});
