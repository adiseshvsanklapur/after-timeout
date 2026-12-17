import { drawWake, RIMWAKE } from "./mark.js";

const LANE = "#6679d2";
const INK = "#25263d";
const CHALK = RIMWAKE.paper;
const LEDGE = "#171d3b";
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
  c.strokeStyle = "#798afa";
  c.lineWidth = .055;
  c.beginPath();
  c.arc(0, 0, 1.59, 0, Math.PI * 2);
  c.stroke();
  drawWake(c, 0, 0, 3.65, CHALK);
  for (const angle of [0, Math.PI]) {
    c.save();
    c.rotate(angle);
    paintEnd(c);
    c.restore();
  }

  varnish(c);
  master = canvas;
  return master;
}

// Draw the maple and its grain in metres. Staggered ends keep the direction
// of play clear and the seeded grain stays still on camera cuts.
function paintParquet(c) {
  const maple = ["#d7af87", "#dbb68e", "#e1be97", "#e5c49c", "#dfb791", "#d5b089"];
  let state = 81;
  const random = () => (state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 4294967296;
  c.save();
  c.beginPath();
  c.rect(-7.67, -14, 15.34, 28);
  c.clip();
  c.fillStyle = "#b08b6e";
  c.fillRect(-7.67, -14, 15.34, 28);
  const width = 28 / 137;
  c.rotate(Math.PI / 2);
  for (let i = 0; i < 137; i++) {
    const x = i * width - 14;
    for (let y = -7.67 - random() * 2.4; y < 7.67;) {
      const length = 1.1 + random() * 1.9;
      c.fillStyle = maple[Math.floor(random() * maple.length)];
      c.fillRect(x, y, width + .008, length);
      c.fillStyle = "rgba(255,245,218,.23)";
      c.fillRect(x, y, .014, length);
      c.fillStyle = "rgba(99,60,43,.20)";
      c.fillRect(x + width - .01, y, .01, length);
      c.fillRect(x, y, width, .012);
      for (let j = 0; j < 4; j++) {
        const grain = x + (.14 + .72 * random()) * width;
        c.beginPath();
        c.moveTo(grain, y + .04);
        c.quadraticCurveTo(grain + .07 * (random() - .5), y + length * .4, grain, y + length * .95);
        c.strokeStyle = j % 2 ? "rgba(116,55,43,.1)" : "rgba(255,242,215,.27)";
        c.lineWidth = .009 + random() * .012;
        c.stroke();
      }
      y += length;
    }
  }
  c.restore();
}

function paintEnd(c) {
  // A lighter stain follows the exact short corner and arc from the rules.
  const angle = Math.acos(6.6 / 6.75);
  c.fillStyle = "rgba(255,241,214,.25)";
  c.beginPath();
  c.moveTo(6.6, -14);
  c.arc(0, -12.4, 6.75, angle, Math.PI - angle);
  c.lineTo(-6.6, -14);
  c.fill();

  // A translucent wash in the key follows the natural boards below it.
  const paint = c.createLinearGradient(0, -14, 0, -8.2);
  paint.addColorStop(0, "#344783");
  paint.addColorStop(.55, LANE);
  paint.addColorStop(1, "#6377ce");
  c.save();
  c.globalAlpha = .92;
  c.fillStyle = paint;
  // The separately projected side trim overlaps the texture by a handspan.
  c.fillRect(-2.36, -14, 4.72, 5.8);
  c.restore();
  // Baseline apron. The interrupted stripes stay outside every official line.
  c.fillStyle = RIMWAKE.accent;
  c.fillRect(-7.5, -14.16, 15, .08);
  c.fillStyle = LANE;
  c.fillRect(-7.5, -14.29, 15, .04);
  c.save();
  c.translate(-3.68, -14.91);
  c.scale(.01, .01);
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.font = 'italic 800 88px Broadcast, "Arial Narrow", sans-serif';
  c.fillStyle = CHALK;
  c.fillText("RIMWAKE", 0, 0, 440);
  c.restore();
  drawWake(c, 3.2, -14.94, 1.6, CHALK);
  c.save();
  c.transform(1, 0, -.32, 1, 4.2, -14.94);
  for (let i = 0; i < 8; i++) {
    c.fillStyle = i < 3 ? RIMWAKE.accent : LANE;
    c.fillRect(i * .32, -.31, .2, .62);
  }
  c.restore();
}

// Recessed edge shadow, broad pools of overhead light and the soft reflection
// of the LED strips are baked into the same surface as the floor markings.
function varnish(c) {
  const sideLight = c.createLinearGradient(-9, 0, 9, 0);
  for (const [position, color] of [
    [0, "#060b2499"], [.1, "#0c12312e"], [.31, "#fff3df14"], [.5, "#fff5e20a"],
    [.69, "#fff3df14"], [.9, "#0c12312e"], [1, "#060b2499"],
  ]) sideLight.addColorStop(position, color);
  c.fillStyle = sideLight;
  c.fillRect(-9, -16, 18, 32);
  for (const x of [-5.1, 0, 5.1]) {
    c.save();
    c.translate(x, 0);
    c.scale(.9, 3.6);
    for (const y of [-3.4, -.9, .9, 3.4]) {
      const glow = c.createRadialGradient(0, y, 0, 0, y, 1.65);
      glow.addColorStop(0, "rgba(243,248,255,.27)");
      glow.addColorStop(.52, "rgba(239,242,255,.1)");
      glow.addColorStop(1, "rgba(227,237,255,0)");
      c.fillStyle = glow;
      c.fillRect(-1.65, y - 1.65, 3.3, 3.3);
    }
    c.restore();
  }
  for (const sign of [-1, 1]) {
    const reflection = c.createLinearGradient(0, sign * 16, 0, sign * 12);
    reflection.addColorStop(0, "#030719ba");
    reflection.addColorStop(.35, "#6b82ff42");
    reflection.addColorStop(.52, "#20275222");
    reflection.addColorStop(1, "#13173d00");
    c.fillStyle = reflection;
    c.fillRect(-9, sign * 12, 18, sign * 4);
  }
}

// Keep regulation lines as narrow ribbons in court coordinates. Projecting both
// edges gives the near and far ends the right thickness at any screen density.
// The wood can stay a texture without introducing stair steps in the three arc.
const paintLines = [];
function line(color, z0, x0, z1, x1, width = .056) {
  const half = width * 0.5 / Math.hypot(z1 - z0, x1 - x0);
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
  // These longitudinal stripes sit in world space. Keeping them out of the
  // scanline texture preserves a sharp edge on steep wing approaches.
  line(LEDGE, sign * 7.76, -14, sign * 7.76, 14, .62);
  line(RIMWAKE.accent, sign * 7.62, -14.16, sign * 7.62, 14.16, .08);
  line(LANE, sign * 7.78, -14.29, sign * 7.78, 14.29, .04);
  line(INK, sign * 7.47, -13.97, sign * 7.47, 13.97);
  line(CHALK, -2.42, elbow, 2.42, elbow);
  for (const side of [-1, 1]) {
    line("#394897", side * 2.365, baseline, side * 2.365, elbow, .22);
    line("#9eafff", side * 2.25, baseline, side * 2.25, elbow, .035);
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
