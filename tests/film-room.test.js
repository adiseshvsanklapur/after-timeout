import test from "node:test";
import assert from "node:assert/strict";
import { createGameFilm } from "../src/film-room.js";
import { createMatch, shotCenter, shotTiming, timedShotPower } from "../src/engine.js";
import { TEAMS } from "../src/franchise.js";
import { chartLocations, createShotLog, recordShot, shotAdvice } from "../src/stat-sheet.js";

test("practice accumulates resolved attempts across stations and gives a measured correction on deep shots", () => {
  const log = createShotLog();
  const shoot = (x, z, seconds) => {
    const match = createMatch({ home: TEAMS[0], away: TEAMS[1], practiceSpot: { x, z } });
    const player = match.state.players[0];
    const power = timedShotPower(seconds, shotTiming(player));
    match.update(1 / 60, { pullShot: { phase: "release", power, aim: shotCenter(player) } });
    const shot = match.state.lastEvent;
    const priorAttempts = log.fga;
    recordShot(log, shot);
    assert.deepEqual(shot.spot, [x, z]);
    assert.equal(log.pending.playerId, player.id);
    assert.equal(log.fga, priorAttempts);
    for (let tick = 0; tick < 135 && match.state.phase !== "practiceResult"; tick++) match.update(1 / 60);
    recordShot(log, match.state.lastEvent);
    assert.equal(log.fga, priorAttempts + 1);
    return log.recent.at(-1);
  };
  assert.equal(shoot(5.7, 4.3, .52).made, true);
  assert.equal(shoot(-11.35, 1.3, .114).made, true);
  assert.match(shotAdvice(shoot(-11.35, 1.3, .144)), /^\d+ ms late$/);
  assert.match(shotAdvice(shoot(-11.35, 1.3, .075)), /^\d+ ms early$/);
  assert.equal(shotAdvice(shoot(-11.35, 1.3, .245)), "Long · Release earlier");
  assert.deepEqual([log.fgm, log.fga, log.threes, log.points, log.streak, log.best], [2, 5, 2, 6, 0, 2]);
});

test("chart restores a pending takeoff, honors a later block and excludes opposing attempts", () => {
  const shot = { type: "shot", team: 0, playerId: "one", release: "On target", spot: [8, 1] };
  const log = createShotLog([shot]);
  assert.equal(log.fga, 0);
  recordShot(log, { type: "block", team: 1 });
  assert.equal(shotAdvice(log.recent.at(-1)), "Blocked · Create space");
  recordShot(log, { ...shot, team: 1 });
  recordShot(log, { type: "score", team: 1, points: 2 });
  assert.equal(log.fga, 1);
  for (let i = 0; i < 15; i++) {
    recordShot(log, shot);
    recordShot(log, { type: "score", team: 0, points: 2 });
  }
  assert.equal(log.recent.length, 12);
  assert.equal(log.fga, 16);
  assert.equal(log.best, 15);
});

test("film retains three independent plays and an optional four-second live window", () => {
  const player = { id: "one", team: 0, number: 7, name: "Pip", x: 0, z: 1 };
  const s = {
    elapsed: 0,
    seconds: 30,
    quarter: 4,
    players: [player],
    ball: { x: 0, z: 1, y: 1, holder: "one" },
    events: [],
    teams: [{ name: "One" }, { name: "Two" }],
  };
  const film = createGameFilm(s);
  assert.equal(film.available, false);
  for (let i = 1; i <= 900; i++) {
    s.elapsed = i / 60;
    player.x = s.ball.x = i / 100;
    if (i % 180 === 0 && i < 900) {
      s.lastEvent = {
        id: i,
        type: i === 720 ? "steal" : "score",
        text: "play " + i,
        playerId: "one",
      };
      s.events.push(s.lastEvent);
    }
    film.capture(s);
  }
  const clips = film.moments(true);
  assert.deepEqual(
    clips.map((c) => c.title),
    ["play 720", "play 540", "play 360", "Last seconds of play"],
  );
  assert.equal(film.moments(false).length, 3);
  assert.equal(clips[0].frames.at(-1).ball[0], 7.2);
  assert.equal(clips[0].frames.at(-1).players[0][0], 7.2);
  for (const c of clips) {
    assert.ok(c.frames.at(-1).time - c.frames[0].time <= 4.0001);
    assert.ok(c.frames.length <= 51);
  }
});

test("an intercepted pass records the intended receiver and the defender in the actual clip", () => {
  const ps = ["a", "b", "d"].map((id, i) => ({
    id,
    name: id,
    team: i === 2 ? 1 : 0,
    number: i + 1,
    x: 2 * i,
    z: 1,
  }));
  const s = {
    players: ps,
    teams: [{ name: "A" }, { name: "B" }],
    quarter: 4,
    seconds: 12,
    elapsed: 0,
    ball: { x: 0, z: 1, y: 1, holder: "a" },
    events: [],
  };
  const film = createGameFilm(s);
  const send = (event, time) => {
    s.elapsed = time;
    s.lastEvent = event;
    s.events.push(event);
    film.capture(s);
  };
  send({ id: 1, type: "pass", text: "A to B", playerId: "a" }, 0.2);
  ps[0].x = 1;
  send(
    {
      id: 2,
      type: "steal",
      text: "D intercepts",
      playerId: "d",
      interception: true,
      passerId: "a",
      receiverId: "b",
    },
    0.42,
  );
  const [clip] = film.moments(false);
  assert.deepEqual(clip.lane, { from: [0, 1], time: 0.2, target: 1 });
  assert.equal(clip.player, "d");
});

test("repeat shots display the actual makes and attempts without hiding the latest location", () => {
  const first = { spot: [6, 3.8], made: false };
  const other = { spot: [6, 3.81], made: false };
  const last = { spot: [6, 3.8], made: true };
  const locations = chartLocations([first, other, { spot: null }, { spot: [0, NaN] }, last]);
  assert.deepEqual(locations, [
    { spot: other.spot, makes: 0, attempts: 1, latest: other },
    { spot: last.spot, makes: 1, attempts: 2, latest: last },
  ]);
});
