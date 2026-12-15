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
