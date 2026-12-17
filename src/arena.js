import { skinTones, tint, ellipse, headSprite } from "./appearance.js";
import { broadcastCamera, entrancePose, highlightCamera, WALKOUT_JETS, WALKOUT_PYRO_AT } from "./broadcast.js";
import { createCourtTexture, drawCourtLines } from "./court.js";
import { BALL_RADIUS } from "./engine.js";
import { recentScore, signatureTurn } from "./highlights.js";
import { TEAMS } from "./franchise.js";
import { RIMWAKE, drawWake } from "./mark.js";
import { ARCHETYPES, scoutingReport } from "./scouting.js";

const TAU = Math.PI * 2;
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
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
  // Stand outside the handler's shoulder on the line toward the basket.
  // Keeping the projection axes fixed preserves screen-right steering while
  // bringing the rim into the middle of a wing player's field of view.
  const shootingLane = side * distance / Math.max(5, 12.4 - direction * focus.x);
  const eyeZ = side + clamp(shootingLane, -6, 6) * 0.78;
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
      (width * (portrait ? 0.62 : 0.73)) / Math.max(0.01, separation),
    );
  const left = Math.min(playerOffset, rimOffset) * focal;
  const right = Math.max(playerOffset, rimOffset) * focal;
  const cx = clamp(
    width * 0.5 - focal * (playerOffset * 0.55 + rimOffset * 0.45),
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
function makeEndWall(venue) {
  const wall = document.createElement("canvas");
  wall.width = 1200;
  wall.height = 420;
  const c = wall.getContext("2d");
  const grad = c.createLinearGradient(0, 0, 0, 420);
  grad.addColorStop(0, "#121619");
  grad.addColorStop(0.63, "#2b2f32");
  grad.addColorStop(1, "#1b1f22");
  c.fillStyle = grad;
  c.fillRect(0, 0, 1200, 420);
  c.strokeStyle = "#393d40";
  c.lineWidth = 3;
  for (let x = -160; x < 1350; x += 140) {
    c.beginPath();
    c.moveTo(x, 0);
    c.lineTo(x + 97, 109);
    c.lineTo(x + 140, 0);
    c.stroke();
  }
  const glow = c.createRadialGradient(600, 165, 0, 600, 165, 245);
  glow.addColorStop(0, "rgba(179,216,239,.1)");
  glow.addColorStop(1, "rgba(179,216,239,0)");
  c.fillStyle = glow;
  c.fillRect(200, 0, 800, 370);
  for (const x of [132, 360, 689, 917]) {
    c.fillStyle = "#5e6265";
    c.fillRect(x, 72, 151, 5);
    c.fillStyle = "#dadee1";
    c.fillRect(x + 2, 72, 147, 2);
  }
  // Directional arena lights leave a quiet silhouette above the crowd.
  c.textAlign = "center";
  c.textBaseline = "middle";
  for (const x of [320, 600, 880]) {
    c.fillStyle = "#394651";
    c.fillRect(x - 65, 108, 130, 5);
    c.fillStyle = "#b9d2df";
    c.fillRect(x - 40, 109, 80, 2);
  }
  const rand = rng(3267);
  const coats = ["#34383b", "#3b3f42", "#54585b", "#4f5356", "#6f7376", "#2e3235"];
  for (let row = 0; row < 7; row++) {
    const y = 167 + row * 19;
    c.fillStyle = "#464a4d";
    c.fillRect(0, y + 12, 1200, 2);
    for (let col = 0; col < 103; col++) {
      const x = col * 12 + (row % 2) * 5;
      if (Math.abs(((x + 20) % 160) - 80) < 9 || rand() < 0.12) continue;
      c.fillStyle = coats[Math.floor(rand() * coats.length)];
      c.fillRect(x - 4, y - 1, 8, 10);
      c.fillStyle = rand() > 0.75 ? "#818588" : "#565a5d";
      c.beginPath();
      c.arc(x, y - 4, 2.5, 0, TAU);
      c.fill();
    }
  }
  const fascia = c.createLinearGradient(0, 302, 0, 420);
  fascia.addColorStop(0, "#33373a");
  fascia.addColorStop(0.18, "#262a2d");
  fascia.addColorStop(1, "#191d20");
  c.fillStyle = fascia;
  c.fillRect(0, 302, 1200, 118);
  for (let x = 0; x < 1200; x += 120) {
    c.fillStyle = "#191d20";
    c.fillRect(x, 316, 2, 104);
  }
  c.fillStyle = "#474b4e";
  c.fillRect(0, 378, 1200, 2);
  c.fillStyle = "#191d20";
  c.fillRect(0, 381, 1200, 5);
  c.fillStyle = "#4b4f52";
  c.fillRect(0, 394, 1200, 2);
  c.fillStyle = "#626669";
  c.fillRect(0, 303, 1200, 2);
  c.fillStyle = RIMWAKE.homeKit;
  c.fillRect(0, 303, 1200, 4);
  c.fillStyle = "#303e48";
  c.fillRect(0,318,1200,56);
  c.font = 'italic 800 30px Broadcast, "Arial Narrow", sans-serif';
  c.fillStyle = RIMWAKE.paper;
  for (const x of [270,925]) {
    drawWake(c, x-75, 346, 43, RIMWAKE.accent);
    c.fillText(venue ? venue.toUpperCase() : "RIMWAKE", x+18, 346, 142);
  }
  return wall;
}
function paintScenery(ctx, P, width, height, floor, wall) {
  const d = P.direction;
  ctx.fillStyle = "#15191c";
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
      "#2f3336",
      Math.max(1, near.scale * 0.08),
    );
    segment(
      ctx,
      P(d * along, 9.18, -d * 12),
      P(d * along, 9.18, d * 12),
      "#272b2e",
      Math.max(1, near.scale * 0.04),
    );
    for (const z of [-5.4, 0, 5.4]) {
      const a = P(d * along, 8.89, d * (z - 0.78)),
        b = P(d * along, 8.89, d * (z + 0.78));
      segment(ctx, a, b, "rgba(198,226,241,.18)", Math.max(2, near.scale * 0.13));
      segment(ctx, a, b, "#d9dde0", Math.max(1, near.scale * 0.038));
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
      "#222629",
    );
    for (let rib = 16; rib >= -14; rib -= 3.6) {
      const bottom = P(d * rib, 0.3, d * z);
      if (bottom.depth < 2 || bottom.x < -width * 0.4 || bottom.x > width * 1.4) continue;
      segment(ctx, P(d * rib, 5.7, d * z), bottom, "#33373a", Math.max(1, bottom.scale * 0.04));
    }
    for (const y of [0.45, 2.25, 4.5]) {
      const a = P(d * 18, y, d * z),
        b = P(d * -20, y, d * z);
      segment(ctx, a, b, y === 0.45 ? "#55595c" : "#404447", 1.3);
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
  // The maple texture includes lettering. Turn both axes, using the same cached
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

// Project world-space court surfaces from a free-angle camera. Clip at the
// near plane before perspective division, including faces spanning the lens.
function broadcastPolygon(ctx, P, corners, fill) {
  const out = [];
  let last = corners.at(-1);
  let back = P(...last).depth;
  for (const corner of corners) {
    const point = P(...corner);
    if ((back < 1) !== (point.depth < 1)) {
      const t = (1 - back) / (point.depth - back);
      out.push(P(...corner.map((v,i) => last[i] + t * (v-last[i]))));
    }
    if (point.depth >= 1) out.push(point);
    last = corner;
    back = point.depth;
  }
  if (out.length > 2) poly(ctx, out, fill);
}

// A sideline view sees diagonal grain and branding. Project small patches of
// the same cached floor and stands used by the follow camera onto two triangles.
function texturePlane(ctx, image, columns, rows, w, h, project) {
  const sw = image.width / columns, sh = image.height / rows;
  let upper = Array.from({ length: columns + 1 }, (_, i) => project(i / columns, 0));
  function triangle(origin, right, down, sx, sy, flip) {
    if (Math.min(origin.depth, right.depth, down.depth) < 1) return;
    if (Math.max(origin.x, right.x, down.x) < 0 || Math.min(origin.x, right.x, down.x) > w ||
        Math.max(origin.y, right.y, down.y) < 0 || Math.min(origin.y, right.y, down.y) > h) return;
    const dx = right.x - origin.x, dy = right.y - origin.y;
    const ex = down.x - origin.x, ey = down.y - origin.y;
    if (Math.abs(dx * ey - dy * ex) < 0.1) return;
    ctx.save();
    ctx.beginPath();
    // Adjacent antialiased clips alone leave light seams across dark painted
    // lanes. Overlap the edges by half a display pixel, with a bounded miter.
    const corners = [origin, right, down];
    const winding = Math.sign(dx * ey - dy * ex);
    for (let k = 0; k < 3; k++) {
      const a = corners[(k + 2) % 3], b = corners[k], c = corners[(k + 1) % 3];
      const ab = Math.hypot(b.x-a.x, b.y-a.y), bc = Math.hypot(c.x-b.x, c.y-b.y);
      const nx = (b.y-a.y)/ab + (c.y-b.y)/bc, ny = (a.x-b.x)/ab + (b.x-c.x)/bc;
      const scale = winding * Math.min(4, 1.25 / Math.max(0.03, nx*nx + ny*ny));
      ctx.lineTo(b.x + scale*nx, b.y + scale*ny);
    }
    ctx.closePath();
    ctx.clip();
    ctx.transform(dx, dy, ex, ey, origin.x, origin.y);
    if (flip) ctx.transform(-1, 0, 0, -1, 1, 1);
    ctx.drawImage(image, sx-1, sy-1, sw+2, sh+2, -1/sw, -1/sh, 1+2/sw, 1+2/sh);
    ctx.restore();
  }
  for (let j = 0; j < rows; j++) {
    const lower = Array.from({ length: columns + 1 }, (_, i) => project(i / columns, (j + 1) / rows));
    for (let i = 0; i < columns; i++) {
      triangle(upper[i], upper[i+1], lower[i], sw*i, sh*j, false);
      triangle(lower[i+1], lower[i], upper[i+1], sw*i, sh*j, true);
    }
    upper = lower;
  }
}

function paintHighlightCourt(ctx, P, w, h, floor, wall, cut, time) {
  ctx.fillStyle = "#20262b";
  ctx.fillRect(0, 0, w, h);
  const side = Math.sign(P.forward.z), end = Math.sign(P.forward.x);
  texturePlane(ctx, wall, 10, 2, w, h, (u, v) => P(side * (18 - 36*u), 9 - 9*v, side * 11));
  texturePlane(ctx, wall, 8, 2, w, h, (u, v) => P(end * 18, 9 - 9*v, end * (22*u - 11)));
  broadcastPolygon(ctx, P, [[-18,0,-11],[18,0,-11],[18,0,11],[-18,0,11]], "#343c42");
  broadcastPolygon(ctx, P, [[-14,0,-7.5],[14,0,-7.5],[14,0,7.5],[-14,0,7.5]], "#bebbb3");
  texturePlane(ctx, floor, 8, 14, w, h, (u, v) => P(16 - 32*v, 0, 18*u - 9));
  drawCourtLines(ctx, P);
  if (cut.featured && cut.madeAt !== null) {
    const age = time - cut.madeAt;
    const side = cut.dir * cut.z < -0.5 ? -cut.dir : cut.dir;
    const baseline = 14.16 * cut.dir;
    paintJets(ctx, P, w, [{x: baseline, z: -0.95*side}, {x: baseline, z: 2.6*side}],
      age + 0.03, 0.74 - age, true);
  }
}
function paintBroadcastCourt(ctx, P, w, h, scene) {
  const gradient = ctx.createLinearGradient(0, 0, 0, h);
  gradient.addColorStop(0, "#111820");
  gradient.addColorStop(0.65, "#2b3740");
  gradient.addColorStop(1, "#182029");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, w, h);
  const surface = (pts, fill) => broadcastPolygon(ctx, P, pts, fill);
  const floor = (x0, z0, x1, z1, fill) =>
    surface(
      [
        [x0, 0, z0],
        [x1, 0, z0],
        [x1, 0, z1],
        [x0, 0, z1],
      ],
      fill,
    );
  const wall = (x0, x1, y0, y1, z, fill) =>
    surface(
      [
        [x0, y0, z],
        [x1, y0, z],
        [x1, y1, z],
        [x0, y1, z],
      ],
      fill,
    );
  const left = 4.04,
    right = 8.7,
    door = -9.32;

  // On either side of the tunnel, the lower bowl rises above the tunnel roof.
  for (let row = 9; row >= 0; row--) {
    const z = -10.1 - row * 0.58;
    const y = 0.94 + row * 0.42;
    const fill = row % 2 ? "#2a343e" : "#333e47";
    for (const [a, b] of [
      [-19, left],
      [right, 19],
    ]) {
      wall(a, b, y - 0.41, y, z, fill);
      surface(
        [
          [a, y, z],
          [b, y, z],
          [b, y, z - 0.58],
          [a, y, z - 0.58],
        ],
        "#414b54",
      );
      for (let x = a + 0.24; x < b; x += 0.74) {
        const pos = P(x, y + 0.37, z - 0.26);
        if (pos.depth < 1 || pos.x < -10 || pos.x > w + 10 || pos.y < -8) continue;
        const key = Math.floor(Math.abs(x * 23 + row * 39));
        if (key % 9 === 0) continue;
        ellipse(
          ctx,
          pos.x,
          pos.y,
          pos.scale * 0.093,
          pos.scale * 0.115,
          ["#67737b", "#394650", "#535e66"][key % 3],
        );
        ellipse(
          ctx,
          pos.x,
          pos.y + 0.17 * pos.scale,
          pos.scale * 0.16,
          pos.scale * 0.105,
          ["#455765", "#35414d", "#5b6871"][key % 3],
        );
      }
    }
  }
  for (let x = -16; x <= 16; x += 3.5) {
    surface(
      [
        [x, 6, -16],
        [x + 0.13, 6, -16],
        [x + 0.13, 6, 14],
        [x, 6, 14],
      ],
      "#46515b",
    );
    for (const z of [-9, -3, 3, 9])
      surface(
        [
          [x, 5.91, z - 1.1],
          [x + 0.12, 5.91, z - 1.1],
          [x + 0.12, 5.91, z + 1.1],
          [x, 5.91, z + 1.1],
        ],
        "#c5d7df",
      );
  }

  floor(-17, -14, 17, 9.35, "#202930");
  floor(-14, -7.5, 14, 7.5, "#bab8b0");
  for (let i = -7; i < 7; i++) {
    floor(2 * i, -7.5, 2 * i + 1, 7.5, "#bdbbb3");
    floor(2 * i + 0.95, -7.5, 2 * i + 0.966, 7.5, "#a3a49e");
  }
  for (const dir of [-1, 1]) floor(dir * 8.2, -2.45, dir * 14, 2.45, "#687c87");
  drawCourtLines(ctx, P);

  // The opening has real jambs and depth. Its overhead fixtures recede behind
  // the lineup as the front tracking camera retreats onto the hardwood.
  wall(left, right, 0, 3.25, door - 3.7, "#0a1117");
  for (const edge of [left, right]) {
    surface(
      [
        [edge, 0, door],
        [edge, 0, door - 3.7],
        [edge, 3.2, door - 3.7],
        [edge, 3.2, door],
      ],
      "#26333f",
    );
    for (const offset of [0.15, 1.4, 2.7]) {
      surface(
        [
          [edge, 0.4, door - offset],
          [edge, 0.4, door - offset - 0.065],
          [edge, 2.94, door - offset - 0.065],
          [edge, 2.94, door - offset],
        ],
        "#90bacd",
      );
    }
  }
  surface(
    [
      [left, 3.2, door],
      [right, 3.2, door],
      [right, 3.2, door - 3.7],
      [left, 3.2, door - 3.7],
    ],
    "#1d2832",
  );
  for (const offset of [0.23, 1.52, 2.8])
    surface(
      [
        [left + 0.54, 3.16, door - offset],
        [right - 0.54, 3.16, door - offset],
        [right - 0.54, 3.16, door - offset - 0.12],
        [left + 0.54, 3.16, door - offset - 0.12],
      ],
      "#d5e7ed",
    );
  wall(-19, left, 0, 0.95, door, "#27333c");
  wall(right, 19, 0, 0.95, door, "#27333c");
  wall(left - 0.22, left, 0, 3.49, door, "#526470");
  wall(right, right + 0.22, 0, 3.49, door, "#526470");
  wall(left - 0.22, right + 0.22, 3.2, 3.49, door, "#506370");
  wall(left, right, 3.2, 3.245, door + 0.015, "#b7e1f1");
  for (const x of [left + 0.04, right - 0.1]) floor(x, door - 0.1, x + 0.06, -7.52, "#9ec8d8");
  if (!scene.pyro) return;
  paintJets(ctx, P, w, WALKOUT_JETS, scene.age - WALKOUT_PYRO_AT, scene.length - scene.age - 0.18);
}

// Jets live outside the playing floor. Their light, flame and falling sparks
// use elapsed presentation time, independent of the physics random stream.
function paintJets(ctx, P, w, jets, time, remaining, madeBasket = false) {
  for (const [index, { x, z }] of jets.entries()) {
    const burnAge = time - index * (madeBasket ? 0.035 : 0.09);
    const lit = Math.max(0, Math.min(1, burnAge / (madeBasket ? 0.12 : 0.37),
      remaining / (madeBasket ? 0.3 : 0.52)));
    const base = P(x, 0.12, z);
    if (base.depth < 1 || base.x < -w * 0.15 || base.x > w * 1.15) continue;
    const s = base.scale * (madeBasket ? 1.23 : 1);
    if (madeBasket && lit) {
      ellipse(ctx, base.x, base.y + s*0.04, s*0.77, s*0.12, "rgba(255,151,63," + lit*0.2 + ")");
    }
    ellipse(ctx, base.x, base.y + s * 0.044, s * 0.19, s * 0.072, "#151c21");
    ellipse(ctx, base.x, base.y, s * 0.142, s * 0.048, "#517080");
    if (!lit) continue;
    const glow = ctx.createRadialGradient(
      base.x,
      base.y - s * 0.64,
      0,
      base.x,
      base.y - s * 0.64,
      s * 1.09,
    );
    glow.addColorStop(0, "rgba(255,163,86," + 0.19 * lit + ")");
    glow.addColorStop(1, "rgba(255,148,63,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(base.x - s * 1.1, base.y - s * 1.76, s * 2.2, s * 2.2);
    if (madeBasket) {
      for (let plume = 0; plume < 3; plume++) {
        const travel = (time * 1.2 + plume / 3) % 1;
        const puff = P(x + Math.sin(4 * time + plume) * travel * 0.35,
          2.8 * lit + travel * 1.35, z);
        const r = s * (0.13 + travel * 0.24);
        const smoke = ctx.createRadialGradient(puff.x, puff.y, 0, puff.x, puff.y, r);
        smoke.addColorStop(0, "rgba(195,172,150," + (1-travel)*0.19*lit + ")");
        smoke.addColorStop(1, "rgba(130,135,140,0)");
        ctx.fillStyle = smoke;
        ctx.fillRect(puff.x-r, puff.y-r, r*2, r*2);
      }
    }
    for (let j = 0; j < 3; j++) {
      const t = time * (madeBasket ? 17 : 7.5) + x * 0.42 + j * 1.5;
      const tip = P(
        x + (madeBasket ? 0.17 : 0.1) * Math.sin(t * 0.82),
        0.12 + lit * (madeBasket ? 1.67 : 1) * (1.8 - j * 0.33 + 0.12 * Math.sin(t)),
        z,
      );
      const spread = s * (0.153 - j * 0.026) * lit;
      const rise = base.y - tip.y;
      ctx.beginPath();
      ctx.moveTo(base.x - spread, base.y);
      if (madeBasket) {
        const drift = spread * Math.sin(t);
        ctx.bezierCurveTo(base.x-spread*0.6, base.y-rise*.29,
          base.x-spread*2.15+drift, base.y-rise*.51, tip.x-spread*1.2, base.y-rise*.79);
        ctx.quadraticCurveTo(tip.x-spread*.9+drift, base.y-rise*.55, tip.x, base.y-rise*.66);
        ctx.quadraticCurveTo(tip.x+spread*.5-drift, base.y-rise*.81, tip.x, tip.y);
        ctx.bezierCurveTo(tip.x+spread*1.5-drift, base.y-rise*.88,
          base.x+spread*.5+drift, base.y-rise*.53, base.x+spread*1.2, base.y-rise*.52);
        ctx.quadraticCurveTo(base.x+spread*1.7, base.y-rise*.38, base.x+spread, base.y);
      } else {
        ctx.bezierCurveTo(base.x - spread*1.7, base.y-rise*.5,
          tip.x+spread*.8, tip.y+s*.23, tip.x, tip.y);
        ctx.quadraticCurveTo(base.x+spread*1.65, base.y-rise*.52, base.x+spread, base.y);
      }
      ctx.closePath();
      ctx.fillStyle = [madeBasket ? "#fa7836" : "#ec965f", "#ffe4b0", "#eef9ff"][j];
      ctx.fill();
    }
    for (let j = 0; j < (madeBasket ? 19 : 8); j++) {
      const progress = (Math.max(0, burnAge) * (madeBasket ? 1.44 : 0.84) + j * 0.427) % 1;
      const a = P(
        x + Math.sin(j * 15.7 + index * 7) * progress * (madeBasket ? 0.87 : 0.37),
        lit * (madeBasket ? 1.8 : 1) * (1.1 + progress * 0.87),
        z + (madeBasket ? Math.cos(j * 9) * progress * 0.66 : 0.045 * j),
      );
      ctx.fillStyle = "rgba(255,218,157," + (1 - progress) * lit * 0.84 + ")";
      ctx.fillRect(a.x, a.y, Math.max(1, s * 0.009), Math.max(1, s * (madeBasket ? 0.045 : 0.02)));
    }
  }
}

function hoop(ctx, P, d, ripple = 0, flex = 0) {
  const n = 18;
  const floor = P(d * 14.85, 0, 0),
    column = P(d * 14.92, 2.65, 0),
    arm = P(d * 12.88, 3.31, 0),
    s = arm.scale;
  ctx.lineCap = "round";
  segment(ctx, floor, column, RIMWAKE.ink, s * 0.3);
  segment(ctx, column, arm, "#33373a", s * 0.17);
  segment(ctx, P(d * 14.92, 1.85, 0), P(d * 12.93, 3.23, 0), "#63676a", s * 0.082);
  poly(
    ctx,
    [
      [d * 15.18, 0, -0.33],
      [d * 14.5, 0, -0.33],
      [d * 14.5, 1.75, -0.25],
      [d * 15.13, 1.86, -0.25],
    ].map((p) => P(...p)),
    "#24282b",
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
  panel(2.89, 4.0, -0.915, 0.915, "rgba(224,238,245,.36)", "#e3e7ea", Math.max(0.8, s * 0.035));
  panel(3.05, 3.5, -0.295, 0.295, null, "#ecf0f3", Math.max(0.7, s * 0.029));
  segment(ctx, P(bx, 2.9, -0.94), P(bx, 2.9, 0.94), "#424649", s * 0.08);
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
    sk = skinTones[p.appearance?.skin ?? key % skinTones.length],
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
  const cs = P.forward ? -wx * P.forward.z + wz * P.forward.x : P.direction * wz,
    sn = P.forward ? -wx * P.forward.x - wz * P.forward.z : -P.direction * wx;
  const walkOn = p.anim === "walkOn";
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
      (up - crouch * Math.min(1, up / 0.8) + Math.abs(stride) * 0.035 * (walkOn ? Math.min(1,up) : 1)) * h + jump,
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
      if (walkOn) {
        // The trailing foot bears weight until the next toe-off. Only the
        // swinging leg rises, giving the procession a grounded walking gait.
        const swing = move ? Math.max(0,Math.cos(phase)*side) : 0;
        const step = stride*side;
        return {
          side,
          hip: point(0,side*.135,.96),
          knee: point(.10+step*.23+swing*.10,side*.144,.51+swing*.07),
          ankle: point(-.055+step*.49,side*.153,.094+swing*.13),
          toe: point(.125+step*.49,side*.15,.060+swing*.11),
        };
      }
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
    const shoe = key % 4 === 0 ? trim : "#e8e3d7";
    limb(leg.ankle, leg.toe, 0.15, 0.125, shoe);
    if (s > 24) {
      const sole = s * .053;
      segment(ctx, { x: leg.ankle.x - s * .04, y: leg.ankle.y + sole },
        { x: leg.toe.x + s * .04, y: leg.toe.y + sole }, "#443b31", Math.max(.75,s * .035));
      segment(ctx, { x: leg.ankle.x - s * .036, y: leg.ankle.y - s * .014 },
        { x: leg.ankle.x + s * .047, y: leg.ankle.y - s * .037 }, kit.jersey, Math.max(.7, s * .028));
      segment(ctx, { x: sock.x - s * .052, y: sock.y + s * .023 },
        { x: sock.x + s * .049, y: sock.y + s * .023 }, trim, Math.max(.65, s * .024));
    }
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
  if (s > 20) {
    // The brow of the shoulder and the fold above the tucked hem catch the
    // same light as the hand. These larger planes survive phone resolution.
    poly(ctx, [
      {x: shoulder.x - hw * .87, y: shoulder.y + s * .04},
      {x: shoulder.x - hw * .69, y: shoulder.y - s * .076},
      {x: shoulder.x - hw * .25, y: shoulder.y - s * .076},
      {x: shoulder.x - hw * .44, y: shoulder.y + s * .047}
    ], kit.highlight);
    poly(ctx, [
      {x: hip.x - ww * .7, y: hip.y - s * .10},
      {x: hip.x + ww * .55, y: hip.y - s * .022},
      {x: hip.x - ww * .47, y: hip.y - s * .046}
    ], kit.fold);
    const v = {x: shoulder.x, y: shoulder.y + s * (front ? .024 : -.007)};
    segment(ctx, {x: shoulder.x - hw * .39, y: shoulder.y - s * .07}, v, kit.piping, s * .035);
    segment(ctx, v, {x: shoulder.x + hw * .39, y: shoulder.y - s * .07}, kit.piping, s * .035);
  }
  const chest = point(0.065, 0, 1.405);
  if (s > 20 && view > .30) {
    const wordSize = Math.max(3.5, s * .112);
    ctx.font = "700 " + wordSize + "px Score,Arial,sans-serif";
    ctx.fillStyle = kit.number;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const word = front ? kit.word : (p.name || "").split(" ").at(-1).toUpperCase();
    ctx.fillText(word, chest.x, chest.y, hw * 1.72);
  }
  const num = point(0.07, 0, 1.24);
  if (s > 12) {
    ctx.save();
    ctx.translate(num.x, num.y);
    ctx.scale(0.7 + 0.28 * view, 1);
    ctx.font = "700 " + Math.max(4, s * .255) + "px Score,Arial,sans-serif";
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
  const faceAngle = Math.round(Math.acos(clamp(sn, -1, 1)) * 4 / Math.PI);
  ctx.save();
  ctx.translate(head.x,head.y);
  if (cs < 0) ctx.scale(-1, 1);
  ctx.drawImage(headSprite(key, faceAngle, p.appearance), -hr * 1.5, -hr * 1.82, hr * 3, hr * 3.56);
  ctx.restore();
  return { x: head.x, y: head.y - hr * 1.52, hr, p };
}

// Nearest athletes keep their natural marker positions. Teammates converging in
// the paint can move slightly apart on screen without losing their head anchor.
const badgeOffsets = [[0, 0], [0, -1.6], [-1.6, -0.6], [1.6, -0.6], [-2.1, -1.9], [2.1, -1.9], [0, -3.1]];
function drawRoleBadges(ctx, anchors, paths, roles, state, P, dir, w, h) {
  const rim = P(dir * 12.4, 3.05, 0);
  const avoid = [{ x: rim.x, y: rim.y, radius: Math.max(12, rim.scale * .32) }];
  if (state.ball) {
    const ball = P(state.ball.x, state.ball.y, state.ball.z);
    avoid.push({ x: ball.x, y: ball.y, radius: Math.max(5, ball.scale * BALL_RADIUS) });
  }
  for (const head of anchors) {
    avoid.push({ x: head.x, y: head.y + head.hr * 1.4, radius: Math.max(4, head.hr * 1.2) });
  }
  for (let i = anchors.length - 1; i >= 0; i--) {
    const { x: headX, y: headY, hr, p } = anchors[i];
    if (headX < 0 || headX > w || headY < 0 || headY > h) continue;
    const radius = clamp(hr * .85 + 5.5, 7.5, 11);
    const preferredY = headY - radius - 3;
    let bestCost = Infinity;
    let x, y;
    for (const [dx, dy] of badgeOffsets) {
      const cx = clamp(headX + dx * radius, radius + 1, w - radius - 1);
      const cy = Math.max(radius + 1, preferredY + dy * radius);
      let cost = 0;
      for (const other of avoid) {
        const distance = Math.hypot(other.x - cx, other.y - cy);
        cost += Math.max(0, radius + other.radius + 1 - distance);
      }
      if (cost < bestCost) { x = cx; y = cy; bestCost = cost; }
      if (!cost) break;
    }
    avoid.push({ x, y, radius });
    const color = p.team ? RIMWAKE.paper : RIMWAKE.accent;
    const shifted = Math.abs(headX - x) + Math.abs(preferredY - y) > 4;
    ctx.save();
    if (shifted) segment(ctx, { x, y }, { x: headX, y: headY - 1 }, RIMWAKE.ink, 1.1);
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, TAU);
    ctx.fillStyle = RIMWAKE.ink;
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = p.id === state.controlled ? 1.8 : .85;
    ctx.stroke();
    let role = roles.get(p);
    if (!role) { role = scoutingReport(p).role; roles.set(p, role); }
    const size = radius * 1.45;
    ctx.translate(x - size / 2, y - size / 2);
    ctx.scale(size / 24, size / 24);
    ctx.lineWidth = 2.7;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.stroke(paths[role]);
    ctx.restore();
  }
}
function teamKits(home, away) {
  const { homeKit, accent, paper, ink } = RIMWAKE;
  return [
    {
      word: home.short || home.name,
      jersey: homeKit,
      number: paper,
      piping: accent,
      stripe: accent,
      panel: tint(homeKit, -0.32),
      highlight: tint(homeKit, .22),
      fold: tint(homeKit,-.19),
      sleeve: ink,
      shoulderBand: false,
    },
    {
      word: away.short || away.name,
      jersey: paper,
      number: ink,
      piping: ink,
      stripe: homeKit,
      panel: tint(paper, -0.17),
      highlight: "#ffffff",
      fold: tint(paper,-.16),
      sleeve: homeKit,
      shoulderBand: true,
    },
  ];
}
function showBall(ctx, P, ball, minimumRadius = 2.8) {
  if (!ball || !Number.isFinite(ball.x)) return;
  const g = P(ball.x, 0, ball.z),
    p = P(ball.x, Math.max(0.08, Number(ball.y) || 0.08), ball.z),
    r = Math.max(minimumRadius, p.scale * BALL_RADIUS);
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

// The box sits just above the scoring rim. Both axes come from the same
// release check as the engine. Compress only the travel outside the box so an
// early or wide ball stays visible on a narrow screen.
export function projectReleaseTarget(P, dir, width, height, cue, guide) {
  const rim = P(dir * 12.4, 3.05, 0);
  const halfWidth = clamp((guide?.aimTolerance ?? 0.18) * 145, 13, 24);
  const halfHeight = clamp(6.5 + (cue.end - cue.start) * 17, 8, 18);
  const x = clamp(rim.x, halfWidth + 7, width - halfWidth - 7);
  const y = clamp(rim.y - Math.max(halfHeight + 5, rim.scale * 0.36), 28, height - 38);
  const center = (cue.start + cue.end) / 2;
  const lateral = guide ? (guide.aim - guide.idealAim) / guide.aimTolerance : 0;
  let depth = (center - cue.progress) / ((cue.end - cue.start) / 2);
  // Dunk precision increases all the way through full extension. Layups
  // accept full extension too, with their precision peak at mid-target.
  if (cue.mode === "dunk") depth = (1 - cue.progress) / (1 - cue.start);
  else if (cue.mode === "layup" && depth < 0) depth *= 0.68;
  const compress = (n) => Math.abs(n) <= 1 ? n : Math.sign(n) * (1 + Math.log(Math.abs(n)));
  const ballX = clamp(x + halfWidth * compress(lateral), 5, width - 5);
  const ballY = clamp(y + halfHeight * compress(depth), 5, height - 5);
  return { x, y, halfWidth, halfHeight, ballX, ballY };
}

function drawReleaseTarget(ctx, P, dir, width, height, { cue, guide, instruction }) {
  const { x, y, halfWidth, halfHeight, ballX, ballY } =
    projectReleaseTarget(P, dir, width, height, cue, guide);
  const ink = cue.blocked ? "#f27049" : cue.ready ? RIMWAKE.accent : RIMWAKE.paper;
  ctx.save();
  ctx.fillStyle = "rgba(25, 25, 23, .68)";
  ctx.fillRect(x - halfWidth, y - halfHeight, halfWidth * 2, halfHeight * 2);
  ctx.beginPath();
  for (const dx of [-1, 1]) {
    for (const dy of [-1, 1]) {
      const edgeX = x + dx * halfWidth, edgeY = y + dy * halfHeight;
      ctx.moveTo(edgeX - dx * 6, edgeY);
      ctx.lineTo(edgeX, edgeY);
      ctx.lineTo(edgeX, edgeY - dy * 5);
    }
  }
  ctx.lineWidth = 4;
  ctx.strokeStyle = RIMWAKE.ink;
  ctx.stroke();
  ctx.lineWidth = 2;
  ctx.strokeStyle = ink;
  ctx.stroke();

  // The marker has a dark outline and seam so direction and depth remain
  // readable on both the bright floor and the dark end wall.
  ctx.beginPath();
  ctx.arc(ballX, ballY, 5.3, 0, TAU);
  ctx.fillStyle = ink;
  ctx.fill();
  ctx.strokeStyle = RIMWAKE.ink;
  ctx.lineWidth = 1.7;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(ballX - 4.5, ballY + 1.5);
  ctx.quadraticCurveTo(ballX, ballY + 2, ballX + 4.5, ballY - 1.5);
  ctx.stroke();

  const label = instruction.toUpperCase();
  ctx.font = "700 13px Score, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const labelWidth = Math.ceil(ctx.measureText(label).width) + 12;
  const labelX = clamp(x, labelWidth / 2 + 2, width - labelWidth / 2 - 2);
  // On the baseline, a long pull can travel above the release area. Keep the
  // label beside the target in that case so the ball never disappears behind it.
  const labelY = Math.max(10, y - halfHeight - 14);
  const nearBall = Math.abs(ballY - labelY) < 13 && Math.abs(ballX - labelX) < labelWidth / 2 + 5;
  const side = x < width / 2 ? 1 : -1;
  const finalX = nearBall ? clamp(x + side * (halfWidth + labelWidth / 2 + 6),
    labelWidth / 2 + 2, width - labelWidth / 2 - 2) : labelX;
  ctx.fillStyle = RIMWAKE.ink;
  ctx.fillRect(finalX - labelWidth / 2, labelY - 9, labelWidth, 18);
  ctx.fillStyle = ink;
  ctx.fillText(label, finalX, labelY + 0.5);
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
  const roles = new WeakMap();
  const paths = Object.fromEntries(
    Object.entries(ARCHETYPES).map(([role, glyph]) => [role, new Path2D(glyph.path)]),
  );
  const floor = createCourtTexture();
  let wall = null, wallVenue = "";
  let filmedShot = null;
  const flightPath = [];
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
      releaseTarget = null,
      scene = null,
      highlight = null,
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
    if (scene) state = entrancePose(state, scene);
    const cut = !scene && !attract && !reducedMotion && state.ball ? highlight : null;
    if (cut !== filmedShot) {
      filmedShot = cut;
      flightPath.length = 0;
    }
    if (cut?.kind === "range" && cut.madeAt === null && time !== flightPath.at(-1)?.time) {
      flightPath.push({ time, x: ball.x, y: ball.y, z: ball.z });
      while (time - flightPath[0].time > 0.075 || flightPath.length > 7) flightPath.shift();
    }
    const venue = options.venue || "";
    if (!wall || venue !== wallVenue) {
      wall = makeEndWall(venue);
      wallVenue = venue;
    }
    const key = (home.short || home.name) + "/" + (away.short || away.name);
    if (key !== kitKey) {
      kits = teamKits(home, away);
      kitKey = key;
    }
    const optionsForView = { scene, attract, time, ball, reducedMotion, releaseTarget };
    const mainCut = cut?.inset ? null : cut;
    const P = scene ? broadcastCamera(w, h, scene)
      : mainCut ? highlightCamera(w, h, mainCut, ball)
        : createCourtCamera(w, h, focus, focus.direction, high, state.openCourt);
    drawView(state, optionsForView, P, w, h, mainCut);
    if (cut?.inset) {
      // Leave the scoreboard and lower touch controls in place during a live
      // defensive read. The second view is entirely inside the court canvas.
      const width = clamp(w * 0.29, 92, 196), height = Math.round(width * 0.62);
      const left = w - width - 9, top = Math.min(h * 0.32, 106);
      ctx.save();
      ctx.translate(left, top);
      ctx.beginPath();
      ctx.rect(0, 0, width, height);
      ctx.clip();
      drawView(state, optionsForView, highlightCamera(width, height, cut, ball), width, height, cut);
      ctx.fillStyle = "#101419ed";
      ctx.fillRect(0, height - 15, width, 15);
      ctx.fillStyle = RIMWAKE.paper;
      ctx.font = '700 11px Score, sans-serif';
      ctx.textBaseline = "middle";
      ctx.fillText(cut.kind === "dunk" ? "RIM CAM" : "SIDELINE", 7, height - 7);
      ctx.strokeStyle = RIMWAKE.accent;
      ctx.lineWidth = 2;
      ctx.strokeRect(0, 0, width, height);
      ctx.restore();
    }
  }

  function drawView(state, view, P, w, h, cut) {
    const { scene, attract, time, ball, reducedMotion, releaseTarget } = view;
    const dir = P.direction;
    if (scene) paintBroadcastCourt(ctx, P, w, h, scene);
    else if (cut) paintHighlightCourt(ctx, P, w, h, floor, wall, cut, time);
    else paintScenery(ctx, P, w, h, floor, wall);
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
    if (selected && !scene && !cut) selection(ctx, P, selected, attract);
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
    const hoopDepth = P(dir * 12.74, 0, 0).depth;
    if (!scene || hoopDepth > 3) entities.push({ depth: hoopDepth, hoop: true });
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
    const anchors = [];
    for (const entity of entities) {
      if (entity.p) {
        const head = athlete(
          ctx,
          P,
          entity.p,
          kits[entity.p.team === 1 ? 1 : 0],
          scene ? null : ball,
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
        if (!attract && !scene && !cut) anchors.push(head);
      } else if (entity.hoop) hoop(ctx, P, dir, ripple, flex);
      else {
        if (cut?.kind === "range" && cut.madeAt === null) {
          // Trace only the last few observed positions. This makes the small
          // orange ball readable at full-court scale without predicting a make.
          for (let i = 1; i < flightPath.length; i++) {
            const a = flightPath[i - 1], b = flightPath[i], strength = i / flightPath.length;
            segment(ctx, P(a.x, a.y, a.z), P(b.x, b.y, b.z),
              "rgba(255,211,154," + 0.46 * strength + ")", 1 + 1.6 * strength);
          }
        }
        showBall(ctx, P, ball, cut?.kind === "range" && !cut.inset ? 3.7 : 2.8);
      }
    }
    if (anchors.length) drawRoleBadges(ctx, anchors, paths, roles, state, P, dir, w, h);
    if (
      releaseTarget &&
      !scene && !cut &&
      !attract &&
      state.phase === "live" &&
      state.ball?.holder === state.controlled
    ) {
      drawReleaseTarget(ctx, P, dir, w, h, releaseTarget);
    }
    if (!scene && !cut && !attract && !state.practiceShooterId && w < h) offscreenTeammates(ctx, P, state, w, h);
    const call = state.playCall;
    if (
      !scene && !cut && !attract &&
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
