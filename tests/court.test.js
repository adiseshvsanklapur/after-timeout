import test from "node:test";
import assert from "node:assert/strict";
import { createCourtCamera, presentationBall, trackPossession } from "../src/arena.js";
import { BALL_RADIUS } from "../src/engine.js";
import { drawCourtLines } from "../src/court.js";
import { createLastLook, lastLookFixture } from "../src/last-look.js";

test("Last Look starts keep the ball, guard and basket out of the controls on either wing", () => {
  for (let i = 0; i < 35; i++) {
    const day = new Date(Date.UTC(2026, 11, 18 + i)).toISOString().slice(0, 10);
    const { state } = createLastLook(lastLookFixture(day));
    const focus = trackPossession(state, null, 0);
    const guard = state.players.find(p => p.id === state.controlled);
    const { ball } = state;
    for (const [w, h] of [[320, 568], [390, 844], [768, 1024], [1024, 780]]) {
      for (const high of [false, true]) {
        const P = createCourtCamera(w, h, focus, 1, high);
        for (const pos of [P(12.4, 3.05, 0), P(guard.x, 0, guard.z), P(ball.x, ball.y, ball.z)]) {
          assert.ok(pos.x > w * .09 && pos.x < w * .91, day + " horizontal clearance");
          assert.ok(pos.y > h * .16 && pos.y < h * .76, day + " vertical clearance");
        }
      }
    }
  }
});

test("the three-point guide traces the attacking arc and corners for this possession only", () => {
  // Project directly into court metres to check the actual painted polygons.
  function lines(needThree) {
    const polygons = [];
    const ctx = {
      beginPath() { polygons.push([]); },
      lineTo(x, z) { polygons.at(-1).push([x, z]); },
      closePath() {},
      fill() {},
    };
    drawCourtLines(ctx, (x, y, z) => ({ x, y: z, depth: 2 }), needThree);
    return polygons;
  }
  const court = lines(false);
  const normal = new Set(court.map(p => JSON.stringify(p)));
  const guide = lines(true).filter(p => !normal.has(JSON.stringify(p))).flat();
  assert.deepEqual(lines(false), court);
  assert.ok(guide.some(([x, z]) => Math.abs(x - 5.65) < .1 && Math.abs(z) < .2));
  for (const side of [-1, 1]) {
    assert.ok(guide.some(([x, z]) => x > 13.9 && z * side > 6.5));
  }
  for (const [x, z] of guide) {
    const corner = 12.4 - Math.sqrt(6.75 ** 2 - 6.6 ** 2);
    const distance = x > corner ? Math.abs(z) - 6.6 : Math.hypot(12.4 - x, z) - 6.75;
    assert.ok(Math.abs(distance) < .08, "guide must stay within the width of the stripe");
  }
});

test("the final shot clears the net or caroms away during Last Look’s result hold", () => {
  const state = {
    phase: "lastLookResult",
    elapsed: 1,
    ball: { x: 12.4, y: 3.05, z: 0, holder: null },
    lastEvent: { type: "score", time: 1 },
  };
  const original = structuredClone(state);
  assert.deepEqual(presentationBall(state, 1), state.ball);
  assert.ok(presentationBall(state, 1.25).y < 2.6);
  const impact = (Math.sqrt(1.3 ** 2 + 19.6 * (3.05 - BALL_RADIUS)) - 1.3) / 9.8;
  assert.ok(Math.abs(presentationBall(state, 1 + impact).y - BALL_RADIUS) < 1e-8);
  assert.ok(presentationBall(state, 1.9).y > BALL_RADIUS);
  assert.deepEqual(state, original);

  const miss = { ...state, ball: { ...state.ball, z: -.24 }, lastEvent: { type: "miss", time: 1 } };
  const carom = presentationBall(miss, 1.1);
  assert.ok(carom.z < miss.ball.z && carom.y > miss.ball.y);
  const short = { ...state, lastEvent: { type: "miss", airball: true, time: 1 } };
  assert.ok(presentationBall(short, 1.1).y < short.ball.y);
  const live = { ...state, phase: "live" };
  assert.equal(presentationBall(live, 1.25), live.ball);
});
