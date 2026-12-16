import { createCourtTexture, drawCourtLines } from "./court.js";
import { BALL_RADIUS } from "./engine.js";
import { recentScore, signatureTurn } from "./highlights.js";
import { TEAMS } from "./franchise.js";
import { RIMWAKE, drawWake } from "./mark.js";

const TAU = Math.PI * 2;
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const skinTones = [
  "#915534",
  "#673e30",
  "#c18660",
  "#74412d",
  "#a56741",
  "#573626",
  "#cb9979",
  "#814d34",
];

function rng(initial) {
  let s = initial >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
function hash(word) {
  let h = 5381;
  for (const ch of String(word)) h = Math.imul(h, 33) ^ ch.charCodeAt(0);
  return h >>> 0;
}
function tint(value, amount) {
  let hex = String(value || "#746c66").replace("#", "");
  if (hex.length === 3)
    hex = hex
      .split("")
      .map((c) => c + c)
      .join("");
  const color = Number.parseInt(hex, 16);
  const channel = (n) => {
    const v = (color >>> n) & 255;
    return Math.round(amount < 0 ? v * (1 + amount) : v + (255 - v) * amount);
  };
  return "rgb(" + channel(16) + "," + channel(8) + "," + channel(0) + ")";
}
function poly(ctx, points, color, edge, width = 1) {
  if (!points.length) return;
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; ++i) ctx.lineTo(points[i].x, points[i].y);
  ctx.closePath();
  if (color) {
    ctx.fillStyle = color;
    ctx.fill();
  }
  if (edge) {
    ctx.strokeStyle = edge;
    ctx.lineWidth = width;
    ctx.stroke();
  }
}
function segment(ctx, a, b, color, width) {
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}
function ellipse(ctx, x, y, rx, ry, color, angle = 0) {
  if (rx <= 0 || ry <= 0) return;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, angle, 0, TAU);
  ctx.fillStyle = color;
  ctx.fill();
}
// The horizontal basis always points to the ball handler's right. Positional
// tracking never changes that basis, so the thumbstick stays camera-relative.
export function createCourtCamera(
  width,
  height,
  focus,
  direction = 1,
  high = false,
  openCourt = false,
) {
  const portrait = width / height < 0.95;
  const distance = high ? 13.5 : portrait ? 8.1 : 7.9;
  const eyeHeight = high ? 8.8 : portrait ? 5.9 : 5.2;
  const pitch = high ? 0.37 : 0.25;
  const cos = Math.cos(pitch),
    sin = Math.sin(pitch);
  const eyeX = direction * focus.x - distance;
  const ringDepth = (12.4 - eyeX) * cos + (eyeHeight - 3.05) * sin;
  const playerDepth = distance * cos + eyeHeight * sin;
  const side = direction * focus.z;
  const eyeZ = side * 0.78;
  // Keep a baseline shooter and the rim together, even in opposite corners
  // of a narrow phone. This zoom depends on geometry, not a timed cutscene.
  const playerOffset = (side - eyeZ) / playerDepth;
  const rimOffset = -eyeZ / Math.max(2.4, ringDepth);
  const separation = Math.abs(playerOffset - rimOffset);
  // Full-court practice heaves need headroom above the far hoop. Ease out
  // from midcourt so gathering and releasing don't change the lens.
  const backcourt = openCourt ? clamp((-direction * focus.x) / 13.52, 0, 1) : 0;
  const focal =
    (1 - 0.18 * backcourt) *
    Math.min(
      height * (high ? 1.1 : 1.14),
      width * (portrait ? 1.72 : 1.48),
      (width * 0.73) / Math.max(0.01, separation),
    );
  const left = Math.min(playerOffset, rimOffset) * focal;
  const right = Math.max(playerOffset, rimOffset) * focal;
  const cx = clamp(
    width * 0.5 - focal * (playerOffset * 0.74 + rimOffset * 0.26),
    width * 0.1 - left,
    width * 0.9 - right,
  );
  const anchor = height * (portrait ? (high ? 0.68 : 0.705) : high ? 0.735 : 0.755);
  const cy = anchor + (focal * (distance * sin - eyeHeight * cos)) / playerDepth;
  function project(x, y, z) {
    const along = direction * x - eyeX;
    const depth = along * cos + (eyeHeight - y) * sin;
    const scale = focal / Math.max(1, depth);
    return {
      x: cx + (direction * z - eyeZ) * scale,
      y: cy - (along * sin + (y - eyeHeight) * cos) * scale,
      depth,
      scale,
    };
  }
  project.direction = direction;
  return project;
}

export function trackPossession(state, previous, seconds, steady = false, time = state.elapsed) {
  // Possession changes as soon as the basket counts. The inbound begins a
  // moment later, after the ball and the dunker's feet have come down.
  const basket =
    state.phase === "inbound" && state.lastEvent?.type === "score"
      ? state.lastEvent
      : recentScore(state, time);
  const atScoredRim = !!basket;
  const attack = basket ? basket.team : state.possession;
  const direction = attack === 1 ? -1 : 1;
  const players = state.players || [];
  const holder = players.find((p) => p.id === state.ball?.holder);
  const selected = players.find((p) => p.id === state.controlled);
  const ball = state.ball || holder || selected || { x: 0, z: 0 };
  let x = holder?.x ?? ball.x,
    z = holder?.z ?? ball.z;
  if (state.openCourt && selected) {
    // The next ball comes back to this player, even on a full-court shot.
    x = selected.x;
    z = selected.z;
  } else if (!holder && (basket || (previous && previous.direction === direction))) {
    // Keep the shooter and basket in the same shot as the ball flies. Passes
    // are allowed to lead the tracking point into the receiver's space.
    if (
      state.lastEvent?.type === "shot" ||
      state.lastEvent?.type === "score" ||
      state.lastEvent?.type === "miss" ||
      state.phase !== "live"
    ) {
      const shooter = players.find((p) => p.id === (basket ?? state.lastEvent)?.playerId);
      x = (shooter?.x ?? previous?.x ?? ball.x) * 0.77 + ball.x * 0.23;
      z = (shooter?.z ?? previous?.z ?? ball.z) * 0.77 + ball.z * 0.23;
    }
  }
  const shotInFlight = !holder && state.lastEvent?.type === "shot";
  if (
    state.lockedPlayerId &&
    selected &&
    state.phase === "live" &&
    holder !== selected &&
    !shotInFlight
  ) {
    // A pass in player career transfers the ball, but the user's feet still
    // need to stay in view while cutting or guarding a different assignment.
    x = selected.x + clamp(x - selected.x, -2, 2) * 0.25;
    z = selected.z + clamp(z - selected.z, -2, 2) * 0.25;
  } else if (!atScoredRim && state.possession === 1 && selected) {
    x += clamp(selected.x - x, -4, 4) * 0.22;
    z += clamp(selected.z - z, -4, 4) * 0.22;
  }
  if (!previous || previous.direction !== direction || seconds > 0.5 || seconds < 0) {
    return { x, z, direction };
  }
  const alpha = 1 - Math.exp(-Math.min(0.18, seconds) * (steady ? 5.5 : 9));
  return {
    x: previous.x + (x - previous.x) * alpha,
    z: previous.z + (z - previous.z) * alpha,
    direction,
  };
}

// The far wall is one cached, original illustration. A small number of strips
// projects it onto the end of the live 3D court; rail lines meet the apron.
function makeEndWall() {
  const wall = document.createElement("canvas");
  wall.width = 1200;
  wall.height = 420;
  const c = wall.getContext("2d");
  const grad = c.createLinearGradient(0, 0, 0, 420);
  grad.addColorStop(0, "#0a1011");
  grad.addColorStop(0.63, "#1c2937");
  grad.addColorStop(1, "#121b26");
  c.fillStyle = grad;
  c.fillRect(0, 0, 1200, 420);
  c.strokeStyle = "#222e3b";
  c.lineWidth = 3;
  for (let x = -160; x < 1350; x += 140) {
    c.beginPath();
    c.moveTo(x, 0);
    c.lineTo(x + 97, 109);
    c.lineTo(x + 140, 0);
    c.stroke();
  }
  const glow = c.createRadialGradient(600, 165, 0, 600, 165, 245);
  glow.addColorStop(0, "rgba(130,212,255,.1)");
  glow.addColorStop(1, "rgba(130,212,255,0)");
  c.fillStyle = glow;
  c.fillRect(200, 0, 800, 370);
  for (const x of [132, 360, 689, 917]) {
    c.fillStyle = "#435468";
    c.fillRect(x, 72, 151, 5);
    c.fillStyle = "#d3dde9";
    c.fillRect(x + 2, 72, 147, 2);
  }
  // Restrained seating, painted once. Pools of light frame the backboard.
  const rand = rng(3267);
  const coats = ["#23303e", "#2b3948", "#3a444f", "#374348", "#4f5149", "#222c37"];
  for (let row = 0; row < 7; row++) {
    const y = 167 + row * 19;
    c.fillStyle = "#303c49";
    c.fillRect(0, y + 12, 1200, 2);
    for (let col = 0; col < 103; col++) {
      const x = col * 12 + (row % 2) * 5;
      if (Math.abs(((x + 20) % 160) - 80) < 9 || rand() < 0.12) continue;
      c.fillStyle = coats[Math.floor(rand() * coats.length)];
      c.fillRect(x - 4, y - 1, 8, 10);
      c.fillStyle = rand() > 0.75 ? "#71675b" : "#494a40";
      c.beginPath();
      c.arc(x, y - 4, 2.5, 0, TAU);
      c.fill();
    }
  }
  const fascia = c.createLinearGradient(0, 302, 0, 420);
  fascia.addColorStop(0, "#232e3b");
  fascia.addColorStop(0.18, "#19232e");
  fascia.addColorStop(1, "#0f151c");
  c.fillStyle = fascia;
  c.fillRect(0, 302, 1200, 118);
  for (let x = 0; x < 1200; x += 120) {
    c.fillStyle = "#121a24";
    c.fillRect(x, 316, 2, 104);
  }
  c.fillStyle = "#2f3d4d";
  c.fillRect(0, 378, 1200, 2);
  c.fillStyle = "#0e151e";
  c.fillRect(0, 381, 1200, 5);
  c.fillStyle = "#3a4859";
  c.fillRect(0, 394, 1200, 2);
  c.fillStyle = "#41546a";
  c.fillRect(0, 303, 1200, 2);
  c.fillStyle = RIMWAKE.clubBlue;
  c.fillRect(0, 303, 1200, 4);
  // Two signs straddle the stanchion so a normal portrait possession retains
  // a legible mark on approach from either wing.
  c.fillStyle = "#c4cfdc";
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.font = 'italic 800 25px Broadcast, "Arial Narrow", sans-serif';
  c.fillText("RIMWAKE", 467, 351);
  c.font = '700 20px Score, "Arial Narrow", sans-serif';
  c.fillText("BASKETBALL", 748, 351);
  drawWake(c, 399, 349, 41, RIMWAKE.accent);
  drawWake(c, 673, 349, 37, RIMWAKE.accent);
  return wall;
}
function paintScenery(ctx, P, width, height, floor, wall) {
  const d = P.direction;
  ctx.fillStyle = "#0e151d";
  ctx.fillRect(0, 0, width, height);
  // Roof bays continue above the rear wall on tall screens. Their small,
  // directed luminaires remain in world space when the court moves.
  for (const along of [16, 11, 6, 1, -4]) {
    const near = P(d * along, 9, 0);
    if (near.depth < 2.5 || near.y < -height * 0.12 || near.y > height * 0.5) continue;
    segment(
      ctx,
      P(d * along, 9, -d * 12),
      P(d * along, 9, d * 12),
      "#212b36",
      Math.max(1, near.scale * 0.08),
    );
    segment(
      ctx,
      P(d * along, 9.18, -d * 12),
      P(d * along, 9.18, d * 12),
      "#1a222c",
      Math.max(1, near.scale * 0.04),
    );
    for (const z of [-5.4, 0, 5.4]) {
      const a = P(d * along, 8.89, d * (z - 0.78)),
        b = P(d * along, 8.89, d * (z + 0.78));
      segment(ctx, a, b, "rgba(151,183,213,.18)", Math.max(2, near.scale * 0.13));
      segment(ctx, a, b, "#b9c5d2", Math.max(1, near.scale * 0.038));
    }
  }
  // Side galleries have little contrast so jerseys remain easy to pick out.
  for (const edge of [-1, 1]) {
    const z = edge * 9.4;
    poly(
      ctx,
      [
        [18, 0, z],
        [18, 6, z],
        [-22, 6, z],
        [-22, 0, z],
      ].map(([a, y, z]) => P(d * a, y, d * z)),
      "#17202b",
    );
    for (let rib = 16; rib >= -14; rib -= 3.6) {
      const bottom = P(d * rib, 0.3, d * z);
      if (bottom.depth < 2 || bottom.x < -width * 0.4 || bottom.x > width * 1.4) continue;
      segment(ctx, P(d * rib, 5.7, d * z), bottom, "#1d2834", Math.max(1, bottom.scale * 0.04));
    }
    for (const y of [0.45, 2.25, 4.5]) {
      const a = P(d * 18, y, d * z),
        b = P(d * -20, y, d * z);
      segment(ctx, a, b, y === 0.45 ? "#3e4c5c" : "#28313c", 1.3);
    }
  }
  for (let r = 0; r < 24; r++) {
    const top = 9.0 - (r * 9) / 24,
      bottom = 9.0 - ((r + 1) * 9) / 24;
    const a = P(d * 17.6, top, -d * 15),
      b = P(d * 17.6, top, d * 15),
      c = P(d * 17.6, bottom, 0);
    if (c.y < 0 || a.y > height) continue;
    ctx.drawImage(
      wall,
      0,
      (r * wall.height) / 24,
      wall.width,
      wall.height / 24 + 0.2,
      a.x,
      a.y,
      b.x - a.x,
      Math.max(0.4, c.y - a.y + 0.5),
    );
  }
  // The ash texture includes lettering. Turn both axes, using the same cached
  // surface at either end, so the opposite baseline stays upright on approach.
  const count = 284;
  ctx.save();
  if (d === -1) ctx.scale(-1, -1);
  for (let row = 0; row < count; row++) {
    const x = 16 - (32 * row) / count,
      next = x - 32 / count;
    const a = P(d * x, 0, -d * 9),
      b = P(d * x, 0, d * 9),
      c = P(d * next, 0, 0);
    if (a.depth < 1 || a.y > height + 2) break;
    if (c.y < 0) continue;
    if (a.x > width || b.x < 0) continue;
    const stripHeight = Math.max(0.4, c.y - a.y + 0.56);
    // Crop the source as well as the destination. On portrait courts much of
    // each texture row is outside the viewport and needn't be sampled.
    const left = Math.max(0, a.x);
    const right = Math.min(width, b.x);
    const sourceScale = floor.width / (b.x - a.x);
    ctx.drawImage(
      floor,
      (d === 1 ? left - a.x : b.x - right) * sourceScale,
      (d === 1 ? row : count - row - 1) * (floor.height / count),
      (right - left) * sourceScale,
      floor.height / count + 0.4,
      d === 1 ? left : -right,
      d === 1 ? a.y : -a.y - stripHeight,
      right - left,
      stripHeight,
    );
  }
  ctx.restore();
  drawCourtLines(ctx, P);
}

function hoop(ctx, P, d, ripple = 0, flex = 0) {
  const n = 18;
  const floor = P(d * 14.85, 0, 0),
    column = P(d * 14.92, 2.65, 0),
    arm = P(d * 12.88, 3.31, 0),
    s = arm.scale;
  ctx.lineCap = "round";
  segment(ctx, floor, column, RIMWAKE.ink, s * 0.3);
  segment(ctx, column, arm, "#25313e", s * 0.17);
  segment(ctx, P(d * 14.92, 1.85, 0), P(d * 12.93, 3.23, 0), "#57697d", s * 0.082);
  poly(
    ctx,
    [
      [d * 15.18, 0, -0.33],
      [d * 14.5, 0, -0.33],
      [d * 14.5, 1.75, -0.25],
      [d * 15.13, 1.86, -0.25],
    ].map((p) => P(...p)),
    "#1b2531",
  );
  const bx = d * 12.86;
  const panel = (y0, y1, z0, z1, ink, edge, width) =>
    poly(
      ctx,
      [
        [bx, y0, z0],
        [bx, y0, z1],
        [bx, y1, z1],
        [bx, y1, z0],
      ].map((p) => P(...p)),
      ink,
      edge,
      width,
    );
  panel(2.89, 4.0, -0.915, 0.915, "rgba(174,204,214,.36)", "#d4dde8", Math.max(0.8, s * 0.035));
  panel(3.05, 3.5, -0.295, 0.295, null, "#f4eee6", Math.max(0.7, s * 0.029));
  segment(ctx, P(bx, 2.9, -0.94), P(bx, 2.9, 0.94), "#324153", s * 0.08);
  // A breakaway rim tips at the front; its back hinge and backboard stay fixed.
  const rimPoint = (angle, radius) => {
    const x = Math.cos(angle);
    return P(d * 12.4 + x * radius, 3.05 - flex * (1 - d * x) * 0.5, Math.sin(angle) * radius);
  };
  for (let i = 0; i < 9; i++) {
    const a = (i * TAU) / 9;
    const top = rimPoint(a, 0.232);
    const lowerY = 2.67 - ripple * 0.1,
      lowerX = d * (12.4 + ripple * 0.075);
    const flare = 0.145 + Math.max(0, ripple) * 0.038;
    const bottom = P(lowerX + Math.cos(a + 0.33) * flare, lowerY, Math.sin(a + 0.33) * flare);
    const other = P(lowerX + Math.cos(a - 0.33) * flare, lowerY, Math.sin(a - 0.33) * flare);
    segment(ctx, top, bottom, "rgba(238,243,237,.91)", Math.max(0.6, s * 0.012));
    segment(ctx, top, other, "rgba(226,234,242,.80)", Math.max(0.5, s * 0.011));
  }
  const rim = [];
  for (let i = 0; i < n; i++) rim.push(rimPoint((i * TAU) / n, 0.239));
  poly(ctx, rim, null, "#f16627", Math.max(1.45, s * 0.052));
  // Backboard frame and its short connector stay visible against the crowd.
  segment(ctx, P(bx, 3.06, 0), P(d * 12.62, 3.06, 0), "#f77539", Math.max(1.2, s * 0.065));
}
function athlete(
  ctx,
  P,
  p,
  kit,
  ball,
  time,
  power,
  dunkInFlight,
  signature,
  celebration,
  scoreAge,
  reducedMotion,
) {
  const key = hash(p.id),
    sk = skinTones[key % skinTones.length],
    face = tint(sk, 0.1),
    shade = tint(sk, -0.24);
  const jump =
    clamp(Number(p.jump) || 0, 0, 1.05) * (celebration ? 1 - clamp(scoreAge / 0.28, 0, 1) : 1);
  const sleeping = celebration === "nightNight",
    awayLook = celebration === "lookAway" || (signature === "lookAway" && scoreAge >= 0.16),
    stomping = celebration === "stomp";
  const landed = reducedMotion ? 1 : clamp(scoreAge / 0.28, 0, 1);
  const stompLift =
    stomping && !reducedMotion ? Math.sin(Math.PI * clamp(scoreAge / 0.27, 0, 1)) : 0;
  const gathering = ball?.holder === p.id && typeof power === "number";
  const direction = gathering
    ? Math.atan2(-p.z, (p.team === 0 ? 12.4 : -12.4) - p.x)
    : Number.isFinite(p.heading)
      ? p.heading
      : p.team
        ? Math.PI
        : 0;
  const shootingSide = p.shootingSide ?? (p.team === 0 ? 1 : -1);
  const progress = clamp(1 - (p.actionTimer || 0) / (p.actionDuration || 1), 0, 1);
  const powerDunk = p.anim === "dunkPower",
    tomahawk = p.anim === "dunkTomahawk",
    reverse = p.anim === "dunkReverse",
    slamming = powerDunk || tomahawk || reverse;
  const lift = Math.sin(Math.PI * progress);
  // The reverse turns the player's back to the basket as their hand reaches
  // under and behind it. The camera keeps its normal downcourt orientation.
  const turn = clamp(progress / 0.56, 0, 1);
  const eastbay = signature === "eastbay" || signature === "spinEastbay";
  const flightTime = clamp(progress * 2, 0, 1);
  let heading = direction;
  if (celebration || awayLook) {
    // Turn to the sideline when the ball goes through. The shoulder, number
    // and face rotate together so the gesture also reads from behind.
    heading +=
      shootingSide *
      (awayLook ? 2.45 : sleeping ? 1.83 : 1.08) *
      (awayLook && !celebration && !reducedMotion ? clamp((scoreAge - 0.16) / 0.34, 0, 1) : landed);
  } else if (signature) {
    heading += reducedMotion
      ? shootingSide * 0.7
      : signatureTurn(flightTime, shootingSide, signature);
  } else if (reverse) heading += shootingSide * Math.PI * turn * (2 - turn);
  const wx = Math.cos(heading),
    wz = Math.sin(heading);
  // Convert to the lens basis for front/back kit details and profile shading.
  const cs = P.direction * wz,
    sn = -P.direction * wx;
  const move = clamp(Number(p.moving) || 0, 0, 10);
  const phase = Number.isFinite(p.phase) ? p.phase : time * (5 + move * 0.95) + (key % 19);
  const stride = clamp(move / 4.4, 0, 1) * Math.sin(phase) * (gathering ? 0.28 : 1);
  const crouch = stomping
    ? 0.11 + 0.15 * landed
    : gathering
      ? 0.09 + 0.15 * Math.sin(power * Math.PI)
      : p.anim === "shoot"
        ? 0.055 + 0.075 * progress
        : 0.07;
  const h = 0.96 + (key % 13) / 100;
  const point = (forward, side, up) =>
    P(
      p.x + forward * wx - side * wz,
      (up - crouch * Math.min(1, up / 0.8) + Math.abs(stride) * 0.035) * h + jump,
      p.z + forward * wz + side * wx,
    );
  const root = P(p.x, 0, p.z),
    s = root.scale * h;
  const dribble = ball?.holder === p.id && !gathering;
  const jerseys = kit.jersey,
    trim = kit.stripe;
  const front = sn > -0.15,
    view = Math.max(0.24, Math.abs(sn));
  const limb = (a, b, thick, thin, color, glint) => {
    const dx = b.x - a.x,
      dy = b.y - a.y,
      len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len,
      ny = dx / len,
      wa = s * thick * 0.5,
      wb = s * thin * 0.5;
    poly(
      ctx,
      [
        { x: a.x + nx * wa, y: a.y + ny * wa },
        { x: b.x + nx * wb, y: b.y + ny * wb },
        { x: b.x - nx * wb, y: b.y - ny * wb },
        { x: a.x - nx * wa, y: a.y - ny * wa },
      ],
      color,
    );
    ellipse(ctx, a.x, a.y, wa, wa, color);
    ellipse(ctx, b.x, b.y, wb, wb, color);
    if (glint)
      segment(
        ctx,
        { x: a.x - nx * wa * 0.63, y: a.y - ny * wa * 0.63 },
        { x: b.x - nx * wb * 0.5, y: b.y - ny * wb * 0.5 },
        glint,
        Math.max(0.4, s * 0.026),
      );
  };
  ctx.lineCap = "round";
  const legs = [-1, 1]
    .map((side) => {
      const kneeLift =
        powerDunk ||
        ((p.anim === "layup" || p.anim === "dunk" || slamming) && side === shootingSide)
          ? lift
          : 0;
      const trail = (tomahawk || reverse) && side !== shootingSide ? lift * 0.8 : 0;
      if (eastbay && side === shootingSide && !celebration) {
        const tuck = Math.sin(Math.PI * clamp(flightTime / 0.91, 0, 1));
        return {
          side,
          hip: point(0, side * 0.135, 0.96),
          knee: point(0.1 + 0.46 * tuck, side * (0.15 + 0.22 * tuck), 0.54 + 0.6 * tuck),
          ankle: point(-0.04 + 0.22 * tuck, side * (0.17 + 0.39 * tuck), 0.135 + 0.66 * tuck),
          toe: point(0.13 + 0.26 * tuck, side * (0.17 + 0.4 * tuck), 0.125 + 0.64 * tuck),
        };
      }
      const step = celebration ? 0 : stride * side + kneeLift * 0.82 - trail;
      const spread = stomping ? 0.13 * landed : 0;
      const stamp = stomping && side === shootingSide ? stompLift * 0.42 : 0;
      return {
        side,
        hip: point(0, side * 0.135, 0.96),
        knee: point(
          0.1 + step * 0.3,
          side * (0.15 + spread),
          0.54 + Math.max(0, step) * 0.09 + (celebration ? stamp : kneeLift * 0.21),
        ),
        ankle: point(
          -0.04 + step * 0.5,
          side * (0.17 + spread),
          0.135 + Math.max(0, -step) * 0.25 + stamp,
        ),
        toe: point(
          0.13 + step * 0.5,
          side * (0.17 + spread),
          0.125 + Math.max(0, -step) * 0.25 + stamp,
        ),
      };
    })
    .sort((a, b) => b.ankle.depth - a.ankle.depth);
  for (const leg of legs) {
    limb(leg.hip, leg.knee, 0.22, 0.155, sk, face);
    limb(leg.knee, leg.ankle, 0.145, 0.097, sk, face);
    const sock = {
      x: leg.ankle.x + (leg.knee.x - leg.ankle.x) * 0.32,
      y: leg.ankle.y + (leg.knee.y - leg.ankle.y) * 0.32,
    };
    limb(sock, leg.ankle, 0.125, 0.108, key % 3 === 0 ? "#262931" : "#e5ded0");
    limb(leg.ankle, leg.toe, 0.15, 0.125, key % 4 === 0 ? trim : "#e8e3d7");
    const hem = point(0.06 + stride * leg.side * 0.14, leg.side * 0.145, 0.73);
    limb(leg.hip, hem, 0.32, 0.258, jerseys);
    segment(
      ctx,
      { x: hem.x - s * 0.087, y: hem.y + s * 0.015 },
      { x: hem.x + s * 0.08, y: hem.y + s * 0.025 },
      kit.piping,
      Math.max(0.65, s * 0.033),
    );
  }
  const hip = point(0.02, 0, 0.97),
    collar = point(0.065, 0, 1.58),
    shoulder = point(0.055, 0, 1.51);
  const arms = [-1, 1]
    .map((side) => {
      const strong = side === shootingSide;
      let elbow = point(0.035 - stride * side * 0.26, side * 0.31, 1.225);
      let hand = point(
        0.16 - stride * side * 0.34,
        side * 0.285,
        1.06 + Math.max(0, -stride * side) * 0.18,
      );
      if (gathering) {
        const rise = power * 0.67;
        elbow = point(0.11 + rise * 0.09, side * (strong ? 0.29 : 0.31), 1.05 + rise);
        hand = P(
          ball.x - wz * side * 0.09,
          ball.y + (strong ? -0.07 : 0.012),
          ball.z + wx * side * 0.09,
        );
      } else if (sleeping) {
        // Both palms stack under a tilted cheek.
        elbow = point(0.2 + (strong ? 0.02 : 0.12), side * 0.36, 1.3);
        hand = point(
          0.13 + (strong ? 0 : 0.045),
          shootingSide * (strong ? 0.25 : 0.21),
          strong ? 1.7 : 1.64,
        );
      } else if (awayLook) {
        elbow = point(strong ? 0.19 : -0.08, side * 0.36, strong ? 1.53 : 1.2);
        hand = point(strong ? 0.37 : -0.13, side * 0.46, strong ? 1.86 : 1.06);
      } else if (stomping) {
        const flare = 0.14 * landed;
        elbow = point(-0.11, side * (0.33 + flare), 1.18);
        hand = point(0.12, side * (0.33 + flare), 0.92 + 0.1 * stompLift);
      } else if (p.anim === "shoot") {
        const finish = 1 - clamp((progress - 0.5) / 0.5, 0, 1);
        elbow = point(0.21, side * (strong ? 0.17 : 0.26), 1.36 + finish * (strong ? 0.49 : 0.21));
        hand = point(
          strong ? 0.32 : 0.27,
          side * (strong ? 0.14 : 0.29),
          1.42 + finish * (strong ? 0.7 : 0.32),
        );
      } else if (slamming) {
        const followsBall = eastbay
          ? strong
            ? flightTime < 0.43
            : flightTime >= 0.4
          : powerDunk || strong;
        if (followsBall) {
          const backswing = tomahawk ? Math.sin(Math.PI * clamp(progress / 0.55, 0, 1)) : 0;
          const reach = reverse && !eastbay ? -0.41 : 0.43;
          elbow = point(
            reach * 0.4 - backswing * 0.36,
            side * (powerDunk ? 0.31 : 0.38),
            1.57 + lift * 0.27,
          );
          hand = point(
            reach - backswing * 0.66,
            side * (powerDunk ? 0.12 : 0.25),
            1.47 + lift * 0.72,
          );
          if (eastbay) {
            const low = 1 - clamp((flightTime - 0.42) / 0.47, 0, 1);
            elbow = point(0.2, side * 0.37, 1.63 - low * 0.58);
          }
          if (dunkInFlight) {
            // Both wrists go around the ball on a power finish; a one-handed
            // finish keeps its palm behind the ball until it crosses the iron.
            const across = side * (powerDunk ? 0.096 : 0.03);
            hand = P(ball.x - wz * across, ball.y - 0.058, ball.z + wx * across);
          }
        } else {
          elbow = point(-0.11, side * (0.33 + lift * 0.13), 1.31);
          hand = point(reverse ? 0.28 : -0.3, side * (0.37 + lift * 0.36), reverse ? 1.05 : 1.33);
        }
      } else if (p.anim === "layup" || p.anim === "dunk") {
        const extension = 0.7 + 0.3 * Math.sin(progress * Math.PI);
        elbow = point(strong ? 0.29 : -0.12, side * 0.27, strong ? 1.67 : 1.24);
        hand = point(
          strong ? 0.46 : -0.21,
          side * (strong ? 0.17 : 0.32),
          strong ? 1.41 + extension * 0.68 : 0.98,
        );
      } else if (p.anim === "pass") {
        elbow = point(0.29, side * 0.23, 1.38);
        hand = point(0.4 + 0.16 * (1 - progress), side * 0.11, 1.42);
      } else if (p.anim === "reach" && strong) {
        const lunge = Math.sin(Math.PI * progress);
        elbow = point(0.12 + 0.2 * lunge, side * 0.32, 1.21 - 0.08 * lunge);
        hand = point(0.23 + 0.43 * lunge, side * 0.3, 1.03 - 0.12 * lunge);
      } else if (p.anim === "block" || p.anim === "rebound") {
        elbow = point(0.12, side * 0.33, 1.7);
        hand = point(0.24, side * (p.anim === "block" ? 0.33 : 0.18), 1.99);
      } else if (dribble && strong) {
        elbow = point(0.04, side * 0.31, 1.23 + 0.055 * ball.y);
        hand = point(0.21, side * 0.37, 0.68 + 0.48 * ball.y);
      }
      return { shoulder: point(0.06, side * 0.225, 1.48), elbow, hand, side };
    })
    .sort((a, b) => b.shoulder.depth - a.shoulder.depth);
  function arm(a) {
    limb(a.shoulder, a.elbow, 0.16, 0.115, sk, face);
    limb(a.elbow, a.hand, 0.126, 0.075, sk, face);
    ellipse(ctx, a.hand.x, a.hand.y, s * 0.054, s * 0.071, face);
    if ((key + a.side) % 6 === 0) {
      const end = {
        x: a.shoulder.x * 0.24 + a.elbow.x * 0.76,
        y: a.shoulder.y * 0.24 + a.elbow.y * 0.76,
      };
      limb(a.shoulder, end, 0.153, 0.12, kit.sleeve);
    }
  }
  arm(arms[0]);
  const hw = s * (0.141 + 0.097 * view),
    ww = s * (0.112 + 0.06 * view);
  poly(
    ctx,
    [
      { x: shoulder.x - hw * 0.79, y: shoulder.y - s * 0.093 },
      { x: shoulder.x + hw * 0.79, y: shoulder.y - s * 0.093 },
      { x: shoulder.x + hw, y: shoulder.y + s * 0.1 },
      { x: hip.x + ww, y: hip.y + s * 0.043 },
      { x: hip.x - ww, y: hip.y + s * 0.043 },
      { x: shoulder.x - hw, y: shoulder.y + s * 0.09 },
    ],
    jerseys,
  );
  poly(
    ctx,
    [
      { x: shoulder.x + hw * 0.6, y: shoulder.y - s * 0.03 },
      { x: shoulder.x + hw, y: shoulder.y + s * 0.08 },
      { x: hip.x + ww, y: hip.y + s * 0.043 },
      { x: hip.x + ww * 0.59, y: hip.y + s * 0.043 },
    ],
    kit.panel,
  );
  // The dark jersey has two side seams. The light jersey has a shoulder
  // band. Both stay recognizable from the guard's default rear view.
  if (kit.shoulderBand) {
    poly(
      ctx,
      [
        { x: shoulder.x - hw * 0.79, y: shoulder.y - s * 0.09 },
        { x: shoulder.x + hw * 0.79, y: shoulder.y - s * 0.09 },
        { x: shoulder.x + hw * 0.91, y: shoulder.y },
        { x: shoulder.x - hw * 0.91, y: shoulder.y },
      ],
      kit.piping,
    );
  } else {
    for (const side of [-1, 1]) {
      segment(
        ctx,
        { x: shoulder.x + side * hw * 0.87, y: shoulder.y + s * 0.095 },
        { x: hip.x + side * ww * 0.85, y: hip.y + s * 0.033 },
        kit.piping,
        Math.max(0.65, s * 0.022),
      );
    }
  }
  segment(
    ctx,
    { x: hip.x - ww * 0.88, y: hip.y - s * 0.025 },
    { x: hip.x + ww * 0.7, y: hip.y - s * 0.008 },
    trim,
    s * 0.032,
  );
  const chest = point(0.065, 0, 1.39);
  if (front && s > 12) {
    const wordSize = Math.max(3.4, s * 0.096);
    ctx.font = "800 " + wordSize + "px Arial, sans-serif";
    ctx.fillStyle = kit.number;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(kit.word, chest.x, chest.y, hw * 1.6);
  }
  const num = point(0.07, 0, 1.24);
  if (s > 12) {
    ctx.save();
    ctx.translate(num.x, num.y);
    ctx.scale(0.7 + 0.28 * view, 1);
    ctx.font = "900 " + Math.max(4, s * 0.207) + "px Arial,sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = kit.number;
    ctx.fillText(String(p.number ?? ""), 0, 0);
    ctx.restore();
  }
  arm(arms[1]);
  const neck = point(0.082, 0, 1.63);
  limb(collar, neck, 0.13, 0.129, shade);
  const head = point(0.08, sleeping ? 0.16 * shootingSide : 0, sleeping ? 1.72 : 1.77),
    hr = s * 0.137;
  ellipse(ctx, head.x, head.y, hr * (0.9 + 0.09 * view), hr * 1.28, shade, cs * 0.06);
  ellipse(ctx, head.x + cs * hr * 0.155, head.y - hr * 0.04, hr * 0.85, hr * 1.12, sk, cs * 0.05);
  if (front) ellipse(ctx, head.x + cs * hr * 0.62, head.y + hr * 0.07, hr * 0.33, hr * 0.29, face);
  if (s >= 16 && sn > -0.55) {
    const sx = cs === 0 ? 1 : Math.sign(cs);
    const ex = head.x + cs * hr * 0.52,
      ey = head.y - hr * 0.22;
    segment(
      ctx,
      { x: ex - hr * 0.22, y: ey },
      { x: ex + hr * 0.14, y: ey - sx * 0.1 },
      "#3b2923",
      Math.max(0.58, hr * 0.092),
    );
    segment(
      ctx,
      { x: head.x + cs * hr * 0.36 - hr * 0.15, y: head.y + hr * 0.56 },
      { x: head.x + cs * hr * 0.36 + hr * 0.17, y: head.y + hr * 0.53 },
      shade,
      Math.max(0.5, hr * 0.09),
    );
    ellipse(ctx, head.x - cs * hr * 0.76, head.y + hr * 0.1, hr * 0.2, hr * 0.27, face);
  }
  const hair = key % 5;
  if (hair !== 3) {
    const top = head.y - hr * 0.77,
      hairColor = hair === 2 ? "#382a24" : "#211e20";
    ctx.beginPath();
    ctx.ellipse(
      head.x - hr * cs * 0.12,
      top,
      hr * (hair === 0 ? 1.08 : 0.91),
      hr * (hair === 0 ? 0.72 : 0.52),
      0,
      0,
      TAU,
    );
    ctx.fillStyle = hairColor;
    ctx.fill();
    if (hair === 0) {
      ellipse(ctx, head.x - hr * 0.68, top + hr * 0.12, hr * 0.43, hr * 0.4, hairColor);
      ellipse(ctx, head.x + hr * 0.61, top + hr * 0.01, hr * 0.45, hr * 0.41, hairColor);
    }
    if (hair === 4)
      segment(
        ctx,
        { x: head.x - hr * 0.85, y: top + hr * 0.22 },
        { x: head.x + hr * 0.78, y: top + hr * 0.23 },
        kit.piping,
        Math.max(0.7, s * 0.034),
      );
  }
}
function teamKits(home, away) {
  const { clubBlue, accent, paper, ink } = RIMWAKE;
  return [
    {
      word: home.short || home.name,
      jersey: clubBlue,
      number: paper,
      piping: accent,
      stripe: accent,
      panel: tint(clubBlue, -0.22),
      sleeve: ink,
      shoulderBand: false,
    },
    {
      word: away.short || away.name,
      jersey: paper,
      number: ink,
      piping: ink,
      stripe: clubBlue,
      panel: tint(paper, -0.12),
      sleeve: clubBlue,
      shoulderBand: true,
    },
  ];
}
function showBall(ctx, P, ball) {
  if (!ball || !Number.isFinite(ball.x)) return;
  const g = P(ball.x, 0, ball.z),
    p = P(ball.x, Math.max(0.08, Number(ball.y) || 0.08), ball.z),
    r = Math.max(2.8, p.scale * BALL_RADIUS);
  ellipse(ctx, g.x + r * 0.65, g.y + r * 0.26, r * 1.12, r * 0.37, "rgba(53,29,16,.23)");
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate((ball.x + ball.z) * 0.55);
  const fill = ctx.createRadialGradient(-r * 0.42, -r * 0.45, r * 0.02, 0, 0, r * 1.06);
  fill.addColorStop(0, "#ffbd70");
  fill.addColorStop(0.32, "#f78b38");
  fill.addColorStop(0.7, "#d65e22");
  fill.addColorStop(1, "#7e311d");
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = "#68351f";
  ctx.lineWidth = Math.max(0.5, r * 0.11);
  ctx.stroke();
  ctx.clip();
  ctx.beginPath();
  ctx.moveTo(-r, 0);
  ctx.lineTo(r, 0);
  ctx.moveTo(0, -r);
  ctx.quadraticCurveTo(r * 0.47, 0, 0, r);
  ctx.moveTo(-r * 0.73, -r);
  ctx.quadraticCurveTo(r * 0.22, -r * 0.18, -r * 0.7, r);
  ctx.stroke();
  ctx.restore();
}

// Draw a sample of the same parabola the engine uses. The open ring marks
// the predicted crossing at hoop height. It is drawn over the fixed orange rim.
export function projectShotGuide(P, guide) {
  const points = [];
  // Start clear of the shooter's hands; leave space around the endpoint.
  for (const t of [0.13, 0.22, 0.33, 0.45, 0.58, 0.71, 0.84, 1]) {
    points.push(
      P(
        guide.releaseX + (guide.targetX - guide.releaseX) * t,
        guide.releaseY + (guide.targetY - guide.releaseY) * t + 4 * guide.arcHeight * t * (1 - t),
        guide.releaseZ + (guide.targetZ - guide.releaseZ) * t,
      ),
    );
  }
  return points;
}

function drawShotGuide(ctx, P, guide) {
  if (guide.power < 0.045) return;
  const points = projectShotGuide(P, guide);
  const end = points.pop();
  const ink =
    guide.aimGrade === "wide" ? "#ffd19c" : guide.aligned ? RIMWAKE.accent : RIMWAKE.paper;
  ctx.save();
  let last = null;
  for (const p of points) {
    if (p.depth < 1 || (last && Math.hypot(last.x - p.x, last.y - p.y) < 7)) continue;
    const r = clamp(p.scale * 0.052, 1.45, 2.65);
    ellipse(ctx, p.x, p.y, r + 0.9, r + 0.9, "rgba(15,29,49,.69)");
    ellipse(ctx, p.x, p.y, r, r, ink);
    last = p;
  }
  if (end.depth > 1) {
    // A movable crosshair marks the actual crossing. Its open center
    // leaves the fixed orange hoop visible even on a low-DPR phone.
    const size = clamp(end.scale * 0.36, 9, 15);
    const x = end.x,
      y = end.y;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    if (guide.aimGrade === "wide") {
      const d = size * 0.64;
      ctx.moveTo(x - d, y - d);
      ctx.lineTo(x - d * 0.36, y - d * 0.36);
      ctx.moveTo(x + d, y - d);
      ctx.lineTo(x + d * 0.36, y - d * 0.36);
      ctx.moveTo(x - d, y + d);
      ctx.lineTo(x - d * 0.36, y + d * 0.36);
      ctx.moveTo(x + d, y + d);
      ctx.lineTo(x + d * 0.36, y + d * 0.36);
    } else if (guide.aligned) {
      ctx.moveTo(x, y - size * 0.7);
      ctx.lineTo(x + size, y);
      ctx.lineTo(x, y + size * 0.7);
      ctx.lineTo(x - size, y);
      ctx.closePath();
    } else {
      for (const sign of [-1, 1]) {
        ctx.moveTo(x + sign * size * 0.55, y - size * 0.53);
        ctx.lineTo(x + sign * size, y);
        ctx.lineTo(x + sign * size * 0.55, y + size * 0.53);
      }
    }
    ctx.lineWidth = 3.7;
    ctx.strokeStyle = "rgba(15,29,49,.78)";
    ctx.stroke();
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = ink;
    ctx.stroke();
  }
  ctx.restore();
}
function playCue(ctx, P, p, stage) {
  const foot = P(p.x, 0, p.z),
    head = P(p.x, 2.28, p.z);
  const radius = Math.max(10, foot.scale * 0.66);
  const fontSize = clamp(foot.scale * 0.31, 9, 13);
  const label = stage === "setting" ? "SET" : stage === "screen" ? "SCREEN" : "ROLL";
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(foot.x, foot.y, radius, radius * 0.43, 0, 0, TAU);
  ctx.setLineDash([radius * 0.31, radius * 0.22]);
  ctx.lineWidth = Math.max(2.5, radius * 0.18);
  ctx.strokeStyle = RIMWAKE.ink;
  ctx.stroke();
  ctx.lineWidth = Math.max(1.5, radius * 0.095);
  ctx.strokeStyle = RIMWAKE.paper;
  ctx.stroke();
  ctx.font = "bold " + fontSize + "px Arial,sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const width = ctx.measureText(label).width + 8,
    height = fontSize + 5;
  ctx.fillStyle = RIMWAKE.ink;
  ctx.fillRect(head.x - width / 2, head.y - height, width, height);
  ctx.fillStyle = RIMWAKE.paper;
  ctx.fillText(label, head.x, head.y - height / 2);
  ctx.restore();
}
function selection(ctx, P, p, attract) {
  const g = P(p.x, 0, p.z),
    w = Math.max(8, g.scale * 0.58),
    h = w * 0.46;
  ctx.beginPath();
  ctx.ellipse(g.x, g.y, w, h, 0, 0, TAU);
  ctx.strokeStyle = "#1c2734";
  ctx.lineWidth = Math.max(2, w * 0.2);
  ctx.stroke();
  ctx.strokeStyle = RIMWAKE.accent;
  ctx.lineWidth = Math.max(1.4, w * 0.11);
  ctx.stroke();
  if (attract) return;
  const name = String(p.name || "")
    .trim()
    .split(/\s+/)
    .pop()
    ?.toUpperCase();
  if (!name) return;
  const fs = clamp(g.scale * 0.26, 8, 12);
  ctx.font = "700 " + fs + "px Arial,sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  const tw = ctx.measureText(name).width + 9,
    y = g.y + h + 3;
  ctx.fillStyle = "rgba(18,28,30,.9)";
  ctx.fillRect(g.x - tw / 2, y, tw, fs + 4);
  ctx.fillStyle = RIMWAKE.paper;
  ctx.fillText(name, g.x, y + 2);
}

function offscreenTeammates(ctx, P, state, width, height) {
  // A phone can crop both corners. One jersey number per edge is enough
  // to locate a pass target without a radar or a second view of the floor.
  if (!state.ball?.holder || state.possession !== 0 || state.phase !== "live") return;
  const sides = [null, null];
  for (const p of state.players || []) {
    if (p.team !== 0 || p.id === state.ball.holder) continue;
    const pos = P(p.x, 1.1, p.z);
    if (
      pos.depth < 3 ||
      pos.y < height * 0.13 ||
      pos.y > height * 0.79 ||
      (pos.x >= 5 && pos.x <= width - 5)
    )
      continue;
    const right = pos.x > width;
    const gap = right ? pos.x - width : -pos.x;
    const index = right ? 1 : 0;
    if (!sides[index] || gap < sides[index].gap) sides[index] = { p, pos, gap };
  }
  const size = clamp(width * 0.026, 10, 13);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "700 " + size + "px Arial,sans-serif";
  sides.forEach((target, side) => {
    if (!target) return;
    const x = side ? width - 11 : 11,
      sign = side ? 1 : -1,
      y = clamp(target.pos.y, height * 0.18, height * 0.68);
    ctx.fillStyle = "rgba(21,34,50,.75)";
    ctx.fillRect(x - 8, y - 8, 16, 16);
    poly(
      ctx,
      [
        { x: x + sign * 7, y: y - 3 },
        { x: x + sign * 11, y },
        { x: x + sign * 7, y: y + 3 },
      ],
      RIMWAKE.accent,
    );
    ctx.fillStyle = RIMWAKE.paper;
    ctx.fillText(target.p.number, x, y + 0.5);
  });
}

// Draw the scene in CSS units, then sample up to three physical pixels per
// axis. A three-megapixel backing store (12 MB in RGBA) bounds the raster work
// on large tablets and Retina desktops. Pointing-device type is irrelevant.
export function arenaPixelRatio(width, height, deviceRatio = 1) {
  return Math.min(Math.max(1, deviceRatio), 3, Math.sqrt(3_000_000 / (width * height)));
}

export function createArena(canvas) {
  if (!canvas || typeof canvas.getContext !== "function") throw new Error("A canvas is required");
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) throw new Error("Canvas 2D is unavailable.");
  const floor = createCourtTexture(),
    wall = makeEndWall();
  let previous = null,
    lastTime = -1,
    lastState = null,
    kitKey = "",
    kits = null,
    destroyed = false;
  function render(state = {}, options = {}) {
    if (destroyed) return;
    const {
      home = TEAMS[0],
      away = TEAMS[1],
      camera = "follow",
      attract = false,
      reducedMotion = false,
      shotGuide = state.shotGuide,
    } = options;
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    const dpr = arenaPixelRatio(w, h, window.devicePixelRatio);
    const pixelWidth = Math.max(1, Math.floor(w * dpr));
    const pixelHeight = Math.max(1, Math.floor(h * dpr));
    if (pixelWidth !== canvas.width || pixelHeight !== canvas.height) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }
    ctx.setTransform(pixelWidth / w, 0, 0, pixelHeight / h, 0, 0);
    const time = options.time ?? state.elapsed ?? 0;
    // A phone or peer can skip the exact physics tick at the bottom of the bounce.
    // Give the ball and the handler's hand that contact pose on the audible frame.
    const ball = options.floorContact ? { ...state.ball, y: BALL_RADIUS } : state.ball;
    const high = camera === "high" || camera === "wide";
    const focus = trackPossession(
      state,
      lastState === state ? previous : null,
      time - lastTime,
      high || reducedMotion,
      time,
    );
    previous = focus;
    lastState = state;
    lastTime = time;
    const dir = focus.direction,
      P = createCourtCamera(w, h, focus, dir, high, state.openCourt);
    paintScenery(ctx, P, w, h, floor, wall);
    const key = (home.short || home.name) + "/" + (away.short || away.name);
    if (key !== kitKey) {
      kits = teamKits(home, away);
      kitKey = key;
    }
    const players = (state.players || [])
      .filter((p) => !state.practiceShooterId || p.id === state.practiceShooterId)
      .map((p) => ({ p, pos: P(p.x, 0, p.z) }))
      .filter(
        ({ pos }) =>
          pos.depth > 2.8 &&
          pos.x >= -pos.scale &&
          pos.x < w + pos.scale &&
          pos.y > -0.1 * h &&
          pos.y < h + 2.1 * pos.scale,
      );
    ctx.save();
    for (const { p, pos } of players) {
      const s = pos.scale,
        lightness = 1 - (p.jump || 0) * 0.43;
      ellipse(
        ctx,
        pos.x + s * 0.05,
        pos.y + s * 0.015,
        s * 0.4,
        s * 0.125,
        "rgba(33,38,26,.15)",
        -0.05,
      );
      ellipse(ctx, pos.x, pos.y, s * 0.25 * lightness, s * 0.073 * lightness, "rgba(35,35,27,.24)");
    }
    const selected = players.find((o) => o.p.id === state.controlled)?.p;
    if (selected) selection(ctx, P, selected, attract);
    const scored = recentScore(state, time);
    const age = scored ? time - scored.time : 1;
    const ripple = age >= 0 && age < 0.85 ? Math.sin(age * 26) * Math.exp(-age * 4.3) : 0;
    const flex = scored?.dunk && !reducedMotion ? ripple * 0.17 : 0;
    const dunker =
      state.lastEvent?.type === "shot" && state.lastEvent.dunk ? state.lastEvent.playerId : null;
    const shot = state.lastEvent?.type === "shot" ? state.lastEvent : null;
    const beat = scored ?? shot;
    const signature = beat?.highlight;
    const entities = players.map(({ p, pos }) => ({ depth: pos.depth, p }));
    entities.push({ depth: P(dir * 12.74, 0, 0).depth, hoop: true });
    if (state.ball) {
      const b = P(state.ball.x, 0, state.ball.z);
      if (b.depth > 2.0) {
        const hand = state.ball.holder || dunker;
        const carrier = hand && state.players.find((p) => p.id === hand);
        entities.push({
          depth: carrier
            ? Math.min(b.depth, P(carrier.x, 0, carrier.z).depth) - 0.16
            : b.depth - 0.11,
          ball: true,
        });
      }
    }
    entities.sort((a, b) => b.depth - a.depth);
    for (const entity of entities) {
      if (entity.p)
        athlete(
          ctx,
          P,
          entity.p,
          kits[entity.p.team === 1 ? 1 : 0],
          ball,
          time,
          state.shotPower,
          entity.p.id === dunker,
          entity.p.id === beat?.playerId ? signature : null,
          entity.p.id === scored?.playerId
            ? (scored.celebration ?? (signature === "lookAway" ? signature : null))
            : null,
          shot ? time - shot.time : age,
          reducedMotion,
        );
      else if (entity.hoop) hoop(ctx, P, dir, ripple, flex);
      else showBall(ctx, P, ball);
    }
    if (
      shotGuide &&
      !attract &&
      state.phase === "live" &&
      state.ball?.holder === state.controlled
    ) {
      drawShotGuide(ctx, P, shotGuide);
    }
    if (!attract && !state.practiceShooterId && w < h) offscreenTeammates(ctx, P, state, w, h);
    const call = state.playCall;
    if (
      !attract &&
      !state.practiceShooterId &&
      state.phase === "live" &&
      ["setting", "screen", "roll"].includes(call?.stage)
    ) {
      const screener = players.find((o) => o.p.id === call.screenerId)?.p;
      if (screener) playCue(ctx, P, screener, call.stage);
    }
    ctx.restore();
  }
  return {
    render,
    destroy() {
      destroyed = true;
    },
  };
}
