import { skinTones, tint, ellipse, headSprite } from "./appearance.js";
import { broadcastCamera, entrancePose, highlightCamera, WALKOUT_JETS, WALKOUT_PYRO_AT } from "./broadcast.js";
import { postgameArm, postgameCamera, postgamePose, SCUFFLE } from "./postgame.js";
import { createCourtTexture, drawCourtLines } from "./court.js";
import { BALL_RADIUS } from "./engine.js";
import { recentScore, signatureTurn } from "./highlights.js";
import { TEAMS } from "./franchise.js";
import { RIMWAKE, drawWake } from "./mark.js";
import { ARCHETYPES, scoutingReport } from "./scouting.js";

const TAU = Math.PI * 2;
// A wing shooter can put the following camera 11.8 m off center. Leave
// room for the lens between the court and the nearest bank of seats.
const STAND = 13.4;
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

// The whole skyline, glasswork and seating are baked once per venue. Keep the
// skyline above the net and mute it behind the backboard for the release cue.
function paintWindow(c, venue) {
  const rand = rng(venue ? hash(venue) : 2187);
  const dusk = ["#423878", "#b76d95", "#ff9666", "#ffdab0"];
  const featured = venue === "Skyline";
  const light = {
    Skyline: ["#282565", "#b44489", "#ff7462", "#ffcb87"],
    "Gate Court": ["#324582", "#9f87c3", "#fcb1af", "#ffd6ae"],
    Switchyard: ["#31296b", "#984f89", "#ff8566", "#ffbe99"],
    "The Viaduct": ["#21335e", "#416996", "#a88aba", "#f8c7a6"],
    Slipway: ["#24346d", "#7067a9", "#e885b6", "#ffc6a3"],
    "Foundry Park": ["#251d51", "#764275", "#e55d48", "#ffbe70"],
    "Crown Court": ["#18193e", "#403581", "#8547a7", "#faa0bd"],
  }[venue] || dusk;
  const sky = c.createLinearGradient(0, 0, 0, 198);
  light.forEach((color, i) => sky.addColorStop(i / 3, color));
  c.fillStyle = sky;
  c.fillRect(0, 0, 1200, 220);
  const sunset = featured ? 660 : venue ? 380 + rand() * 440 : 764;
  const glow = c.createRadialGradient(sunset, 114, 8, sunset, 114, 246);
  glow.addColorStop(0, "#ffeda7cf");
  glow.addColorStop(.25, "#ffbc754d");
  glow.addColorStop(1, "#ff705300");
  c.fillStyle = glow;
  c.fillRect(sunset - 246, 0, 492, 204);
  ellipse(c, sunset, 114, featured ? 45 : 20, featured ? 45 : 22, "#fff7d3");
  if (featured) {
    for (let i = 0; i < 5; i++) {
      c.fillStyle = "#ff956e";
      c.fillRect(sunset - 45, 111 + i * 9, 90, i + .6);
    }
  }

  for (let i = 0; i < 29; i++) {
    const x = rand() * 1200, y = 37 + rand() * 98, w = 38 + rand() * 119;
    c.fillStyle = i % 3 ? "#ffdec633" : "#7b468938";
    c.beginPath();
    c.moveTo(x - w, y + 4);
    c.lineTo(x - w * .18, y);
    c.lineTo(x, y - 4);
    c.lineTo(x + w, y + 2);
    c.fill();
  }

  // Distant spires and a dark stepped waterfront. Reflecting the sunset on
  // just one face of each tower keeps the silhouette legible at phone size.
  for (let layer = 0; layer < 3; layer++) {
    for (let x = -10; x < 1200;) {
      const width = 12 + rand() * 22 + 5 * layer;
      const nearSun = Math.abs(x + width / 2 - sunset) < 78;
      const roof = nearSun ? 138 + 14 * layer + rand() * 27 :
        79 + layer * 37 + rand() * 45 - (rand() < .19 ? 39 : 0);
      const face = ["#65457393", "#39305fdb", "#181f45"][layer];
      const edge = x < sunset ? x + width * .76 : x;
      c.fillStyle = face;
      c.fillRect(x, roof, width, 213 - roof);
      if (rand() < .38) {
        c.fillRect(x + width * .22, roof - 6, width * .56, 6);
        c.fillRect(x + width * .5, roof - 22, 1.3, 18);
        c.fillStyle = "#ffb09a";
        c.fillRect(x + width * .5, roof - 23, 1.5, 2);
      }
      c.fillStyle = layer < 2 ? "#ffb38f61" : "#f19d8a40";
      c.fillRect(edge, roof, width * .24, 213 - roof);
      for (let y = roof + 4; y < 201; y += 6) {
        c.fillStyle = rand() < .6 ? "#ffd99792" : "#cbd6ff64";
        for (let left = x + 3; left < x + width - 4; left += 5) {
          if (rand() < .34) c.fillRect(left, y, 2.9, 1.9);
        }
      }
      x += width + rand() * 6;
    }
  }
  for (let x = 0; x < 1200; x += 120) {
    // The panes are taller than the crowd. Stagger the specular streaks.
    c.fillStyle = "#ffe4d813";
    c.beginPath();
    c.moveTo(x+55, 0);
    c.lineTo(x+83, 0);
    c.lineTo(x+13, 200);
    c.lineTo(x+4, 200);
    c.fill();
    c.fillStyle = "#142040";
    c.fillRect(x, 0, 4, 204);
    c.fillStyle = "#fcc5a75c";
    c.fillRect(x + 4, 0, 1, 204);
  }
  for (let x = -104; x < 1260; x += 240) {
    segment(c, {x, y:0}, {x:x-32, y:202}, "#111935", 10);
    segment(c, {x:x+4, y:0}, {x:x-28, y:202}, "#cc969a", 1.9);
  }
  if (featured) {
    for (const side of [-1, 1]) {
      const start = 600 + side * 207;
      const beam = c.createLinearGradient(0, 30, 0, 189);
      beam.addColorStop(0, "#fffff88c");
      beam.addColorStop(1, "#ffe6c100");
      poly(c, [{x:start - 5,y:28}, {x:start + 5,y:28},
        {x:start - 99 * side + 55,y:191}, {x:start - 99 * side - 55,y:191}], beam);
    }
  }
  c.fillStyle = "#172143";
  c.fillRect(0, 20, 1200, 9);
  c.fillRect(0, 188, 1200, 22);
  c.fillStyle = "#ffbe8b";
  c.fillRect(0, 187, 1200, 2);
}

function makeEndWall(venue) {
  const wall = document.createElement("canvas");
  wall.width = 1440;
  wall.height = 504;
  const c = wall.getContext("2d", { alpha: false });
  c.scale(1.2, 1.2);
  const rand = rng(3267);
  const featured = venue === "Skyline";
  c.fillStyle = "#080e21";
  c.fillRect(0, 0, 1200, 420);
  c.lineJoin = "round";
  c.lineCap = "round";
  paintWindow(c, venue);
  const shirts = ["#252f59", "#4b528e", "#334785", "#b16466", "#455789", "#212754", "#8286b0", "#f6d0a3", "#252649"];
  const faces = ["#d1a187", "#9e7874", "#a5695b", "#714850", "#d09781", "#82615e"];
  function tier(firstY, rows, spacing) {
    for (let row = 0; row < rows; row++) {
      const base = firstY + row * spacing;
      c.fillStyle = "#10172f";
      c.fillRect(0, base - 1, 1200, spacing);
      c.fillStyle = "#263459";
      c.fillRect(0, base, 1200, 1.5);
      const stride = spacing * .83;
      for (let column = 0; column < 1200 / stride + 1; column++) {
        const x = stride * (column + .47 * (row % 2));
        const aisle = Math.abs(x % 150 - 75);
        if (aisle < 10) {
          c.fillStyle = "#a0b8ff";
          c.fillRect(x - 2, base - 1.2, 4, 1);
          continue;
        }
        if (rand() < .06) continue;
        const y = base - (rand() * .31 + .48) * spacing;
        const r = stride * (.17 + .076 * rand());
        const shirt = shirts[Math.floor(rand() * shirts.length)];
        const skin = faces[Math.floor(rand() * faces.length)];
        if (rand() < .10) {
          for (const side of [-1, 1]) {
            segment(c, {x, y:y + r}, {x:x + side * 2.1 * r, y:y - r * 2.2}, shirt, r);
            ellipse(c, x + side * 2.1 * r, y - r * 2.2, r * .51, r * .7, skin);
          }
        }
        c.beginPath();
        c.moveTo(x - r * 2, base);
        c.lineTo(x - r * 1.88, y + 1.15 * r);
        c.quadraticCurveTo(x, y - r * .3, x + r * 1.88, y + r * 1.15);
        c.lineTo(x + r * 2, base);
        c.fillStyle = shirt;
        c.fill();
        ellipse(c, x, y, r, r * 1.17, skin);
        const cap = rand() < .16;
        ellipse(c, x, y - r * .65, r * 1.04, r * (.43 + rand() * .66), cap ? shirt : "#11152b");
        if (cap) {
          c.fillStyle = shirt;
          c.fillRect(x - r, y - r * .58, r * 2.5, r * .5);
        }
        if (rand() < .04) c.fillStyle = "#e1edff";
        else c.fillStyle = "#a4b3ff4d";
        c.fillRect(x - 1.4 * r, y + r * 1.36, .75 * r, .95 * r);
      }
    }
  }
  tier(227, 7, 19);
  for (let i = 0; i < 145; i++) {
    const x = rand() * 1200, y = 213 + rand() * 129;
    c.fillStyle = rand() > .8 ? "#faffff" : "#abc4fa";
    c.fillRect(x, y, 2.1, 1.8);
  }
  const shade = c.createLinearGradient(0, 188, 0, 346);
  shade.addColorStop(0, "#140c34c2");
  shade.addColorStop(.7, "#15163565");
  shade.addColorStop(1, "#080f2a52");
  c.fillStyle = shade;
  c.fillRect(0, 188, 1200, 158);
  // The backboard, ball and release target need a quiet silhouette.
  const focus = c.createRadialGradient(600, 236, 10, 600, 236, 188);
  focus.addColorStop(0, "#0b112bc9");
  focus.addColorStop(1, "#0b112b00");
  c.fillStyle = focus;
  c.fillRect(390, 0, 420, 390);

  const strip = c.createLinearGradient(0, 346, 0, 392);
  strip.addColorStop(0, "#141935");
  strip.addColorStop(.32, featured ? "#5e3060" : "#273671");
  strip.addColorStop(1, "#131b3a");
  c.fillStyle = strip;
  c.fillRect(0, 346, 1200, 46);
  c.fillStyle = featured ? "#ff9968" : "#8ea4ff";
  c.fillRect(0, 348, 1200, 2);
  c.fillStyle = "#8791c3";
  c.fillRect(0, 390, 1200, 1.5);
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.font = 'italic 800 26px Broadcast, "Arial Narrow", sans-serif';
  for (const x of [138, 1062]) {
    drawWake(c, x, 369, 42, "#e4ebff");
    for (const dir of [-1, 1]) {
      c.fillStyle = "#b8c7ff79";
      c.fillRect(x + dir * 27, 368, 72 * dir, 1.8);
    }
  }
  for (const x of [398, 802]) {
    c.fillStyle = featured ? "#ffdebd" : "#eff5ff";
    c.fillText(venue ? venue.toUpperCase() : "RIMWAKE", x, 369, 157);
  }
  c.fillStyle = "#10152d";
  c.fillRect(0, 393, 1200, 27);
  for (let x = 0; x < 1200; x += 48) {
    c.fillStyle = "#060a18";
    c.fillRect(x, 394, 2, 26);
  }
  for (let x = 0; x < 1200; x += 240) {
    const at = x + 120 + (featured && x === 240 ? 33 : featured && x === 720 ? -33 : 0);
    const glow = c.createRadialGradient(at, 26, 2, at, 26, 112);
    glow.addColorStop(0, "#deeeffea");
    glow.addColorStop(.13, "#aabbff77");
    glow.addColorStop(.37, "#6c87fd30");
    glow.addColorStop(1, "#5d72e600");
    c.fillStyle = glow;
    c.fillRect(at - 112, 0, 224, 140);
    for (let i = -4; i <= 4; i++) {
      c.fillStyle = "#a4beff";
      c.fillRect(at + i * 8 - 3, 22, 6, 7);
      c.fillStyle = "#f0f7ff";
      c.fillRect(at + i * 8 - 3, 23, 6, 4);
    }
  }
  return wall;
}

// Fixtures are fixed in court space so the perspective holds up during a
// tracking shot and the basket never sits against a blank ceiling.
function paintRoof(ctx, P, width, height) {
  const ceiling = ctx.createLinearGradient(0, 0, 0, height * .57);
  ceiling.addColorStop(0, "#060a17");
  ceiling.addColorStop(1, "#2b376d");
  ctx.fillStyle = ceiling;
  ctx.fillRect(0, 0, width, height);
  for (let x = -15; x <= 15; x += 5) {
    const a = P(x, 9.45, -STAND), b = P(x, 9.45, STAND);
    if (Math.max(a.depth, b.depth) < 1 || Math.max(a.y, b.y) < -30) continue;
    broadcastPolygon(ctx, P, [[x,9.6,-STAND],[x,9.6,STAND],[x,9.27,STAND],[x,9.27,-STAND]], "#20284a");
    broadcastPolygon(ctx, P, [[x,9.29,-STAND],[x,9.29,STAND],[x,9.24,STAND],[x,9.24,-STAND]], "#5266a4");
    for (const z of [-8.6, -4.3, 0, 4.3, 8.6]) {
      const light = P(x, 9.18, z);
      const radius = light.scale * 2.25;
      if (light.depth < 2 || light.x < -radius || light.x > width + radius || light.y < -radius) continue;
      const left = P(x, 9.18, z - .81), right = P(x, 9.18, z + .81);
      segment(ctx, left, right, "#8199f959", Math.max(2, light.scale * .23));
      segment(ctx, left, right, "#deebff", Math.max(1, light.scale * .068));
      const halo = ctx.createRadialGradient(light.x, light.y, 0, light.x, light.y, radius);
      halo.addColorStop(0, "#adcaff68");
      halo.addColorStop(.28, "#809fff25");
      halo.addColorStop(1, "#5879ff00");
      ctx.fillStyle = halo;
      ctx.fillRect(light.x-radius, light.y-radius, radius*2, radius*2);
    }
  }
}

function paintStands(ctx, P, width, height, wall) {
  const d = P.direction;
  paintRoof(ctx, P, width, height);
  // Only the slivers of side wall that extend past the end seats are visible.
  for (const edge of [-1, 1]) {
    const far = P(d * 17.6, 0, d * edge * STAND);
    if (edge === 1 ? far.x > width : far.x < 0) continue;
    texturePlane(ctx, wall, 10, 3, width, height, (u, v) =>
      P(d * edge * (17.6 - 35.2*u), 9 - 9*v, d * edge * STAND));
  }
  broadcastPolygon(ctx, P, [[-18,0,-STAND],[18,0,-STAND],[18,0,STAND],[-18,0,STAND]], "#10162e");
  // Use the same shared edges for glass, mullions and terrace seats. The
  // long straight posts show even a small shear on baseline approaches.
  texturePlane(ctx, wall, 8, 4, width, height, (u, v) =>
    P(d * 17.6, 9 - 9*v, d * STAND * (2*u - 1)));
}

// The skyline is distant enough to move only slightly as the player cuts.
// Keep its aspect ratio and crop toward the sunset on a portrait screen.
// The parapet and railing are close enough to need full court perspective.
function paintRooftop(ctx, P, w, h, skyline) {
  const end = P.forward ? Math.sign(P.forward.x) : P.direction;
  const side = P.forward ? Math.sign(P.forward.z) : 0;
  const horizon = clamp(P(end * 17.6, 0, side * 10.9).y, .21 * h, .8 * h);
  const rim = P(P.direction * 12.4, 3.05, 0);
  const shift = clamp((rim.x - w * .5) * .42, -w * .11, w * .11);
  const sky = ctx.createLinearGradient(0, 0, 0, horizon);
  sky.addColorStop(0, "#101534");
  sky.addColorStop(.6, "#8d6283");
  sky.addColorStop(1, "#24234b");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);
  if (skyline.naturalWidth) {
    const ratio = skyline.naturalWidth / skyline.naturalHeight;
    // A fixed minimum size keeps the city distant when running upcourt.
    const width = Math.max(w * 1.15, h * .47 * ratio, horizon * ratio * 1.15);
    const height = width / ratio;
    const x = clamp(w * .64 + shift - width * .665, w - width, 0);
    const y = horizon * .49 - height * .54;
    ctx.drawImage(skyline, x, y, width, height);
    ctx.fillStyle = "#0e102323";
    ctx.fillRect(0, 0, w, h);
  }
  broadcastPolygon(ctx, P, [[-18,0,-11],[18,0,-11],[18,0,11],[-18,0,11]], "#17182d");
  const rail = (x0, z0, x1, z1) => {
    const beam = (height, thickness, fill) =>
      broadcastPolygon(ctx, P, [[x0,height,z0], [x1,height,z1],
        [x1,height+thickness,z1], [x0,height+thickness,z0]], fill);
    beam(0, .54, "#11142c");
    beam(.51, .032, "#f8a56d");
    beam(1.03, .059, "#11152d");
    const bays = Math.round(Math.hypot(x0-x1,z0-z1) / 2.45);
    for (let i = 0; i <= bays; i++) {
      const x = x0 + (x1 - x0) * i / bays, z = z0 + (z1 - z0) * i / bays;
      const bottom = P(x, .5, z);
      if (bottom.depth < 1 || bottom.x < -3 || bottom.x > w + 3) continue;
      segment(ctx, bottom, P(x, 1.08, z), "#10142a", Math.max(.85, bottom.scale * .06));
    }
  };
  rail(end * 17.6, -11, end * 17.6, 11);
  for (const edge of [-1, 1]) {
    if (!side || side === edge) rail(17.6, edge * 11, -17.6, edge * 11);
  }
}

function paintScenery(ctx, P, width, height, floor, wall, skyline, needThree) {
  const d = P.direction;
  if (skyline) paintRooftop(ctx, P, width, height, skyline);
  else paintStands(ctx, P, width, height, wall);
  // The maple texture includes lettering. Turn both axes, using the same cached
  // surface at either end, so the opposite baseline stays upright on approach.
  const pixelsPerMetre = floor.height / 32;
  ctx.save();
  if (d === -1) ctx.scale(-1, -1);
  // Spend the scanlines on the foreground. A fixed world-space step was
  // oversampling the far half and leaving sawtooth edges near the camera.
  let next = 16;
  while (next > -16) {
    const x = next;
    const a = P(d * x, 0, -d * 9);
    if (a.depth < 1 || a.y > height + 2) break;
    const slope = (P(d * (x - .1), 0, 0).y - a.y) * 10;
    const printed = Math.abs(x) > 14 || Math.abs(x) < 1.94;
    const step = clamp((printed ? 1.75 : 4) / Math.max(1, slope), .035, printed ? .09 : .32);
    next = Math.max(-16, x - step);
    const b = P(d * x, 0, d * 9);
    const c = P(d * next, 0, 0);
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
      (d === 1 ? 16 - x : 16 + next) * pixelsPerMetre,
      (right - left) * sourceScale,
      (x - next) * pixelsPerMetre + .4,
      d === 1 ? left : -right,
      d === 1 ? a.y : -a.y - stripHeight,
      right - left,
      stripHeight,
    );
  }
  ctx.restore();
  drawCourtLines(ctx, P, needThree);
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

function cameraFlash(ctx, point, radius) {
  ellipse(ctx, point.x, point.y, radius, radius, "#afcaff42");
  ellipse(ctx, point.x, point.y, radius, radius * .14, "#c7dcffb0");
  ellipse(ctx, point.x, point.y, radius * .22, radius * .22, "#faffff");
}

// A score travels out from the stanchion along the LED ribbon. Only the
// seats in that wave rise. Their positions use the same plane as paintStands.
function cheer(ctx, P, w, age, won) {
  if (age < 0 || age >= .84) return;
  const d = P.direction;
  const seat = (z, height) => P(d * 17.6, height, d * z);
  const color = won ? "#ffb374" : "#a7c9ff";
  const sweep = Math.min(STAND, age * 30 + .5);
  ctx.save();
  ctx.lineCap = "round";
  ctx.globalAlpha = Math.min(1, (.84 - age) * 3);
  for (const dir of [-1, 1]) {
    const start = seat(0, 1.5), end = seat(dir * sweep, 1.5);
    const line = Math.max(1.3, start.scale * .076);
    segment(ctx, start, end, color + "56", line * 3.6);
    segment(ctx, start, end, color, line * 1.5);
    segment(ctx, start, end, "#fff8ea", line * .5);
    if (won) {
      segment(ctx, seat(0, 4.96), seat(dir * sweep, 4.96), color, line);
      segment(ctx, seat(0, .65), seat(dir * sweep, .65), color, line);
    }
  }
  for (let i = 0; i < 58; i++) {
    const z = ((i * 7.71) % 20 - 10) * STAND / 11;
    if (Math.abs(z) < 1.3) continue;
    const t = (age - Math.abs(z) * .026 - (i * .13) % .086) / .49;
    if (t <= 0 || t >= 1) continue;
    const lift = Math.sin(Math.PI * t);
    const g = seat(z, 1.96 + (i % 6) * .41);
    if (g.x < -8 || g.x > w + 8) continue;
    const y = g.y - lift * g.scale * .21;
    const shirt = i % 3 ? "#6871a7" : "#c98376";
    const r = g.scale * .069;
    segment(ctx, {x:g.x, y:g.y}, {x:g.x, y}, shirt, r * 2.7);
    for (const side of [-1, 1]) {
      segment(ctx, {x:g.x, y}, {x:g.x + side*r*2.3, y:y-r*lift*3}, shirt, r);
    }
    ellipse(ctx, g.x, y - r * 1.6, r, r * 1.2, "#ba8572");
    if (won && i % 3 === 1 && t > .29 && t < .63) {
      cameraFlash(ctx, g, Math.sin((t - .29) * Math.PI / .34) * clamp(g.scale * .28, 3, 10));
    }
  }
  ctx.restore();
}

// Flashbulbs in the stands pick out the clasp and the cheer, or the shove
// and separation. Each light is pinned to its seat through the camera move.
function paintPostgameCrowd(ctx, P, w, scene) {
  const beat = scene.heated ? SCUFFLE.whistle : 3.23;
  const time = scene.age - (scene.age < 2 ? (scene.heated ? SCUFFLE.shove : 1.24) : beat);
  if (time < -.31 || time > .8) return;
  for (let i = 0; i < 13; i++) {
    const pulse = 1 - Math.abs(time + .17 - (i * .273) % .81) / .13;
    if (pulse <= 0) continue;
    const point = P((i * 7.39) % 12 - 6, 2.45 + (i * 2.16) % 4.27, -10.99);
    if (point.x < 0 || point.x > w || point.y < 0) continue;
    cameraFlash(ctx, point, pulse * clamp(point.scale * .21, 5, 16));
  }
}

function paintHighlightCourt(ctx, P, w, h, floor, wall, cut, time, skyline) {
  const side = Math.sign(P.forward.z), end = Math.sign(P.forward.x);
  if (skyline) {
    paintRooftop(ctx, P, w, h, skyline);
  } else {
    paintRoof(ctx, P, w, h);
    broadcastPolygon(ctx, P, [[-36,0,-29],[36,0,-29],[36,0,29],[-36,0,29]], "#10162e");
    texturePlane(ctx, wall, 11, 3, w, h, (u, v) => P(side * (18 - 36*u), 9 - 9*v, side * 11));
    if (cut) texturePlane(ctx, wall, 8, 3, w, h, (u, v) => P(end * 18, 9 - 9*v, end * (22*u - 11)));
  }
  broadcastPolygon(ctx, P, [[-14,0,-7.5],[14,0,-7.5],[14,0,7.5],[-14,0,7.5]], "#c38258");
  // The close camera sees the center logo at a particularly steep angle.
  texturePlane(ctx, floor, cut ? 8 : 20, cut ? 12 : 16, w, h, (u, v) => P(16 - 32*v, 0, 18*u - 9));
  drawCourtLines(ctx, P);
  if (!cut) return;
  if (cut.madeAt !== null && !cut.inset && !skyline) {
    // Sparse phone cameras blink in the seats as the score lands. Keep all
    // glints away from the rim. Reduced motion bypasses the cut altogether.
    const age = time - cut.madeAt;
    const count = cut.featured ? 22 : 9;
    const rim = P(cut.dir * 12.4, 3.05, 0);
    for (let i = 0; i < count; i++) {
      const pulse = 1 - Math.abs(age - (i * .173) % .58) / .095;
      if (pulse <= 0) continue;
      const y = 1.9 + (i * 1.94) % 4.95;
      const point = i % 2
        ? P(end * 17.8, y, ((i * 6.91) % 20) - 10)
        : P((i * 9.93) % 34 - 17, y, side * 10.9);
      if (point.depth < 2 || point.x < 0 || point.x > w || point.y < 0 || point.y > h) continue;
      if (Math.hypot(point.x - rim.x, point.y - rim.y) < Math.max(25, rim.scale)) continue;
      const radius = pulse * clamp(point.scale * .35, 3, 12);
      cameraFlash(ctx, point, radius);
    }
  }
  if (cut.featured && cut.madeAt !== null) {
    const age = time - cut.madeAt;
    const side = cut.dir * cut.z < -0.5 ? -cut.dir : cut.dir;
    const baseline = 14.16 * cut.dir;
    paintJets(ctx, P, w, [{x: baseline, z: -0.95*side}, {x: baseline, z: 2.6*side}],
      age + 0.03, 0.74 - age, true);
  }
}
function paintBroadcastCourt(ctx, P, w, h, scene, gallery) {
  paintRoof(ctx, P, w, h);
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

  // Match the same bowl and warm court material during the walkout.
  texturePlane(ctx, gallery, 8, 2, w, h, (u, v) => P(38*u - 19, 9 - 9*v, -13));
  floor(-19, -14, 19, 12, "#111731");
  // The tunnel lens is low enough to magnify every joint in the floor.
  // Project the visible planks individually to keep their grain straight.
  floor(-14, -7.5, 14, 7.5, "#c38258");
  const honey = ["#c78258", "#d38d5c", "#c38057", "#d99663", "#bd7e56"];
  for (let i = 0; i < 140; i++) {
    const x = -14 + i * .2;
    if (P(x + .2, 0, -7.5).x < 0 || P(x, 0, -7.5).x > w + 4) continue;
    const joint = -6.9 + (i * 1.73) % 4;
    floor(x, -7.5, x + .2, joint, honey[i % 5]);
    floor(x, joint, x + .2, 7.5, honey[(i + 2) % 5]);
    floor(x, -7.5, x + .011, 7.5, "#98715644");
  }
  for (const dir of [-1, 1]) floor(dir * 8.2, -2.45, dir * 14, 2.45, "#364b99");
  const reflection = ctx.createLinearGradient(0, h * .5, 0, h);
  reflection.addColorStop(0, "#574d7855");
  reflection.addColorStop(.45, "#fff7ec1a");
  reflection.addColorStop(1, "#eed3c148");
  floor(-14, -7.5, 14, 7.5, reflection);
  drawCourtLines(ctx, P);

  // The opening has real jambs and depth. Its overhead fixtures recede behind
  // the lineup as the front tracking camera retreats onto the hardwood.
  wall(left, right, 0, 3.25, door - 3.7, "#070b19");
  const logo = P((left + right) / 2, 2.46, door - 3.68);
  drawWake(ctx, logo.x, logo.y, 1.68 * logo.scale, "#8293f4");
  for (const edge of [left, right]) {
    surface(
      [
        [edge, 0, door],
        [edge, 0, door - 3.7],
        [edge, 3.2, door - 3.7],
        [edge, 3.2, door],
      ],
      "#1c2856",
    );
    for (const offset of [0.15, 1.4, 2.7]) {
      surface(
        [
          [edge, 0.4, door - offset],
          [edge, 0.4, door - offset - 0.065],
          [edge, 2.94, door - offset - 0.065],
          [edge, 2.94, door - offset],
        ],
        "#90aaff",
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
    "#222b59",
  );
  for (const offset of [0.23, 1.52, 2.8])
    surface(
      [
        [left + 0.54, 3.16, door - offset],
        [right - 0.54, 3.16, door - offset],
        [right - 0.54, 3.16, door - offset - 0.12],
        [left + 0.54, 3.16, door - offset - 0.12],
      ],
      "#d9e6ff",
    );
  for (const [a,b] of [[-19, left], [right, 19]]) {
    wall(a, b, 0, .95, door, "#11152c");
    wall(a, b, .75, .91, door, "#354286");
    wall(a, b, .86, .91, door + .01, "#a3b3ff");
  }
  wall(left - 0.22, left, 0, 3.49, door, "#3e4e9c");
  wall(right, right + 0.22, 0, 3.49, door, "#3e4e9c");
  wall(left - 0.22, right + 0.22, 3.2, 3.49, door, "#4355b1");
  wall(left, right, 3.2, 3.245, door + .015, "#c2dfff");
  for (const x of [left, right]) {
    wall(x - .032, x + .032, 0, 3.23, door + .015, "#e0ecff");
    const lamp = P(x, 3.2, door);
    const radius = lamp.scale * .97;
    const halo = ctx.createRadialGradient(lamp.x, lamp.y, 0, lamp.x, lamp.y, radius);
    halo.addColorStop(0, "#a4bfffaa");
    halo.addColorStop(1, "#8394ff00");
    ctx.fillStyle = halo;
    ctx.fillRect(lamp.x-radius, lamp.y-radius, 2*radius, 2*radius);
  }
  for (const x of [left + 0.04, right - 0.1]) floor(x, door - 0.1, x + 0.06, -7.52, "#93beff");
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
  const n = 24;
  const project = (x, y, z = 0) => P(d * x, y, d * z);
  const base = project(14.9, 0);
  const column = project(14.9, 2.68);
  const arm = project(12.88, 3.31);
  const s = arm.scale;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ellipse(ctx, base.x, base.y, base.scale * .96, base.scale * .24, "#060b1e66");
  segment(ctx, base, column, "#0a1022", s * .3);
  segment(ctx, project(14.9, .2, -.09), project(14.9, 2.67, -.09), "#4c5a7a", s * .044);
  for (const side of [-1, 1]) {
    const post = project(14.9, 2.66, side * .093);
    const hinge = project(12.92, 3.29, side * .21);
    segment(ctx, project(14.88, 1.83, side * .09), hinge, "#657293", s * .058);
    segment(ctx, post, hinge, "#19233e", s * .145);
    segment(ctx, project(14.9, 2.71, side * .093), project(12.92, 3.34, side * .21), "#7584aa", s * .035);
  }
  // Both faces of the padded support matter. The rim camera views it from
  // behind while the gameplay camera sees the sloped front service panel.
  const back = project(15.34, 0).depth < project(14.47, 0).depth;
  const side = project(14.9, 0, 1).depth < project(14.9, 0, -1).depth ? 1 : -1;
  function panelFace(y, across, rear = back) {
    return project(rear ? 15.34 : 14.45 + .08 * y, y, across * (.38 - .035 * y));
  }
  const wrap = (y0, y1, color, edge) => {
    poly(ctx, [panelFace(y0, -1), panelFace(y0, 1), panelFace(y1, 1), panelFace(y1, -1)], color);
    poly(ctx, [panelFace(y0, side), panelFace(y0, side, !back),
      panelFace(y1, side, !back), panelFace(y1, side)], edge);
  };
  poly(ctx, [panelFace(1.84, -1), panelFace(1.84, 1),
    panelFace(1.84, 1, !back), panelFace(1.84, -1, !back)], "#424e80");
  wrap(0, 1.84, "#253266", "#131d3d");
  wrap(0, .16, "#10162a", "#090e20");
  wrap(.21, .28, "#ffa16a", "#e07952");
  wrap(1.72, 1.8, "#4055b1", "#253775");
  const badge = panelFace(1.34, 0);
  const markWidth = Math.abs(panelFace(1.34, 1).x - panelFace(1.34, -1).x);
  if (markWidth > 8) drawWake(ctx, badge.x, badge.y, markWidth * .9, "#d9e6ff");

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
  const glassTop = project(12.86, 4.0);
  const glassBottom = project(12.86, 2.89);
  const glass = ctx.createLinearGradient(0, glassTop.y, 0, glassBottom.y);
  glass.addColorStop(0, "#e8efffba");
  glass.addColorStop(.3, "#89add679");
  glass.addColorStop(1, "#4a66979f");
  panel(2.89, 4.0, -.915, .915, glass, "#14223e", Math.max(1.5, s * .068));
  panel(2.89, 4.0, -.915, .915, null, "#eef7ff", Math.max(1.05, s * .041));
  segment(ctx, project(12.86, 4, -.9), project(12.86, 4, .9), "#fff4d9", Math.max(1.1, s * .048));
  for (const z of [-.66, -.50])
    poly(ctx, [project(12.86, 3.96, z), project(12.86, 3.96, z + .11),
      project(12.86, 2.96, z - .11), project(12.86, 2.96, z - .22)], "#ecf6ff35");
  panel(3.05, 3.5, -.295, .295, "#3241687a", "#263254", Math.max(1.75, s * .078));
  panel(3.05, 3.5, -.295, .295, null, "#ffffff", Math.max(1.2, s * .046));
  segment(ctx, P(bx, 2.9, -.94), P(bx, 2.9, .94), "#273560", s * .091);
  segment(ctx, P(bx, 2.93, -.93), P(bx, 2.93, .93), "#acc6ff", Math.max(.6, s * .018));
  // A breakaway rim tips at the front; its back hinge and backboard stay fixed.
  const rimPoint = (angle, radius) => {
    const x = Math.cos(angle);
    return P(d * 12.4 + x * radius, 3.05 - flex * (1 - d * x) * 0.5, Math.sin(angle) * radius);
  };
  // Crossed nylon links pinch at the waist and flare as the ball drops.
  const net = (angle, t) => {
    const radius = .232 - .103 * Math.sin(t * 1.88) + t*t * (.018 + .038 * Math.max(0, ripple));
    return P(d * (12.4 + ripple * .075 * t) + Math.cos(angle) * radius,
      3.05 - t * (.414 + ripple * .1) - flex * (1 - d * Math.cos(angle)) * .5 * (1-t),
      Math.sin(angle) * radius);
  };
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const start = i * TAU / 10;
    const top = rimPoint(start, .232);
    for (const sign of [-1, 1]) {
      ctx.moveTo(top.x, top.y);
      for (let row = 1; row <= 3; row++) {
        const p = net(start + sign * row * Math.PI / 10, row / 3);
        ctx.lineTo(p.x, p.y);
      }
    }
  }
  ctx.strokeStyle = "#eff7fff0";
  ctx.lineWidth = Math.max(.6, s * .016);
  ctx.stroke();
  const rim = [];
  for (let i = 0; i < n; i++) rim.push(rimPoint((i * TAU) / n, 0.239));
  poly(ctx, rim, null, "#642014", Math.max(3.1, s * .09));
  poly(ctx, rim, null, "#ff6824", Math.max(2.2, s * .064));
  poly(ctx, rim, null, "#ffd59c", Math.max(.5, s * .017));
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
  handler,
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
  // A defender stays square to the ball on a lateral shuffle. Blend
  // towards the runner's heading as the gap opens into a full sprint.
  const guarding = handler && handler.team !== p.team && !p.actionTimer && !jump
    ? clamp((4.8 - Math.hypot(p.x - handler.x, p.z - handler.z)) / 2.5, 0, 1)
    : 0;
  let direction = Number.isFinite(p.heading) ? p.heading : p.team ? Math.PI : 0;
  if (gathering) direction = Math.atan2(-p.z, (p.team === 0 ? 12.4 : -12.4) - p.x);
  else if (guarding) {
    const toward = Math.atan2(handler.z - p.z, handler.x - p.x);
    const angle = toward - direction;
    direction += guarding * Math.atan2(Math.sin(angle), Math.cos(angle));
  }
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
  const handling = ball?.holder === p.id && !gathering;
  const setFeet = !walkOn && !celebration && !gathering && !jump && !p.actionTimer;
  const rest = 1 - Math.min(1, move / 4.4);
  const dribble = handling ? clamp(ball.y - BALL_RADIUS, 0, 1) : 0;
  const sink = handling && !reducedMotion ? .048 * (1 - dribble) : 0;
  // Bend with the same bounce as the ball and the audio. Keep a planted
  // stagger, then shift the load to the lead foot as the player accelerates.
  const stance = setFeet
    ? handling ? .08 + rest * .035 + sink : .045 * rest + guarding * .113
    : 0;
  const stagger = setFeet ? (handling ? -.16 * shootingSide : .086 * guarding) * rest : 0;
  const crouch = stomping
    ? 0.11 + 0.15 * landed
    : gathering
      ? 0.09 + 0.15 * Math.sin(power * Math.PI)
      : p.anim === "shoot"
        ? 0.055 + 0.075 * progress
        : 0.07 + stance;
  const h = 0.96 + (key % 13) / 100;
  const outro = p.outro;
  const point = (forward, side, up, world = false) => {
    // A planted guard sinks over bent knees. Keep the head and both feet
    // tied to the existing stride and vertical lift during a finish.
    forward += stance * clamp((up - .85) * 1.75, 0, 1.6);
    if (outro) forward += (outro.lean || 0) * clamp((up - .85) * 1.52, 0, 1.45);
    const x = p.x + forward * wx - side * wz;
    const z = p.z + forward * wz + side * wx;
    const y = (up - (crouch + (outro?.bend || 0)) * Math.min(1, up / 0.8)
      + Math.abs(stride) * 0.035 * (walkOn ? Math.min(1,up) : 1)) * h + jump;
    return world ? [x, y, z] : P(x, y, z);
  };
  const root = P(p.x, 0, p.z),
    s = root.scale * h;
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
    if (glint && s > 20) {
      const lightSide = nx > 0 ? -1 : 1;
      // A warm key and a cool edge define the limbs against both the lane
      // and the boards. Narrower, distant arms keep their simple silhouette.
      const at = (p, w, distance) => ({
        x: p.x + nx * lightSide * w * distance,
        y: p.y + ny * lightSide * w * distance,
      });
      poly(ctx, [at(a, wa, -.44), at(b, wb, -.12), at(b, wb, -1), at(a, wa, -1)], shade);
      segment(ctx, at(a, wa, .64), at(b, wb, .34), glint, Math.max(.45, s * .037));
      if (s > 43) segment(ctx, at(a, wa, .87), at(b, wb, .76), "#ffe8d47a", s * .014);
    }
  };
  ctx.lineCap = "round";
  const heel = (forward, side, up) => {
    const [x, y, z] = point(forward, side, up, true);
    // The shared body shadow leaves a staggered foot hovering on a phone.
    // Pin the heel to its own contact patch, fading away as the shoe rises.
    if (s > 25 && y < .175) {
      const sole = P(x, 0, z);
      ellipse(ctx, sole.x, sole.y, s * .105, s * .037, y < .125 ? "#190f2b55" : "#190f2b21");
    }
    return P(x, y, z);
  };
  const legs = [-1, 1]
    .map((side) => {
      if (walkOn) {
        // The trailing foot bears weight until the next toe-off. Only the
        // swinging leg rises, giving the procession a grounded walking gait.
        const swing = move ? Math.max(0,Math.cos(phase)*side) * (outro ? Math.min(move / 2.4, 1) : 1) : 0;
        // Brace one foot behind the body at impact, then release into the
        // backpedal. Front foot is on the camera side for both captains.
        const step = stride * side + (outro?.brace || 0) * side * (outro?.near || 0) * .32;
        return {
          side,
          hip: point(0,side*.135,.96),
          knee: point(.10+step*.23+swing*.10,side*.144,.51+swing*.07),
          ankle: heel(-.055+step*.49,side*.153,.094+swing*.13),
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
          ankle: heel(-0.04 + 0.22 * tuck, side * (0.17 + 0.39 * tuck), 0.135 + 0.66 * tuck),
          toe: point(0.13 + 0.26 * tuck, side * (0.17 + 0.4 * tuck), 0.125 + 0.64 * tuck),
        };
      }
      const step = celebration ? 0 : stride * side + kneeLift * 0.82 - trail;
      const spread = stomping ? 0.13 * landed : !setFeet ? 0 :
        handling ? rest * .135 : .04 * rest + guarding * (.13 + .07 * Math.abs(stride));
      const forwardStep = step * (1 - guarding * .68);
      const planted = stagger * side;
      const stamp = stomping && side === shootingSide ? stompLift * 0.42 : 0;
      return {
        side,
        hip: point(0, side * 0.135, 0.96),
        knee: point(
          0.1 + forwardStep * .3 + stance * 1.04 + planted * .48,
          side * (0.15 + spread),
          0.54 + Math.max(0, step) * 0.09 + (celebration ? stamp : kneeLift * 0.21),
        ),
        ankle: heel(
          -0.04 + forwardStep * .5 + planted,
          side * (0.17 + spread),
          0.105 + Math.max(0, -step) * 0.25 + stamp,
        ),
        toe: point(
          0.13 + forwardStep * .5 + planted,
          side * (0.17 + spread),
          0.078 + Math.max(0, -step) * 0.25 + stamp,
        ),
      };
    })
    .sort((a, b) => b.ankle.depth - a.ankle.depth);
  for (const leg of legs) {
    limb(leg.hip, leg.knee, 0.22, 0.155, sk, face);
    limb(leg.knee, leg.ankle, .145, .097, sk, face);
    if ((key + leg.side) % 4 === 0) {
      const top = {x: leg.knee.x * .68 + leg.hip.x * .32, y: leg.knee.y * .68 + leg.hip.y * .32};
      limb(top, leg.knee, .18, .161, kit.sleeve);
      limb(leg.knee, leg.ankle, .157, .111, kit.sleeve);
    }
    const sock = {
      x: leg.ankle.x + (leg.knee.x - leg.ankle.x) * 0.32,
      y: leg.ankle.y + (leg.knee.y - leg.ankle.y) * 0.32,
    };
    limb(sock, leg.ankle, 0.125, 0.108, key % 3 === 0 ? "#262931" : "#e5ded0");
    const shoe = key % 4 === 0 ? trim : "#f7f7ff";
    limb(leg.ankle, leg.toe, .168, .14, shoe);
    if (s > 24) {
      // At a head-on angle the outsole crosses the near toe or heel.
      // Only a profile sees the entire length of the shoe.
      const near = sn > 0 ? leg.toe : leg.ankle;
      const edge = (foot, side) => ({
        x: near.x + (foot.x - near.x) * Math.abs(cs) + side * s * .054,
        y: near.y + (foot.y - near.y) * Math.abs(cs) + s * .054,
      });
      const facesRight = leg.ankle.x <= leg.toe.x;
      segment(ctx, edge(facesRight ? leg.ankle : leg.toe, -1),
        edge(facesRight ? leg.toe : leg.ankle, 1), "#1a2035", Math.max(.75, s * .035));
      segment(ctx, { x: leg.ankle.x - s * .036, y: leg.ankle.y - s * .014 },
        { x: leg.ankle.x + s * .047, y: leg.ankle.y - s * .037 }, kit.jersey, Math.max(.7, s * .028));
      segment(ctx, { x: sock.x - s * .052, y: sock.y + s * .023 },
        { x: sock.x + s * .049, y: sock.y + s * .023 }, trim, Math.max(.65, s * .024));
    }
    const hem = {
      x: leg.hip.x * .41 + leg.knee.x * .59,
      y: leg.hip.y * .41 + leg.knee.y * .59,
    };
    const outer = leg.side * (sn > 0 ? -1 : 1);
    const seam = (point, across, down) => ({ x: point.x + outer * across * s, y: point.y + down * s });
    poly(ctx, [
      seam(leg.hip, -.157, -.087), seam(leg.hip, .097, -.065),
      seam(hem, .127, .022), seam(hem, -.111, .034),
    ], jerseys);
    poly(ctx, [
      seam(leg.hip, .055, -.043), seam(leg.hip, .101, -.059),
      seam(hem, .127, .022), seam(hem, .043, .026),
    ], kit.panel);
    segment(ctx, seam(hem, -.107, .014), seam(hem, .116, .006), kit.piping, Math.max(.65, s * .03));
    if (s > 32) {
      segment(ctx, seam(leg.hip, .08, -.013), seam(hem, .104, -.054), kit.piping, s * .018);
      segment(ctx, seam(hem, .104, -.054), seam(hem, .066, -.016), kit.piping, s * .018);
    }
  }
  const hip = point(0.02, 0, 0.97),
    collar = point(0.065, 0, 1.58),
    shoulder = point(0.055, 0, 1.51);
  const arms = [-1, 1]
    .map((side) => {
      const strong = side === shootingSide;
      const shoulder = point(.06, side * .244, 1.48, !!outro);
      let elbow = point(0.035 - stride * side * 0.26, side * 0.31, 1.225, !!outro);
      let hand = point(
        0.16 - stride * side * 0.34,
        side * 0.285,
        1.06 + Math.max(0, -stride * side) * 0.18,
        !!outro,
      );
      if (outro) {
        const pose = postgameArm(p, side, shoulder, elbow, hand);
        return { shoulder: P(...shoulder), elbow: P(...(pose?.elbow ?? elbow)),
          hand: P(...(pose?.hand ?? hand)), side };
      }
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
      } else if (handling && strong) {
        elbow = point(-.045 - dribble * .07, side * (.32 + dribble * .07), 1.16 + .17 * dribble);
        hand = P(ball.x, .72 + .53 * dribble, ball.z);
      } else if (handling) {
        // Keep the free forearm between the defender and the dribble.
        elbow = point(.08 - stride * side * .21, side * .40, 1.24);
        hand = point(.31 - stride * side * .19, side * .49, 1.22 + dribble * .09);
      } else if (guarding) {
        const high = side === (key % 2 ? 1 : -1);
        const raised = high ? .23 : -.08;
        elbow = point(.08, side * (.32 + .19 * guarding), 1.22 + raised * guarding);
        hand = point(.19, side * (.30 + .44 * guarding), 1.06 + (.22 + raised) * guarding);
      }
      return { shoulder, elbow, hand, side };
    })
    .sort((a, b) => b.shoulder.depth - a.shoulder.depth);
  function arm(a) {
    limb(a.shoulder, a.elbow, 0.177, 0.119, sk, face);
    limb(a.elbow, a.hand, 0.126, 0.075, sk, face);
    ellipse(ctx, a.hand.x, a.hand.y, s * 0.054, s * 0.071, face);
    if ((key + a.side) % 6 === 0) {
      const end = {
        x: a.shoulder.x * 0.24 + a.elbow.x * 0.76,
        y: a.shoulder.y * 0.24 + a.elbow.y * 0.76,
      };
      limb(a.shoulder, end, .182, .143, kit.sleeve);
    } else if ((key + a.side) % 3 === 0 && s > 32) {
      const wrist = { x: a.hand.x*.76 + a.elbow.x*.24, y: a.hand.y*.76 + a.elbow.y*.24 };
      limb(wrist, {x: wrist.x*.35 + a.hand.x*.65, y: wrist.y*.35 + a.hand.y*.65}, .113, .097, kit.piping);
    }
  }
  arm(arms[0]);
  const hw = s * (.143 + .116 * view),
    ww = s * (.134 + .073 * view);
  const fabric = ctx.createLinearGradient(shoulder.x - hw, shoulder.y, shoulder.x + hw, shoulder.y + s * .17);
  fabric.addColorStop(0, kit.highlight);
  fabric.addColorStop(.4, jerseys);
  fabric.addColorStop(.78, jerseys);
  fabric.addColorStop(1, kit.fold);
  ctx.beginPath();
  ctx.moveTo(shoulder.x - hw * .77, shoulder.y - s * .091);
  ctx.quadraticCurveTo(shoulder.x, shoulder.y - s * .148, shoulder.x + hw * .77, shoulder.y - s * .091);
  ctx.lineTo(shoulder.x + hw, shoulder.y + s * .105);
  ctx.lineTo(hip.x + ww, hip.y + s * .032);
  ctx.lineTo(hip.x - ww, hip.y + s * .032);
  ctx.lineTo(shoulder.x - hw, shoulder.y + s * .105);
  ctx.closePath();
  ctx.fillStyle = fabric;
  ctx.fill();
  for (const side of [-1, 1]) {
    const armhole = { x: shoulder.x + side * hw, y: shoulder.y + s * .104 };
    const strap = { x: shoulder.x + side * hw * .75, y: shoulder.y - s * .085 };
    poly(ctx, [strap, armhole,
      { x: hip.x + side * ww, y: hip.y + s * .043 },
      { x: hip.x + side * ww * .69, y: hip.y + s * .043 },
      { x: shoulder.x + side * hw * .78, y: shoulder.y + s * .15 },
    ], kit.panel);
    segment(ctx, strap, armhole, kit.piping, Math.max(.6, s * .018));
  }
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
  // Let the lettering turn out of sight with the chest. Centered numerals
  // read as a rear view even when a corner shooter has turned into profile.
  const lettering = cs * (front ? 1 : -1) * s * .095;
  const chest = point(0.065, 0, 1.405);
  if (s > 20 && view > .30) {
    const wordSize = Math.max(3.5, s * .114);
    ctx.font = "700 " + wordSize + "px Score,Arial,sans-serif";
    ctx.fillStyle = kit.number;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const word = front ? kit.word : (p.name || "").split(" ").at(-1).toUpperCase();
    ctx.fillText(word, chest.x + lettering, chest.y, hw * 1.72 * view);
  }
  const num = point(0.07, 0, 1.24);
  if (s > 12 && view > .29) {
    ctx.save();
    ctx.translate(num.x + lettering, num.y);
    ctx.scale(.19 + .79 * view, 1);
    ctx.font = "700 " + Math.max(4, s * .278) + "px Score,Arial,sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    if (s > 34) {
      ctx.fillStyle = kit.panel;
      ctx.fillText(String(p.number ?? ""), s * .012, s * .012);
    }
    ctx.fillStyle = kit.number;
    ctx.fillText(String(p.number ?? ""), 0, 0);
    ctx.restore();
  }
  arm(arms[1]);
  const neck = point(0.082, 0, 1.63);
  limb(collar, neck, 0.13, 0.129, shade);
  const head = point(0.08, sleeping ? 0.16 * shootingSide : 0, sleeping ? 1.72 : 1.77),
    hr = s * .147;
  const faceAngle = Math.round(Math.acos(clamp(sn, -1, 1)) * 4 / Math.PI);
  ctx.save();
  ctx.translate(head.x,head.y);
  if (cs < 0) ctx.scale(-1, 1);
  if (outro) ctx.rotate(outro.tilt || 0);
  ctx.drawImage(headSprite(key, faceAngle, p.appearance), -hr * 1.5, -hr * 1.82, hr * 3, hr * 3.56);
  if (outro && faceAngle < 3 && hr > 11) {
    const lip = [-.09, .19, .47][faceAngle] * hr;
    if (outro.smile) {
      ctx.beginPath();
      ctx.moveTo(lip - hr * .32, hr * .52);
      ctx.quadraticCurveTo(lip, hr * .64, lip + hr * .25, hr * .53);
      ctx.quadraticCurveTo(lip + hr * .04, hr * .8, lip - hr * .32, hr * .52);
      ctx.fillStyle = "#fff5e8";
      ctx.fill();
    } else if (outro.argue) {
      ellipse(ctx, lip, hr * .59, hr * .21, hr * (.045 + outro.argue * outro.gesture * .12), "#301a24");
    }
  }
  ctx.restore();
  return { x: head.x, y: head.y - hr * 1.52, hr, p };
}

// Nearest athletes keep their natural marker positions. Teammates converging in
// the paint can move slightly apart on screen without losing their head anchor.
const badgeOffsets = [[0, 0], [-1.8, -.5], [1.8, -.5], [0, -1.6], [-2.5, -1.7], [2.5, -1.7], [0, -3.1]];
function drawRoleBadges(ctx, anchors, paths, roles, state, P, dir, w, h) {
  const rim = P(dir * 12.4, 3.05, 0);
  const avoid = [{ x: rim.x, y: rim.y, radius: Math.max(12, rim.scale * .32) }];
  if (state.ball) {
    const ball = P(state.ball.x, state.ball.y, state.ball.z);
    avoid.push({ x: ball.x, y: ball.y, radius: Math.max(5, ball.scale * BALL_RADIUS) });
  }
  for (const head of anchors) {
    avoid.push({ x: head.x, y: head.y + head.hr * 1.4, radius: Math.max(4, head.hr * 1.32) });
    avoid.push({ x: head.x, y: head.y + head.hr * 4.4, radius: head.hr * 1.88 });
  }
  for (let i = anchors.length - 1; i >= 0; i--) {
    const { x: headX, y: headY, hr, p } = anchors[i];
    if (headX < 0 || headX > w || headY < 0 || headY > h) continue;
    const radius = clamp(hr * .71 + 4.7, 7.5, 10);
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
    if (shifted) segment(ctx, { x, y }, { x: headX, y: headY - 1 }, "#101730b3", 1.05);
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
      stripe: "#ffae80",
      panel: tint(homeKit, -0.48),
      highlight: tint(homeKit, .31),
      fold: tint(homeKit,-.19),
      sleeve: ink,
      shoulderBand: false,
    },
    {
      word: away.short || away.name,
      jersey: paper,
      number: ink,
      piping: ink,
      stripe: "#c96947",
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
  const height = clamp((ball.y - BALL_RADIUS) / 1.6, 0, 1);
  ellipse(ctx, g.x + r * height * .72, g.y + r * height * .33,
    r * (.82 + height * .4), r * .37, height < .18 ? "#30132a72" : "#30132a37");
  ctx.save();
  ctx.translate(p.x, p.y);
  const fill = ctx.createRadialGradient(-r * 0.42, -r * 0.45, r * 0.02, 0, 0, r * 1.06);
  fill.addColorStop(0, "#ffbd70");
  fill.addColorStop(0.32, "#ff783b");
  fill.addColorStop(0.7, "#e8591c");
  fill.addColorStop(1, "#7e311d");
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = "#68351f";
  ctx.lineWidth = Math.max(0.5, r * 0.11);
  ctx.stroke();
  ctx.clip();
  // Seams turn with the dribble, while the highlight stays under the lamp.
  ctx.rotate((ball.x + ball.z) * .55 + (ball.holder ? (ball.y - 1) * .84 : 0));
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
  ctx.fillStyle = cue.ready ? "#293d94ed" : "rgba(7, 11, 30, .81)";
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
  ctx.fillStyle = cue.ready ? "#c5d3ff" : RIMWAKE.ink;
  ctx.fillRect(finalX - labelWidth / 2, labelY - 9, labelWidth, 18);
  ctx.fillStyle = cue.ready ? RIMWAKE.ink : ink;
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
  ctx.font = "700 " + fontSize + "px Score,Arial,sans-serif";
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
// Each make leaves a stamped wake on that patch of hardwood. Project the
// stamp onto the floor using the local axes of the current camera, including
// the roaming sideline angle. These marks never change the shot simulation.
function paintClearedShots(ctx, P, shots, time, still) {
  for (const shot of shots) {
    if (!shot.made || !shot.spot) continue;
    const [x, z] = shot.spot;
    const center = P(x, 0, z);
    if (center.depth < 3) continue;
    const across = P(x, 0, z + 0.5);
    const down = P(x - 0.5, 0, z);
    ctx.save();
    ctx.transform(
      across.x - center.x, across.y - center.y,
      down.x - center.x, down.y - center.y, center.x, center.y,
    );
    const pulse = still || shot !== shots.at(-1) ? 0 : Math.max(0, 1 - time / .68);
    ctx.globalAlpha = .83;
    ctx.fillStyle = "#222648";
    ctx.strokeStyle = "#ff8748";
    ctx.lineWidth = .13;
    ctx.beginPath();
    ctx.arc(0, 0, .99, 0, TAU);
    ctx.fill();
    ctx.stroke();
    if (pulse) {
      ctx.globalAlpha = pulse * .75;
      ctx.beginPath();
      ctx.arc(0, 0, 1.1 + 1.55 * (1 - pulse), 0, TAU);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    drawWake(ctx, 0, 0, 1.93, "#ffb278");
    ctx.restore();
  }
}

function selection(ctx, P, p, attract) {
  const g = P(p.x, 0, p.z),
    w = Math.max(8, g.scale * 0.58),
    h = w * 0.46;
  ctx.beginPath();
  ctx.ellipse(g.x, g.y, w, h, 0, -.17, Math.PI + .17);
  ctx.strokeStyle = RIMWAKE.ink;
  ctx.lineWidth = Math.max(2.8, w * .119);
  ctx.stroke();
  ctx.strokeStyle = "#c7d8ff";
  ctx.lineWidth = Math.max(1.5, w * .063);
  ctx.stroke();
  if (attract) return;
  const name = String(p.name || "")
    .trim()
    .split(/\s+/)
    .pop()
    ?.toUpperCase();
  if (!name) return;
  const fs = clamp(g.scale * .26, 10, 14);
  ctx.font = "700 " + fs + "px Score,Arial,sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  const tw = ctx.measureText(name).width + 16,
    y = g.y + h + 3;
  ctx.fillStyle = "#0b1020ec";
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(g.x - tw / 2, y, tw, fs + 5, 5);
  else ctx.rect(g.x - tw / 2, y, tw, fs + 5);
  ctx.fill();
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
  ctx.font = "700 " + size + "px Score,Arial,sans-serif";
  sides.forEach((target, side) => {
    if (!target) return;
    const x = side ? width - 11 : 11,
      sign = side ? 1 : -1,
      y = clamp(target.pos.y, height * 0.18, height * 0.68);
    ctx.fillStyle = "#0b1020d9";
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

// Last Look stops the simulation at the scoring decision. Complete the
// landing in the render pass without running extra ticks or changing a replay.
function landPlayer(p, age) {
  const t = clamp(age / .31, 0, 1);
  const actionTimer = Math.max(0, p.actionTimer - age);
  return {
    ...p,
    actionTimer,
    anim: actionTimer > 0 ? p.anim : "idle",
    moving: p.moving * (1 - t),
    phase: p.phase + p.moving * .775 * (t - .5 * t * t),
    jump: p.jump * (1 - t * t),
  };
}

export function presentationBall(state, time, floorContact = false) {
  const { ball, phase, events } = state;
  if (ball && phase === "lastLookResult") {
    const event = state.lastEvent;
    if (!event || !["score", "miss", "block"].includes(event.type) || time <= event.time) return ball;
    const t = time - event.time;
    const make = event.type === "score";
    const iron = event.type === "miss" && !event.airball && Math.hypot(ball.x - 12.4, ball.z) < .5;
    const rise = make ? -1.3 : iron ? 1.35 : -2.35;
    const height = Math.max(0, ball.y - BALL_RADIUS);
    const impact = (rise + Math.sqrt(rise * rise + 19.6 * height)) / 9.8;
    const bounce = Math.max(0, t - impact);
    const drop = height + rise * t - 4.9 * t * t;
    // A rim-out kicks away from the cylinder. A make clears the nylon before
    // its first contact with the floor. An airball falls from its actual miss.
    const side = ball.z < 0 ? -1 : 1;
    return {
      ...ball,
      x: ball.x + (make ? -.52 * bounce : iron ? -1.8 * t : .48 * t),
      z: ball.z + side * (make ? .48 * bounce : iron ? 1.12 * t : .24 * t),
      y: BALL_RADIUS + Math.max(0, drop, bounce * (3.25 - 4.9 * bounce)),
    };
  }
  // A buzzer make skips the inbound that normally advances the net drop.
  // Use the scoring tick, even after the celebration fades, so the ball
  // stays on the floor for the entire break without changing the replay.
  if (ball && (phase === "final" || phase === "period")) {
    const horn = events?.at(-1), score = events?.at(-2);
    if (horn?.type === phase && score?.type === "score" && score.time === horn.time && time >= score.time) {
      const age = time - score.time;
      return { ...ball, y: Math.max(.13, 3.05 - 1.3 * age - 4.9 * age ** 2) };
    }
  }
  // Give the handler and ball the contact pose on the audible frame even
  // if a phone or peer skipped the tick at the bottom of a dribble.
  return floorContact ? { ...ball, y: BALL_RADIUS } : ball;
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
  let wall = null, wallVenue = "", skyline = null;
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
    const ball = presentationBall(state, time, options.floorContact);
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
    const postgame = scene?.kind === "postgame";
    if (scene) state = postgame ? postgamePose(state, scene) : entrancePose(state, scene);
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
    const rooftop = !scene && (venue === "Rooftop" || state.openCourt);
    if (rooftop && !skyline) {
      skyline = new Image();
      skyline.src = "media/skyline.webp";
    }
    if (!rooftop && (!wall || venue !== wallVenue)) {
      wall = makeEndWall(venue);
      wallVenue = venue;
    }
    const key = (home.short || home.name) + "/" + (away.short || away.name);
    if (key !== kitKey) {
      kits = teamKits(home, away);
      kitKey = key;
    }
    const optionsForView = {
      scene, attract, time, ball, reducedMotion, releaseTarget, rooftop,
      clearedShots: options.clearedShots, lastLook: options.lastLook,
    };
    const mainCut = cut?.inset ? null : cut;
    const P = postgame ? postgameCamera(w, h, scene)
      : scene ? broadcastCamera(w, h, scene)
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
      ctx.fillStyle = "#0b1020ed";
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
    const { scene, attract, time, ball, reducedMotion, releaseTarget, rooftop } = view;
    const dir = P.direction;
    const postgame = scene?.kind === "postgame";
    if (postgame) {
      paintHighlightCourt(ctx, P, w, h, floor, wall, null, scene.age);
      paintPostgameCrowd(ctx, P, w, scene);
    } else if (scene) paintBroadcastCourt(ctx, P, w, h, scene, wall);
    else if (cut) paintHighlightCourt(ctx, P, w, h, floor, wall, cut, time, rooftop ? skyline : null);
    else paintScenery(ctx, P, w, h, floor, wall, rooftop ? skyline : null, view.lastLook?.need === 3);
    const settled = state.phase === "lastLookResult";
    const scored = recentScore(state, settled ? state.elapsed : time);
    const age = scored ? time - scored.time : 1;
    if (scored && !scene && !cut && !rooftop && !reducedMotion &&
        (!view.lastLook || view.lastLook.won)) {
      cheer(ctx, P, w, age, view.lastLook?.won);
    }
    if (view.clearedShots) paintClearedShots(ctx, P, view.clearedShots, time, reducedMotion);
    const players = (state.players || [])
      .filter((p) => !state.practiceShooterId || p.id === state.practiceShooterId)
      .map((p) => ({
        p: settled ? landPlayer(p, time - state.elapsed) : p,
        pos: P(p.x, 0, p.z),
      }))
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
      if (s > 38 && (!scene || postgame)) {
        // A faint wash of uniform color falls on the varnish below the feet.
        // Project the reflection in court space so it follows the low camera.
        const reflected = P(p.x, -1.18 - (p.jump || 0), p.z);
        const sheen = ctx.createLinearGradient(pos.x, pos.y, reflected.x, reflected.y);
        sheen.addColorStop(0, p.team ? "#fcfcff2d" : "#3646a821");
        sheen.addColorStop(1, p.team ? "#fcfcff00" : "#3646a800");
        ellipse(ctx, (pos.x + reflected.x) * .5, (pos.y + reflected.y) * .5,
          s * .28, Math.abs(reflected.y - pos.y) * .53, sheen);
      }
      ellipse(
        ctx,
        pos.x + s * 0.05,
        pos.y + s * 0.015,
        s * 0.4,
        s * 0.125,
        "rgba(17,19,46,.20)",
        -0.05,
      );
      ellipse(ctx, pos.x, pos.y, s * .25 * lightness, s * .073 * lightness, "rgba(13,14,33,.28)");
    }
    const selected = players.find((o) => o.p.id === state.controlled)?.p;
    if (selected && !scene && !cut && !settled) selection(ctx, P, selected, attract);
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
    const handler = !scene && state.phase === "live" && ball?.holder
      ? state.players?.find((p) => p.id === ball.holder)
      : null;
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
          handler,
        );
        if (!attract && !scene && !cut && !settled) anchors.push(head);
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
