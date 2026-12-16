// Canvas artwork uses the same four house colors as the interface and app icon.
export const RIMWAKE = Object.freeze({
  ink: "#101925",
  paper: "#f3f5fa",
  accent: "#82d4ff",
  clubBlue: "#1b598c",
});

// The open ring and two narrowing wakes use a 64-unit view box.
const outline =
  "M13 29 C12 23 22 17 35 15 C47 13 53 16 53 21 C53 27 44 32 32 34 C24 35 18 34 15 33 " +
  "M14 40 C23 43 38 40 48 34 M16 48 C24 50 35 47 42 43";

let wake;

export function drawWake(ctx, centerX, centerY, size, color) {
  wake ??= new Path2D(outline);
  ctx.save();
  ctx.translate(centerX - size / 2, centerY - size / 2);
  ctx.scale(size / 64, size / 64);
  ctx.strokeStyle = color;
  ctx.lineWidth = 3.85;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.stroke(wake);
  ctx.restore();
}
