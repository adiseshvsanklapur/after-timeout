import test from "node:test";
import assert from "node:assert/strict";
import { presentationBall } from "../src/arena.js";
import { dailyFixture } from "../src/challenge.js";
import { createMatch, viewForSide } from "../src/engine.js";
import { createCityFranchise, createFranchise, nextFixture, TEAMS } from "../src/franchise.js";
import { applyCourt, courtPacket } from "../src/friend-match.js";
import { COMBINE_ATTEMPTS, enterDraft, newProspect, nextAppearance } from "../src/player-career.js";
import { createPostgame, postgameArm, postgameCamera, postgamePose, isCloseFinish, SCUFFLE } from "../src/postgame.js";
import { CIRCUIT_SIZE, runFixture } from "../src/run.js";

const home = TEAMS[0];
const away = TEAMS.find(p => p.id !== home.id && p.id !== home.rivalId);
const fixture = { home, away, type: "quick" };
const derby = { ...fixture, away: TEAMS.find(p => p.id === home.rivalId) };

function finish(game, score) {
  const { state } = createMatch(game);
  return Object.assign(state, { phase: "final", score, seconds: 0 });
}

const friend = { ...fixture, type: "friend", multiplayer: true };
const rookie = newProspect({ name: "Corey West", build: "guard", seed: 17, difficulty: "medium" });
const drafted = enterDraft({ ...rookie, shots: Array(COMBINE_ATTEMPTS).fill(true) });
const modes = [
  ["Quick Game", fixture],
  ["Quick Game rivalry", derby],
  ["Daily Comeback", { ...dailyFixture("2026-12-17", TEAMS), type: "daily" }],
  ["The Run", runFixture(1)],
  ["The Run championship", runFixture(CIRCUIT_SIZE)],
  ["Franchise", { ...nextFixture(createCityFranchise(undefined, 17)), type: "career" }],
  ["Legacy Franchise", { ...nextFixture(createFranchise(home.id, 17)), type: "career" }],
  ["Player Career", { ...nextAppearance(drafted), type: "playerGame" }],
  ["Play a Friend", friend],
];

function checkGuest(game, state, scene) {
  const guest = viewForSide(createMatch(game).state, 1);
  const packet = courtPacket(viewForSide(state, 1), 0);
  assert.ok(applyCourt(guest, JSON.parse(JSON.stringify(packet))));
  const mirrored = createPostgame(guest);
  assert.equal(mirrored.heated, scene.heated);
  assert.deepEqual([mirrored.winner, mirrored.loser], [scene.loser, scene.winner]);
  const actors = cut => cut.cast.map(team => team.map(p => p.id));
  assert.deepEqual(actors(mirrored), actors(scene));
}

for (const [mode, game] of modes) {
  test(mode + " starts a scuffle only after a 1–3 point loss by either team", () => {
    for (const winner of [0, 1]) {
      for (const margin of [1, 2, 3, 4, 12]) {
        const score = [82, 82];
        score[winner] += margin;
        const start = { quarter: 4, seconds: 1 / 60, homeScore: score[0], awayScore: score[1] };
        const match = createMatch({ ...game, start });
        match.update(1 / 60);
        assert.equal(match.state.phase, "final");
        const scene = createPostgame(match.state);
        assert.equal(scene.heated, margin <= 3, score.join("–"));
        assert.deepEqual([scene.winner, scene.loser], [winner, 1 - winner]);
        const [winners, losers] = scene.cast;
        assert.deepEqual(winners.map(p => p.team), Array(5).fill(winner));
        assert.deepEqual(losers.map(p => p.team), Array(5).fill(1 - winner));
        if (game.type === "playerGame")
          assert.equal((winner === 0 ? winners : losers)[0].id, game.lockedPlayerId);
        if (game.multiplayer) checkGuest(game, match.state, scene);
      }
    }
  });
}

test("a regulation tie waits for the overtime buzzer beater to determine the losing side", () => {
  const start = { quarter: 4, seconds: 1 / 60, homeScore: 80, awayScore: 80 };
  const match = createMatch({ ...friend, start }), s = match.state;
  match.update(1 / 60);
  assert.equal(s.phase, "period");
  assert.equal(isCloseFinish(s), false);
  for (let i = 0; i < 120 && s.phase === "period"; i++) match.update(1 / 60);
  assert.equal(s.quarter, 5);
  s.seconds = .1;
  const shooter = s.players.find(p => p.id === s.ball.holder);
  Object.assign(shooter, { x: 11.3, z: 0 });
  for (const p of s.players.filter(p => p.team === 1)) Object.assign(p, { x: -10, z: -5 });
  match.update(1 / 60, { pullShot: { phase: "release", kind: "layup", power: .9, aim: 0 } });
  for (let i = 0; i < 10 && s.seconds > 0; i++) match.update(1 / 60);
  assert.equal(s.phase, "live");
  assert.deepEqual(s.score, [80, 80]);
  for (let i = 0; i < 60 && s.phase === "live"; i++) match.update(1 / 60);
  assert.equal(s.phase, "final");
  assert.deepEqual(s.score, [82, 80]);
  const scene = createPostgame(s);
  assert.equal(scene.heated, true);
  assert.equal(scene.loser, 1);
  assert.equal(scene.cast[0][0].id, shooter.id);
  checkGuest(friend, s, scene);
});

test("the winning scorer leads on both peers and the athlete takes the lead in career", () => {
  const state = finish(fixture, [65, 66]);
  state.players[9].points = 23;
  state.events.push({ type: "score", team: 0, playerId: state.players[3].id });
  state.events.push({ type: "score", team: 1, playerId: state.players[7].id });
  const homeView = createPostgame(state);
  const guestView = createPostgame(viewForSide(state, 1));
  assert.equal(homeView.winner, 1);
  assert.equal(guestView.winner, 0);
  for (const scene of [homeView, guestView]) {
    assert.equal(scene.cast[0][0].id, state.players[7].id);
    assert.equal(scene.cast[0][1].id, state.players[9].id);
    assert.equal(scene.cast[1][0].id, state.players[3].id);
  }
  state.lockedPlayerId = state.players[2].id;
  state.players[2].appearance = { hair: 4, skin: 2, beard: 1 };
  state.score = [67, 66];
  const career = createPostgame(state);
  const lead = postgamePose(state, career).players[0];
  assert.equal(lead.id, state.lockedPlayerId);
  assert.deepEqual(lead.appearance, state.players[2].appearance);
});

test("the dap joins palms at the sound cue, pulls down, then breaks into a cheer", () => {
  const state = finish(fixture, [58, 54]);
  const scene = createPostgame(state);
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

test("the loser rushes a celebrating winner, makes contact first and is pushed back before separation", () => {
  for (const score of [[70, 71], [72, 69]]) {
    const state = finish(fixture, score);
    const scene = createPostgame(state);
    const at = age => postgamePose(state, { ...scene, age }).players;
    const leads = age => scene.cast.map(([p]) => at(age).find(a => a.id === p.id));
    const [winner, loser] = leads(0);
    assert.equal(winner.outro.raise, 1);
    assert.equal(loser.outro.raise, 0);
    const [firstTarget, first] = leads(SCUFFLE.shove);
    assert.equal(firstTarget.outro.push, 0);
    assert.equal(firstTarget.x, winner.x);
    assert.ok(loser.x - first.x > .9);
    assert.equal(first.team, scene.loser);
    const [reply, secondTarget] = leads(SCUFFLE.reply);
    assert.equal(reply.team, scene.winner);
    assert.equal(secondTarget.outro.push, 0);
    for (const [shover, target] of [[first, firstTarget], [reply, secondTarget]]) {
      assert.equal(shover.outro.push, 1);
      for (const side of [-1, 1]) {
        const { hand, elbow } = postgameArm(shover, side,
          [shover.x, 1.41, .1 + side * .23], [shover.x, 1.22, .1], [shover.x, 1, .1]);
        assert.ok([...hand, ...elbow].every(Number.isFinite));
        assert.ok(Math.abs(hand[0] - target.x) < .23, "palms reach the other jersey");
        assert.ok(Math.abs(hand[1] - 1.36) < .04);
      }
    }
    assert.ok(leads(SCUFFLE.shove + .32)[0].x < firstTarget.x - .35);
    assert.ok(leads(SCUFFLE.reply + .36)[1].x > secondTarget.x + .35);
    const [left, right] = leads(3.2);
    const middle = at(3.2).find(p => p.outro.separate === 1);
    assert.ok(left.x < middle.x && middle.x < right.x && right.x - left.x > 1.6);
    assert.equal(at(3.2).filter(p => p.outro.clasp).length, 2);
  }
});

test("both endings keep faces below the score strip and players apart without changing the match", () => {
  for (const score of [[64, 60], [61, 60], [60, 63]]) {
    const state = finish(fixture, score);
    const original = structuredClone(state);
    const scene = createPostgame(state);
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
