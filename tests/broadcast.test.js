import test from "node:test";
import assert from "node:assert/strict";
import { broadcastCamera, createBroadcast, deservesCut, entrancePose } from "../src/broadcast.js";
import { createMatch } from "../src/engine.js";
import { runFixture } from "../src/run.js";

const fixture = runFixture(1);
const matchState = () => createMatch(fixture).state;
const shot = { type: "shot", team: 0, playerId: matchState().players[0].id, points: 2 };
function released() {
  const state = matchState();
  state.ball.holder = null;
  state.elapsed = 4;
  return state;
}

test("walk-on poses and camera never alter the live lineup or match clock", () => {
  const b = createBroadcast(),
    state = matchState(),
    original = structuredClone(state);
  b.begin({ ...fixture, rivalry: "Bay rivalry" });
  assert.equal(b.scene.rivalry, "Bay rivalry");
  assert.equal(b.advance(0.25, state), 0);
  const early = entrancePose(state, b.scene);
  assert.notDeepEqual(
    early.players.map((p) => [p.x, p.z]),
    state.players.map((p) => [p.x, p.z]),
  );
  assert.equal(early.ball, null);
  assert.equal(b.advance(0.85, state), 0);
  const later = entrancePose(state, b.scene);
  assert.ok(Math.abs(later.players[0].z) < Math.abs(early.players[0].z));
  assert.deepEqual(state, original);
  assert.equal(b.advance(2, state), 1);
  assert.equal(b.scene, null);
  b.begin(fixture);
  assert.equal(b.scene, null);
});

test("walk-ons and automatic cuts respect reduced motion, head-to-head and drills", () => {
  const b = createBroadcast(),
    state = released();
  for (const type of ["friend", "practice", "rivals", "combine"]) {
    b.begin({ ...fixture, type });
    b.observe({ ...shot, dunk: true }, state);
    assert.equal(b.scene, null, type);
    assert.equal(b.advance(0.25, state), 1);
  }
  b.begin(fixture, { motion: false });
  b.observe({ ...shot, dunk: true }, state);
  assert.equal(b.scene, null);
  b.begin(fixture, { resumed: true });
  assert.equal(b.scene, null);
  b.observe({ ...shot, dunk: true }, state);
  assert.equal(b.scene.kind, "release");
  assert.equal(b.advance(0.25, state), 0.5);
  b.setEnabled(false, fixture.type);
  assert.equal(b.advance(0.25, state), 1);
});

test("a release earns a cut on its basketball stakes, with equal treatment for makes and misses", () => {
  const s = released();
  s.quarter = s.quarters;
  s.seconds = 8;
  s.score = [54, 56];
  for (const made of [true, false]) assert.ok(deservesCut({ ...shot, made }, s));
  s.seconds = 20;
  assert.equal(deservesCut(shot, s), false);
  assert.ok(deservesCut({ ...shot, highlight: "eastbay" }, s));
  assert.equal(deservesCut({ ...shot, dunk: true, team: 1 }, s), false);
  assert.equal(deservesCut({ ...shot, type: "score" }, s), false);
  const b = createBroadcast();
  b.begin(fixture, { resumed: true });
  b.observe({ ...shot, dunk: true }, s);
  assert.equal(b.scene.kind, "release");
  s.lastEvent = { type: "chemistry" };
  assert.equal(b.advance(0.1, s), 0.5);
  b.cancel();
  s.elapsed += 1;
  b.observe({ ...shot, dunk: true }, s);
  assert.equal(b.scene, null);
  s.elapsed += 14;
  b.observe({ ...shot, dunk: true }, s);
  assert.ok(b.scene);
  s.ball.holder = s.players[0].id;
  assert.equal(b.advance(0.01, s), 1);
});

test("portrait and wide free lenses put a live rim in frame from both wings", () => {
  const s = released();
  for (const [w, h] of [
    [320, 568],
    [390, 844],
    [1060, 700],
  ]) {
    for (const z of [-3, 3]) {
      s.ball = { x: 10.3, y: 3.2, z: z * 0.35 };
      const P = broadcastCamera(w, h, s, {
        kind: "release",
        age: 0.4,
        length: 1.4,
        direction: 1,
        shooter: { x: 9, z },
      });
      for (const pos of [P(12.4, 3.05, 0), P(s.ball.x, s.ball.y, s.ball.z)]) {
        assert.ok(pos.depth > 1 && pos.x > 0 && pos.x < w && pos.y > 0 && pos.y < h);
      }
    }
  }
});

test("Open Court goes straight to play and cuts only for a signature release", () => {
  const broadcast = createBroadcast();
  const state = released();
  const eastbay = { ...shot, dunk: true, highlight: "eastbay" };
  broadcast.begin({ ...fixture, type: "practice" });
  assert.equal(broadcast.scene, null);
  broadcast.observe(eastbay, state);
  assert.equal(broadcast.scene, null, "a fixed station stays in the practice camera");
  state.openCourt = true;
  broadcast.observe(shot, state);
  assert.equal(broadcast.scene, null);
  broadcast.observe(eastbay, state);
  assert.equal(broadcast.scene?.kind, "release");
  broadcast.setEnabled(false, "practice");
  assert.equal(broadcast.scene, null);
});
