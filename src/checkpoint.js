// Run-length encoded, fixed-step input history. Replaying it reconstructs the
// seeded engine including an in-flight ball and its private random state.
export const STEP = 1 / 60;
export const CHECKPOINT_KEY = "after-timeout.match.v1";
const LIMIT = 60 * 60 * 30;
const flags = ["shoot", "pass", "action", "switch", "sprint", "screen"];

export function newTape(fixture, career) {
  return { v: 1, fixture: fixture.id, revision: career.revision, tick: 0, changes: [] };
}
function encode(input) {
  const quantize = (n) => Math.round(100 * Math.max(-1, Math.min(1, Number(n) || 0)));
  return [
    quantize(input.x),
    quantize(input.z),
    flags.reduce((v, k, i) => v | (input[k] ? 1 << i : 0), 0),
  ];
}
function decode(x, z, bits) {
  const result = { x: x / 100, z: z / 100 };
  flags.forEach((key, i) => {
    result[key] = !!(bits & (1 << i));
  });
  return result;
}
export function recordStep(tape, input) {
  const [x, z, bits] = encode(input);
  const last = tape.changes.at(-1);
  if (!last || last[1] !== x || last[2] !== z || last[3] !== bits) {
    tape.changes.push([tape.tick, x, z, bits]);
  }
  tape.tick++;
  return decode(x, z, bits);
}
export function readTape(storage, fixture, career) {
  try {
    if (!fixture) return null;
    const tape = JSON.parse(storage.getItem(CHECKPOINT_KEY));
    if (
      !tape ||
      tape.v !== 1 ||
      tape.fixture !== fixture.id ||
      tape.revision !== career.revision ||
      !Number.isInteger(tape.tick) ||
      tape.tick < 1 ||
      tape.tick > LIMIT ||
      !Array.isArray(tape.changes) ||
      !tape.changes.length ||
      tape.changes.length > tape.tick
    )
      return null;
    let previous = -1;
    for (const row of tape.changes) {
      if (!Array.isArray(row) || row.length !== 4 || !row.every(Number.isInteger)) return null;
      const [t, x, z, bits] = row;
      if (
        t <= previous ||
        t >= tape.tick ||
        Math.abs(x) > 100 ||
        Math.abs(z) > 100 ||
        bits < 0 ||
        bits > 63
      )
        return null;
      previous = t;
    }
    return tape.changes[0][0] === 0 ? tape : null;
  } catch {
    return null;
  }
}
export function canExtend(saved, tape) {
  if (!saved) return true;
  if (saved.tick > tape.tick) return false;
  for (let i = 0; i < saved.changes.length; i++) {
    if (!tape.changes[i] || saved.changes[i].some((v, k) => v !== tape.changes[i][k])) return false;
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
  try {
    const saved = JSON.parse(storage.getItem(CHECKPOINT_KEY));
    if (saved?.fixture === fixtureId && saved.revision === revision)
      storage.removeItem(CHECKPOINT_KEY);
  } catch {
    /* A corrupt or inaccessible checkpoint has no resumption path. */
  }
}
export function restoreMatch(match, tape) {
  let next = 0,
    input = {};
  for (let t = 0; t < tape.tick; t++) {
    const row = tape.changes[next];
    if (row && row[0] === t) {
      input = decode(row[1], row[2], row[3]);
      next++;
    }
    match.update(STEP, input);
  }
}
