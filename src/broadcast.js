// Broadcast cuts own presentation time only. The match always advances in fixed
// simulation steps. A control press cuts straight back to the normal camera.
const SOLO = new Set(["quick", "daily", "run", "career", "playerGame"]);
const bounded = (n) => Math.max(0, Math.min(1, n));

export function deservesCut(event, state) {
  if (event?.type !== "shot" || event.team !== 0) return false;
  const gap = state.score[1] - state.score[0];
  const late =
    state.quarter >= state.quarters && state.seconds <= 10 && gap >= 0 && gap <= event.points;
  return !!(event.dunk || event.highlight || late);
}

export function createBroadcast() {
  let scene = null;
  let nextCut = 0;
  let enabled = false;
  let shootaround = false;
  // One entrance for each newly visited matchup in this session.
  const visited = new Set();

  function setEnabled(value, type) {
    shootaround = type === "practice";
    enabled = value && (SOLO.has(type) || shootaround);
    if (!enabled) scene = null;
  }

  function begin(fixture, { motion = true, resumed = false } = {}) {
    scene = null;
    nextCut = 0;
    setEnabled(motion, fixture.type);
    if (!enabled || resumed || shootaround) return;
    const key = [fixture.type, fixture.home.id, fixture.away.id, fixture.venue || ""].join("/");
    if (visited.has(key)) return;
    visited.add(key);
    if (visited.size > 64) visited.delete(visited.values().next().value);
    scene = {
      kind: "entrance",
      age: 0,
      length: fixture.rivalry ? 2.55 : 1.65,
      rivalry: fixture.rivalry || "",
      title: fixture.home.name + " / " + fixture.away.name,
      subtitle: fixture.rivalry || fixture.venue || fixture.label || "Tipoff",
    };
  }

  function observe(event, state) {
    if (!enabled || scene || state.elapsed < nextCut || !deservesCut(event, state)) return;
    if (shootaround && !(state.openCourt && event.highlight)) return;
    const player = state.players.find((p) => p.id === event.playerId);
    if (!player || state.ball.holder) return;
    nextCut = state.elapsed + 14;
    scene = {
      kind: "release",
      age: 0,
      length: event.dunk ? 1.15 : 1.55,
      shooter: { x: player.x, z: player.z },
      direction: event.team ? -1 : 1,
      title: player.name,
      subtitle: event.dunk ? "At the rim" : "Shot flight",
    };
  }

  function advance(seconds, state) {
    if (!scene) return 1;
    scene.age += seconds;
    if (
      scene.age >= scene.length ||
      (scene.kind === "release" &&
        (state.ball.holder || state.phase === "final" || state.lastEvent?.type === "rebound"))
    ) {
      scene = null;
      return 1;
    }
    return scene.kind === "entrance" ? 0 : 0.5;
  }
  return {
    begin,
    observe,
    advance,
    cancel: () => {
      scene = null;
    },
    setEnabled,
    get scene() {
      return scene;
    },
  };
}

// Walk the active fives out of opposite tunnels. Static states are disposable
// render poses: the match retains its original lineup, clock and ball owner.
export function entrancePose(state, scene) {
  const progress = bounded(scene.age / scene.length);
  return {
    ...state,
    ball: null,
    controlled: null,
    shotPower: null,
    lastEvent: null,
    events: [],
    players: state.players.map((p) => {
      const side = p.team ? 1 : -1;
      const walk = bounded((progress - p.slot * 0.037) / 0.84);
      return {
        ...p,
        x: 4.5 + p.slot * 1.12,
        z: side * (8.3 - walk * (5.25 - p.slot * 0.22)),
        heading: side > 0 ? -Math.PI / 2 : Math.PI / 2,
        phase: scene.age * 9 + p.slot * 0.9,
        moving: walk >= 1 ? 0 : 3.8,
        anim: "idle",
        jump: 0,
        actionTimer: 0,
      };
    }),
  };
}

// A baseline lens aimed across the lane; right and forward are actual world
// vectors, so this shot also shows the jerseys from a different side.
export function broadcastCamera(w, h, state, scene) {
  const intro = scene.kind === "entrance";
  const progress = bounded(scene.age / scene.length);
  const dir = intro ? 1 : scene.direction;
  const side = intro ? -1 : scene.shooter.z < 0 ? -1 : 1;
  const ball = state.ball || { x: 7, y: 1, z: 0 };
  const shooter = scene.shooter || ball;
  const wide = w / h > 1.15;
  const fromX = dir * (intro ? 2.9 + progress * 1.4 : 16.25);
  const fromZ = side * (intro ? 10.7 - progress * 2.3 : 8.8 - progress * 0.8);
  const fromY = intro ? 1.36 : 2.9;
  const toX = intro ? 7.4 : 0.26 * ball.x + 0.24 * shooter.x + 0.5 * dir * 12.4;
  const toZ = intro ? -(7.8 - progress * 4.5) : 0.26 * ball.z + 0.24 * shooter.z;
  const toY = intro ? 1.0 : 1.65 + Math.min(5, Math.max(0, ball.y)) * 0.2;
  const dx = toX - fromX,
    dz = toZ - fromZ,
    range = Math.hypot(dx, dz);
  const fx = dx / range,
    fz = dz / range;
  const angle = Math.atan2(toY - fromY, range);
  const cp = Math.cos(angle),
    sp = Math.sin(angle);
  // Include the shooter and rim even on a narrow phone.
  const focal = Math.min(h * (intro ? 1.35 : wide ? 1.35 : 1.15), w * (intro ? 1.1 : 1.24));
  const cx = w * 0.5,
    cy = h * (intro ? 0.49 : 0.5);
  function project(x, y, z) {
    const vx = x - fromX,
      vy = y - fromY,
      vz = z - fromZ;
    const along = vx * fx + vz * fz,
      depth = along * cp + vy * sp;
    const scale = focal / Math.max(0.12, depth);
    return {
      depth,
      scale,
      x: cx + (-vx * fz + vz * fx) * scale,
      y: cy - (vy * cp - along * sp) * scale,
    };
  }
  project.direction = dir;
  project.forward = { x: fx, z: fz };
  return project;
}
