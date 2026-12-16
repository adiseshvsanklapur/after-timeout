import { dailyFixture } from "./challenge.js";
import { aimShotGuide, createMatch, skillReleaseCue } from "./engine.js";
import { TEAMS } from "./franchise.js";
import { validPublicProfile } from "./profile.js";

export const RIVALS_PREFIX = "rimwake.rivals.v1.";
const VERSION = 1;
const SHARE_LIMIT = 8;
const LOCAL_RIVALS = 24;
const HISTORY_DAYS = 30;
const SHOTS = 5;
const KINDS = ["jump", "layup", "dunk"];
const TODAY = () => new Date().toISOString().slice(0, 10);
const HOSTED = "https://adiseshvsanklapur.github.io/after-timeout/";
const DAY_MS = 86400000;
const courses = new Map();

function validDay(day) {
  if (typeof day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const time = Date.parse(day + "T00:00:00.000Z");
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === day;
}

// A version identifies the geometry, the shooter, and the release grading used
// to exchange a run. Bump it when any of those rules change incompatibly.
function courseFor(day) {
  if (!validDay(day)) throw new RangeError("Invalid Daily Five date.");
  const known = courses.get(day);
  if (known) return known;
  const { home, away, seed } = dailyFixture(day, TEAMS);
  const sign = seed & 1 ? 1 : -1;
  const side = (z) => (z < 0 ? "Left" : "Right");
  const wing = (z, n) => [side(z) + " wing", 5.8 + 0.1 * ((seed >>> n) % 6), z];
  const wingZ = 4.1 + 0.1 * ((seed >>> 6) % 5);
  const elbowZ = -sign * (2.1 + 0.15 * ((seed >>> 9) % 4));
  const center = seed & 2 ? ["Free throw line", 8.1, 0] : ["Top of the arc", 5.1, 0];
  const elbow = [side(elbowZ) + " elbow", 8.5, elbowZ];
  const stations = [
    wing(wingZ * sign, 1),
    seed & 4 ? elbow : center,
    wing(-wingZ * sign, 4),
    seed & 4 ? center : elbow,
    ["Rim finish", 11.1, sign * 0.32],
  ];
  const course = stations.map(([label, x, z]) =>
    Object.freeze({
      label,
      practiceSpot: Object.freeze({ x, z }),
      home,
      away,
      seed,
      difficulty: "medium",
    }),
  );
  // Keep the actual, untouched station states for grading receipts. Their
  // starter's ratings and shooting hand then always match the playing court.
  const states = course.map((config) => createMatch(config).state);
  const result = { course: Object.freeze(course), states };
  if (courses.size >= HISTORY_DAYS) courses.delete(courses.keys().next().value);
  courses.set(day, result);
  return result;
}

export function rivalsCourse(day = TODAY()) {
  return courseFor(day).course;
}

// A live round can cross midnight within the ranked ticket's one-hour lifetime.
// Opening an older course today is still practice.
export function courseAwardDay(day, startedAt, finishedAt) {
  const now = new Date(finishedAt).toISOString().slice(0, 10);
  if (day === now) return now;
  const age = finishedAt - startedAt;
  return Number.isFinite(startedAt) &&
    age >= 0 &&
    age < 3600000 &&
    new Date(startedAt).toISOString().slice(0, 10) === day
    ? now
    : day;
}

export function gradeRivalsShot(day, index, shot) {
  if (
    !validDay(day) ||
    !Number.isInteger(index) ||
    index < 0 ||
    index >= SHOTS ||
    !shot ||
    !Number.isFinite(shot.power) ||
    shot.power < 0 ||
    shot.power > 1 ||
    !Number.isFinite(shot.aim) ||
    Math.abs(shot.aim) > 1 ||
    !(index === SHOTS - 1 ? ["layup", "dunk"] : ["jump"]).includes(shot.kind)
  )
    return null;
  const state = courseFor(day).states[index];
  const player = state.players.find((p) => p.id === state.ball.holder);
  const dunk = shot.kind === "dunk";
  const guide = dunk ? null : aimShotGuide(player, shot, shot.kind);
  const cue = skillReleaseCue(state, player, shot.kind, shot.power, guide);
  if (!cue.ready) return { made: false, precision: 0 };
  const width = cue.end - cue.start;
  const middle = (cue.start + cue.end) / 2;
  const strength = dunk
    ? (shot.power - cue.start) / width
    : 1 - Math.abs(shot.power - middle) / (width / 2);
  const aim = dunk ? strength : 1 - Math.abs(shot.aim - guide.idealAim) / guide.aimTolerance;
  const precision = Math.round(100 * Math.max(0, Math.min(1, (strength + aim) / 2)));
  return { made: true, precision };
}

function base64(bytes) {
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}
function unbase64(text) {
  if (typeof text !== "string" || !/^[\w-]+$/.test(text)) return null;
  try {
    const bytes = Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/")), (c) =>
      c.charCodeAt(0),
    );
    return base64(bytes) === text ? bytes : null;
  } catch {
    return null;
  }
}
function encodeShots(shots) {
  const bytes = new Uint8Array(1 + SHOTS * 16);
  const view = new DataView(bytes.buffer);
  shots.forEach(({ kind, power, aim }, i) => {
    const offset = 1 + i * 16;
    if (i === SHOTS - 1) view.setUint8(0, KINDS.indexOf(kind));
    view.setFloat64(offset, power);
    view.setFloat64(offset + 8, aim);
  });
  return base64(bytes);
}
function decodeShots(encoded) {
  if (typeof encoded !== "string" || encoded.length !== 108) return null;
  const bytes = unbase64(encoded);
  if (bytes?.length !== 1 + SHOTS * 16) return null;
  const view = new DataView(bytes.buffer);
  return Array.from({ length: SHOTS }, (_, i) => ({
    kind: i < SHOTS - 1 ? "jump" : KINDS[view.getUint8(0)],
    power: view.getFloat64(1 + i * 16),
    aim: view.getFloat64(9 + i * 16),
  }));
}

function gradeRow(day, profile, shots) {
  if (!profile || !Array.isArray(shots) || shots.length !== SHOTS) return null;
  const { id, name, cosmetic, rev = 0 } = profile;
  if (!validPublicProfile({ id, name, cosmetic, rev }) || !Number.isSafeInteger(rev) || rev < 0)
    return null;
  let makes = 0,
    precision = 0;
  const samples = [];
  for (let i = 0; i < SHOTS; i++) {
    const result = gradeRivalsShot(day, i, shots[i]);
    if (!result) return null;
    if (result.made) makes++;
    precision += result.precision;
    const { kind, power, aim } = shots[i];
    samples.push(Object.freeze({ kind, power, aim }));
  }
  return Object.freeze({
    id,
    name,
    cosmetic,
    rev,
    shots: Object.freeze(samples),
    makes,
    precision,
  });
}
function packRow(row) {
  return [row.id, row.name, row.cosmetic, encodeShots(row.shots), ...(row.rev ? [row.rev] : [])];
}
function unpackRow(day, encoded) {
  if (!Array.isArray(encoded) || (encoded.length !== 4 && encoded.length !== 5)) return null;
  const [id, name, cosmetic, data, rev = 0] = encoded;
  return gradeRow(day, { id, name, cosmetic, rev }, decodeShots(data));
}
function compare(a, b) {
  return b.makes - a.makes || b.precision - a.precision;
}
function rank(entries) {
  const sorted = Array.from(entries).sort(
    (a, b) => compare(a, b) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
  let rank = 0;
  return sorted.map((row, i) => {
    if (i === 0 || compare(row, sorted[i - 1]) !== 0) rank = i + 1;
    return { ...row, rank };
  });
}

// A share transports inputs, never trusted scores. It includes no private
// profile progress or identifier for the device outside this game.
export function readRivalsLink(href, today = TODAY()) {
  try {
    const hash = new URL(href).hash;
    if (!hash.startsWith("#rivals=") || hash.length > 4200) return null;
    const bytes = unbase64(hash.slice(8));
    if (!bytes) return null;
    const data = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    if (!Array.isArray(data) || data.length !== 3) return null;
    const [version, day, encoded] = data;
    if (
      version !== VERSION ||
      !validDay(day) ||
      !validDay(today) ||
      day > today ||
      !Array.isArray(encoded) ||
      encoded.length > SHARE_LIMIT
    )
      return null;
    const rows = encoded.map((item) => unpackRow(day, item));
    if (rows.some((row) => !row) || new Set(rows.map((row) => row.id)).size !== rows.length)
      return null;
    return { day, rows: rank(rows) };
  } catch {
    return null;
  }
}

// A player's score, name, and kit may arrive through different links. Keep
// the strongest five releases and the most recently edited identity independently.
function bestOf(known, candidate) {
  if (!known) return candidate;
  const best = compare(candidate, known) < 0 ? candidate : known;
  const latest = candidate.rev > known.rev ? candidate : known;
  if (best === latest) return best;
  return { ...best, name: latest.name, cosmetic: latest.cosmetic, rev: latest.rev };
}

export function createRivalsStore(storage, getToday = TODAY) {
  const memory = new Map();
  let archiveDay = null;
  let lastPruned = null;

  function recent(day) {
    return Date.parse(getToday()) - Date.parse(day) < HISTORY_DAYS * DAY_MS;
  }
  function allowed(day) {
    return validDay(day) && day <= getToday();
  }
  function prefix(day, id) {
    return RIVALS_PREFIX + day + "." + id + ".";
  }
  // Higher scores and newer revisions have independent keys. Concurrent
  // finishes on the same course can never replace a superior receipt on disk.
  function key(day, row) {
    return prefix(day, row.id) + row.makes + "." + row.precision + "." + row.rev;
  }
  function keys() {
    const all = new Set(memory.keys());
    try {
      for (let i = 0; i < storage.length; i++) {
        const k = storage.key(i);
        if (k?.startsWith(RIVALS_PREFIX)) all.add(k);
      }
    } catch {
      /* Keep session rows when storage is unavailable. */
    }
    return all;
  }
  function remove(k) {
    memory.delete(k);
    try {
      storage?.removeItem(k);
    } catch {
      /* The session still drops its copy. */
    }
  }
  function expire(force = false) {
    const today = getToday();
    if (!force && lastPruned === today) return;
    lastPruned = today;
    for (const k of keys()) {
      const day = k.slice(RIVALS_PREFIX.length, RIVALS_PREFIX.length + 10);
      if (!allowed(day) || (!recent(day) && day !== archiveDay)) remove(k);
    }
  }
  function read(day, k) {
    let saved = memory.get(k);
    try {
      const raw = storage?.getItem(k);
      if (raw == null && !saved?.unsaved) {
        memory.delete(k);
        return null;
      }
      if (raw && raw.length < 1200 && raw !== saved?.raw) {
        const row = unpackRow(day, JSON.parse(raw));
        if (row && key(day, row) === k) {
          saved = { row, raw };
          memory.set(k, saved);
        }
      }
    } catch {
      /* A damaged row does not prevent reading the rest of a board. */
    }
    return saved?.row;
  }
  function write(day, row) {
    const k = key(day, row),
      raw = JSON.stringify(packRow(row));
    let persisted = false;
    if (recent(day) && storage) {
      try {
        storage.setItem(k, raw);
        persisted = true;
      } catch {
        /* Keep session progress. */
      }
    }
    memory.set(k, { row, raw, unsaved: !persisted });
    return persisted;
  }
  // A score and a newer cosmetic can be written concurrently. Reading all
  // matching receipts merges them even before the next write compacts them.
  function playerBest(day, id) {
    let best = null;
    const start = prefix(day, id);
    for (const k of keys()) {
      if (!k.startsWith(start)) continue;
      const row = read(day, k);
      if (row) best = bestOf(best, row);
    }
    return best;
  }
  function improve(day, candidate) {
    const prior = playerBest(day, candidate.id);
    const best = bestOf(prior, candidate);
    if (best === prior) return null;
    const persisted = write(day, best);
    // Only delete rows dominated in BOTH dimensions. An unseen concurrent
    // better score or identity can still be read and survives compaction.
    const start = prefix(day, best.id),
      dest = key(day, best);
    for (const k of keys()) {
      if (k === dest || !k.startsWith(start) || (!persisted && !memory.get(k)?.unsaved)) continue;
      const old = read(day, k);
      if (old && compare(best, old) <= 0 && best.rev >= old.rev) remove(k);
    }
    return !prior ? "added" : compare(best, prior) < 0 ? "improved" : "restyled";
  }
  function dayRows(day) {
    const board = new Map(),
      start = RIVALS_PREFIX + day + ".";
    for (const k of keys()) {
      if (!k.startsWith(start)) continue;
      const row = read(day, k);
      if (row) board.set(row.id, bestOf(board.get(row.id), row));
    }
    return rank(board.values());
  }
  function cleanup(day, ownId) {
    archiveDay = recent(day) ? null : day;
    expire(true);
    const excess = dayRows(day)
      .filter((r) => r.id !== ownId)
      .slice(LOCAL_RIVALS);
    for (const row of excess) {
      const start = prefix(day, row.id);
      for (const k of keys()) if (k.startsWith(start)) remove(k);
    }
  }
  function rows(day, profile) {
    expire();
    if (!allowed(day)) return [];
    return dayRows(day).map((r) =>
      r.id === profile?.id && validPublicProfile(profile)
        ? { ...r, name: profile.name, cosmetic: profile.cosmetic, rev: profile.rev ?? 0 }
        : r,
    );
  }
  function days() {
    expire();
    const set = new Set();
    for (const k of keys()) {
      const day = k.slice(RIVALS_PREFIX.length, RIVALS_PREFIX.length + 10);
      if (allowed(day) && (recent(day) || day === archiveDay) && read(day, k)) set.add(day);
    }
    return [...set].sort().reverse();
  }
  function post(day, profile, shots) {
    const candidate = allowed(day) && gradeRow(day, profile, shots);
    if (!candidate) return null;
    const change = improve(day, candidate);
    cleanup(day, profile.id);
    const best = rows(day, profile).find((r) => r.id === profile.id);
    return { improved: change === "added" || change === "improved", row: candidate, best };
  }
  function merge(snapshot, ownId) {
    const counts = { added: 0, improved: 0 };
    if (
      typeof ownId !== "string" ||
      !/^[a-f0-9]{16}$/.test(ownId) ||
      !snapshot ||
      !allowed(snapshot.day) ||
      !Array.isArray(snapshot.rows) ||
      snapshot.rows.length > SHARE_LIMIT
    )
      return counts;
    const { day } = snapshot;
    const incoming = snapshot.rows.map((r) => r && gradeRow(day, r, r.shots));
    if (incoming.some((r) => !r) || new Set(incoming.map((r) => r.id)).size !== incoming.length)
      return counts;
    const changed = [];
    for (const row of incoming) {
      if (row.id === ownId) continue;
      const change = improve(day, row);
      if (change === "added" || change === "improved") changed.push([row.id, change]);
    }
    cleanup(day, ownId);
    const retained = new Set(dayRows(day).map((row) => row.id));
    for (const [id, type] of changed) if (retained.has(id)) counts[type]++;
    return counts;
  }
  function link(day, profile, locationHref = globalThis.location?.href) {
    if (!allowed(day) || !validPublicProfile(profile))
      throw new RangeError("Invalid Daily Five board.");
    const all = rows(day, profile);
    const own = all.find((r) => r.id === profile.id);
    const subset = all.slice(0, SHARE_LIMIT);
    if (own && !subset.includes(own)) subset[subset.length - 1] = own;
    const payload = JSON.stringify([VERSION, day, subset.map(packRow)]);
    const current = new URL(locationHref);
    const url = current.protocol === "file:" ? new URL(HOSTED) : current;
    url.search = "";
    url.hash = "rivals=" + base64(new TextEncoder().encode(payload));
    return url.href;
  }
  expire();
  return { rows, days, post, merge, link };
}
