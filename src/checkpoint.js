// Run-length encoded, fixed-step input history. Replaying it reconstructs the
// seeded engine including an in-flight ball and its private random state.
import { canonicalFixtureId } from "./league-ids.js";

export const STEP = 1 / 60;
export const CHECKPOINT_KEY = "rimwake.match.v4";
export const CHEMISTRY_CHECKPOINT_KEY = "rimwake.match.v3";
export const LEGACY_CHECKPOINT_KEY = "after-timeout.match.v1";
const LIMIT = 60 * 60 * 30;
const flags = ["shoot", "pass", "action", "switch", "sprint", "screen", "contest", "steal"];

export function newTape(fixture, career) {
  return {
    v: 4,
    pressureFrom: 0,
    chemistryFrom: 0,
    fixture: fixture.id,
    revision: career.revision,
    tick: 0,
    changes: [],
  };
}
const chemistryStart = (tape) => (tape.v >= 3 ? tape.chemistryFrom : Infinity);
const pressureStart = (tape) => (tape.v >= 4 ? tape.pressureFrom : Infinity);
function encode(input) {
  const quantize = (n) => Math.round(100 * Math.max(-1, Math.min(1, Number(n) || 0)));
  const sample = [
    quantize(input.x),
    quantize(input.z),
    flags.reduce((v, k, i) => v | (input[k] ? 1 << i : 0), 0),
  ];
  const pull = input.pullShot;
  if (
    pull &&
    (pull.phase === "aim" || pull.phase === "release") &&
    Number.isFinite(pull.power) &&
    Number.isFinite(pull.aim)
  ) {
    sample.push(
      pull.phase === "aim" ? 1 : 2,
      Math.max(0, quantize(pull.power)),
      quantize(pull.aim),
    );
  }
  return sample;
}
function decode(x, z, bits, phase, power, aim) {
  const result = { x: x / 100, z: z / 100 };
  flags.forEach((key, i) => {
    result[key] = !!(bits & (1 << i));
  });
  if (phase)
    result.pullShot = {
      phase: phase === 1 ? "aim" : "release",
      power: power / 100,
      aim: aim / 100,
    };
  return result;
}
export function recordStep(tape, input) {
  if (tape.v < 3) {
    // Already played ticks must retain their original pass timing and shooting odds.
    tape.chemistryFrom = tape.tick;
    tape.v = 3;
  }
  if (tape.v === 3) {
    tape.pressureFrom = tape.tick;
    tape.v = 4;
  }
  const sample = encode(input);
  const last = tape.changes.at(-1);
  if (
    !last ||
    last.length !== sample.length + 1 ||
    sample.some((value, i) => value !== last[i + 1])
  ) {
    tape.changes.push([tape.tick, ...sample]);
  }
  tape.tick++;
  return decode(...sample);
}
export function readTape(storage, fixture, career) {
  return (
    readFrom(CHECKPOINT_KEY) ??
    readFrom(CHEMISTRY_CHECKPOINT_KEY) ??
    readFrom(LEGACY_CHECKPOINT_KEY)
  );

  function readFrom(key) {
    try {
      if (!fixture) return null;
      const tape = JSON.parse(storage.getItem(key));
      if (
        !tape ||
        ![1, 2, 3, 4].includes(tape.v) ||
        typeof tape.fixture !== "string" ||
        canonicalFixtureId(tape.fixture) !== canonicalFixtureId(fixture.id) ||
        tape.revision !== career.revision ||
        !Number.isInteger(tape.tick) ||
        tape.tick < 1 ||
        tape.tick > LIMIT ||
        (tape.v >= 3 &&
          (!Number.isInteger(tape.chemistryFrom) ||
            tape.chemistryFrom < 0 ||
            tape.chemistryFrom > tape.tick)) ||
        (tape.v >= 4 &&
          (!Number.isInteger(tape.pressureFrom) ||
            tape.pressureFrom < tape.chemistryFrom ||
            tape.pressureFrom > tape.tick)) ||
        !Array.isArray(tape.changes) ||
        !tape.changes.length ||
        tape.changes.length > tape.tick
      )
        return null;
      let previous = -1;
      for (const row of tape.changes) {
        if (
          !Array.isArray(row) ||
          (row.length !== 4 && !(tape.v >= 2 && row.length === 7)) ||
          !row.every(Number.isInteger)
        )
          return null;
        const [t, x, z, bits, phase, power, aim] = row;
        if (
          row.length === 7 &&
          ((phase !== 1 && phase !== 2) || power < 0 || power > 100 || Math.abs(aim) > 100)
        )
          return null;
        if (
          t <= previous ||
          t >= tape.tick ||
          Math.abs(x) > 100 ||
          Math.abs(z) > 100 ||
          bits < 0 ||
          bits > (tape.v === 1 ? 63 : 255)
        )
          return null;
        previous = t;
      }
      if (tape.changes[0][0] !== 0) return null;
      tape.fixture = canonicalFixtureId(tape.fixture);
      return tape;
    } catch {
      return null;
    }
  }
}
export function canExtend(saved, tape) {
  if (!saved) return true;
  if (saved.tick > tape.tick) return false;
  // A change of physics inside the shared prefix is a different game even
  // when every recorded input is the same.
  for (const boundary of [chemistryStart, pressureStart]) {
    if (Math.min(boundary(saved), saved.tick) !== Math.min(boundary(tape), saved.tick))
      return false;
  }
  for (let i = 0; i < saved.changes.length; i++) {
    if (
      tape.changes[i]?.length !== saved.changes[i].length ||
      saved.changes[i].some((v, k) => v !== tape.changes[i][k])
    )
      return false;
  }
  const additional = tape.changes[saved.changes.length];
  return !additional || additional[0] >= saved.tick;
}
export function saveTape(storage, tape) {
  try {
    if (!tape || !tape.tick || tape.tick > LIMIT) return false;
    const earlier = readTape(storage, { id: tape.fixture }, { revision: tape.revision });
    if (!canExtend(earlier, tape)) return false;
    storage.setItem(CHECKPOINT_KEY, JSON.stringify(tape));
    return true;
  } catch {
    return false;
  }
}
export function clearTape(storage, fixtureId, revision) {
  for (const key of [CHECKPOINT_KEY, CHEMISTRY_CHECKPOINT_KEY, LEGACY_CHECKPOINT_KEY]) {
    try {
      const saved = JSON.parse(storage.getItem(key));
      if (
        typeof saved?.fixture === "string" &&
        canonicalFixtureId(saved.fixture) === canonicalFixtureId(fixtureId) &&
        saved.revision === revision
      )
        storage.removeItem(key);
    } catch {
      /* A corrupt or inaccessible checkpoint has no resumption path. */
    }
  }
}
export function restoreMatch(match, tape) {
  const firstChemistryTick = chemistryStart(tape);
  const firstPressureTick = pressureStart(tape);
  let next = 0,
    input = {};
  for (let t = 0; t < tape.tick; t++) {
    const row = tape.changes[next];
    if (row && row[0] === t) {
      input = decode(...row.slice(1));
      next++;
    }
    match.update(
      STEP,
      t < firstPressureTick
        ? { ...input, legacyPhysics: t < firstChemistryTick, legacyPressure: true }
        : input,
    );
  }
}
