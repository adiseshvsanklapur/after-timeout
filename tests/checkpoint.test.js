import test from "node:test";
import assert from "node:assert/strict";
import { createFranchise, nextFixture } from "../src/franchise.js";
import { createMatch } from "../src/engine.js";
import {
  newTape,
  recordStep,
  readTape,
  saveTape,
  restoreMatch,
  clearTape,
  STEP,
} from "../src/checkpoint.js";

test("resuming a franchise rebuilds the same ball, players, clock and random sequence", () => {
  const career = createFranchise("davis", 127),
    f = nextFixture(career),
    match = createMatch(f),
    tape = newTape(f, career);
  let stored = null;
  const store = {
    getItem: () => stored,
    setItem: (_, s) => {
      stored = s;
    },
    removeItem: () => {
      stored = null;
    },
  };
  for (let t = 0; t < 1500; t++)
    match.update(
      STEP,
      recordStep(tape, {
        x: t < 180 ? 0.9 : 0,
        z: t < 45 ? 0.33 : 0,
        shoot: t % 210 > 165,
        screen: t === 60,
        pass: t % 320 === 0,
      }),
    );
  assert.ok(saveTape(store, tape));
  const replay = createMatch(f);
  restoreMatch(replay, readTape(store, f, career));
  assert.deepEqual(replay.state, match.state);
  for (let i = 0; i < 180; i++) {
    match.update(STEP, { auto: true });
    replay.update(STEP, { auto: true });
  }
  assert.deepEqual(replay.state, match.state);
  assert.equal(readTape(store, f, { ...career, revision: career.revision + 1 }), null);
  clearTape(store, "other", career.revision);
  assert.ok(stored);
  clearTape(store, f.id, career.revision);
  assert.equal(stored, null);
});

test("an older or diverging tab cannot rewind or replace the saved possession", () => {
  const fixture = { id: "first-game" },
    career = { revision: 2 };
  const tape = newTape(fixture, career);
  let raw = null;
  const store = {
    getItem: () => raw,
    setItem: (_, v) => {
      raw = v;
    },
    removeItem: () => {
      raw = null;
    },
  };
  recordStep(tape, { x: 1 });
  const other = structuredClone(tape);
  recordStep(tape, { screen: true });
  assert.ok(saveTape(store, tape));
  assert.equal(saveTape(store, other), false);
  recordStep(other, { shoot: true });
  recordStep(other, { x: 1 });
  assert.equal(saveTape(store, other), false);
  recordStep(tape, { shoot: true });
  assert.ok(saveTape(store, tape));
  clearTape(store, fixture.id, 1);
  assert.equal(readTape(store, fixture, career).tick, 3);
});

test("a v1 taped match resumes, accepts pull input, and restores the analog flight", () => {
  const career = createFranchise("oakland", 8801),
    f = nextFixture(career);
  const old = {
    v: 1,
    fixture: f.id,
    revision: career.revision,
    tick: 8,
    changes: [[0, 80, -12, 0]],
  };
  let raw = JSON.stringify(old);
  const store = {
    getItem: () => raw,
    setItem: (_, v) => {
      raw = v;
    },
  };
  const tape = readTape(store, f, career);
  assert.deepEqual(tape, old);
  const live = createMatch(f);
  restoreMatch(live, tape);
  for (let i = 0; i < 24; i++) {
    const control = recordStep(tape, { pullShot: { phase: "aim", power: i * 0.033, aim: -0.051 } });
    live.update(STEP, control);
  }
  live.update(STEP, recordStep(tape, { pullShot: { phase: "release", power: 0.808, aim: -0.06 } }));
  assert.equal(live.state.lastEvent.type, "shot");
  assert.equal(live.state.lastEvent.power, 0.81);
  assert.equal(tape.v, 2);
  assert.deepEqual(tape.changes[0], old.changes[0]);
  assert.ok(saveTape(store, tape));
  const replay = createMatch(f);
  restoreMatch(replay, readTape(store, f, career));
  assert.deepEqual(replay.state, live.state);
  for (let i = 0; i < 120; i++) {
    replay.update(STEP, {});
    live.update(STEP, {});
  }
  assert.deepEqual(replay.state, live.state);
  const corrupt = structuredClone(tape);
  corrupt.changes.at(-1)[5] = 120;
  raw = JSON.stringify(corrupt);
  assert.equal(readTape(store, f, career), null);
});

test("an analog sample cannot replace the same-tick legacy prefix in another tab", () => {
  const career = { revision: 0 },
    fixture = { id: "match" };
  const saved = newTape(fixture, career);
  recordStep(saved, {});
  let raw = JSON.stringify(saved);
  const store = {
    getItem: () => raw,
    setItem: (_, v) => {
      raw = v;
    },
  };
  const other = newTape(fixture, career);
  recordStep(other, { pullShot: { phase: "aim", power: 0.5, aim: 0 } });
  assert.equal(saveTape(store, other), false);
});

test("defensive edges upgrade a legacy tape and replay contest and steal distinctly", () => {
  const career = createFranchise("oakland", 81),
    f = nextFixture(career);
  const tape = { v: 1, fixture: f.id, revision: career.revision, tick: 0, changes: [] },
    live = createMatch(f);
  let raw = null;
  const store = {
    getItem: () => raw,
    setItem: (_, v) => {
      raw = v;
    },
  };
  for (let i = 0; i < 1930; i++) {
    const inputs = i === 1500 ? { contest: true } : i === 1600 ? { steal: true } : {};
    const delivered = recordStep(tape, inputs);
    assert.equal(delivered.contest, !!inputs.contest);
    assert.equal(delivered.steal, !!inputs.steal);
    live.update(STEP, delivered);
  }
  assert.equal(tape.v, 2);
  assert.ok(tape.changes.some((row) => row[3] === 64));
  assert.ok(tape.changes.some((row) => row[3] === 128));
  assert.ok(saveTape(store, tape));
  const restored = createMatch(f);
  restoreMatch(restored, readTape(store, f, career));
  assert.deepEqual(restored.state, live.state);
  raw = JSON.stringify({ ...tape, v: 1 });
  assert.equal(readTape(store, f, career), null);
});
