// Run-length encoded, fixed-step input history. Replaying it reconstructs the
// seeded engine including an in-flight ball and its private random state.
import { canonicalFixtureId } from "./league-ids.js";
import { normalizeDifficulty } from "./engine.js";

export const STEP = 1 / 60;
export const MATCH_RULES = 11;
export const CHECKPOINT_KEY = "rimwake.match.v11";
export const RANGE_CHECKPOINT_KEY = "rimwake.match.v10";
export const LANE_CHECKPOINT_KEY = "rimwake.match.v9";
export const SKILL_CHECKPOINT_KEY = "rimwake.match.v8";
export const AIM_CHECKPOINT_KEY = "rimwake.match.v7";
export const DIFFICULTY_CHECKPOINT_KEY = "rimwake.match.v6";
export const SHOOTING_CHECKPOINT_KEY = "rimwake.match.v5";
export const PRESSURE_CHECKPOINT_KEY = "rimwake.match.v4";
export const CHEMISTRY_CHECKPOINT_KEY = "rimwake.match.v3";
export const LEGACY_CHECKPOINT_KEY = "after-timeout.match.v1";
const LIMIT = 60 * 60 * 30;
const flags = [
  "shoot",
  "pass",
  "action",
  "switch",
  "sprint",
  "screen",
  "contest",
  "steal",
  "cancelShot",
];

export function newTape(fixture, career) {
  return {
    v: MATCH_RULES,
    heaveFrom: 0,
    rangeFrom: 0,
    lanesFrom: 0,
    skillFrom: 0,
    aimFrom: 0,
    difficulty: normalizeDifficulty(fixture.difficulty),
    difficultyFrom: 0,
    shootingFrom: 0,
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
const shootingStart = (tape) => (tape.v >= 5 ? tape.shootingFrom : Infinity);
const difficultyStart = (tape) => (tape.v >= 6 ? tape.difficultyFrom : Infinity);
const aimStart = (tape) => (tape.v >= 7 ? tape.aimFrom : Infinity);
const skillStart = (tape) => (tape.v >= 8 ? tape.skillFrom : Infinity);
const lanesStart = (tape) => (tape.v >= 9 ? tape.lanesFrom : Infinity);
const rangeStart = (tape) => (tape.v >= 10 ? tape.rangeFrom : Infinity);
const heaveStart = (tape) => (tape.v >= 11 ? tape.heaveFrom : Infinity);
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
      (pull.phase === "aim" ? 1 : 2) + (pull.kind === "layup" ? 4 : pull.kind === "dunk" ? 2 : 0),
      Math.max(0, Math.min(1, pull.power)),
      Math.max(-1, Math.min(1, pull.aim)),
    );
  }
  return sample;
}
function decode(preciseStroke, x, z, bits, phase, power, aim) {
  const result = { x: x / 100, z: z / 100 };
  flags.forEach((key, i) => {
    result[key] = !!(bits & (1 << i));
  });
  if (phase)
    result.pullShot = {
      phase: phase % 2 === 1 ? "aim" : "release",
      ...(phase > 4 ? { kind: "layup" } : phase > 2 ? { kind: "dunk" } : {}),
      power: preciseStroke ? power : power / 100,
      aim: preciseStroke ? aim : aim / 100,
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
  if (tape.v === 4) {
    tape.shootingFrom = tape.tick;
    tape.v = 5;
  }
  if (tape.v === 5) {
    tape.difficultyFrom = tape.tick;
    tape.difficulty = "medium";
    tape.v = 6;
  }
  if (tape.v === 6) {
    tape.aimFrom = tape.tick;
    tape.v = 7;
  }
  if (tape.v === 7) {
    tape.skillFrom = tape.tick;
    tape.v = 8;
  }
  if (tape.v === 8) {
    tape.lanesFrom = tape.tick;
    tape.v = 9;
  }
  if (tape.v === 9) {
    tape.rangeFrom = tape.tick;
    tape.v = 10;
  }
  if (tape.v === 10) {
    tape.heaveFrom = tape.tick;
    tape.v = MATCH_RULES;
  }
  const sample = encode(input);
  const last = tape.changes.at(-1);
  if (
    !last ||
    last.length !== sample.length + 1 ||
    (tape.tick === tape.skillFrom && sample.length > 3) ||
    sample.some((value, i) => value !== last[i + 1])
  ) {
    tape.changes.push([tape.tick, ...sample]);
  }
  tape.tick++;
  return decode(true, ...sample);
}
export function readTape(storage, fixture, career) {
  return (
    readFrom(CHECKPOINT_KEY) ??
    readFrom(RANGE_CHECKPOINT_KEY) ??
    readFrom(LANE_CHECKPOINT_KEY) ??
    readFrom(SKILL_CHECKPOINT_KEY) ??
    readFrom(AIM_CHECKPOINT_KEY) ??
    readFrom(DIFFICULTY_CHECKPOINT_KEY) ??
    readFrom(SHOOTING_CHECKPOINT_KEY) ??
    readFrom(PRESSURE_CHECKPOINT_KEY) ??
    readFrom(CHEMISTRY_CHECKPOINT_KEY) ??
    readFrom(LEGACY_CHECKPOINT_KEY)
  );

  function readFrom(key) {
    try {
      if (!fixture) return null;
      const tape = JSON.parse(storage.getItem(key));
      if (
        !tape ||
        !Number.isInteger(tape.v) || tape.v < 1 || tape.v > MATCH_RULES ||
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
        (tape.v >= 5 &&
          (!Number.isInteger(tape.shootingFrom) ||
            tape.shootingFrom < tape.pressureFrom ||
            tape.shootingFrom > tape.tick)) ||
        (tape.v >= 6 &&
          (normalizeDifficulty(tape.difficulty) !== tape.difficulty ||
            !Number.isInteger(tape.difficultyFrom) ||
            tape.difficultyFrom < tape.shootingFrom ||
            tape.difficultyFrom > tape.tick)) ||
        (tape.v >= 7 &&
          (!Number.isInteger(tape.aimFrom) ||
            tape.aimFrom < tape.difficultyFrom ||
            tape.aimFrom > tape.tick)) ||
        (tape.v >= 8 &&
          (!Number.isInteger(tape.skillFrom) ||
            tape.skillFrom < tape.aimFrom ||
            tape.skillFrom > tape.tick)) ||
        (tape.v >= 9 &&
          (!Number.isInteger(tape.lanesFrom) ||
            tape.lanesFrom < tape.skillFrom ||
            tape.lanesFrom > tape.tick)) ||
        (tape.v >= 10 &&
          (!Number.isInteger(tape.rangeFrom) ||
            tape.rangeFrom < tape.lanesFrom ||
            tape.rangeFrom > tape.tick)) ||
        (tape.v >= 11 &&
          (!Number.isInteger(tape.heaveFrom) ||
            tape.heaveFrom < tape.rangeFrom ||
            tape.heaveFrom > tape.tick)) ||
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
          !row.slice(0, 5).every(Number.isInteger)
        )
          return null;
        const [t, x, z, bits, phase, power, aim] = row;
        const preciseStroke = t >= skillStart(tape);
        const limit = preciseStroke ? 1 : 100;
        if (
          row.length === 7 &&
          (phase < 1 ||
            phase > (preciseStroke ? 6 : tape.v >= 5 && t >= tape.shootingFrom ? 4 : 2) ||
            !Number.isFinite(power) ||
            !Number.isFinite(aim) ||
            (!preciseStroke && (!Number.isInteger(power) || !Number.isInteger(aim))) ||
            power < 0 ||
            power > limit ||
            Math.abs(aim) > limit)
        )
          return null;
        if (
          t <= previous ||
          t >= tape.tick ||
          Math.abs(x) > 100 ||
          Math.abs(z) > 100 ||
          bits < 0 ||
          bits > (tape.v === 1 ? 63 : tape.v >= 5 && t >= tape.shootingFrom ? 511 : 255)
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
  for (const boundary of [
    chemistryStart,
    pressureStart,
    shootingStart,
    difficultyStart,
    aimStart,
    skillStart,
    lanesStart,
    rangeStart,
    heaveStart,
  ]) {
    if (Math.min(boundary(saved), saved.tick) !== Math.min(boundary(tape), saved.tick))
      return false;
  }
  if (difficultyStart(saved) < saved.tick && saved.difficulty !== tape.difficulty) return false;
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
  const id = canonicalFixtureId(fixtureId);
  removeTapes(storage, (fixture, saved) => fixture === id && saved.revision === revision);
}

export function clearFranchiseTapes(storage, career) {
  const prefix = career.teamId + "-" + career.seed + "-";
  removeTapes(storage, (fixture) => fixture.startsWith(prefix));
}

function removeTapes(storage, matches) {
  for (const key of [
    CHECKPOINT_KEY,
    RANGE_CHECKPOINT_KEY,
    LANE_CHECKPOINT_KEY,
    SKILL_CHECKPOINT_KEY,
    AIM_CHECKPOINT_KEY,
    DIFFICULTY_CHECKPOINT_KEY,
    SHOOTING_CHECKPOINT_KEY,
    PRESSURE_CHECKPOINT_KEY,
    CHEMISTRY_CHECKPOINT_KEY,
    LEGACY_CHECKPOINT_KEY,
  ]) {
    try {
      const saved = JSON.parse(storage.getItem(key));
      if (typeof saved?.fixture === "string" && matches(canonicalFixtureId(saved.fixture), saved))
        storage.removeItem(key);
    } catch {
      /* A corrupt or inaccessible checkpoint has no resumption path. */
    }
  }
}
export function restoreMatch(match, tape) {
  const firstChemistryTick = chemistryStart(tape);
  const firstPressureTick = pressureStart(tape);
  const firstShootingTick = shootingStart(tape);
  const firstDifficultyTick = difficultyStart(tape);
  const firstAimTick = aimStart(tape);
  const firstSkillTick = skillStart(tape);
  const firstLaneTick = lanesStart(tape);
  const firstRangeTick = rangeStart(tape);
  const firstHeaveTick = heaveStart(tape);
  match.state.difficulty = normalizeDifficulty(tape.v >= 6 ? tape.difficulty : null);
  let next = 0,
    input = {};
  for (let t = 0; t < tape.tick; t++) {
    const row = tape.changes[next];
    if (row && row[0] === t) {
      // V8 records exactly what the meter displayed. Published rows before
      // this migration boundary store power and aim as integer percentages.
      input = decode(t >= firstSkillTick, ...row.slice(1));
      next++;
    }
    match.update(
      STEP,
      t < firstHeaveTick
        ? {
            ...input,
            legacyHeave: true,
            legacyRange: t < firstRangeTick,
            legacyPassing: t < firstLaneTick,
            legacyPhysics: t < firstChemistryTick,
            legacyPressure: t < firstPressureTick,
            legacyShooting: t < firstShootingTick,
            legacyDifficulty: t < firstDifficultyTick,
            legacyAim: t < firstAimTick,
            legacySkill: t < firstSkillTick,
          }
        : input,
    );
  }
}
