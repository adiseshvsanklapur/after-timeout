import { RIMWAKE } from "./mark.js";

// Order matches the eight avatar IDs stored on devices and in world standings.
export const profileLogos = ["Swish", "Fastbreak", "Off Glass", "High Top", "Shot Clock", "Playmaker", "Blacktop", "Heat Check"];

const field = "#15242e";
const chalk = RIMWAKE.paper;
const ice = RIMWAKE.accent;

function fill(ctx, color, path) {
  ctx.fillStyle = color;
  ctx.fill(new Path2D(path));
}

function stroke(ctx, color, width, path) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke(new Path2D(path));
}

function ball(ctx, x, y, radius, color, angle = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(radius / 10, radius / 10);
  ctx.beginPath();
  ctx.arc(0, 0, 10, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.clip();
  stroke(ctx, field, 2.1, "M0 -11V11 M-11 0H11 M-9 -10Q1 0 -9 10 M9 -10Q-1 0 9 10");
  ctx.restore();
}

function swish(ctx) {
  ball(ctx, 38, 17, 9.5, chalk, 0.38);
  stroke(ctx, chalk, 3.2, "M15 33L22 52Q31 57 40 51L49 32 M18 40L37 53 M27 34L43 46 M24 52L43 33 M19 44L30 34");
  stroke(ctx, ice, 4.7, "M10 31Q27 38 52 30 M13 27Q20 24 26 24");
}

function fastbreak(ctx) {
  fill(ctx, ice, "M5 17L39 14L30 26L13 26Z M9 31L33 28L27 37L15 38Z M16 42L31 40L30 47L21 49Z");
  ball(ctx, 43, 34, 15, chalk, -0.55);
}

function offGlass(ctx) {
  fill(ctx, chalk, "M9 17L47 11L55 16V39L17 45L9 40Z");
  fill(ctx, field, "M15 20L49 15V35L15 40Z");
  stroke(ctx, chalk, 3.5, "M23 34V25L39 22V31");
  stroke(ctx, ice, 5, "M24 37L47 33L52 37L31 42Z");
  stroke(ctx, chalk, 3.2, "M31 43L36 51L44 49L49 40");
}

function highTop(ctx) {
  fill(ctx, chalk, "M14 17L23 14L28 22L32 19L36 29Q39 34 48 35Q55 37 56 43L49 46L12 44L10 38Z");
  fill(ctx, ice, "M15 18L21 16L26 23L21 28L14 25Z M10 47Q33 51 56 46L55 51Q34 56 10 51Z");
  stroke(ctx, field, 3, "M26 28L32 25 M29 33L35 30 M12 37L18 37L23 41");
}

function shotClock(ctx) {
  fill(ctx, ice, "M23 10H41L44 14H20Z M9 17H55V48L51 52H13L9 48Z");
  fill(ctx, field, "M13 21H51V47H13Z");
  fill(ctx, chalk, "M17 25L20 23H29L31 25V34L28 37H22V40H31V44H17V35L20 32H26V27H17Z M35 23H39V33H43V23H47V44H43V37H34V25Z");
}

function playmaker(ctx) {
  stroke(ctx, ice, 5, "M14 46L25 35Q32 29 38 32Q47 36 48 20 M40 23L49 13L55 24");
  ball(ctx, 14, 47, 7.5, chalk, 0.25);
  stroke(ctx, chalk, 3.6, "M13 17L21 25 M21 17L13 25 M38 44L46 52 M46 44L38 52");
}

function blacktop(ctx) {
  fill(ctx, chalk, "M7 36L38 12L58 26L26 52Z");
  fill(ctx, field, "M13 36L38 17L51 26L26 46Z");
  stroke(ctx, ice, 3, "M25 23L41 35 M18 31L23 35L18 39 M46 22L41 26L46 30");
  stroke(ctx, chalk, 2.8, "M29 30C29 25 36 25 38 28C39 31 34 35 30 33Z");
}

function heatCheck(ctx) {
  fill(ctx, ice, "M12 38Q9 28 17 18Q17 25 21 27Q23 16 37 7Q33 18 39 23Q44 21 47 13Q59 29 50 44Q43 56 31 56Q18 56 12 45Z");
  ball(ctx, 32, 40, 12.5, chalk, -0.48);
}

const paint = [swish, fastbreak, offGlass, highTop, shotClock, playmaker, blacktop, heatCheck];

export function drawProfileLogo(canvas, avatar) {
  const index = Number.isInteger(avatar) && avatar >= 0 && avatar < paint.length ? avatar : 0;
  if (canvas.dataset.avatar === String(index)) return;
  canvas.width = canvas.height = 192;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.scale(3, 3);
  ctx.fillStyle = field;
  ctx.fillRect(0, 0, 64, 64);
  ctx.lineCap = ctx.lineJoin = "round";
  paint[index](ctx);
  canvas.dataset.avatar = String(index);
}
