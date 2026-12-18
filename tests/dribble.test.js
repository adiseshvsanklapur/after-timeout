import test from "node:test";
import assert from "node:assert/strict";
import { createAudio } from "../src/audio.js";
import { WALKOUT_PYRO_AT } from "../src/broadcast.js";
import { BALL_RADIUS, createMatch, viewForSide } from "../src/engine.js";
import { applyCourt, courtPacket } from "../src/friend-match.js";
import { TEAMS } from "../src/franchise.js";
import { SCUFFLE } from "../src/postgame.js";

const step = 1 / 60;
const fixture = { home: TEAMS[0], away: TEAMS[1], multiplayer: true, seed: 104 };

test("floor contacts survive speed changes, different display rates and mirrored court snapshots", () => {
  const match = createMatch(fixture);
  const views = [1, 2, 3, 4].flatMap((stride) =>
    [false, true].map((remote) => ({
      stride,
      remote,
      audio: createAudio(),
      state: remote ? viewForSide(createMatch(fixture).state, 1) : match.state,
      seen: [],
    })),
  );
  const contacts = [];
  let y = match.state.ball.y;
  for (const view of views) assert.equal(view.audio.syncDribble(view.state), false);
  for (let i = 1; i <= 420; i++) {
    const s = match.update(step, i > 120 && i <= 240 ? { z: 1, sprint: true } : {});
    assert.equal(s.catchId, 1);
    if (s.bounceAt === s.elapsed) {
      assert.equal(s.ball.y, BALL_RADIUS);
      contacts.push(Math.round(s.elapsed * 1000));
    }
    assert.ok(Math.abs(s.ball.y - y) < 0.32, "cadence changes preserve the ball's arc");
    y = s.ball.y;
    for (const view of views) {
      if (i % view.stride) continue;
      if (view.remote) {
        const packet = JSON.parse(JSON.stringify(courtPacket(viewForSide(s, 1), 0)));
        assert.ok(applyCourt(view.state, packet));
      }
      if (view.audio.syncDribble(view.state)) {
        view.seen.push(Math.round(view.state.bounceAt * 1000));
        assert.ok(view.state.elapsed - view.state.bounceAt < view.stride * step + 0.001);
      }
    }
  }
  assert.ok(contacts.length >= 13);
  for (const view of views) assert.deepEqual(view.seen, contacts);
});

test("catches, gathered shots, passes, dead balls and resumed frames do not replay a thud", () => {
  const match = createMatch(fixture);
  const audio = createAudio();
  const next = (controls) => audio.syncDribble(match.update(step, controls));
  for (let i = 0; i < 13; i++) assert.equal(next({}), false);
  for (let i = 0; i < 35; i++) assert.equal(next({ shoot: true }), false);
  assert.equal(match.state.bounceAt, null);
  assert.equal(next({ cancelShot: true }), false);
  for (let i = 0; i < 10; i++) assert.equal(next({}), false);
  assert.equal(next({ pass: true }), false);
  for (let i = 0; i < 60 && !match.state.ball.holder; i++) assert.equal(next({}), false);
  assert.equal(match.state.catchId, 2);
  for (let i = 0; i < 6; i++) assert.equal(next({}), false);
  let hit = false;
  for (let i = 0; i < 30 && !hit; i++) hit = next({});
  assert.ok(hit);
  const s = match.state;
  audio.resetDribble();
  assert.equal(audio.syncDribble(s), false);
  assert.equal(audio.syncDribble({ ...s, phase: "practiceResult" }), false);
  assert.equal(audio.syncDribble({ ...s, catchId: 3 }), false);
  assert.equal(audio.syncDribble({ ...s, catchId: 3, elapsed: s.elapsed + 1 }), false);
  const peer = viewForSide(s, 1);
  const packet = courtPacket(peer, 0);
  assert.equal(applyCourt(peer, { ...packet, bounceAt: packet.elapsed + 1 }), false);
});

function recordAudioSources(t, decodeAudioData) {
  const original = globalThis.AudioContext;
  t.after(() => {
    if (original === undefined) delete globalThis.AudioContext;
    else globalThis.AudioContext = original;
  });
  const sources = [];
  const param = {
    cancelScheduledValues() {},
    setTargetAtTime() {},
    setValueAtTime() {},
    exponentialRampToValueAtTime() {},
  };
  const node = () => ({ connect() {}, disconnect() {} });
  globalThis.AudioContext = class {
    state = "running";
    async close() { this.state = "closed"; }
    currentTime = 0;
    sampleRate = 8000;
    decodeAudioData = decodeAudioData;
    createGain = () => ({ ...node(), gain: param });
    createBiquadFilter = () => ({ ...node(), frequency: {}, Q: {} });
    createBuffer = (_, size) => ({ getChannelData: () => new Float32Array(size) });
    createBufferSource = () => ({
      ...node(),
      start(at, offset) { this.startedAt = at; this.offset = offset; sources.push(this); },
      stop(at = 0) {
        this.stops ??= [];
        this.stops.push(at);
        if (at === 0) this.onended?.();
      },
    });
    createOscillator = () => ({
      ...this.createBufferSource(),
      frequency: param,
    });
  };
  return sources;
}

test("duplicate paints and mute preserve the contact pose and play each audible bounce only once", (t) => {
  const sources = recordAudioSources(t);
  const audio = createAudio();
  const s = { phase: "live", ball: { holder: "guard" }, catchId: 5, elapsed: 1, bounceAt: 0.9 };
  audio.unlock();
  assert.equal(audio.syncDribble(s), false);
  s.elapsed = s.bounceAt = 1.05;
  assert.equal(audio.syncDribble(s), true);
  assert.equal(audio.syncDribble(s), true);
  assert.equal(sources.filter(source => source.frequency).length, 1);
  audio.setEnabled(false);
  s.elapsed = s.bounceAt = 1.13;
  assert.equal(audio.syncDribble(s), true);
  audio.setEnabled(true);
  assert.equal(audio.syncDribble(s), true);
  assert.equal(sources.filter(source => source.frequency).length, 1);
  // A stalled renderer cannot replay the latest historical sound on return.
  s.elapsed = s.bounceAt = 1.84;
  assert.equal(audio.syncDribble(s), false);
  assert.equal(sources.filter(source => source.frequency).length, 1);
});

test("arena audio anticipates, then replaces the audience with a real cheer or gasp at the outcome", async (t) => {
  const recording = {};
  let decoded;
  const sources = recordAudioSources(t, () => new Promise(resolve => { decoded = resolve; }));
  const audio = createAudio();
  audio.unlock();
  const highlight = { highlight: true, rivalry: true };
  audio.event({ id: 1, type: "shot", dunk: true }, highlight);
  assert.equal(sources.filter(s => s.type === "sawtooth").length, 3, "the first shot has a voiced audience during decode");
  decoded(recording);
  await Promise.resolve();
  audio.event({ id: 2, type: "score", points: 2, dunk: true }, highlight);
  const takes = () => sources.filter(source => source.buffer === recording);
  assert.equal(takes().length, 1);
  const cheer = takes()[0];
  assert.ok(cheer.offset < 4.20 && cheer.stops[0] > 2, "most of the crowd swell follows the rim");
  const sourceCount = sources.length;
  audio.event({ id: 2, type: "score", points: 2, dunk: true }, highlight);
  assert.equal(sources.length, sourceCount);
  audio.event({ id: 3, type: "miss", airball: true }, highlight);
  assert.equal(takes().length, 2);
  assert.equal(takes()[1].offset, 4.30, "an airball has a gasp even without rim contact");
  assert.ok(cheer.stops.at(-1) < 0.1, "a new outcome replaces the old crowd");
  assert.equal(sources.length, sourceCount + 1, "a miss cannot ignite the jets");
  audio.stopCrowd();
  assert.ok(takes()[1].stops.at(-1) < 0.1);
  audio.setEnabled(false);
  audio.event({ type: "block" }, highlight);
  assert.equal(takes().length, 2);
});

test("entrance sound follows the visual jets and stops when the player skips", (t) => {
  const sources = recordAudioSources(t);
  const audio = createAudio();
  audio.unlock();
  const special = { age: 0, pyro: true };
  audio.syncWalkout(special);
  special.age = WALKOUT_PYRO_AT - 0.01;
  audio.syncWalkout(special);
  assert.equal(sources.length, 1, "only the crowd before ignition");
  special.age = WALKOUT_PYRO_AT;
  audio.syncWalkout(special);
  audio.syncWalkout(special);
  assert.equal(sources.length, 3, "a single whoosh and low thump on ignition");
  audio.syncWalkout(null);
  assert.ok(sources.every(source => source.stops.at(-1) === 0));

  const ordinary = { age: 0, pyro: false };
  audio.syncWalkout(ordinary);
  ordinary.age = WALKOUT_PYRO_AT;
  audio.syncWalkout(ordinary);
  assert.equal(sources.length, 4, "ordinary walkouts only have the crowd");
  audio.setEnabled(false);
  special.age = 0;
  audio.syncWalkout(special);
  special.age = WALKOUT_PYRO_AT;
  audio.syncWalkout(special);
  audio.setEnabled(true);
  special.age = 1;
  audio.syncWalkout(special);
  assert.equal(sources.length, 4, "unmuting after ignition leaves elapsed cues silent");
});

test("title sounds wait for a gesture, debounce navigation and respect mute", (t) => {
  const sources = recordAudioSources(t);
  const audio = createAudio();
  audio.menu(true);
  assert.equal(sources.length, 0);
  audio.unlock();
  audio.menu(true);
  assert.equal(sources.length, 4);
  audio.menu(false);
  assert.equal(sources.length, 4);
  audio.setEnabled(false);
  assert.ok(sources.every(source => source.stops.at(-1) === 0.025));
  audio.destroy();
  audio.setEnabled(false);
  audio.unlock();
  audio.menu(false);
  assert.equal(sources.length, 4);
});

test("countdown ticks respect mute and the postgame slap plays once at contact", async t => {
  const sample = {};
  const sources = recordAudioSources(t, async () => sample);
  const audio = createAudio();
  audio.unlock();
  await Promise.resolve();
  audio.clockTick("game", 5);
  assert.equal(sources.length, 2);
  audio.setEnabled(false);
  audio.clockTick("shot", 2);
  assert.equal(sources.length, 2);
  audio.setEnabled(true);
  const scene = { age: 0, heated: false };
  audio.syncPostgame(scene);
  assert.equal(sources.at(-1).buffer, sample);
  scene.age = 1.24;
  audio.syncPostgame(scene);
  audio.syncPostgame(scene);
  for (const age of [SCUFFLE.reply, SCUFFLE.whistle]) {
    scene.age = age;
    audio.syncPostgame(scene);
  }
  assert.equal(sources.length, 5);
  audio.syncPostgame(null);
  assert.ok(sources.slice(2).every(s => s.stops.at(-1) < .08));
});

test("both shoves have a single impact and foot squeak before the separation whistle", t => {
  const sources = recordAudioSources(t);
  const audio = createAudio();
  audio.unlock();
  const scene = { age: 0, heated: true };
  audio.syncPostgame(scene);
  assert.equal(sources.length, 1, "only the crowd on entrance");
  for (const beat of [SCUFFLE.shove, SCUFFLE.reply, SCUFFLE.whistle]) {
    const count = sources.length;
    scene.age = beat - .01;
    audio.syncPostgame(scene);
    assert.equal(sources.length, count, "no early cues");
    scene.age = beat;
    audio.syncPostgame(scene);
    audio.syncPostgame(scene);
    const notes = sources.slice(count);
    if (beat === SCUFFLE.whistle) {
      assert.deepEqual(notes.map(note => note.type), ["sine", "sine"]);
    } else {
      assert.deepEqual(notes.map(note => note.type), [undefined, "triangle", "sine"]);
      assert.ok(notes[0].buffer);
      assert.ok(notes[2].startedAt > notes[1].startedAt, "the shoe skids after contact");
    }
  }
  audio.syncPostgame(null);
  assert.ok(sources.every(s => s.stops.at(-1) < .08));
});

test("muted contact stays silent after unmuting, and skipping stops the reply", t => {
  const sources = recordAudioSources(t);
  const audio = createAudio();
  audio.unlock();
  audio.setEnabled(false);
  const scene = { age: SCUFFLE.shove, heated: true };
  audio.syncPostgame(scene);
  audio.setEnabled(true);
  scene.age += .01;
  audio.syncPostgame(scene);
  assert.equal(sources.length, 0);
  scene.age = SCUFFLE.reply + .04;
  audio.syncPostgame(scene);
  assert.equal(sources.length, 3);
  audio.syncPostgame(null);
  assert.ok(sources.every(s => s.stops.at(-1) < .08));
});

test("a heated finish skips missed beats and whistles once at separation", t => {
  const sources = recordAudioSources(t);
  const audio = createAudio();
  audio.unlock();
  const scene = { age: SCUFFLE.reply + .22, heated: true };
  audio.syncPostgame(scene);
  assert.equal(sources.length, 0);
  scene.age = SCUFFLE.whistle;
  audio.syncPostgame(scene);
  audio.syncPostgame(scene);
  assert.equal(sources.length, 2);
  audio.syncPostgame(null);
  assert.ok(sources.every(s => s.stops.at(-1) < .08));
});
