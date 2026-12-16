import assert from "node:assert/strict";
import test from "node:test";
import { aimShotGuide, createMatch, viewForSide } from "../src/engine.js";
import { trackPossession } from "../src/arena.js";
import { TEAMS } from "../src/franchise.js";
import { applyCourt, courtPacket } from "../src/friend-match.js";
import { madeCelebration, recentScore, signatureDunk, signatureTurn } from "../src/highlights.js";

const tick = (m, input) => m.update(1 / 60, input);
const build = (seed, options) =>
  createMatch({ home: TEAMS[0], away: TEAMS[1], seed, multiplayer: true, ...options });
const handler = (m) => m.state.players.find((p) => p.id === m.state.controlled);

function result(m) {
  for (let i = 0; i < 130; i++) {
    const event = m.state.events.find((e) => ["score", "miss", "block"].includes(e.type));
    if (event) return event;
    tick(m);
  }
  assert.fail("The shot never resolved");
}

function onCatch(m) {
  tick(m, { pass: true });
  for (let i = 0; i < 90 && !m.state.ball.holder; i++) tick(m);
  assert.ok(m.state.ball.holder);
}

test("signature inputs need full reach and the right opportunity", () => {
  assert.equal(signatureDunk("reverse", 1, -0.7, true, false, false), "eastbay");
  assert.equal(signatureDunk("reverse", 1, 0.8, true, true, false), "spinEastbay");
  assert.equal(signatureDunk("reverse", 0.85, 1, true, false, false), null);
  assert.equal(signatureDunk("reverse", 1, -0.82, false, false, true), null);
  assert.equal(signatureDunk("reverse", 1, -1, false, false, true), "eastbay");
  assert.equal(signatureDunk("tomahawk", 1, 0, false, true, false), "spin360");
  assert.equal(signatureDunk("tomahawk", 1, 0, false, false, false), null);
  assert.equal(signatureTurn(0.5, -1, "spin360"), -Math.PI);
  assert.equal(madeCelebration({ points: 3, closing: true, priorMargin: 1 }), null);
  assert.equal(madeCelebration({ points: 3, closing: true, priorMargin: -4 }), null);
  assert.equal(madeCelebration({ points: 2, dunk: true, inTraffic: true }), "stomp");
});

test("the Eastbay carries under the raised leg and scores a full unopposed extension on every seed", () => {
  const outcomes = new Set();
  for (let seed = 1; seed <= 14; seed++) {
    const drill = (aim) => {
      const m = build(seed, { practiceSpot: { x: 11, z: 0 }, difficulty: "hard" });
      tick(m, { pullShot: { kind: "dunk", phase: "release", power: 1, aim } });
      const shot = m.state.lastEvent;
      for (let i = 0; i < 6; i++) tick(m);
      const ball = { ...m.state.ball };
      return { shot, ball, result: result(m) };
    };
    const rare = drill(1),
      normal = drill(0.8);
    assert.equal(rare.shot.highlight, "eastbay");
    assert.equal(normal.shot.highlight, undefined);
    assert.equal(rare.shot.celebration, undefined);
    assert.ok(rare.ball.y + 0.3 < normal.ball.y);
    assert.equal(rare.result.type, normal.result.type);
    assert.equal(rare.result.highlight, rare.result.type === "score" ? "eastbay" : undefined);
    outcomes.add(rare.result.type);
  }
  assert.deepEqual(outcomes, new Set(["score"]));
});

test("a catch at the rim unlocks the spin; a hard contest can still block it", () => {
  const m = build(1);
  onCatch(m);
  const p = handler(m);
  p.x = 11.1;
  p.z = 0;
  for (const d of m.state.players.filter((p) => p.team === 1)) {
    d.x = -6;
    d.z = -4;
  }
  const defender = m.state.players.find((p) => p.id === m.state.awayControlled);
  tick(m, { pullShot: { kind: "dunk", phase: "release", power: 1, aim: 0 } });
  assert.equal(m.state.lastEvent.highlight, "spin360");
  const guest = build(1);
  assert.ok(applyCourt(viewForSide(guest.state, 1), courtPacket(viewForSide(m.state, 1), 0)));
  assert.equal(viewForSide(m.state, 1).lastEvent.highlight, "spin360");
  defender.x = p.x + 0.2;
  defender.z = p.z;
  m.update(1 / 60, {}, { contest: true });
  assert.equal(result(m).type, "block");
  assert.equal(m.state.players.find((a) => a.id === defender.id).blocks, 1);
  assert.equal(
    m.state.events.some((e) => e.type === "score"),
    false,
  );
});

test("a late contest interrupts a clean layup at contact and names the defender on the shooter's HUD", () => {
  for (const team of [0, 1]) {
    const match = build(7);
    const s = match.state;
    if (team === 1) {
      s.shotClock = 0.001;
      tick(match);
      for (let i = 0; i < 90 && s.phase !== "live"; i++) tick(match);
    }
    const dir = team === 0 ? 1 : -1;
    const shooter = s.players.find((p) => p.id === s.ball.holder);
    const defender = s.players.find((p) => p.id === (team === 0 ? s.awayControlled : s.controlled));
    assert.equal(shooter.team, team);
    shooter.x = 11.3 * dir;
    shooter.z = 0;
    defender.x = 10 * dir;
    defender.z = 0;
    const step = (offense, defense) =>
      match.update(1 / 60, team === 0 ? offense : defense, team === 0 ? defense : offense);
    step({ pullShot: { phase: "release", kind: "layup", power: 0.8, aim: 0 } }, {});
    assert.equal(viewForSide(s, team).shotFeedback.text, "Clean layup");
    const contact = { ...s.ball };
    step({}, { contest: true });
    const expected = "Blocked by " + defender.name.split(" ").at(-1);
    assert.equal(viewForSide(s, team).shotFeedback.text, expected);
    assert.equal(s.lastEvent.type, "block");
    assert.equal(s.lastEvent.playerId, defender.id);
    assert.equal(defender.blocks, 1);
    assert.deepEqual(s.ball, contact);
    for (let i = 0; i < 17; i++) tick(match);
    assert.equal(viewForSide(s, team).shotFeedback.text, expected);
    assert.ok(s.ball.x * dir < contact.x * dir);
    assert.equal(s.score[team], 0);
  }
});

test("the 360 Eastbay can be chained from a live catch, a sprint step and a full diagonal swipe", () => {
  const m = build(3, { difficulty: "easy" });
  onCatch(m);
  const p = handler(m);
  p.x = 11.06;
  p.z = -0.25;
  for (const d of m.state.players.filter((p) => p.team === 1)) {
    d.x = -9;
    d.z = -2;
  }
  tick(m, { sprint: true, x: 1 });
  const stroke = { kind: "dunk", power: 1, aim: -0.78 };
  // Plant after the sprint, then take a button-length gather to full extension.
  for (let i = 1; i <= 46; i++)
    tick(m, { pullShot: { ...stroke, phase: "aim", power: i / 46 } });
  tick(m, { pullShot: { ...stroke, phase: "release" } });
  assert.equal(m.state.lastEvent.highlight, "spinEastbay");
  assert.equal(m.state.lastEvent.dunkStyle, "reverse");
  const guest = viewForSide(build(3).state, 1);
  assert.ok(applyCourt(guest, courtPacket(viewForSide(m.state, 1), 0)));
  assert.equal(guest.lastEvent.highlight, "spinEastbay");
  assert.equal(result(m).highlight, "spinEastbay");
});

test("a look-away is visible on eligible misses too; a clutch celebration waits for the score", () => {
  const seen = new Set();
  for (let seed = 1; seed <= 22; seed++) {
    const m = build(seed, {
      difficulty: "hard",
      start: { quarter: 4, seconds: 7, homeScore: 74, awayScore: 77 },
    });
    onCatch(m);
    const p = handler(m);
    p.x = 5.2;
    p.z = 1;
    for (const d of m.state.players.filter((p) => p.team === 1)) {
      d.x = -12;
      d.z = -5;
    }
    const power = seed % 2 ? 0.69 : 1;
    const aim = aimShotGuide(p, { power, aim: 0 }).idealAim;
    tick(m, { pullShot: { phase: "release", power, aim } });
    assert.equal(m.state.lastEvent.highlight, "lookAway");
    assert.equal(m.state.lastEvent.celebration, undefined);
    const scored = result(m);
    assert.equal(scored.celebration, scored.type === "score" ? "nightNight" : undefined);
    assert.equal(scored.highlight, scored.type === "score" ? "lookAway" : undefined);
    seen.add(scored.type);
  }
  assert.deepEqual(seen, new Set(["score", "miss"]));
});

test("Open Court keeps the Eastbay landing and net response while the shooter runs back out", () => {
  const m = build(1, {
    multiplayer: false,
    difficulty: "easy",
    practiceSpot: { x: 11.1, z: 0, openCourt: true },
  });
  tick(m, { pullShot: { kind: "dunk", phase: "release", power: 1, aim: 1 } });
  const score = result(m);
  const s = m.state,
    p = handler(m),
    landing = p.x;
  assert.equal(score.type, "score");
  assert.equal(score.highlight, "eastbay");
  assert.equal(recentScore(s, s.elapsed), score);
  let track = trackPossession(s, null, 0);
  for (let i = 0; i < 60 && !s.ball.holder; i++) {
    tick(m, { x: -1, sprint: true });
    track = trackPossession(s, track, 1 / 60);
    assert.equal(track.direction, 1);
    assert.ok(Math.abs(track.x - p.x) < 1);
    if (i === 20) {
      assert.equal(recentScore(s, s.elapsed), score);
      assert.ok(p.x < landing - 2);
    }
  }
  assert.equal(s.ball.holder, p.id);
  assert.equal(recentScore(s, s.elapsed), null);
});

test("a final horn preserves the scoring pose for the short presentation window", () => {
  const score = { type: "score", time: 10, team: 1, playerId: "away", celebration: "nightNight" };
  const frame = { phase: "final", events: [score, { type: "final", time: 10, team: 1 }] };
  const cut = trackPossession(
    {
      ...frame,
      elapsed: 10,
      possession: 0,
      controlled: "home",
      players: [{ id: "away", x: -4.5, z: -2 }],
      ball: { x: -12.4, z: 0, holder: null },
    },
    null,
    0,
  );
  assert.equal(cut.direction, -1);
  assert.ok(cut.x > -7, "A fresh renderer must keep the scorer in the clutch celebration.");
  assert.equal(recentScore(frame, 10.9), score);
  assert.equal(recentScore(frame, 11), null);
  assert.equal(recentScore({ ...frame, phase: "live" }, 10.1), null);
});
