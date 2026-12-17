import test from "node:test";
import assert from "node:assert/strict";
import { createFranchise, nextFixture } from "../src/franchise.js";
import { aimShotGuide, createMatch, skillReleaseCue } from "../src/engine.js";
import {
  newTape,
  recordStep,
  readTape,
  saveTape,
  restoreMatch,
  clearTape,
  clearFranchiseTapes,
  CHECKPOINT_KEY,
  MATCH_RULES,
  RANGE_CHECKPOINT_KEY,
  LANE_CHECKPOINT_KEY,
  SKILL_CHECKPOINT_KEY,
  AIM_CHECKPOINT_KEY,
  DIFFICULTY_CHECKPOINT_KEY,
  SHOOTING_CHECKPOINT_KEY,
  PRESSURE_CHECKPOINT_KEY,
  CHEMISTRY_CHECKPOINT_KEY,
  LEGACY_CHECKPOINT_KEY,
  STEP,
} from "../src/checkpoint.js";

test("deleting a club clears its current and archived fixtures without touching a different save", () => {
  const data = new Map([
    [CHECKPOINT_KEY, JSON.stringify({ fixture: "backspin-17-3-final-0-backspin-crosscut", revision: 31 })],
    [RANGE_CHECKPOINT_KEY, JSON.stringify({ fixture: "backspin-17-2-regular-2-backspin-highrail", revision: 18 })],
    [LANE_CHECKPOINT_KEY, JSON.stringify({ fixture: "backspin-17-2-final-1-backspin-crosscut", revision: 22 })],
    [LEGACY_CHECKPOINT_KEY, JSON.stringify({ fixture: "davis-17-1-regular-0-davis-oakland", revision: 0 })],
    [SKILL_CHECKPOINT_KEY, JSON.stringify({ fixture: "backspin-170-2-final-0-backspin-crosscut", revision: 20 })],
  ]);
  clearFranchiseTapes({getItem: (key) => data.get(key), removeItem: (key) => data.delete(key)}, {
    teamId: "backspin", seed: 17,
  });
  assert.deepEqual([...data.keys()], [SKILL_CHECKPOINT_KEY]);
});

test("a saved v9 deep shooting possession keeps its original flight and upgrades future gathers", () => {
  const career = createFranchise("crosscut", 42);
  const fixture = { ...nextFixture(career), practiceSpot: { x: -12.4, z: 0 } };
  const old = newTape(fixture, career);
  const golden = createMatch(fixture);
  const release = { pullShot: { phase: "release", aim: 0, power: 0.95 } };
  golden.update(STEP, { ...recordStep(old, release), legacyRange: true });
  for (let i = 0; i < 24; i++) golden.update(STEP, { ...recordStep(old, {}), legacyRange: true });
  old.v = 9;
  delete old.rangeFrom;
  delete old.heaveFrom;
  assert.equal(golden.state.lastEvent.release, "On target");
  const data = new Map([[LANE_CHECKPOINT_KEY, JSON.stringify(old)]]);
  const storage = {getItem:key=>data.get(key), setItem:(key, value)=>data.set(key,value)};
  const tape = readTape(storage, fixture, career), match = createMatch(fixture);
  restoreMatch(match, tape);
  assert.deepEqual(match.state, golden.state);
  for (let i = 0; i < 80; i++) match.update(STEP, recordStep(tape, {}));
  assert.equal(match.state.players[0].fgm, 1);
  assert.equal(tape.rangeFrom, old.tick);
  assert.equal(saveTape(storage, tape), true);
  assert.equal(saveTape(storage, { ...tape, rangeFrom: 0 }), false);
  const replay = createMatch(fixture);
  restoreMatch(replay, readTape(storage, fixture, career));
  assert.deepEqual(replay.state, match.state);
  const fresh = createMatch(fixture);
  fresh.update(STEP, release);
  for (let i = 0; i < 104; i++) fresh.update(STEP, {});
  assert.equal(fresh.state.players[0].fgm, 0);
});

test("the v10 backcourt meter restores its exact release and flight before migrating the next tick", () => {
  const career = createFranchise("crosscut", 42);
  const fixture = { ...nextFixture(career), difficulty: "medium", practiceSpot: { x: -12.4, z: 0 } };
  const old = {
    ...newTape(fixture, career), v: 10, tick: 39, changes: [[0, 0, 0, 1], [14, 0, 0, 0]],
  };
  delete old.heaveFrom;
  const values = new Map([[RANGE_CHECKPOINT_KEY, JSON.stringify(old)]]);
  const storage = { getItem: k => values.get(k), setItem: (k, v) => values.set(k, v) };
  const tape = readTape(storage, fixture, career);
  const match = createMatch(fixture);
  restoreMatch(match, tape);
  assert.equal(match.state.lastEvent.release, "On target");
  assert.equal(match.state.lastEvent.power, 0.7777777777777777);
  assert.deepEqual(match.state.ball, {
    x: -3.7983606557377065, y: 6.6150930156170675, z: 0.09877049180327868, holder: null,
  });
  for (let n = 0; n < 80; n++) match.update(STEP, recordStep(tape, {}));
  assert.equal(tape.v, MATCH_RULES);
  assert.equal(tape.rangeFrom, 0);
  assert.equal(tape.heaveFrom, old.tick);
  assert.equal(match.state.players[0].fgm, 1);
  assert.equal(saveTape(storage, tape), true);
  assert.equal(saveTape(storage, { ...tape, heaveFrom: 0 }), false);
  const fresh = createMatch(fixture);
  restoreMatch(fresh, readTape(storage, fixture, career));
  assert.deepEqual(fresh.state, match.state);
  for (const heaveFrom of [-1, tape.tick + 1, 10.5, undefined]) {
    values.set(CHECKPOINT_KEY, JSON.stringify({ ...tape, heaveFrom }));
    assert.equal(readTape(storage, fixture, career).v, 10);
  }
});

test("resuming a franchise rebuilds the same ball, players, clock and random sequence", () => {
  const career = createFranchise("backspin", 127),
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
  const career = createFranchise("crosscut", 8801),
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
  assert.equal(live.state.lastEvent.power, 0.808);
  assert.equal(tape.v, MATCH_RULES);
  assert.equal(tape.difficultyFrom, old.tick);
  assert.equal(tape.chemistryFrom, old.tick);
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
  const career = createFranchise("crosscut", 81),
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
  assert.equal(tape.v, MATCH_RULES);
  assert.equal(tape.chemistryFrom, 0);
  assert.ok(tape.changes.some((row) => row[3] === 64));
  assert.ok(tape.changes.some((row) => row[3] === 128));
  assert.ok(saveTape(store, tape));
  const restored = createMatch(f);
  restoreMatch(restored, readTape(store, f, career));
  assert.deepEqual(restored.state, live.state);
  raw = JSON.stringify({ ...tape, v: 1 });
  assert.equal(readTape(store, f, career), null);
});

test("a shipped v2 possession replays original physics, then uses chemistry from the first new tick", () => {
  const career = createFranchise("crosscut", 1695);
  const fixture = nextFixture(career);
  // Original v0.3 fixture, input tape and box score. Every 430 ticks the
  // guard runs, passes three times and attempts an analog shot.
  const old = {
    v: 2,
    fixture: "oakland-1695-1-regular-0-davis-oakland",
    revision: career.revision,
    tick: 4410,
    changes: [],
  };
  const cycle = [
    [0, 70, 0, 0],
    [2, 70, 0, 2],
    [3, 70, 0, 0],
    [34, 70, 0, 2],
    [35, 70, 0, 0],
    [73, 70, 0, 2],
    [74, 70, 0, 0],
    [130, 0, 0, 0],
    [160, 0, 0, 0, 1, 47, 4],
    [161, 0, 0, 0, 2, 66, 11],
    [162, 0, 0, 0],
  ];
  for (let start = 0; start < old.tick; start += 430) {
    for (const [offset, ...sample] of cycle)
      if (start + offset < old.tick) old.changes.push([start + offset, ...sample]);
  }
  const saved = new Map([[LEGACY_CHECKPOINT_KEY, JSON.stringify(old)]]);
  const store = {
    getItem: (key) => saved.get(key),
    setItem: (key, value) => saved.set(key, value),
    removeItem: (key) => saved.delete(key),
  };
  const tape = readTape(store, fixture, career);
  assert.equal(tape.fixture, fixture.id);
  assert.equal(fixture.seed, 504631989);
  const match = createMatch(fixture);
  restoreMatch(match, tape);
  assert.deepEqual(match.state.score, [2, 25]);
  assert.deepEqual(
    match.state.teamStats.map((t) => [t.fga, t.fgm, t.assists]),
    [
      [9, 1, 1],
      [9, 9, 5],
    ],
  );
  assert.equal(match.state.quarter, 2);
  assert.ok(Math.abs(match.state.seconds - 57.41666666666681) < 1e-9);
  assert.equal(match.state.catchId, 32);
  assert.equal(match.state.ball.holder, "0:crosscut-2");
  assert.ok(Math.abs(match.state.ball.x + 8.231342276799586) < 1e-9);
  assert.deepEqual(
    match.state.chemistry.map((t) => t.value),
    [0, 0],
  );
  match.update(STEP, recordStep(tape, { pass: true }));
  for (let i = 0; i < 45; i++) match.update(STEP, recordStep(tape, {}));
  assert.equal(match.state.chemistry[0].value, 8);
  assert.equal(tape.chemistryFrom, old.tick);
  assert.ok(saveTape(store, tape));
  const wrong = { ...tape, chemistryFrom: 0 };
  assert.equal(saveTape(store, wrong), false);
  // An older open tab can still write its own key, without replacing the new game.
  const oldTab = { ...old, tick: old.tick + 80 };
  saved.set(LEGACY_CHECKPOINT_KEY, JSON.stringify(oldTab));
  const again = createMatch(fixture);
  restoreMatch(again, readTape(store, fixture, career));
  assert.deepEqual(again.state, match.state);
  assert.notEqual(CHECKPOINT_KEY, LEGACY_CHECKPOINT_KEY);
  saved.set(LEGACY_CHECKPOINT_KEY, JSON.stringify({ ...old, revision: old.revision + 1 }));
  clearTape(store, fixture.id, career.revision);
  assert.ok(!saved.has(CHECKPOINT_KEY) && saved.has(LEGACY_CHECKPOINT_KEY));
});

test("a v3 save with an extended shot gather resumes its exact ball and chemistry before pressure begins", () => {
  const career = createFranchise("crosscut", 1695),
    fixture = nextFixture(career);
  const old = {
    v: 3,
    chemistryFrom: 0,
    fixture: fixture.id,
    revision: career.revision,
    tick: 260,
    changes: [
      [0, 0, 0, 0],
      [3, 0, 0, 2],
      [4, 0, 0, 0],
      [89, 0, 0, 0, 1, 67, 0],
    ],
  };
  const values = new Map([[CHEMISTRY_CHECKPOINT_KEY, JSON.stringify(old)]]);
  const storage = {
    getItem: (key) => values.get(key),
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  };
  const match = createMatch(fixture),
    tape = readTape(storage, fixture, career);
  restoreMatch(match, tape);
  // Golden values from the shipped v3 engine after holding for 171 ticks.
  assert.equal(match.state.ball.holder, "0:crosscut-14");
  assert.equal(match.state.catchId, 2);
  assert.deepEqual(
    match.state.chemistry.map((c) => c.value),
    [8, 0],
  );
  assert.ok(Math.abs(match.state.ball.x - 0.9379449041254752) < 1e-9);
  assert.ok(Math.abs(match.state.shotGuide.targetZ - 0.8971182293356496) < 1e-9);
  assert.equal(match.state.shotPressure, null);
  const input = { pullShot: { phase: "aim", power: 0.67, aim: 0 } };
  match.update(STEP, recordStep(tape, input));
  assert.equal(tape.v, MATCH_RULES);
  assert.equal(tape.chemistryFrom, 0);
  assert.equal(tape.pressureFrom, old.tick);
  assert.ok(match.state.shotPressure.remaining > 1.5);
  assert.ok(saveTape(storage, tape));
  const restored = createMatch(fixture);
  restoreMatch(restored, readTape(storage, fixture, career));
  assert.deepEqual(restored.state, match.state);
  assert.equal(saveTape(storage, { ...tape, pressureFrom: 0 }), false);
  // An older tab can still write to v3, but cannot rewind the upgraded match.
  values.set(CHEMISTRY_CHECKPOINT_KEY, JSON.stringify({ ...old, tick: old.tick + 10 }));
  assert.equal(readTape(storage, fixture, career).v, MATCH_RULES);
  clearTape(storage, fixture.id, career.revision);
  assert.equal(values.size, 0);
});

test("v4 and v5 resume their own scoring rules and keep the same game through subsequent v6 saves", () => {
  const career = createFranchise("backspin", 127),
    fixture = nextFixture(career);
  const old = {
    v: 4,
    pressureFrom: 0,
    chemistryFrom: 0,
    tick: 4500,
    revision: career.revision,
    fixture: fixture.id,
    changes: [],
  };
  for (let t = 0; t < old.tick; t++) {
    const beat = t % 220;
    const row = [beat < 110 ? 100 : 0, 0, beat === 33 ? 2 : 0];
    if (beat >= 111 && beat <= 148) row.push(beat === 148 ? 2 : 1, 62, 0);
    const prior = old.changes.at(-1)?.slice(1);
    if (JSON.stringify(row) !== JSON.stringify(prior)) old.changes.push([t, ...row]);
  }
  // Golden states from the published v0.5 and v0.6 engines for identical inputs.
  for (const [key, original, expected] of [
    [
      PRESSURE_CHECKPOINT_KEY,
      old,
      {
        score: [2, 6],
        catchId: 32,
        seconds: 50.00000000000057,
        ball: {
          x: 1.782454938655614,
          y: 1.0132982529173624,
          z: -0.871117901462503,
          holder: "1:crosscut-24",
        },
        box: [
          [10, 1],
          [9, 3],
        ],
        chemistry: [36, 12],
      },
    ],
    [
      SHOOTING_CHECKPOINT_KEY,
      { ...old, v: 5, shootingFrom: 0 },
      {
        score: [7, 10],
        catchId: 33,
        seconds: 52.53333333333376,
        ball: {
          x: 3.1528548672284646,
          y: 1.0132982529173624,
          z: 1.2834544165432853,
          holder: "1:crosscut-2",
        },
        box: [
          [8, 3],
          [9, 4],
        ],
        chemistry: [32, 16],
      },
    ],
  ]) {
    const map = new Map([[key, JSON.stringify(original)]]);
    const storage = {
      getItem: (k) => map.get(k),
      setItem: (k, v) => map.set(k, v),
      removeItem: (k) => map.delete(k),
    };
    const tape = readTape(storage, fixture, career);
    const m = createMatch({ ...fixture, difficulty: "hard" });
    restoreMatch(m, tape);
    const s = m.state;
    assert.deepEqual(s.score, expected.score);
    assert.equal(s.catchId, expected.catchId);
    assert.equal(s.seconds, expected.seconds);
    assert.deepEqual(s.ball, expected.ball);
    assert.deepEqual(
      s.teamStats.map((t) => [t.fga, t.fgm]),
      expected.box,
    );
    assert.deepEqual(
      s.chemistry.map((c) => c.value),
      expected.chemistry,
    );
    assert.equal(s.difficulty, "medium");
    m.update(STEP, recordStep(tape, {}));
    assert.equal(tape.shootingFrom, original.shootingFrom ?? old.tick);
    assert.equal(tape.difficultyFrom, old.tick);
    assert.ok(saveTape(storage, tape));
    assert.equal(saveTape(storage, { ...tape, difficultyFrom: 0 }), false);
    if (original.v === 4) assert.equal(saveTape(storage, { ...tape, shootingFrom: 0 }), false);
    const again = createMatch({ ...fixture, difficulty: "easy" });
    restoreMatch(again, readTape(storage, fixture, career));
    assert.deepEqual(again.state, m.state);
    clearTape(storage, fixture.id, career.revision);
    assert.equal(map.size, 0);
  }
});

test("a new tape retains its selected difficulty, explicit upward gathers and keyboard cancellation", () => {
  const career = createFranchise("crosscut", 42),
    fixture = { ...nextFixture(career), difficulty: "hard", practiceSpot: { x: 11, z: 0.2 } };
  const m = createMatch(fixture),
    tape = newTape(fixture, career);
  m.update(STEP, recordStep(tape, { shoot: true }));
  m.update(STEP, recordStep(tape, { cancelShot: true }));
  const pull = { kind: "dunk", power: 0.92, aim: 0.02 };
  for (let i = 0; i < 27; i++)
    m.update(STEP, recordStep(tape, { pullShot: { ...pull, phase: "aim" } }));
  m.update(STEP, recordStep(tape, { pullShot: { ...pull, phase: "release" } }));
  for (let i = 0; i < 8; i++) m.update(STEP, recordStep(tape, {}));
  assert.equal(m.state.players[0].anim, "dunkTomahawk");
  assert.equal(m.state.players[0].fga, 1);
  let raw = JSON.stringify(tape);
  const storage = {
    getItem: (k) => (k === CHECKPOINT_KEY ? raw : null),
    setItem: (k, value) => {
      if (k === CHECKPOINT_KEY) raw = value;
    },
  };
  const replay = createMatch({ ...fixture, difficulty: "easy" });
  restoreMatch(replay, readTape(storage, fixture, career));
  assert.equal(replay.state.difficulty, "hard");
  assert.deepEqual(replay.state, m.state);
  assert.equal(saveTape(storage, { ...tape, difficulty: "easy" }), false);
  for (const invalid of [
    { skillFrom: -1 },
    { skillFrom: tape.tick + 1 },
    { aimFrom: -1 },
    { aimFrom: tape.tick + 1 },
    { shootingFrom: 30 },
    { difficultyFrom: -1 },
    { difficultyFrom: tape.tick + 1 },
    { difficulty: ["medium"] },
    { difficulty: "pro" },
  ]) {
    raw = JSON.stringify({ ...tape, ...invalid });
    assert.equal(readTape(storage, fixture, career), null);
  }
});

function wingTapeInputs(old) {
  for (let t = 0; t < old.tick; t++) {
    const beat = t % 220;
    const row = [beat < 110 ? 100 : 0, 0, beat === 33 ? 2 : 0];
    if (beat >= 111 && beat <= 148) row.push(beat === 148 ? 2 : 1, 62, 32);
    if (row.join(",") !== old.changes.at(-1)?.slice(1).join(",")) old.changes.push([t, ...row]);
  }
}

test("v6 wing inputs replay their published outcome, then migrate to steerable aim", () => {
  const career = createFranchise("backspin", 127);
  const fixture = nextFixture(career);
  const old = {
    v: 6,
    difficulty: "hard",
    difficultyFrom: 0,
    shootingFrom: 0,
    pressureFrom: 0,
    chemistryFrom: 0,
    fixture: fixture.id,
    revision: career.revision,
    tick: 4500,
    changes: [],
  };
  wingTapeInputs(old);
  const values = new Map([[DIFFICULTY_CHECKPOINT_KEY, JSON.stringify(old)]]);
  const storage = {
    getItem: (key) => values.get(key),
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  };
  const tape = readTape(storage, fixture, career);
  const m = createMatch(fixture);
  restoreMatch(m, tape);
  // Captured from 158ba2b, including its different off-axis shot outcomes.
  assert.deepEqual(m.state.score, [5, 11]);
  assert.equal(m.state.catchId, 34);
  assert.deepEqual(m.state.ball, {
    x: 5.044896140275717,
    y: 0.40763715153414387,
    z: 1.0424300505500048,
    holder: "1:crosscut-2",
  });
  assert.deepEqual(
    m.state.teamStats.map((t) => [t.fga, t.fgm]),
    [
      [8, 2],
      [7, 4],
    ],
  );
  for (let i = 0; i < 360; i++) m.update(STEP, recordStep(tape, { shoot: i % 97 < 22, z: 0.32 }));
  assert.equal(tape.v, MATCH_RULES);
  assert.equal(tape.aimFrom, old.tick);
  assert.equal(tape.difficulty, "hard");
  assert.equal(saveTape(storage, tape), true);
  assert.equal(saveTape(storage, { ...tape, aimFrom: 1 }), false);
  const restored = createMatch(fixture);
  restoreMatch(restored, readTape(storage, fixture, career));
  assert.deepEqual(restored.state, m.state);
  clearTape(storage, fixture.id, career.revision);
  assert.equal(values.size, 0);
});

test("v7 franchise tapes reproduce the published shots and switch to skill on the first new tick", () => {
  const career = createFranchise("backspin", 127),
    fixture = nextFixture(career);
  const old = {
    v: 7,
    aimFrom: 0,
    difficulty: "hard",
    difficultyFrom: 0,
    shootingFrom: 0,
    pressureFrom: 0,
    chemistryFrom: 0,
    fixture: fixture.id,
    revision: career.revision,
    tick: 4500,
    changes: [],
  };
  wingTapeInputs(old);
  const values = new Map([[AIM_CHECKPOINT_KEY, JSON.stringify(old)]]);
  const storage = {
    getItem: (key) => values.get(key),
    setItem: (key, v) => values.set(key, v),
    removeItem: (key) => values.delete(key),
  };
  const tape = readTape(storage, fixture, career),
    m = createMatch(fixture);
  restoreMatch(m, tape);
  // Golden state from the published Open Court commit 0505074.
  assert.deepEqual(m.state.score, [0, 9]);
  assert.equal(m.state.catchId, 33);
  assert.deepEqual(m.state.ball, {
    x: 11.14645916964281,
    y: 1.0643999999998885,
    z: -6.427941998409615,
    holder: "0:backspin-7",
  });
  assert.deepEqual(
    m.state.teamStats.map((t) => [t.fga, t.fgm]),
    [
      [11, 0],
      [5, 3],
    ],
  );
  const stroke = { kind: "layup", power: 0.6, aim: 0.02 };
  for (const phase of ["aim", "release"]) {
    const decoded = recordStep(tape, { pullShot: { ...stroke, phase } });
    assert.deepEqual(decoded.pullShot, { ...stroke, phase });
    m.update(STEP, decoded);
  }
  assert.equal(tape.skillFrom, old.tick);
  assert.equal(tape.v, MATCH_RULES);
  assert.ok(saveTape(storage, tape));
  assert.equal(saveTape(storage, { ...tape, skillFrom: 1 }), false);
  const again = createMatch(fixture);
  restoreMatch(again, readTape(storage, fixture, career));
  assert.deepEqual(again.state, m.state);
  clearTape(storage, fixture.id, career.revision);
  assert.equal(values.size, 0);
});

test("franchise releases retain the meter's exact power and aim at both edges of the band", () => {
  const career = createFranchise("backspin", 703);
  const fixture = { ...nextFixture(career), difficulty: "hard", practiceSpot: { x: 5.2, z: 0 } };
  const m = createMatch(fixture),
    tape = newTape(fixture, career);
  const p = m.state.players[0];
  const power = 0.5549;
  const aim = 0.13 / (0.93 + 0.055 * (12.4 - p.x)) - 0.00001;
  const stroke = { power, aim };
  const cue = skillReleaseCue(m.state, p, "jump", power, aimShotGuide(p, stroke));
  assert.equal(cue.ready, true);
  const roundedPower = Math.round(power * 100) / 100;
  assert.equal(
    skillReleaseCue(m.state, p, "jump", roundedPower, aimShotGuide(p, stroke)).ready,
    false,
  );
  assert.equal(aimShotGuide(p, { power, aim: Math.round(100 * aim) / 100 }).aligned, false);
  for (const phase of ["aim", "release"]) {
    const control = recordStep(tape, { pullShot: { phase, ...stroke } });
    assert.deepEqual(control.pullShot, { phase, ...stroke });
    m.update(STEP, control);
    if (phase === "aim") assert.deepEqual(m.state.releaseCue, cue);
  }
  for (let i = 0; i < 100; i++) m.update(STEP, recordStep(tape, {}));
  assert.equal(p.fgm, 1);
  const store = { getItem: () => JSON.stringify(tape) },
    replay = createMatch(fixture);
  restoreMatch(replay, readTape(store, fixture, career));
  assert.deepEqual(replay.state, m.state);
});

test("the first precise shot row starts its own run when an old percentage equals a full stroke", () => {
  const tape = {
    v: 7,
    aimFrom: 0,
    skillFrom: undefined,
    difficulty: "hard",
    difficultyFrom: 0,
    shootingFrom: 0,
    pressureFrom: 0,
    chemistryFrom: 0,
    tick: 1,
    changes: [[0, 0, 0, 0, 1, 1, 0]],
    fixture: "fixture",
    revision: 0,
  };
  recordStep(tape, { pullShot: { phase: "aim", power: 1, aim: 0 } });
  const values = [];
  restoreMatch({ state: {}, update: (_dt, input) => values.push(input.pullShot.power) }, tape);
  assert.deepEqual(values, [0.01, 1]);
});

test("a v8 airborne pass restores at its published position and upgrades only future passes", () => {
  const career = createFranchise("crosscut", 661), fixture = nextFixture(career);
  const old = newTape(fixture, career);
  for (let t = 0; t < 1402; t++)
    recordStep(old, {
      pass: t % 45 === 0, x: t % 200 < 20 ? 0.3 : 0,
      z: t % 80 < 35 ? -0.6 : 0, shoot: t % 265 > 215,
    });
  old.v = 8;
  delete old.lanesFrom;
  const values = new Map([[SKILL_CHECKPOINT_KEY, JSON.stringify(old)]]);
  const storage = {
    getItem: key => values.get(key),
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key),
  };
  const tape = readTape(storage, fixture, career), m = createMatch(fixture);
  restoreMatch(m, tape);
  // Golden flight from the pre-interception engine in 71a4888.
  assert.equal(m.state.catchId, 32);
  assert.deepEqual(m.state.ball, {
    x: 10.855346933154646, y: 1.3499187580007468, z: -4.239812050173617, holder: null,
  });
  assert.equal(m.state.lastEvent.type, "pass");
  for (let t = 0; t < 800; t++)
    m.update(STEP, recordStep(tape, { pass: t % 50 === 0, z: t % 100 > 50 ? 1 : 0 }));
  assert.equal(tape.lanesFrom, old.tick);
  assert.ok(saveTape(storage, tape));
  assert.equal(saveTape(storage, { ...tape, lanesFrom: 0 }), false);
  const restored = createMatch(fixture);
  restoreMatch(restored, readTape(storage, fixture, career));
  assert.deepEqual(restored.state, m.state);
  clearTape(storage, fixture.id, career.revision);
  assert.equal(values.size, 0);
});
