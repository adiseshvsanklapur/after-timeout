import { drawWake, RIMWAKE } from "./mark.js";

const LANE = "#2b4866";
const INK = "#344151";
const CHALK = RIMWAKE.paper;
const LEDGE = RIMWAKE.ink;
const LATERAL_EXTENT = 9;
const LENGTH_EXTENT = 16;
const PX_PER_METRE = 48;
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
  paintAsh(c);
  for (const sign of [-1, 1]) {
    c.save();
    if (sign === 1) c.rotate(Math.PI);
    paintEnd(c);
    c.restore();
  }
  c.strokeStyle = INK;
  c.lineWidth = 0.052;
  c.strokeRect(-7.47, -13.97, 14.94, 27.94);
  c.beginPath();
  c.moveTo(-7.47, 0);
  c.lineTo(7.47, 0);
  c.stroke();

  c.fillStyle = LANE;
  c.beginPath();
  c.arc(0, 0, 1.8, 0, Math.PI * 2);
  c.fill();
  c.strokeStyle = CHALK;
  c.lineWidth = 0.055;
  c.stroke();
  drawWake(c, 0, 0, 3.4, RIMWAKE.accent);

  master = canvas;
  return master;
}

// Restrained planks stay visible when moving without swimming or high frequency grain.
function paintAsh(c) {
  const tones = ["#c5c0ac", "#c8c3ae", "#c4bfaa", "#c7c2af", "#c2beab", "#cbc6b2"];
  let seed = 81;
  const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  c.save();
  c.beginPath();
  c.rect(-7.5, -14, 15, 28);
  c.clip();
  c.fillStyle = tones[0];
  c.fillRect(-7.5, -14, 15, 28);
  for (let col = 0; col < 55; col++) {
    const z = -7.5 + col * 0.275;
    for (let along = -17 + random(); along < 14; ) {
      const length = 1.55 + random() * 2.3;
      c.fillStyle = tones[Math.floor(random() * tones.length)];
      c.fillRect(z, along, 0.278, length + 0.02);
      c.fillStyle = "rgba(56,49,38,.16)";
      c.fillRect(z, along, 0.012, length);
      c.fillRect(z, along, 0.275, 0.012);
      if (random() < 0.55) {
        c.fillStyle = "rgba(117,102,73,.13)";
        c.fillRect(z + 0.08 + random() * 0.13, along + 0.09, 0.012, length * 0.73);
      }
      along += length;
    }
  }
  c.restore();
}

function paintEnd(c) {
  const hoop = -12.4;
  const radius = 6.75;
  const corner = 6.6;
  const a = Math.acos(corner / radius);
  const join = hoop + Math.sqrt(radius ** 2 - corner ** 2);
  c.fillStyle = LANE;
  c.fillRect(-2.45, -14, 4.9, 5.8);
  // Chalk on graphite. Charcoal on ash. The illumination can stay neutral
  // while the boundary, arc, semicircle and key keep separate luminance.
  c.lineWidth = 0.056;
  c.strokeStyle = CHALK;
  c.strokeRect(-2.42, -13.97, 4.84, 5.77);
  c.beginPath();
  c.arc(0, hoop, 1.24, 0, Math.PI);
  c.stroke();
  c.save();
  c.setLineDash([0.22, 0.18]);
  c.beginPath();
  c.arc(0, -8.2, 1.8, Math.PI, Math.PI * 2);
  c.stroke();
  c.restore();
  c.strokeStyle = INK;
  c.beginPath();
  c.arc(0, -8.2, 1.8, 0, Math.PI);
  c.stroke();
  for (const side of [-1, 1]) {
    for (const distance of [9.15, 10.05, 10.95, 11.85]) {
      c.beginPath();
      c.moveTo(side * 2.45, -distance);
      c.lineTo(side * 2.62, -distance);
      c.stroke();
    }
  }
  c.beginPath();
  c.moveTo(corner, -14);
  c.lineTo(corner, join);
  c.arc(0, hoop, radius, a, Math.PI - a);
  c.lineTo(-corner, -14);
  c.stroke();

  // Each baseline wordmark faces its own approach. Visible once from the
  // ball-handler camera, with enough clearance around the hoop stanchion.
  c.save();
  c.translate(-3.72, -14.67);
  c.scale(1 / 96, 1 / 96);
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.font = '800 italic 38px Broadcast, "Arial Narrow", sans-serif';
  c.fillStyle = CHALK;
  c.fillText("RIMWAKE", 0, 0);
  c.restore();
}
