import test from "node:test";
import assert from "node:assert/strict";
import { createCourtCamera, projectShotGuide, trackPossession } from "../src/arena.js";

test("the downcourt lens keeps the dribbler and attacking rim in frame on either end", () => {
  for (const [w, h] of [
    [390, 740],
    [844, 390],
    [1280, 720],
    [350, 240],
  ]) {
    for (const high of [false, true]) {
      for (const dir of [-1, 1]) {
        for (const x of [-11, -1.5, 6, 12.8]) {
          for (const z of [-7, 0, 7]) {
            const focus = { x: x * dir, z: z * dir };
            const project = createCourtCamera(w, h, focus, dir, high);
            const player = project(focus.x, 0, focus.z);
            const head = project(focus.x, 1.8, focus.z);
            const rim = project(12.4 * dir, 3.05, 0);
            const forward = project(focus.x + dir, 0, focus.z);
            const right = project(focus.x, 0, focus.z + dir);
            for (const p of [player, head, rim]) {
              assert.ok(
                p.x > 0 && p.x < w && p.y > 0 && p.y < h,
                JSON.stringify({ w, h, focus, dir, high, p }),
              );
            }
            assert.ok(player.y > h * 0.6 && rim.y < player.y && head.y < player.y);
            assert.ok(forward.y < player.y && right.x > player.x);
          }
        }
      }
    }
  }
});

test("camera eases a pass, holds a shot, and cuts once to the new attacking end", () => {
  const state = {
    possession: 0,
    phase: "live",
    controlled: "p1",
    ball: { holder: "p1", x: -1, z: 0 },
    players: [
      { id: "p1", x: -1, z: 0 },
      { id: "p2", x: 4, z: 4 },
      { id: "d", x: 5, z: -3 },
    ],
  };
  let track = trackPossession(state, null, 0);
  assert.deepEqual(track, { x: -1, z: 0, direction: 1 });
  state.ball = { holder: null, x: 4, z: 4 };
  state.lastEvent = { type: "pass", playerId: "p1" };
  const pass = trackPossession(state, track, 1 / 60);
  assert.ok(pass.x > -1 && pass.x < 1);
  state.lastEvent.type = "shot";
  state.ball.x = 12.4;
  const shot = trackPossession(state, track, 1 / 60);
  assert.ok(shot.x < pass.x);
  state.possession = 1;
  state.ball.holder = "d";
  const defense = trackPossession(state, shot, 1 / 60);
  assert.equal(defense.direction, -1);
  assert.ok(defense.x > 4 && defense.x < 5);
});

test("draw guide follows the shooting-hand parabola and ends at the indicated rim-height crossing", () => {
  for (const dir of [1, -1]) {
    const P = createCourtCamera(390, 844, { x: 0, z: 3 * dir }, dir);
    const guide = {
      releaseX: 0.2 * dir,
      releaseY: 2.15,
      releaseZ: 2.9 * dir,
      targetX: 12.4 * dir,
      targetY: 3.05,
      targetZ: 0,
      arcHeight: 2.8,
    };
    const samples = projectShotGuide(P, guide);
    assert.deepEqual(samples.at(-1), P(guide.targetX, 3.05, guide.targetZ));
    const alternate = projectShotGuide(P, { ...guide, targetZ: dir });
    assert.ok(alternate.at(-1).x > samples.at(-1).x);
    const shorter = projectShotGuide(P, { ...guide, targetX: 8 * dir });
    assert.ok(shorter.at(-1).y > samples.at(-1).y);
    const straight = projectShotGuide(P, { ...guide, arcHeight: 0 });
    assert.ok(samples[3].y < straight[3].y);
  }
});

test("the camera keeps the actual scoring rim through the net drop on both local views", () => {
  for (const team of [0, 1]) {
    const direction = team === 0 ? 1 : -1;
    const shooter = { id: "finisher", x: 11.9 * direction, z: 0.2 };
    const state = {
      players: [shooter],
      controlled: shooter.id,
      possession: 1 - team,
      phase: "inbound",
      ball: { x: 12.4 * direction, z: 0, holder: null },
      lastEvent: { type: "score", team, playerId: shooter.id, dunk: true },
    };
    const landing = trackPossession(state, { x: shooter.x, z: 0, direction }, 1 / 60);
    assert.equal(landing.direction, direction);
    assert.ok(Math.abs(landing.x - shooter.x) < 0.15);
    state.phase = "live";
    assert.equal(trackPossession(state, landing, 1 / 60).direction, -direction);
  }
});
