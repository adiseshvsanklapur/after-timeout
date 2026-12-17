import test from "node:test";
import assert from "node:assert/strict";
import {
  broadcastCamera,
  createBroadcast,
  entrancePose,
  fixtureAtmosphere,
  WALKOUT_JETS,
  WALKOUT_PYRO_AT,
} from "../src/broadcast.js";
import { createMatch } from "../src/engine.js";
import { runFixture } from "../src/run.js";
import { rivalsCourse } from "../src/rivals.js";
import { CITY_TEAMS, TEAMS } from "../src/franchise.js";

const fixture = runFixture(2);
const freshStation = {
  ...rivalsCourse("2026-12-15")[0],
  type: "rivals",
  freshRound: true,
  ordinal: 1,
};

test("a fresh solo entrance takes only its own wall time and releases the clock at tipoff", () => {
  const b = createBroadcast();
  const state = createMatch(fixture).state;
  const original = structuredClone(state);
  b.begin(fixture);
  assert.equal(b.scene.pyro, false);
  const start = entrancePose(state, b.scene);
  assert.equal(b.playTime(0.77), 0);
  const next = entrancePose(state, b.scene);
  const lead = next.players[0],
    first = start.players[0];
  assert.ok(lead.x > first.x && lead.z > first.z);
  assert.ok(
    Math.cos(lead.heading) * (lead.x - first.x) + Math.sin(lead.heading) * (lead.z - first.z) > 1,
  );
  assert.ok(lead.z > next.players[1].z && next.players[1].z > next.players[3].z);
  assert.equal(next.ball, null);
  assert.deepEqual(state, original);
  assert.ok(Math.abs(b.playTime(2) - 0.12) < 1e-8);
  for (let i = 0; i < 300; i++) assert.equal(b.playTime(1 / 60), 1 / 60);
  assert.equal(b.scene, null);
  b.begin(fixture);
  assert.ok(b.scene);
  b.cancel();
  assert.equal(b.playTime(0.13), 0.13);
});

test("fixture atmosphere follows the actual clubs in either order and the featured daily and final courts", () => {
  for (const teams of [TEAMS, CITY_TEAMS]) {
    for (const home of teams) {
      const rival = teams.find((t) => t.id === home.rivalId);
      const other = teams.find((t) => t.id !== home.id && t.id !== home.rivalId);
      assert.ok(rival && other);
      const special = { rivalry: home.rivalry, featuredAtmosphere: true };
      for (const type of ["quick", "friend", "career", "playerGame", "combine", "practice"])
        assert.deepEqual(fixtureAtmosphere({ home, away: rival, type }), special);
      assert.equal(fixtureAtmosphere({ home, away: other, type: "career" }).featuredAtmosphere, false);
      for (const type of ["daily", "rivals"])
        assert.equal(fixtureAtmosphere({ home, away: other, type }).featuredAtmosphere, true);
    }
  }
  assert.equal(fixtureAtmosphere(runFixture(6)).featuredAtmosphere, true);
  assert.equal(fixtureAtmosphere(fixture).featuredAtmosphere, false);
});

test("rival and daily comeback matches feature jets during the entrance", () => {
  const b = createBroadcast();
  for (const [game, sub] of [
    [{ ...fixture, type: "daily", venue: undefined, label: "Daily comeback" }, "Daily comeback"],
    [{ ...fixture, type: "career", rivalry: "Los Angeles Derby" }, "Los Angeles Derby"],
  ]) {
    b.begin(game);
    assert.equal(b.scene.pyro, true);
    assert.equal(b.scene.subtitle, sub);
    assert.ok(WALKOUT_PYRO_AT > 0 && b.scene.length > WALKOUT_PYRO_AT + 1);
    b.playTime(b.scene.length);
    assert.equal(b.scene, null);
  }
});

test("only station one of a newly created Daily Five round gets a solo walkout", () => {
  const b = createBroadcast(),
    state = createMatch(freshStation).state;
  const original = structuredClone(state);
  b.begin(freshStation);
  assert.ok(b.scene.solo && b.scene.pyro);
  assert.equal(b.scene.title, freshStation.home.players[0].name);
  assert.equal(b.scene.subtitle, "Daily Five · " + freshStation.label);
  assert.equal(b.playTime(0.5), 0);
  const pose = entrancePose(state, b.scene);
  assert.equal(pose.players.length, 1);
  assert.equal(pose.players[0].id, state.practiceShooterId);
  assert.deepEqual(state, original);
  for (const fx of [
    { ...freshStation, freshRound: false },
    { ...freshStation, ordinal: 2 },
    { ...freshStation, ordinal: 5 },
  ]) {
    b.begin(fx);
    assert.equal(b.scene, null);
    assert.equal(b.playTime(0.1), 0.1);
  }
});

test("head-to-head, open court, drills, restored franchises and reduced motion keep regular time", () => {
  const b = createBroadcast();
  for (const type of ["friend", "practice", "combine", "attract"]) {
    b.begin({ ...fixture, type });
    assert.equal(b.scene, null, type);
  }
  b.begin({ ...fixture, type: "career" }, { resumed: true });
  assert.equal(b.scene, null);
  for (const game of [fixture, freshStation]) {
    b.begin(game, { motion: false });
    assert.equal(b.scene, null);
    assert.equal(b.playTime(0.19), 0.19);
  }
});

test("portrait and wide entrance lenses track the captain's face while the procession advances", () => {
  const b = createBroadcast();
  for (const game of [fixture, freshStation]) {
    const state = createMatch(game).state;
    for (const [w, h] of [
      [320, 568],
      [390, 844],
      [1280, 800],
    ]) {
      b.begin(game);
      for (const age of [0.01, b.scene.length * 0.5, b.scene.length * 0.91]) {
        const scene = { ...b.scene, age },
          player = entrancePose(state, scene).players[0];
        const P = broadcastCamera(w, h, scene);
        const face = P(player.x, 1.8, player.z),
          feet = P(player.x, 0, player.z);
        assert.ok(
          face.depth > 1 &&
            face.x > 0.1 * w &&
            face.x < 0.9 * w &&
            face.y > 0.12 * h &&
            feet.y < 0.93 * h,
        );
        assert.ok(feet.y - face.y > h * 0.13);
        const facingCamera = -(
          Math.cos(player.heading) * P.forward.x +
          Math.sin(player.heading) * P.forward.z
        );
        assert.ok(facingCamera > 0.74);
      }
    }
  }
});

test("both apron jets frame the first station's shooter during the peak on narrow phones", () => {
  const b = createBroadcast();
  b.begin(freshStation);
  for (const age of [0.62, 0.82, 1.15]) {
    const P = broadcastCamera(320, 568, { ...b.scene, age });
    for (const jet of WALKOUT_JETS) {
      const flame = P(jet.x, 1.1, jet.z);
      assert.ok(flame.depth > 1 && flame.x > 8 && flame.x < 312 && flame.y > 35 && flame.y < 530);
    }
  }
});
