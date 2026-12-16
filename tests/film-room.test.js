import test from "node:test";
import assert from "node:assert/strict";
import { createGameFilm } from "../src/film-room.js";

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
