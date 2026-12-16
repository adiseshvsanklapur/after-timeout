import test from "node:test";
import assert from "node:assert/strict";
import { aimShotGuide, createMatch, skillReleaseCue, viewForSide } from "../src/engine.js";
import { arenaPixelRatio, createCourtCamera, projectReleaseTarget, trackPossession } from "../src/arena.js";

test("phone courts use their native pixels and larger surfaces respect the raster budget", () => {
  assert.equal(arenaPixelRatio(390, 844, 3), 3);
  assert.equal(arenaPixelRatio(844, 390, 3), 3);
  assert.equal(arenaPixelRatio(320, 568, 2), 2);
  assert.equal(arenaPixelRatio(390, 844, 4), 3);
  assert.equal(arenaPixelRatio(1200, 800, 1), 1);
  for (const [width, height] of [[1024, 1366], [1920, 1080], [3840, 2160]]) {
    const ratio = arenaPixelRatio(width, height, 2);
    assert.ok(Math.floor(width * ratio) * Math.floor(height * ratio) <= 3_000_000);
  }
});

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

test("wing shooters keep the basket in the central part of a portrait view", () => {
  for (const width of [320, 390]) {
    for (const dir of [1, -1]) {
      for (const z of [-4.3, 4.3]) {
        const P = createCourtCamera(width, 844, { x: 5.7 * dir, z }, dir);
        const rim = P(12.4 * dir, 3.05, 0);
        assert.ok(rim.x > width * 0.3 && rim.x < width * 0.7);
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

test("Open Court frames the shooter, rim and full arc through a backcourt heave", () => {
  for (const z of [-7, 7]) {
    const match = createMatch({ practiceSpot: { x: -13.5, z, openCourt: true }, seed: 27 });
    const state = match.state;
    assert.equal(state.openCourt, true);
    const shooter = state.players.find((p) => p.id === state.controlled);
    const { idealAim } = aimShotGuide(shooter, { power: 0.6, aim: 0 });
    const pull = { power: 0.6, aim: idealAim };
    let focus = trackPossession(state, null, 0);
    match.update(1 / 60, { pullShot: { ...pull, phase: "aim" } });
    match.update(1 / 60, { pullShot: { ...pull, phase: "release" } });
    assert.equal(state.lastEvent.type, "shot");
    for (let i = 0; i < 100; i++) {
      match.update(1 / 60);
      focus = trackPossession(state, focus, 1 / 60);
      for (const [w, h] of [
        [320, 568],
        [667, 375],
      ]) {
        for (const high of [false, true]) {
          const P = createCourtCamera(w, h, focus, focus.direction, high, state.openCourt);
          for (const entity of [
            P(shooter.x, 0, shooter.z),
            P(12.4, 3.05, 0),
            P(state.ball.x, state.ball.y, state.ball.z),
          ]) {
            assert.ok(
              entity.x > 0 && entity.x < w && entity.y > 0 && entity.y < h,
              JSON.stringify({ i, w, h, z, high, entity }),
            );
          }
        }
      }
    }
  }
});

test("the single backboard box agrees with the authoritative grade on either attacking end", () => {
  for (const team of [0, 1]) {
    const dir = team ? -1 : 1;
    const p = { id: "shooter", team, x: 6 * dir, z: 4 * dir, shoot: 78, finish: 78 };
    const P = createCourtCamera(390, 844, p, dir);
    const state = { players: [p], difficulty: "medium" };
    for (const kind of ["jump", "layup", "dunk"]) {
      const base = aimShotGuide(p, { aim: 0, power: 0.6 }, kind);
      for (const dAim of [-0.52, 0, 0.52]) {
        for (const power of [0, 0.11, 0.39, 0.64, 0.87, 1]) {
          const guide = kind === "dunk" ? null : aimShotGuide(p, { aim: base.idealAim + dAim, power }, kind);
          const cue = skillReleaseCue(state, p, kind, power, guide);
          const t = projectReleaseTarget(P, dir, 390, 844, cue, guide);
          assert.equal(t.x, P(12.4 * dir, 3.05, 0).x);
          assert.ok(t.y < P(12.4 * dir, 3.05, 0).y);
          assert.equal(Math.abs(t.ballX - t.x) <= t.halfWidth &&
            Math.abs(t.ballY - t.y) <= t.halfHeight, cue.ready);
          if (guide) assert.equal(Math.sign(t.ballX - t.x), Math.sign(dAim));
        }
      }
    }
  }
});

test("the prospect stays on screen during a long off-ball cut and on defense", () => {
  const prospect = { id: "guard", x: -6, z: -5 };
  const carrier = { id: "carrier", x: 8, z: 6 };
  const state = {
    players: [prospect, carrier],
    controlled: prospect.id,
    lockedPlayerId: prospect.id,
    possession: 0,
    phase: "live",
    ball: { holder: carrier.id, x: carrier.x, z: carrier.z },
    lastEvent: { type: "pass" },
  };
  let track = null;
  for (const possession of [0, 1]) {
    state.possession = possession;
    const direction = possession === 0 ? 1 : -1;
    for (let frame = 0; frame < 90; frame++) {
      prospect.x += direction * 0.09;
      prospect.z += direction * 0.05;
      track = trackPossession(state, track, 1 / 60);
      const project = createCourtCamera(320, 568, track, track.direction);
      const feet = project(prospect.x, 0, prospect.z);
      const head = project(prospect.x, 1.8, prospect.z);
      for (const p of [head, feet]) {
        assert.ok(p.x > 0 && p.x < 320 && p.y > 0 && p.y < 568);
      }
    }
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

test("guest and host show the same backboard target on the rotated court", () => {
  const match = createMatch({ multiplayer: true });
  const state = match.state;
  const shooter = state.players.find((p) => p.team === 1);
  shooter.x = -6;
  shooter.z = 4.2;
  const pull = { power: 0.6, aim: 0.3 };
  state.shotGuide = aimShotGuide(shooter, pull);
  const guest = viewForSide(state, 1);
  const mirrored = guest.players.find((p) => p.id === shooter.id);
  const predicted = aimShotGuide(mirrored, pull);
  const authoritative = guest.shotGuide;
  for (const [w, h] of [
    [320, 568],
    [390, 844],
    [1280, 800],
  ]) {
    const camera = createCourtCamera(w, h, mirrored);
    const cue = skillReleaseCue(guest, mirrored, "jump", pull.power, predicted);
    const client = projectReleaseTarget(camera, 1, w, h, cue, predicted);
    const host = projectReleaseTarget(camera, 1, w, h, cue, authoritative);
    assert.deepEqual(client, host);
  }
});
