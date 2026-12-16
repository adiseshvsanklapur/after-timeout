// The entrance uses wall time. Match and replay clocks start together at tipoff.
export const WALKOUT_PYRO_AT = 0.28;
export const WALKOUT_JETS = Object.freeze([
  { x: 5.1, z: -7.64 },
  { x: 7.7, z: -7.64 },
]);
const SOLO = new Set(["quick", "daily", "run", "career", "playerGame"]);
const clamp01 = (value) => Math.max(0, Math.min(1, value));

export function createBroadcast() {
  let scene = null;
  function begin(fixture, { motion = true, resumed = false } = {}) {
    scene = null;
    if (!motion || resumed) return;
    const dailyFive = fixture.type === "rivals" && fixture.freshRound && fixture.ordinal === 1;
    if (!dailyFive && !SOLO.has(fixture.type)) return;

    const pyro = !!(dailyFive || fixture.rivalry || fixture.type === "daily");
    scene = {
      kind: "entrance",
      solo: !!dailyFive,
      pyro,
      age: 0,
      length: dailyFive ? 1.95 : pyro ? 3.05 : 2.65,
      title: dailyFive
        ? fixture.home.players[0].name
        : fixture.home.name + " / " + fixture.away.name,
      subtitle: dailyFive
        ? "Daily Five · " + fixture.label
        : fixture.rivalry || fixture.venue || fixture.label || "Tipoff",
    };
  }
  // Return only the real frame time left after the walkout. This prevents
  // the first clock tick from gaining or losing time on a slow display.
  function playTime(dt) {
    if (!scene) return dt;
    const remaining = scene.length - scene.age;
    if (dt < remaining) {
      scene.age += dt;
      return 0;
    }
    scene = null;
    return dt - remaining;
  }
  return {
    begin,
    playTime,
    cancel() {
      scene = null;
    },
    get scene() {
      return scene;
    },
  };
}

// The captain leads two staggered files. Each player emerges from a tunnel,
// then walks into their own lane. Heading follows the tangent of that path.
function walkPosition(player, age, captain) {
  const slot = (player.slot - captain + 5) % 5;
  const row = Math.ceil(slot / 2);
  const file = slot === 0 ? 0 : slot % 2 ? -1 : 1;
  const side = player.team ? 1 : -1;
  const speed = 1.73 + (slot % 2) * 0.055;
  const travel = Math.max(0, age - slot * 0.055) * speed;
  const spread = clamp01((travel - 0.55) / 3.4);
  const drift = 0.18 + file * 0.36;
  return {
    x: 6.35 + file * 0.57 + 0.13 * travel + drift * spread * spread,
    z: side * (8.88 + row * 0.9 + (slot % 2) * 0.12 - travel),
    heading: Math.atan2(-side, 0.13 + (spread > 0 && spread < 1 ? (2 * drift * spread) / 3.4 : 0)),
    phase: travel * 4.1 + slot * 0.74,
    moving: travel ? 3.1 : 0,
  };
}

export function entrancePose(state, scene) {
  const lead = state.players.find(
    (p) => p.id === (state.practiceShooterId || state.lockedPlayerId),
  );
  const players = scene.solo
    ? state.players.filter((p) => p.id === state.practiceShooterId)
    : state.players;
  return {
    ...state,
    ball: null,
    controlled: null,
    shotPower: null,
    lastEvent: null,
    events: [],
    players: players.map((p) => ({
      ...p,
      ...walkPosition(p, scene.age, p.team === lead?.team ? lead.slot : 0),
      anim: "walkOn",
      jump: 0,
      actionTimer: 0,
    })),
  };
}

// A camera operator tracks backward a few steps in front of the home captain,
// keeping the approaching faces, the tunnel portal and the arena floor in view.
export function broadcastCamera(w, h, scene) {
  const lead = walkPosition({ slot: 0, team: 0 }, scene.age, 0);
  const progress = clamp01(scene.age / scene.length);
  const distance = scene.solo ? 4.05 : 5.15;
  const fromX = lead.x - 1.22 - progress * 0.48;
  const fromZ = lead.z + distance + progress * 0.62;
  const fromY = 1.55 + 0.2 * progress;
  const toX = lead.x - 0.05;
  const toZ = lead.z - (scene.solo ? 0 : 0.56);
  const toY = scene.solo ? 1.1 : 1.04;
  const dx = toX - fromX,
    dz = toZ - fromZ,
    range = Math.hypot(dx, dz);
  const fx = dx / range,
    fz = dz / range;
  const angle = Math.atan2(toY - fromY, range);
  const cp = Math.cos(angle),
    sp = Math.sin(angle);
  const focal = Math.min(h * (scene.solo ? 1.12 : 1.08), w * 1.34);
  function project(x, y, z) {
    const vx = x - fromX,
      vy = y - fromY,
      vz = z - fromZ;
    const along = vx * fx + vz * fz;
    const depth = along * cp + vy * sp;
    const scale = focal / Math.max(0.12, depth);
    return {
      depth,
      scale,
      x: w * 0.5 + (-vx * fz + vz * fx) * scale,
      y: h * 0.49 - (vy * cp - along * sp) * scale,
    };
  }
  project.direction = 1;
  project.forward = { x: fx, z: fz };
  return project;
}
