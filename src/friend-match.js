// The host owns the clock, basketball and both teams. The guest sends controls
// and receives the view from its own end of the floor. No second simulation can drift.
import { HIGHLIGHTS } from "./highlights.js";
import { screenToCourt } from "./inputs.js";

const edgeKeys = ["pass", "action", "switch", "screen", "steal", "contest"];
const inputKeys = [...edgeKeys, "shoot", "sprint", "cancelShot"];
const discreteKeys = new Set([...edgeKeys, "cancelShot"]);
const number = (v) => typeof v === "number" && Number.isFinite(v) && Math.abs(v) < 1e7;
const integer = (v) => Number.isSafeInteger(v) && v >= 0 && v < 1e7;
const shortText = (v) => typeof v === "string" && v.length < 180;
const axis = (v) => number(v) && Math.abs(v) <= 1;
const signature = (v) => v === undefined || (shortText(v) && Object.hasOwn(HIGHLIGHTS, v));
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
    pull: pull
      ? [
          pull.phase,
          pull.power,
          pull.aim,
          ...(pull.kind === "dunk" || pull.kind === "layup" ? [pull.kind] : []),
        ]
      : null,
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
    m.keys < 512 &&
    (m.heldMs === undefined || (number(m.heldMs) && m.heldMs >= 0 && m.heldMs <= maxGatherMs)) &&
    maybe(m.aim, (v) => pair(v, axis)) &&
    maybe(
      m.pull,
      (v) =>
        Array.isArray(v) &&
        (v.length === 3 || (v.length === 4 && ["dunk", "layup"].includes(v[3]))) &&
        ["aim", "release"].includes(v[0]) &&
        axis(v[1]) &&
        v[1] >= 0 &&
        axis(v[2]),
    )
  );
}

const guestQueueLimit = 12;
const maxControlAge = 650;
const maxGatherMs = 2100;
const shotKey = 1 << inputKeys.indexOf("shoot");
const cancelKey = 1 << inputKeys.indexOf("cancelShot");
const edgeMask = inputKeys.reduce(
  (bits, key, i) => (discreteKeys.has(key) ? bits | (1 << i) : bits),
  0,
);

function sameCatch(a, b) {
  return a.catchId === b.catchId && a.quarter === b.quarter && a.possession === b.possession;
}

function gatherKind(m) {
  if (!m || m.keys & cancelKey) return null;
  if (m.pull?.[0] === "aim") return m.pull[3] ?? "jump";
  return m.keys & shotKey ? "key" : null;
}

function isControlEdge(packet, previous) {
  // Keyboard shots use a down/up pair. Preserve both across a transport stall.
  return (
    !!(packet.keys & edgeMask) ||
    packet.pull?.[0] === "release" ||
    gatherKind(packet) !== gatherKind(previous)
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
    started = 0,
    lastSample = "",
    sentAt = -Infinity;
  function clear() {
    pending = [];
    previous = null;
    started = 0;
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
      const sample = JSON.stringify(packet);
      if (previous && !sameCatch(previous, packet)) clear();
      const previousKind = gatherKind(previous);
      const kind = gatherKind(packet);
      if (kind && kind !== previousKind) started = now;
      if (previousKind === "key" && !kind && !(packet.keys & cancelKey) && !packet.pull) {
        // The final key duration reconstructs the strength the guest saw.
        // A touch release already carries the exact final thumb position.
        packet.heldMs = Math.min(maxGatherMs, Math.max(0, now - started));
      }
      const edge = isControlEdge(packet, previous);
      previous = packet;
      // Continuous steering can be sampled afresh on the next paint. A lift
      // or tap has already been consumed by inputs.poll() and needs a retry.
      while (pending.length && now - pending[0].at > maxControlAge) pending.shift();
      if (edge) enqueueControl(pending, packet, now, true);
      while (pending.length) {
        const next = pending[0].packet;
        if (!send(next)) return;
        // heldMs describes just the lift edge. A subsequent identical idle
        // sample should still count as unchanged after that edge has flushed.
        lastSample = JSON.stringify({ ...next, heldMs: undefined });
        sentAt = now;
        pending.shift();
      }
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
      if (now - seen > maxControlAge) {
        const cancel = gatherKind(last) === "key";
        clear();
        return cancel ? { cancelShot: true } : {};
      }
      while (queue.length && now - queue[0].at > maxControlAge) queue.shift();
      const previousKind = gatherKind(last);
      const next = queue.shift()?.packet;
      // A congested channel may deliver both edges together. Use the guest's
      // observed lift strength, but resolve contact and possession on the host.
      const keyLift =
        previousKind === "key" &&
        next &&
        sameCatch(last, next) &&
        !gatherKind(next) &&
        !next.pull &&
        !(next.keys & cancelKey);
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
          c[key] = held && (Boolean(next) || !discreteKeys.has(key));
        });
        if (last.aim && c.pass) c.passAim = { x: last.aim[0], z: last.aim[1] };
        if (last.pull && (next || last.pull[0] === "aim"))
          c.pullShot = {
            phase: last.pull[0],
            power: last.pull[1],
            aim: last.pull[2],
            ...(last.pull[3] ? { kind: last.pull[3] } : {}),
          };
        if (keyLift && next.heldMs !== undefined) c.keyReleaseSeconds = next.heldMs / 1000;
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
const boxFields = ["fgm", "fga", "threes", "blocks", "turnovers"];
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
// The guest's meter uses these values at their original precision.
const gradingFields = new Set(["x", "z", "actionTimer"]);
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
    elapsed: s.elapsed,
    bounceAt: s.bounceAt ?? null,
    assistCatchAt: s.assistCatchAt ?? null,
    ball: { x: round(s.ball.x), y: round(s.ball.y), z: round(s.ball.z), holder: s.ball.holder },
    shotPower: s.shotPower,
    shotGuide: s.shotGuide,
    shotPressure: s.shotPressure ?? null,
    releaseCue: s.releaseCue ?? null,
    shotFeedback: s.shotFeedback,
    playCall: s.playCall,
    chemistry: s.chemistry,
    players: s.players.map((p) => [
      p.id,
      p.anim,
      ...playerNumbers.map((k) => (gradingFields.has(k) ? p[k] : round(p[k]))),
    ]),
    box: s.players.map((p) => boxFields.map((key) => p[key])),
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
    !maybe(m.bounceAt, (time) => number(time) && time >= 0 && time <= m.elapsed) ||
    !maybe(m.assistCatchAt, (time) => number(time) && time >= 0 && time <= m.elapsed) ||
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
      (g) =>
        g &&
        guideNumbers.every((k) => number(g[k])) &&
        typeof g.aligned === "boolean" &&
        (g.aimGrade === undefined ||
          (["center", "edge", "wide"].includes(g.aimGrade) &&
            number(g.aimError) &&
            axis(g.idealAim))),
    ) ||
    !maybe(
      m.shotPressure,
      (p) => p && number(p.remaining) && number(p.limit) && typeof p.warning === "boolean",
    ) ||
    !maybe(m.shotFeedback, (f) => f && shortText(f.text)) ||
    !maybe(
      m.releaseCue,
      (c) =>
        c &&
        ["jump", "layup", "dunk"].includes(c.mode) &&
        ["rising", "set", "late"].includes(c.phase) &&
        ["blocked", "aligned", "ready"].every((key) => typeof c[key] === "boolean") &&
        shortText(c.reason) &&
        [c.progress, c.start, c.end].every((v) => axis(v) && v >= 0) &&
        c.start < c.end,
    ) ||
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
    (m.box !== undefined &&
      (!Array.isArray(m.box) ||
        m.box.length !== m.players.length ||
        !m.box.every((row) => Array.isArray(row) && row.length === boxFields.length &&
          row.every(integer) && row[0] <= row[1] && row[2] <= row[0]))) ||
    !Array.isArray(m.events) ||
    m.events.length > 32 ||
    !m.events.every(
      (e) =>
        e &&
        integer(e.id) &&
        shortText(e.type) &&
        shortText(e.text) &&
        number(e.time) &&
        signature(e.highlight) &&
        signature(e.celebration) &&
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
    "bounceAt",
    "assistCatchAt",
    "ball",
    "shotPower",
    "shotGuide",
    "shotPressure",
    "releaseCue",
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
    boxFields.forEach((key, j) => {
      p[key] = m.box?.[i][j] ?? null;
    });
  });
  s.events.push(...m.events.filter((e) => e.id > (s.lastEvent?.id ?? 0)));
  if (s.events.length > 80) s.events.splice(0, s.events.length - 80);
  s.lastEvent = s.events.at(-1) ?? null;
  return true;
}
