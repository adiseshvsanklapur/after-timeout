import { careerFace, ellipse, headSprite, skinTones } from "./appearance.js";
import { RIMWAKE, drawWake } from "./mark.js";

const W = 480,
  H = 200;
const ease = (x) => x * x * (3 - 2 * x);
const teammate = { skin: 6, hair: 2, beard: 0 };
const captain = { skin: 1, hair: 3, beard: 1 };

function shape(c, color, points) {
  c.beginPath();
  for (const [x, y] of points) c.lineTo(x, y);
  c.closePath();
  c.fillStyle = color;
  c.fill();
}

function line(c, color, width, points) {
  c.beginPath();
  c.strokeStyle = color;
  c.lineWidth = width;
  c.lineCap = "round";
  c.lineJoin = "round";
  for (const [x, y] of points) c.lineTo(x, y);
  c.stroke();
}

function wash(c, top, bottom) {
  const gradient = c.createLinearGradient(0, 0, 0, H);
  gradient.addColorStop(0, top);
  gradient.addColorStop(1, bottom);
  c.fillStyle = gradient;
  c.fillRect(0, 0, W, H);
}

function person(c, x, y, scale, face, shirt, hand, { flip = false, back = false } = {}) {
  c.save();
  c.translate(x, y);
  c.scale(flip ? -scale : scale, scale);
  const skin = skinTones[face.skin];
  shape(c, shirt, [
    [-24, 60],
    [-20, 31],
    [-9, 24],
    [9, 24],
    [20, 30],
    [27, 60],
  ]);
  shape(c, skin, [
    [-6, 18],
    [6, 18],
    [7, 25],
    [1, 29],
    [-6, 25],
  ]);
  c.drawImage(headSprite(0, back ? 4 : 1, face), -17, -8, 34, 38);
  if (hand) {
    line(c, skin, 4, [[14, 33], [22, 42], hand]);
    ellipse(c, hand[0], hand[1], 3.6, 2.6, skin);
  }
  c.restore();
}

function dinner(c, t, face) {
  wash(c, "#18212d", "#353139");
  for (let i = 0; i < 12; i++) {
    const y = 22 + ((i * 31) % 43),
      x = i * 41;
    c.fillStyle = i % 2 ? "#121b26" : "#253240";
    c.fillRect(x, y, 37, 74 - y);
    for (let j = 0; j < 3; j++) {
      c.fillStyle = j % 2 ? "#7b8d99" : "#b3a07e";
      c.fillRect(x + 5 + j * 8, y + 6, 3, 2);
    }
  }
  for (const x of [70, 230, 392]) {
    line(c, "#10171c", 5, [
      [x, 0],
      [x, 75],
    ]);
    line(c, "#6c615d", 1, [
      [x + 24, 0],
      [x + 24, 22],
    ]);
    shape(c, "#c0a98c", [
      [x + 11, 30],
      [x + 19, 22],
      [x + 29, 22],
      [x + 37, 30],
    ]);
    ellipse(c, x + 24, 30, 12, 2, "#f6d3a1");
  }
  c.fillStyle = "#593e3f";
  c.fillRect(0, 79, W, 44);
  for (let x = 0; x < W; x += 22)
    line(c, "#48353a", 1, [
      [x, 82],
      [x, 119],
    ]);
  const reach = Math.sin(t * Math.PI);
  person(c, 119, 51, 1.38, captain, "#566570", [28, 42 - 6 * reach]);
  person(c, 242, 54 - 2 * reach, 1.25, teammate, "#697080", [18, 42]);
  person(c, 351, 46, 1.55, face, "#435868", [25, 45], { flip: true });
  shape(c, "#916e57", [
    [49, 128],
    [424, 128],
    [486, 184],
    [-5, 184],
  ]);
  shape(c, "#584139", [
    [-5, 184],
    [486, 184],
    [484, 200],
    [-5, 200],
  ]);
  for (const x of [107, 349]) {
    ellipse(c, x, 148, 25, 5, "#d5c8ac");
    ellipse(c, x, 147, 14, 3, "#b77746");
    line(c, "#cec3b6", 2, [
      [x - 28, 148],
      [x - 34, 157],
    ]);
  }
  const dishX = 191 + 34 * ease(t);
  ellipse(c, dishX, 143, 32, 6, "#50433c");
  ellipse(c, dishX, 140, 32, 6, "#d8cbb1");
  ellipse(c, dishX, 139, 24, 4, "#769475");
  line(c, skinTones[captain.skin], 6, [
    [143, 115],
    [154, 130],
    [dishX - 27, 139],
  ]);
  ellipse(c, 271, 149, 5, 2, "#45362d");
  c.fillStyle = "#b79972";
  c.fillRect(268, 138, 6, 11);
  ellipse(c, 271, 136, 2, 4, "#f6d2a1");
}

function party(c, t, face) {
  wash(c, "#151d30", "#243449");
  const beat = Math.sin(t * Math.PI * 5),
    sweep = Math.sin(t * Math.PI * 1.5);
  for (const [x, shift, hue] of [
    [64, 83, "#83abcc28"],
    [355, -61, "#a494d42e"],
  ]) {
    shape(c, hue, [
      [x, 9],
      [x + 8, 9],
      [x + shift + 80 + sweep * 26, 173],
      [x + shift - 30 + sweep * 26, 173],
    ]);
  }
  c.fillStyle = "#293746";
  c.fillRect(140, 45, 197, 73);
  for (let i = 0; i < 18; i++) {
    const height = 8 + 12 * (1 + Math.sin(i * 2 + t * 9));
    c.fillStyle = i % 2 ? "#9fb5c3" : "#708ca2";
    c.fillRect(149 + i * 10, 105 - height, 5, height);
  }
  for (const x of [52, 393]) {
    c.fillStyle = "#151b24";
    c.fillRect(x, 93, 38, 65);
    ellipse(c, x + 19, 111, 8, 8, "#485260");
    ellipse(c, x + 19, 138, 14, 14, "#44505d");
    ellipse(c, x + 19, 138, 6, 6, "#27313e");
  }
  person(c, 151 - beat * 3, 65 + beat * 3, 1.5, captain, "#495c6c", [31, 13 + beat * 5]);
  person(c, 258 + beat * 2, 61 - beat * 4, 1.68, face, "#59788b", [32, 16 - beat * 5]);
  person(c, 336 - beat * 2, 80 + beat * 4, 1.35, teammate, "#6d6c85", [29, 21], { flip: true });
  shape(c, "#26313e", [
    [102, 157],
    [351, 157],
    [381, 172],
    [78, 172],
  ]);
  c.fillStyle = "#131c28";
  c.fillRect(78, 172, 303, 28);
  ellipse(c, 157, 165, 26, 4, "#73828e");
  ellipse(c, 157, 165, 8, 2.4, "#283546");
  drawWake(c, 239, 185, 24, "#a7c6d9");
}

function film(c, t, face, clip) {
  wash(c, "#17202a", "#10161d");
  const left = 111,
    top = 12,
    width = 258,
    height = 148;
  c.fillStyle = "#718491";
  c.fillRect(left - 2, top - 2, width + 4, height + 5);
  c.fillStyle = "#202d39";
  c.fillRect(left, top, width, height);
  c.save();
  c.translate(left + 7, top + 5);
  c.scale((width - 14) / 100, (height - 10) / 65);
  c.strokeStyle = "#677985";
  c.lineWidth = 0.65;
  c.strokeRect(1, 1, 98, 63);
  c.strokeRect(38, 33, 24, 31);
  c.beginPath();
  c.arc(50, 59, 35, Math.PI, Math.PI * 2);
  c.stroke();
  line(c, "#c0cbd1", 1, [
    [45, 60],
    [55, 60],
  ]);
  c.beginPath();
  c.arc(50, 58, 1.8, 0, 2 * Math.PI);
  c.stroke();
  const shift = ease(Math.min(t * 1.25, 1));
  function marker([sx, sy, ex, ey], defender, ball) {
    const x = sx + (ex - sx) * shift,
      y = sy + (ey - sy) * shift;
    if (defender) {
      c.fillStyle = "#d8e0e4";
      c.fillRect(x - 1.8, y - 1.8, 3.6, 3.6);
    } else {
      ellipse(c, x, y, 2.45, 2.45, "#8bd6ff");
      if (ball) ellipse(c, x + 1.9, y + 1.5, 1.1, 1.1, "#edb07e");
    }
  }
  clip.defense.forEach((pos) => marker(pos, true, false));
  clip.offense.forEach((pos, i) => marker(pos, false, i === 0));
  c.restore();
  line(c, "#769db3", 2, [
    [left, 167],
    [left + width * t, 167],
  ]);
  person(c, 72, 128, 1.42, captain, "#273849", null, { back: true });
  person(c, 405, 122, 1.52, face, "#344657", null, { back: true });
}

export function activityScene(doc, activity, appearance, clip, animate) {
  const canvas = doc.createElement("canvas");
  canvas.className = "activityScene";
  canvas.setAttribute("role", "img");
  const label = {
    dinner: "You and your teammates pass a dish around the dinner table.",
    party: "You and your teammates dance by the DJ booth under moving lights.",
    film: "A play on the screening room projector. Blue circles are teammates. White squares are defenders. ",
  }[activity];
  canvas.setAttribute("aria-label", label + (activity === "film" ? clip.situation : ""));
  canvas.width = W * 3;
  canvas.height = H * 3;
  const c = canvas.getContext("2d");
  if (!c) return canvas;
  c.scale(3, 3);
  const face = careerFace(appearance);
  const paint = (progress) => {
    if (activity === "film") film(c, progress, face, clip);
    else if (activity === "party") party(c, progress, face);
    else dinner(c, progress, face);
  };
  const win = doc.defaultView;
  const motion = win.matchMedia("(prefers-reduced-motion: reduce)");
  paint(animate && !motion.matches ? 0 : 1);
  if (animate && !motion.matches) {
    let start,
      lastPaint = -Infinity;
    const frame = (now) => {
      if (!canvas.isConnected) return;
      if (motion.matches || doc.hidden) {
        paint(1);
        return;
      }
      start ??= now;
      const progress = Math.min(1, (now - start) / 2300);
      if (progress === 1 || now - lastPaint >= 1000 / 30) {
        paint(progress);
        lastPaint = now;
      }
      if (progress < 1) win.requestAnimationFrame(frame);
    };
    win.requestAnimationFrame(frame);
  }
  return canvas;
}
