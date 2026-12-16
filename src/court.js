import { drawWake, RIMWAKE } from "./mark.js";

const LANE = "#687c87";
const INK = "#434b4d";
const CHALK = RIMWAKE.paper;
const LEDGE = RIMWAKE.ink;
const LATERAL_EXTENT = 9;
const LENGTH_EXTENT = 16;
const PX_PER_METRE = 64;
let master;

/**
 * A single neutral floor shared by every fixture. Texture coordinates run
 * left-to-right from z=-9 to +9 and top-to-bottom from x=+16 to -16 metres.
 */
export function createCourtTexture() {
  if (master) return master;
  const canvas = document.createElement("canvas");
  canvas.width = 2 * LATERAL_EXTENT * PX_PER_METRE;
  canvas.height = 2 * LENGTH_EXTENT * PX_PER_METRE;
  const c = canvas.getContext("2d", { alpha: false });
  c.scale(PX_PER_METRE, PX_PER_METRE);
  c.translate(LATERAL_EXTENT, LENGTH_EXTENT);
  c.fillStyle = LEDGE;
  c.fillRect(-9, -16, 18, 32);
  paintParquet(c);
  c.fillStyle = LEDGE;
  c.beginPath();
  c.arc(0, 0, 1.8, 0, Math.PI * 2);
  c.fill();
  drawWake(c, 0, 0, 3.4, RIMWAKE.accent);
  for (const angle of [0, Math.PI]) {
    c.save();
    c.rotate(angle);
    paintEnd(c);
    c.restore();
  }

  master = canvas;
  return master;
}

// Basket-weave blocks alternate the direction of five maple strips. Both the
// timber and the painted inlays are baked once, outside the rendering loop.
function paintParquet(c) {
  const light = ["#bfbdb4", "#c2bfb8", "#c0bdb6", "#bdbbb4", "#bfbdb7"];
  const dark = ["#b9b7af", "#bebcb5", "#bcbab3", "#b8b7b0", "#bcbab4"];
  const tile = .94;
  const strip = tile / 5;
  let state = 81;
  const random = () => (state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 4294967296;
  c.save();
  c.beginPath();
  c.rect(-7.5,-14,15,28);
  c.clip();
  // Antialiased edges between rotated strips should reveal timber.
  c.fillStyle = "#bfbbb2";
  c.fillRect(-7.5, -14, 15, 28);
  for (let row = 0; row < Math.ceil(28 / tile); row++) {
    for (let col = 0; col < Math.ceil(15 / tile); col++) {
      const cross = (row + col) % 2;
      const colors = cross ? dark : light;
      c.save();
      c.translate(-7.5 + (col + .5) * tile, -14 + (row + .5) * tile);
      if (cross) c.rotate(Math.PI / 2);
      for (let plank = 0; plank < 5; plank++) {
        const y = -tile / 2 + plank * strip;
        c.fillStyle = colors[Math.floor(random() * colors.length)];
        c.fillRect(-tile / 2, y, tile + .012, strip + .012);
        c.fillStyle = "rgba(67,69,70,.11)";
        c.fillRect(-tile / 2,y,tile,.012);
        const start = random() * .45;
        c.fillRect(-tile * .48 + start * .5, y + .06 + random() * .06, tile * (.35 + random() * .35), .009);
      }
      c.restore();
    }
  }
  c.restore();
}

function paintEnd(c) {
  c.fillStyle = LANE;
  c.fillRect(-2.45, -14, 4.9, 5.8);
  c.fillStyle = "#596c77";
  for (const side of [-1, 1]) {
    const edge = side < 0 ? -2.43 : 2.3;
    c.fillRect(edge, -13.94, .13, 5.7);
  }
  // The boundary apron carries the same double stripe as the home uniform.
  c.fillStyle = RIMWAKE.accent;
  c.fillRect(-7.5, -14.18, 15, .075);
  c.fillStyle = LANE;
  c.fillRect(-7.5, -14.32, 15, .055);
  drawWake(c, 4.2, -14.72, 1.04, RIMWAKE.accent);
  // Each baseline wordmark faces its own approach. Visible once from the
  // ball-handler camera, with enough clearance around the hoop stanchion.
  c.save();
  c.translate(-3.72, -14.67);
  c.scale(1 / 96, 1 / 96);
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.font = '800 italic 52px Broadcast, "Arial Narrow", sans-serif';
  c.fillStyle = CHALK;
  c.fillText("RIMWAKE", 0, 0);
  c.restore();
}

// Keep regulation lines as narrow ribbons in court coordinates. Projecting both
// edges gives the near and far ends the right thickness at any screen density.
// The wood can stay a texture without introducing stair steps in the three arc.
const paintLines = [];
function line(color, z0, x0, z1, x1) {
  const half = 0.028 / Math.hypot(z1 - z0, x1 - x0);
  const dz = (x1 - x0) * half;
  const dx = (z0 - z1) * half;
  paintLines.push({
    color,
    points: [
      [z0 + dz, x0 + dx],
      [z1 + dz, x1 + dx],
      [z1 - dz, x1 - dx],
      [z0 - dz, x0 - dx],
    ],
  });
}
function arc(color, x, sign, radius, from, to) {
  const steps = Math.ceil((to - from) * Math.sqrt(radius) * 10);
  const points = [];
  for (const side of [1, -1]) {
    const r = radius + side * 0.028;
    for (let i = 0; i <= steps; i++) {
      const t = side === 1 ? i / steps : 1 - i / steps;
      const a = from + (to - from) * t;
      points.push([r * Math.cos(a), x + sign * r * Math.sin(a)]);
    }
  }
  paintLines.push({ color, points });
}
for (const sign of [-1, 1]) {
  const hoop = sign * 12.4;
  const baseline = sign * 13.97;
  const elbow = sign * 8.2;
  const a = Math.acos(6.6 / 6.75);
  const corner = hoop - sign * Math.sqrt(6.75 ** 2 - 6.6 ** 2);
  line(INK, -7.47, baseline, 7.47, baseline);
  line(INK, sign * 7.47, -13.97, sign * 7.47, 13.97);
  line(CHALK, -2.42, elbow, 2.42, elbow);
  for (const side of [-1, 1]) {
    line(CHALK, side * 2.42, baseline, side * 2.42, elbow);
    line(INK, side * 6.6, baseline, side * 6.6, corner);
    for (const at of [9.15, 10.05, 10.95, 11.85])
      line(INK, side * 2.45, sign * at, side * 2.62, sign * at);
  }
  arc(INK, hoop, -sign, 6.75, a, Math.PI - a);
  arc(CHALK, hoop, -sign, 1.24, 0, Math.PI);
  arc(INK, elbow, -sign, 1.8, 0, Math.PI);
  for (let distance = 0; distance < Math.PI * 1.8; distance += 0.4)
    arc(CHALK, elbow, sign, 1.8, distance / 1.8, Math.min(Math.PI, (distance + 0.22) / 1.8));
}
line(INK, -7.47, 0, -1.8, 0);
line(INK, 1.8, 0, 7.47, 0);
arc(CHALK, 0, 1, 1.8, 0, Math.PI * 2);

export function drawCourtLines(ctx, project) {
  // The visible floor ends well before the near plane. Clip ribbons that cross
  // it so a line behind the camera can never fold back onto the playing field.
  for (const { color, points } of paintLines) {
    ctx.beginPath();
    let [lastZ, lastX] = points.at(-1);
    let lastDepth = project(lastX, 0, lastZ).depth;
    for (const [z, x] of points) {
      const p = project(x, 0, z);
      if ((p.depth >= 1) !== (lastDepth >= 1)) {
        const t = (1 - lastDepth) / (p.depth - lastDepth);
        const edge = project(lastX + t * (x - lastX), 0, lastZ + t * (z - lastZ));
        ctx.lineTo(edge.x, edge.y);
      }
      if (p.depth >= 1) ctx.lineTo(p.x, p.y);
      lastX = x;
      lastZ = z;
      lastDepth = p.depth;
    }
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  }
}
