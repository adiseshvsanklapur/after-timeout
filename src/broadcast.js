// The entrance uses wall time. Match and replay clocks start together at tipoff.
export const WALKOUT_PYRO_AT = 0.28;
export const WALKOUT_JETS = Object.freeze([
  { x: 5.1, z: -7.64 },
  { x: 7.7, z: -7.64 },
]);
const SOLO = new Set(["quick", "daily", "run", "career", "playerGame"]);
const clamp01 = (value) => Math.max(0, Math.min(1, value));

export function fixtureAtmosphere(fixture) {
  let rivalry = fixture.rivalry || null;
  if (!rivalry && fixture.home?.rivalId && fixture.home.rivalId === fixture.away?.id)
    rivalry = fixture.home.rivalry;
  const featuredAtmosphere = !!rivalry || fixture.type === "daily" || fixture.type === "rivals" ||
    (fixture.type === "run" && fixture.away?.id === "all-court");
  return { rivalry, featuredAtmosphere };
}

export function createBroadcast() {
  let scene = null;
  function begin(fixture, { motion = true, resumed = false } = {}) {
    scene = null;
    if (!motion || resumed) return;
    const dailyFive = fixture.type === "rivals" && fixture.freshRound && fixture.ordinal === 1;
    if (!dailyFive && !SOLO.has(fixture.type)) return;

    const { featuredAtmosphere: pyro, rivalry } = fixtureAtmosphere(fixture);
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
        : rivalry || fixture.venue || fixture.label || "Tipoff",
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
  const focal = Math.min(h * (scene.solo ? 1.12 : 1.08), w * 1.34);
  return courtsideLens(w, h, fromX, fromY, fromZ, toX, toY, toZ, focal, 1);
}

// The dunk camera sits just off the baseline at player height. The sideline
// camera follows the flight to the hoop, closing down from a two-shot of the
// release and rim to a tight view of the net. No future outcome is consulted.
export function highlightCamera(w, h, cut, ball) {
  const { dir } = cut;
  const side = dir * cut.z < -0.5 ? -dir : dir;
  const rimX = 12.4 * dir;
  const focal = Math.min(h * 0.96, w * 1.2);
  if (cut.kind === "dunk") {
    const x = 0.68 * rimX + 0.32 * cut.x, z = cut.z * 0.3;
    return courtsideLens(w, h, x + 6.45 * dir, 1.7, z + side * 3.32,
      x, 1.96, z, focal, dir, [[ball.x, ball.y, ball.z], [rimX, 3.65, 0], [cut.x, 0, cut.z]]);
  }
  const airborne = cut.madeAt === null;
  const bx = airborne ? ball.x : rimX, bz = airborne ? ball.z : 0;
  const by = airborne ? ball.y : 2.52;
  // Keep the follow-through in frame for the first part of a long throw.
  // As the ball travels, the rear edge of that composition follows it along.
  const follow = airborne ? clamp01(Math.hypot(bx - cut.x, bz - cut.z) / 5.5) ** 2 : 1;
  const rearX = cut.x + (bx - cut.x) * follow, rearZ = cut.z + (bz - cut.z) * follow;
  const gap = Math.hypot(rimX - rearX, rearZ);
  const x = rearX * 0.6 + rimX * 0.4, z = rearZ * 0.6;
  const y = by * 0.58 + 3.05 * 0.42;
  return courtsideLens(w, h,
    x - (2.1 + gap * 0.39) * dir, 2.7 + gap * 0.14,
    z + side * (5.8 + gap * 0.52), x, y, z, focal, dir,
    [[bx, by, bz], [rimX, 3.05, 0], [rearX, by * follow, rearZ]]);
}

export function courtsideLens(w, h, fromX, fromY, fromZ, toX, toY, toZ, focal, direction, subjects = []) {
  const dx = toX - fromX,
    dz = toZ - fromZ,
    range = Math.hypot(dx, dz);
  const fx = dx / range,
    fz = dz / range;
  const angle = Math.atan2(toY - fromY, range);
  const cp = Math.cos(angle),
    sp = Math.sin(angle);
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
  for (const point of subjects) {
    const p = project(...point);
    const fit = Math.min(1, w * 0.41 / Math.max(1, Math.abs(p.x - w * 0.5)),
      h * 0.37 / Math.max(1, Math.abs(p.y - h * 0.49)));
    focal *= fit;
  }
  project.direction = direction;
  project.forward = { x: fx, z: fz };
  return project;
}
