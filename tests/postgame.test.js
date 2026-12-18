import test from "node:test";
import assert from "node:assert/strict";
import { presentationBall } from "../src/arena.js";
import { createMatch, viewForSide } from "../src/engine.js";
import { TEAMS } from "../src/franchise.js";
import { createPostgame, postgameArm, postgameCamera, postgamePose } from "../src/postgame.js";

const home = TEAMS[0];
const away = TEAMS.find(p => p.id !== home.id && p.id !== home.rivalId);
const fixture = { home, away, type: "quick" };
const derby = { ...fixture, away: TEAMS.find(p => p.id === home.rivalId) };

function finish(game, score) {
  const { state } = createMatch(game);
  return Object.assign(state, { phase: "final", score, seconds: 0 });
}

test("only genuine one-possession rivalries end in a face-off", () => {
  for (const [score, heated] of [[[71, 68], true], [[69, 71], true], [[71, 67], false], [[66, 71], false]]) {
    const end = finish(derby, score);
    assert.equal(createPostgame(end, derby).heated, heated);
    assert.equal(createPostgame(end, { ...fixture, rivalry: "Derby" }).heated, heated);
    for (const type of ["daily", "rivals", "run", "playerGame", "friend"]) {
      assert.equal(createPostgame(end, { ...fixture, type }).heated, false);
    }
  }
});

test("the winning scorer leads on both peers and the athlete takes the lead in career", () => {
  const state = finish(fixture, [65, 66]);
  state.players[9].points = 23;
  state.events.push({ type: "score", team: 1, playerId: state.players[7].id });
  const homeView = createPostgame(state, fixture);
  const guestView = createPostgame(viewForSide(state, 1), { ...fixture, home: away, away: home });
  assert.equal(homeView.winner, 1);
  assert.equal(guestView.winner, 0);
  for (const scene of [homeView, guestView]) {
    assert.equal(scene.cast[0][0].id, state.players[7].id);
    assert.equal(scene.cast[0][1].id, state.players[9].id);
  }
  state.lockedPlayerId = state.players[2].id;
  state.players[2].appearance = { hair: 4, skin: 2, beard: 1 };
  state.score = [67, 66];
  const career = createPostgame(state, fixture);
  const lead = postgamePose(state, career).players[0];
  assert.equal(lead.id, state.lockedPlayerId);
  assert.deepEqual(lead.appearance, state.players[2].appearance);
});

test("the dap joins palms at the sound cue, pulls down, then breaks into a cheer", () => {
  const state = finish(fixture, [58, 54]);
  const scene = createPostgame(state, fixture);
  const at = age => postgamePose(state, { ...scene, age }).players.slice(0, 2);
  const clasp = age => {
    const [a, b] = at(age).map(p => {
      const shoulder = [p.x, 1.4, .36];
      const pose = postgameArm(p, p.outro.near, shoulder, [p.x, 1.2, .3], [p.x, 1, .33]);
      assert.ok(pose.elbow.every(Number.isFinite));
      return pose.hand;
    });
    assert.ok(Math.hypot(...a.map((x, i) => x - b[i])) < .04);
    return a[1];
  };
  assert.ok(clasp(1.24) - clasp(1.62) > .4);
  const [left, right] = at(2);
  assert.ok(right.x - left.x < .8);
  assert.ok(at(3.5).every(p => p.outro.raise === 1 && !p.outro.clasp));
});

test("rival captains come together before teammates move between them and separate them", () => {
  const state = finish(derby, [70, 71]);
  const scene = createPostgame(state, derby);
  const at = age => postgamePose(state, { ...scene, age }).players;
  const captains = new Set(scene.cast.map(roster => roster[0].id));
  const [a, b] = at(1.1).filter(p => captains.has(p.id));
  assert.notEqual(a.team, b.team);
  assert.ok(a.outro.argue && b.outro.argue && b.x - a.x < .7);
  const separated = at(3);
  const [left, right] = separated.filter(p => captains.has(p.id));
  const middle = separated.find(p => p.outro.separate === 1);
  assert.ok(left.x < middle.x && middle.x < right.x && right.x - left.x > 1.6);
  assert.ok(separated.filter(p => p.outro.clasp).length === 2);
});

test("both endings keep faces below the score strip and players apart without changing the match", () => {
  for (const game of [fixture, derby]) {
    const state = finish(game, [61, 60]);
    const original = structuredClone(state);
    const scene = createPostgame(state, game);
    const leads = scene.heated ? scene.cast.map(team => team[0]) : scene.cast[0].slice(0, 2);
    for (let frame = 0; frame <= scene.length * 30; frame++) {
      scene.age = frame / 30;
      const { players, ball, events } = postgamePose(state, scene);
      assert.equal(ball, null);
      assert.deepEqual(events, []);
      assert.equal(new Set(players.map(p => p.id)).size, state.players.length);
      for (const [i, p] of players.entries()) {
        for (const q of players.slice(0, i)) assert.ok(Math.hypot(p.x - q.x, p.z - q.z) > .54);
      }
      for (const [w, h] of [[320, 568], [390, 844], [720, 720], [1280, 720]]) {
        const P = postgameCamera(w, h, scene);
        for (const lead of leads) {
          const p = players.find(actor => actor.id === lead.id);
          const face = P(p.x, 1.78 + p.jump, p.z);
          assert.ok(face.depth > 2.8 && face.x > .08 * w && face.x < .92 * w);
          assert.ok(face.y > .19 * h && face.y < .65 * h);
          assert.ok(face.scale * 1.8 > .19 * h);
        }
      }
    }
    assert.deepEqual(state, original);
  }
});

test("buzzer makes fall like inbound makes and stay down through the whole break", () => {
  function makeThree(quarter, seconds) {
    const match = createMatch({ seed: 42, start: { quarter, seconds, homeScore: 74, awayScore: 76 } });
    const s = match.state;
    Object.assign(s.players[0], { x: 4.7, z: 0 });
    for (const defender of s.players.filter(p => p.team === 1)) Object.assign(defender, { x: -10, z: 5 });
    for (let tick = 0; tick < 140 && s.phase === "live"; tick++) {
      match.update(1 / 60, { shoot: tick < 40 });
    }
    assert.deepEqual(s.score, [77, 76]);
    return match;
  }
  const ordinary = makeThree(4, 5);
  const frames = [makeThree(2, .77).state, makeThree(4, .77).state];
  assert.equal(ordinary.state.phase, "inbound");
  assert.deepEqual(frames.map(s => s.phase), ["period", "final"]);
  const original = structuredClone(frames);
  for (let tick = 0; tick < 48; tick++) {
    for (const s of frames) {
      const ball = presentationBall(s, s.elapsed + tick / 60);
      assert.ok(Math.abs(ball.y - ordinary.state.ball.y) < 1e-8);
      assert.equal(ball.x, s.ball.x);
      assert.equal(ball.z, s.ball.z);
    }
    ordinary.update(1 / 60);
  }
  for (const s of frames) {
    assert.equal(presentationBall(s, s.elapsed + .94).y, .13);
    assert.equal(presentationBall(s, s.elapsed + 1.6).y, .13);
    const miss = { ...s, events: [{ type: "miss", time: s.elapsed }, s.lastEvent] };
    assert.equal(presentationBall(miss, s.elapsed + .3), s.ball);
  }
  assert.deepEqual(frames, original);
});
