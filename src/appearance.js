import { RIMWAKE } from "./mark.js";

// These indices are part of the career save. Keep the original eight athlete
// complexions in the same order so a saved face matches in every camera angle.
export const skinTones = [
  "#915534",
  "#673e30",
  "#c18660",
  "#74412d",
  "#a56741",
  "#573626",
  "#cb9979",
  "#814d34",
];

export const faceOptions = Object.freeze({
  skin: ["Amber", "Deep umber", "Sand", "Chestnut", "Bronze", "Espresso", "Honey", "Mahogany"],
  hair: ["Curls", "High top", "Twists", "Close shave", "Headband"],
  beard: ["Clean shaven", "Stubble", "Full beard"],
});
// The original prospect's deterministic head used these three indices.
export const defaultFace = Object.freeze({ skin: 3, hair: 1, beard: 0 });
export function careerFace(face) {
  const read = (key) =>
    Number.isInteger(face?.[key]) && face[key] >= 0 && face[key] < faceOptions[key].length
      ? face[key]
      : defaultFace[key];
  return { skin: read("skin"), hair: read("hair"), beard: read("beard") };
}

export function tint(value, amount) {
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

export function ellipse(ctx, x, y, rx, ry, color, angle = 0) {
  if (rx <= 0 || ry <= 0) return;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, angle, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
}

// Small illustrated turnarounds keep facial planes and individual hairlines
// readable without constructing those paths on every animation frame.
const heads = new Map();
export function headSprite(key, angle, appearance) {
  const style = key % 40;
  const id = appearance
    ? [appearance.skin, appearance.hair, appearance.beard, angle].join("/")
    : style * 5 + angle;
  if (heads.has(id)) return heads.get(id);
  const sprite = document.createElement("canvas");
  const resolution = appearance ? 3 : 2;
  sprite.width = 64 * resolution;
  sprite.height = 76 * resolution;
  const c = sprite.getContext("2d");
  c.scale(resolution, resolution);
  const skin = skinTones[appearance?.skin ?? style % skinTones.length];
  const cut = appearance?.hair ?? style % 5;
  const beard = appearance?.beard ?? Number(style % 6 === 1);
  const shadow = tint(skin, -0.32),
    light = tint(skin, 0.21),
    dark = tint(skin, -0.46);
  const hair = ["#211c25", "#291e23", "#322329", "#231e23", "#35272b"][cut];
  const plane = (color, ...coords) => {
    c.beginPath();
    c.moveTo(coords[0], coords[1]);
    for (let i = 2; i < coords.length; i += 2) c.lineTo(coords[i], coords[i + 1]);
    c.closePath();
    c.fillStyle = color;
    c.fill();
  };
  const turn = [0, 0.46, 0.96, 0.6, 0][angle],
    nose = turn * 13;
  const right = 50 + turn;
  plane(
    shadow,
    12,
    24,
    19,
    16,
    38,
    12,
    49,
    19,
    right,
    36,
    48 + turn * 3,
    52,
    36 + turn * 5,
    66,
    24,
    63,
    15,
    51,
    10,
    35,
  );
  plane(
    skin,
    13,
    26,
    22,
    18,
    39,
    17,
    49,
    24,
    49 + turn * 2,
    44,
    44 + turn * 4,
    53,
    34 + turn * 5,
    61,
    21,
    52,
    16,
    38,
  );
  plane(light, 17, 26, 26, 20, 39, 18, 46, 25, 42, 34, 26, 33, 19, 37);
  if (angle < 3) {
    const mid = 30 + nose;
    plane(shadow, mid + 2, 33, mid + 9, 34, 47 + turn, 44, 42 + turn * 4, 48, mid + 2, 44);
    plane(light, mid, 34, mid + 3, 34, mid + 6, 44, mid, 45);
    plane(dark, mid, 45, mid + 6, 43, mid + 5, 46, mid + 1, 47);
    plane(shadow, mid - 6, 51, mid + 6, 50, mid + 5, 52, mid - 5, 53);
    plane(light, mid - 4, 55, mid + 5, 54, mid + 4, 56, mid - 2, 58);
    // The lid, iris and single catchlight sit inside the brow shadow. Looking
    // toward the turn keeps one gaze as the head rotates into profile.
    const eye = (x, width, side) => {
      const top = 33.5;
      plane(hair, x, top - side, x + width * .5, top - .5,
        x + width, top + side, x + width - .3, top + 2.5, x + 1, top + 2);
      plane(dark, x, 37.6, x + width * .48, 36.2, x + width, 37.4,
        x + width * .83, 40.1, x + width * .31, 39.8);
      plane("#dfcdc0", x + 1, 38, x + width * .44, 37.4, x + width - .65, 37.8,
        x + width * .76, 39.5, x + width * .3, 39.4);
      const gaze = x + width * (.49 + turn * .14);
      ellipse(c, gaze, 38.1, 1.55, 1.5, "#191421");
      ellipse(c, gaze + .44, 37.68, .38, .39, "#fff8e8");
    };
    eye(mid - 13, 10, 1);
    if (angle < 2) eye(mid + 3, 9 - turn * 3, -1);
    if (beard === 1)
      plane(
        dark,
        18,
        45,
        24,
        50,
        28,
        54,
        mid + 4,
        55,
        46,
        50,
        44,
        56,
        35 + turn * 4,
        64,
        25,
        59,
        19,
        52,
      );
    if (beard === 2) {
      plane(
        hair,
        19,
        46,
        24,
        51,
        31,
        54,
        mid + 6,
        54,
        46,
        49,
        45,
        56,
        38 + turn * 3,
        64,
        30,
        66,
        23,
        60,
        20,
        54,
      );
      plane(hair, mid - 6, 49, mid + 1, 47, mid + 7, 49, mid + 9, 51, mid + 1, 50, mid - 6, 52);
    }
  } else {
    plane(shadow, 12, 32, 24, 29, 37, 32, 45, 41, 43, 53, 34, 62, 24, 60, 17, 47);
    plane(skin, 18, 46, 24, 53, 38, 55, 39, 59, 29, 63, 22, 59);
  }
  if (angle !== 0) {
    ellipse(c, 16 + turn * 1.7, 41, 4.6, 6.2, light, -0.15);
    plane(shadow, 15, 40, 19, 38, 18, 44, 15.5, 46);
  }
  if (angle === 0) ellipse(c, 49, 40, 3.2, 5.2, skin);
  // Tapers, curls, twists, a close shave and a high top differ in silhouette.
  const hairline = angle >= 3 ? 43 : 28;
  if (cut !== 3)
    plane(
      hair,
      11,
      36,
      8,
      26,
      12,
      16,
      20,
      10,
      33,
      8,
      45,
      12,
      51,
      21,
      51,
      27,
      44,
      hairline - 2,
      28,
      hairline,
      21,
      hairline + 4,
      18,
      40,
      15,
      36,
    );
  if (cut === 0) {
    for (const [x, y, r] of [
      [11, 22, 6],
      [16, 15, 8],
      [24, 11, 7],
      [32, 10, 9],
      [41, 12, 8],
      [48, 18, 7],
      [49, 23, 5],
    ])
      ellipse(c, x, y, r, r * 0.85, hair);
    plane("#43352d", 13, 19, 20, 12, 27, 10, 22, 14, 19, 16);
  } else if (cut === 1) {
    plane(hair, 10, 25, 11, 10, 16, 7, 43, 8, 48, 12, 50, 23, 36, 26);
    plane("#48382c", 12, 12, 18, 8, 40, 9, 45, 12, 23, 12);
  } else if (cut === 2) {
    for (const [x, y] of [
      [11, 20],
      [16, 13],
      [23, 10],
      [29, 10],
      [37, 11],
      [44, 14],
      [48, 18],
    ])
      plane(hair, x - 3, y - 2, x + 3, y - 3, x + 5, y + 2, x + 3, y + 12, x, y + 15, x - 2, y + 7);
    plane("#4e3e30", 20, 13, 27, 10, 32, 11, 25, 14);
  } else if (cut === 3) {
    plane(
      tint(skin, -0.16),
      11,
      30,
      13,
      21,
      21,
      14,
      34,
      12,
      45,
      16,
      50,
      23,
      50,
      30,
      42,
      hairline - 3,
      26,
      hairline - 4,
      17,
      34,
    );
  } else {
    plane(RIMWAKE.paper, 11, 24, 26, 21, 43, 21, 51, 24, 51, 27, 42, 25, 25, 25, 11, 29);
  }
  // The left key and the cool edge of the arena lights wrap the same face
  // used in the career portrait. They are cached with each silhouette.
  c.globalCompositeOperation = "source-atop";
  const edge = c.createLinearGradient(9, 28, 53, 32);
  edge.addColorStop(0, "#99b5ff66");
  edge.addColorStop(.17, "#a2b8ff00");
  edge.addColorStop(.78, "#2e1b2500");
  edge.addColorStop(1, "#20112257");
  c.fillStyle = edge;
  c.fillRect(0, 0, 64, 76);
  c.globalCompositeOperation = "source-over";
  // Editors can preview numerous combinations. Keep the cache bounded even
  // during a long session of switching teams and trying faces.
  if (heads.size >= 220) heads.delete(heads.keys().next().value);
  heads.set(id, sprite);
  return sprite;
}
// Compose the same face used by the in-game athlete above a simple uniform.
export function drawPortrait(canvas, appearance) {
  const c = canvas.getContext("2d");
  if (!c) return;
  const face = careerFace(appearance);
  canvas.width = 384;
  canvas.height = 396;
  c.scale(3, 3);
  const skin = skinTones[face.skin];
  c.clearRect(0, 0, 128, 132);
  c.fillStyle = tint(skin, -0.2);
  c.beginPath();
  for (const [x, y] of [
    [48, 78],
    [80, 78],
    [82, 94],
    [106, 104],
    [122, 132],
    [6, 132],
    [21, 104],
    [46, 94],
  ])
    c.lineTo(x, y);
  c.closePath();
  c.fill();
  c.fillStyle = RIMWAKE.homeKit;
  c.beginPath();
  for (const [x, y] of [
    [39, 97],
    [48, 110],
    [64, 117],
    [81, 109],
    [89, 97],
    [104, 104],
    [121, 132],
    [7, 132],
    [22, 104],
  ])
    c.lineTo(x, y);
  c.closePath();
  c.fill();
  c.strokeStyle = RIMWAKE.accent;
  c.lineWidth = 2;
  c.beginPath();
  c.moveTo(39, 98);
  c.quadraticCurveTo(63, 131, 89, 98);
  c.stroke();
  c.drawImage(headSprite(0, 0, face), 22, 5, 84, 100);
}
