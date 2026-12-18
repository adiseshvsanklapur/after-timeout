import { drawWake, RIMWAKE } from "./mark.js";

const LANE = "#364b99";
const COPPER = "#ffa876";
const INK = "#262037";
const CHALK = RIMWAKE.paper;
const LEDGE = "#10172f";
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
  c.strokeStyle = COPPER;
  c.lineWidth = .055;
  c.beginPath();
  c.arc(0, 0, 1.66, 0, Math.PI * 2);
  c.stroke();
  drawWake(c, 0, 0, 3.34, CHALK);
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
  const maple = ["#bb7952", "#c9885b", "#cc8656", "#d79765", "#c38057", "#c48158"];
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
  c.fillStyle = "rgba(255,224,173,.49)";
  c.beginPath();
  c.moveTo(6.6, -14);
  c.arc(0, -12.4, 6.75, angle, Math.PI - angle);
  c.lineTo(-6.6, -14);
  c.fill();

  // A fan of tapered inlays draws the eye toward midcourt. These low-
  // contrast wood tones stay well below the contrast of every playing line.
  for (const side of [-1, 1]) {
    c.save();
    c.scale(side, 1);
    c.beginPath();
    c.rect(0, -5.6, 7.45, 5.6);
    c.clip();
    for (let i = 0; i < 3; i++) {
      const shift = i * .52;
      c.beginPath();
      c.moveTo(1.45, -1.02);
      c.bezierCurveTo(3.18, -1.17, 5.27, -1.45-shift, 7.5, -3.94-shift);
      c.lineTo(7.5, -3.67-shift);
      c.bezierCurveTo(5.33, -1.19-shift, 3.42, -.82, 1.45, -.95);
      c.fillStyle = "#ffdbac3b";
      c.fill();
    }
    c.restore();
  }

  // A translucent wash in the key follows the natural boards below it.
  const paint = c.createLinearGradient(0, -14, 0, -8.2);
  paint.addColorStop(0, "#121c45");
  paint.addColorStop(.55, LANE);
  paint.addColorStop(1, "#4259a5");
  c.save();
  c.globalAlpha = .91;
  c.fillStyle = paint;
  // The separately projected side trim overlaps the texture by a handspan.
  c.fillRect(-2.36, -14, 4.72, 5.8);
  c.restore();
  // A quiet engraving between the free-throw and restricted arcs.
  drawWake(c, 0, -10.63, 1.44, "#c4cfff42");
  // Baseline apron. The interrupted stripes stay outside every official line.
  c.fillStyle = COPPER;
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
    c.fillStyle = i < 3 ? COPPER : LANE;
    c.fillRect(i * .32, -.31, .2, .62);
  }
  c.restore();
}

// Recessed edge shadow, broad pools of overhead light and the soft reflection
// of the LED strips are baked into the same surface as the floor markings.
function varnish(c) {
  const sideLight = c.createLinearGradient(-9, 0, 9, 0);
  for (const [position, color] of [
    [0, "#060b2499"], [.1, "#0c123144"], [.31, "#fff3df1a"], [.5, "#fff5e20a"],
    [.69, "#fff3df18"], [.9, "#0c123144"], [1, "#060b2499"],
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
  // Broken evening light in the two varnished wings. The long reflection
  // changes shape naturally as it moves through the projection.
  for (const side of [-1, 1]) {
    c.save();
    c.scale(side, side);
    const edge = c.createLinearGradient(1.8, 0, 6.3, 0);
    edge.addColorStop(0, "#ffd1a300");
    edge.addColorStop(.45, "#fff6d436");
    edge.addColorStop(.72, "#ffe2b037");
    edge.addColorStop(1, "#ffdc9900");
    c.fillStyle = edge;
    c.fillRect(1.8, -14, 4.5, 28);
    for (let i = 0; i < 137; i++) {
      c.fillStyle = i % 4 === 0 ? "#ffdca80d" : "#fffadc16";
      c.fillRect(2.4 + (i * 3.72) % 1.8, -14 + 28 * i / 137, .54 + (i * .346) % 1.34, .125);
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
function line(color, z0, x0, z1, x1, width = .056, guide = false) {
  const half = width * 0.5 / Math.hypot(z1 - z0, x1 - x0);
  const dz = (x1 - x0) * half;
  const dx = (z0 - z1) * half;
  paintLines.push({
    color, guide,
    points: [
      [z0 + dz, x0 + dx],
      [z1 + dz, x1 + dx],
      [z1 - dz, x1 - dx],
      [z0 - dz, x0 - dx],
    ],
  });
}
function arc(color, x, sign, radius, from, to, width = .056, guide = false) {
  const steps = Math.ceil((to - from) * Math.sqrt(radius) * 10);
  const points = [];
  for (const side of [1, -1]) {
    const r = radius + side * width * .5;
    for (let i = 0; i <= steps; i++) {
      const t = side === 1 ? i / steps : 1 - i / steps;
      const a = from + (to - from) * t;
      points.push([r * Math.cos(a), x + sign * r * Math.sin(a)]);
    }
  }
  paintLines.push({ color, guide, points });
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
  line(COPPER, sign * 7.62, -14.16, sign * 7.62, 14.16, .08);
  line(LANE, sign * 7.78, -14.29, sign * 7.78, 14.29, .04);
  line(INK, sign * 7.47, -13.97, sign * 7.47, 13.97);
  line(CHALK, -2.42, elbow, 2.42, elbow);
  for (const side of [-1, 1]) {
    line("#182455", side * 2.365, baseline, side * 2.365, elbow, .22);
    line(COPPER, side * 2.25, baseline, side * 2.25, elbow, .035);
    line(CHALK, side * 2.42, baseline, side * 2.42, elbow);
    line(INK, side * 6.6, baseline, side * 6.6, corner);
    for (const at of [9.15, 10.05, 10.95, 11.85])
      line(INK, side * 2.45, sign * at, side * 2.62, sign * at);
  }
  arc(INK, hoop, -sign, 6.75, a, Math.PI - a);
  // Only Last Look possessions that require a three light the attacking arc.
  // Both layers share the exact corner/arc endpoints of the regulation line.
  if (sign === 1) {
    for (const [ink, width] of [[INK, .144], ["#fff6c4", .078]]) {
      arc(ink, hoop, -sign, 6.75, a, Math.PI - a, width, true);
      for (const z of [-6.6, 6.6]) line(ink, z, baseline, z, corner, width, true);
    }
  }
  arc(CHALK, hoop, -sign, 1.24, 0, Math.PI);
  arc(INK, elbow, -sign, 1.8, 0, Math.PI);
  for (let distance = 0; distance < Math.PI * 1.8; distance += 0.4)
    arc(CHALK, elbow, sign, 1.8, distance / 1.8, Math.min(Math.PI, (distance + 0.22) / 1.8));
}
line(INK, -7.47, 0, -1.8, 0);
line(INK, 1.8, 0, 7.47, 0);
arc(CHALK, 0, 1, 1.8, 0, Math.PI * 2);

export function drawCourtLines(ctx, project, needThree = false) {
  // The visible floor ends well before the near plane. Clip ribbons that cross
  // it so a line behind the camera can never fold back onto the playing field.
  for (const { color, guide, points } of paintLines) {
    if (guide && !needThree) continue;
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
