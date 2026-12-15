// The host owns the clock, basketball and both teams. The guest sends controls
// and receives the view from its own end of the floor. No second simulation can drift.
import { screenToCourt } from "./inputs.js";

const edgeKeys = ["pass", "action", "switch", "screen", "steal", "contest"];
const inputKeys = [...edgeKeys, "shoot", "sprint"];
const number = (v) => typeof v === "number" && Number.isFinite(v) && Math.abs(v) < 1e7;
const integer = (v) => Number.isSafeInteger(v) && v >= 0 && v < 1e7;
const shortText = (v) => typeof v === "string" && v.length < 180;
const axis = (v) => number(v) && Math.abs(v) <= 1;
const side = (v) => v === 0 || v === 1;
const pair = (v, check) => Array.isArray(v) && v.length === 2 && v.every(check);
const maybe = (v, check) => v === null || check(v);

// Pack input before applying screen orientation. A delayed shot or pass must
// still belong to the same catch on the authoritative floor.
export function guestControl(input, view) {
  const pull = input.pullShot,
    aim = input.passAim;
  return {
    t: "input",
    catchId: view.catchId,
    quarter: view.quarter,
    possession: 1 - view.possession,
    x: input.x,
    z: input.z,
    keys: inputKeys.reduce((bits, k, i) => bits | (input[k] ? 1 << i : 0), 0),
    pull: pull ? [pull.phase, pull.power, pull.aim] : null,
    aim: aim ? [aim.x, aim.z] : null,
  };
}

function validControl(m) {
  return (
    m?.t === "input" &&
    integer(m.catchId) &&
    integer(m.quarter) &&
    side(m.possession) &&
    axis(m.x) &&
    axis(m.z) &&
    integer(m.keys) &&
    m.keys < 256 &&
    maybe(m.aim, (v) => pair(v, axis)) &&
    maybe(
      m.pull,
      (v) =>
        Array.isArray(v) &&
        v.length === 3 &&
        ["aim", "release"].includes(v[0]) &&
        axis(v[1]) &&
        v[1] >= 0 &&
        axis(v[2]),
    )
  );
}

const guestQueueLimit = 12;
const maxControlAge = 650;
const shotKey = 1 << inputKeys.indexOf("shoot");
const edgeMask = (1 << edgeKeys.length) - 1;

function sameCatch(a, b) {
  return a.catchId === b.catchId && a.quarter === b.quarter && a.possession === b.possession;
}

function isControlEdge(packet, previous) {
  // Keyboard shots use a down/up pair. Preserve both across a transport stall.
  return (
    !!(packet.keys & edgeMask) ||
    packet.pull?.[0] === "release" ||
    !!((packet.keys ^ (previous?.keys ?? 0)) & shotKey)
  );
}

function enqueueControl(queue, packet, at, edge) {
  const last = queue.at(-1);
  if (!edge && last && !last.edge && sameCatch(last.packet, packet)) queue.pop();
  if (queue.length === guestQueueLimit) {
    const continuous = queue.findIndex((item) => !item.edge);
    if (continuous < 0 && !edge) return;
    queue.splice(continuous < 0 ? 0 : continuous, 1);
  }
  queue.push({ packet, at, edge });
}

export function createGuestSender(send) {
  let pending = [],
    previous = null,
    lastSample = "",
    sentAt = -Infinity;
  function clear() {
    pending = [];
    previous = null;
    lastSample = "";
    sentAt = -Infinity;
  }
  return {
    clear,
    update(input, view, now) {
      if (view.phase !== "live") {
        clear();
        return;
      }
      const packet = guestControl(input, view);
      if (previous && !sameCatch(previous, packet)) clear();
      const edge = isControlEdge(packet, previous);
      previous = packet;
      // Continuous steering can be sampled afresh on the next paint. A lift
      // or tap has already been consumed by inputs.poll() and needs a retry.
      while (pending.length && now - pending[0].at > maxControlAge) pending.shift();
      if (edge) enqueueControl(pending, packet, now, true);
      while (pending.length) {
        const next = pending[0].packet;
        if (!send(next)) return;
        lastSample = JSON.stringify(next);
        sentAt = now;
        pending.shift();
      }
      const sample = JSON.stringify(packet);
      if ((sample !== lastSample || now - sentAt >= 220) && send(packet)) {
        lastSample = sample;
        sentAt = now;
      }
    },
  };
}

export function createRemoteControls() {
  let queue = [],
    last = null,
    received = null,
    seen = 0;
  function clear() {
    queue = [];
    last = null;
    received = null;
  }
  return {
    push(m, now) {
      if (!validControl(m)) return;
      enqueueControl(queue, m, now, isControlEdge(m, received));
      received = m;
      seen = now;
    },
    read(state, now) {
      if (now - seen > maxControlAge) clear();
      while (queue.length && now - queue[0].at > maxControlAge) queue.shift();
      const next = queue.shift()?.packet;
      if (next) last = next;
      if (!last) return {};
      const c = { x: last.x, z: last.z };
      const samePlay =
        state.phase === "live" &&
        last.catchId === state.catchId &&
        last.quarter === state.quarter &&
        last.possession === state.possession;
      if (samePlay) {
        inputKeys.forEach((key, i) => {
          const held = Boolean(last.keys & (1 << i));
          c[key] = held && (Boolean(next) || !edgeKeys.includes(key));
        });
        if (last.aim && c.pass) c.passAim = { x: last.aim[0], z: last.aim[1] };
        if (last.pull && (next || last.pull[0] === "aim"))
          c.pullShot = { phase: last.pull[0], power: last.pull[1], aim: last.pull[2] };
      }
      return screenToCourt(c, state.possession);
    },
    clear,
  };
}

const playerNumbers = [
  "x",
  "z",
  "vx",
  "vz",
  "heading",
  "moving",
  "phase",
  "jump",
  "actionTimer",
  "actionDuration",
  "points",
  "rebounds",
  "assists",
  "steals",
];
const guideNumbers = [
  "power",
  "aim",
  "target",
  "tolerance",
  "aimTolerance",
  "releaseX",
  "releaseZ",
  "releaseY",
  "targetX",
  "targetY",
  "targetZ",
  "arcHeight",
];
const round = (v) => Math.round(v * 1000) / 1000;
export function courtPacket(s, afterEvent) {
  return {
    t: "court",
    quarter: s.quarter,
    seconds: round(s.seconds),
    shotClock: round(s.shotClock),
    phase: s.phase,
    possession: s.possession,
    controlled: s.controlled,
    score: s.score,
    catchId: s.catchId,
    elapsed: round(s.elapsed),
    ball: { x: round(s.ball.x), y: round(s.ball.y), z: round(s.ball.z), holder: s.ball.holder },
    shotPower: s.shotPower,
    shotGuide: s.shotGuide,
    shotPressure: s.shotPressure ?? null,
    shotFeedback: s.shotFeedback,
    playCall: s.playCall,
    chemistry: s.chemistry,
    players: s.players.map((p) => [p.id, p.anim, ...playerNumbers.map((k) => round(p[k]))]),
    events: s.events.filter((e) => e.id > afterEvent).slice(-32),
  };
}

// Accept the fixed display schema only. Roster identity, names, and uniforms
// come from the local fixture. A bad update cannot partially overwrite a frame.
export function applyCourt(s, m) {
  if (
    m?.t !== "court" ||
    !integer(m.quarter) ||
    !number(m.seconds) ||
    !number(m.shotClock) ||
    !["live", "inbound", "period", "final"].includes(m.phase) ||
    !side(m.possession) ||
    !pair(m.score, integer) ||
    !integer(m.catchId) ||
    !number(m.elapsed) ||
    m.elapsed < s.elapsed - 0.001 ||
    !m.ball ||
    !["x", "y", "z"].every((k) => number(m.ball[k]))
  )
    return false;
  const known = (id) => s.players.some((p) => p.id === id);
  if (
    !known(m.controlled) ||
    !maybe(m.ball.holder, known) ||
    !maybe(m.shotPower, number) ||
    !maybe(
      m.shotGuide,
      (g) => g && guideNumbers.every((k) => number(g[k])) && typeof g.aligned === "boolean",
    ) ||
    !maybe(
      m.shotPressure,
      (p) => p && number(p.remaining) && number(p.limit) && typeof p.warning === "boolean",
    ) ||
    !maybe(m.shotFeedback, (f) => f && shortText(f.text)) ||
    !m.playCall ||
    !["ready", "setting", "screen", "roll", "used"].includes(m.playCall.stage) ||
    typeof m.playCall.available !== "boolean" ||
    !maybe(m.playCall.screenerId, known) ||
    !pair(
      m.chemistry,
      (c) =>
        c &&
        integer(c.value) &&
        c.value <= 100 &&
        maybe(c.lastChange, (d) => d && number(d.delta) && number(d.time) && shortText(d.reason)),
    )
  )
    return false;
  if (
    !Array.isArray(m.players) ||
    m.players.length !== s.players.length ||
    !m.players.every(
      (row, i) =>
        Array.isArray(row) &&
        row.length === playerNumbers.length + 2 &&
        row[0] === s.players[i].id &&
        shortText(row[1]) &&
        row.slice(2).every(number),
    ) ||
    !Array.isArray(m.events) ||
    m.events.length > 32 ||
    !m.events.every(
      (e) =>
        e &&
        integer(e.id) &&
        shortText(e.type) &&
        shortText(e.text) &&
        number(e.time) &&
        maybe(e.playerId, known),
    )
  )
    return false;
  for (const k of [
    "quarter",
    "seconds",
    "shotClock",
    "phase",
    "possession",
    "controlled",
    "score",
    "catchId",
    "elapsed",
    "ball",
    "shotPower",
    "shotGuide",
    "shotPressure",
    "shotFeedback",
    "playCall",
    "chemistry",
  ])
    s[k] = m[k];
  m.players.forEach((row, i) => {
    const p = s.players[i];
    p.anim = row[1];
    playerNumbers.forEach((k, j) => {
      p[k] = row[j + 2];
    });
  });
  s.events.push(...m.events.filter((e) => e.id > (s.lastEvent?.id ?? 0)));
  if (s.events.length > 80) s.events.splice(0, s.events.length - 80);
  s.lastEvent = s.events.at(-1) ?? null;
  return true;
}
