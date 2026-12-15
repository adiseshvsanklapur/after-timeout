// Original sideline renderer. The camera projects the simulation's native metre coordinates.
// Stationary scenery is drawn once per camera/jersey change; each frame only paints the action.
const TAU = Math.PI * 2;
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const dark = "#131b24";
const skinTones = [
  "#915534",
  "#673e30",
  "#c18660",
  "#74412d",
  "#a56741",
  "#573626",
  "#cb9979",
  "#814d34",
];
const seats = ["#253241", "#302c39", "#27343e", "#354854", "#334048", "#485663"];
const clothes = [
  "#5c6468",
  "#414d60",
  "#48595a",
  "#867667",
  "#846241",
  "#b7b0a3",
  "#895d51",
  "#424654",
  "#75796a",
  "#a1886e",
];
const defaultTeams = [
  { city: "Davis", name: "Sol", short: "DAV", color: "#eab940", accent: "#29223f" },
  { city: "Oakland", name: "Nightfall", short: "OAK", color: "#558eaa", accent: "#142a3d" },
];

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
function tint(value, amount) {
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
function ellipse(ctx, x, y, rx, ry, color, angle = 0) {
  if (rx <= 0 || ry <= 0) return;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, angle, 0, TAU);
  ctx.fillStyle = color;
  ctx.fill();
}
function cameraFor(w, h, mode, attract) {
  const eyeZ = 24.8,
    eyeY = 14.5;
  const length = Math.hypot(eyeZ, eyeY),
    down = eyeY / length,
    forward = eyeZ / length;
  const portrait = w / h < 1.22;
  const zoom = mode === "wide" ? 0.94 : 1.038;
  const focal = Math.min(w * (portrait ? 0.93 : 0.89), h * 2.3) * zoom;
  const base = h * (attract ? 0.553 : 0.515);
  return (x, y, z) => {
    const depth = Math.max(6, length - y * down - z * forward);
    const scale = focal / depth;
    return { x: w * 0.5 + x * scale, y: base - (y * forward - z * down) * scale, scale, depth };
  };
}
// Paint the physical floor in metre units with the far sideline at v=0.
function makeFloor(home) {
  const image = document.createElement("canvas");
  image.width = 1920;
  image.height = 1080;
  const c = image.getContext("2d");
  c.scale(60, 60);
  c.translate(16, 9);
  const random = rng(4701);
  const key = home.accent || "#29223f",
    team = home.color || "#eab940";
  c.fillStyle = "#354552";
  c.fillRect(-16, -9, 32, 18);
  c.fillStyle = tint(key, 0.025);
  c.fillRect(-15.85, -8.97, 31.7, 17.94);
  c.fillStyle = "#c69b6c";
  c.fillRect(-14, -7.5, 28, 15);
  const boards = [
    "#d2ae7e",
    "#d4ad7b",
    "#d6ae7c",
    "#cfa978",
    "#cdab7c",
    "#d8b684",
    "#d8b282",
    "#d3b184",
    "#caa276",
    "#ddbc8e",
  ];
  c.save();
  c.beginPath();
  c.rect(-14, -7.5, 28, 15);
  c.clip();
  for (let row = 0; row < 78; ++row) {
    const y = -7.5 + row * 0.195;
    for (let x = -17 + random() * 2; x < 14; ) {
      const s = 1.3 + random() * 1.8;
      c.fillStyle = boards[Math.floor(random() * boards.length)];
      c.fillRect(x, y, s, 0.195);
      c.fillStyle = "rgba(105,69,43,.18)";
      c.fillRect(x, y, s, 0.009);
      c.fillRect(x, y, 0.012, 0.195);
      for (let j = 0; j < 3; j++) {
        c.strokeStyle = "rgba(95,61,32," + (0.045 + random() * 0.09) + ")";
        c.lineWidth = 0.011;
        const yy = y + 0.024 + random() * 0.13;
        c.beginPath();
        c.moveTo(x + 0.04, yy);
        c.bezierCurveTo(
          x + s * 0.33,
          yy - 0.025,
          x + s * 0.71,
          yy + 0.025,
          x + s * 0.96,
          yy + 0.012 * (random() - 0.5),
        );
        c.stroke();
      }
      x += s;
    }
  }
  // The key and three-point line follow a single orientation on each end.
  for (const dir of [-1, 1]) {
    c.save();
    c.scale(dir, 1);
    c.fillStyle = tint(key, 0.07);
    c.fillRect(8.2, -2.45, 5.8, 4.9);
    c.fillStyle = "rgba(255,255,255,.055)";
    c.fillRect(8.2, -2.45, 5.8, 0.6);
    c.strokeStyle = "#fcf2dd";
    c.lineWidth = 0.06;
    c.strokeRect(8.2, -2.45, 5.8, 4.9);
    c.beginPath();
    c.arc(8.2, 0, 1.8, Math.PI / 2, Math.PI * 1.5);
    c.stroke();
    c.save();
    c.setLineDash([0.29, 0.2]);
    c.beginPath();
    c.arc(8.2, 0, 1.8, -Math.PI / 2, Math.PI / 2);
    c.stroke();
    c.restore();
    const radius = 6.75,
      corner = 6.6,
      angle = Math.asin(corner / radius),
      endX = 12.4 - Math.sqrt(radius * radius - corner * corner);
    c.beginPath();
    c.moveTo(14, corner);
    c.lineTo(endX, corner);
    c.arc(12.4, 0, radius, Math.PI - angle, Math.PI + angle);
    c.lineTo(14, -corner);
    c.stroke();
    c.beginPath();
    c.arc(12.4, 0, 1.24, Math.PI / 2, Math.PI * 1.5);
    c.stroke();
    for (const x of [9.15, 10.05, 10.95, 11.85])
      for (const s of [-1, 1]) {
        c.fillStyle = "#f7edd9";
        c.fillRect(x, s * 2.45, 0.05, s * 0.19);
      }
    c.restore();
  }
  c.strokeStyle = "#fbf3df";
  c.lineWidth = 0.07;
  c.strokeRect(-13.975, -7.475, 27.95, 14.95);
  c.beginPath();
  c.moveTo(0, -7.5);
  c.lineTo(0, 7.5);
  c.stroke();
  c.fillStyle = tint(key, 0.025);
  c.beginPath();
  c.arc(0, 0, 1.82, 0, TAU);
  c.fill();
  c.strokeStyle = "#efe3c7";
  c.lineWidth = 0.08;
  c.stroke();
  c.strokeStyle = team;
  c.lineWidth = 0.035;
  c.beginPath();
  c.arc(0, 0, 1.6, 0, TAU);
  c.stroke();
  // Custom monogram and rays at center court, derived from the home city.
  c.save();
  c.rotate(-0.12);
  c.fillStyle = team;
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.font = "italic 900 1.9px Arial, sans-serif";
  c.fillText((home.city || "Davis").charAt(0).toUpperCase(), -0.04, 0.06);
  for (const x of [-0.8, 0, 0.8]) {
    c.fillRect(x - 0.16, 1.04, 0.32, 0.06);
  }
  c.restore();
  c.restore();
  c.fillStyle = "#eaded0";
  c.textBaseline = "middle";
  c.textAlign = "center";
  c.font = "bold .46px Arial, sans-serif";
  c.fillText((home.city + "  " + home.name).toUpperCase(), 0, -8.14);
  c.font = "bold .39px Arial, sans-serif";
  c.fillText("AFTER TIMEOUT", 0, 8.23);
  for (const d of [-1, 1]) {
    c.save();
    c.translate(d * 14.9, 0);
    c.rotate((d * Math.PI) / 2);
    c.font = "900 .77px Arial, sans-serif";
    c.fillStyle = team;
    c.fillText(home.name.toUpperCase(), 0, 0);
    c.restore();
  }
  // A varnished floor catches a soft, broken reflection of the far lighting rig.
  c.save();
  c.beginPath();
  c.rect(-14, -7.5, 28, 15);
  c.clip();
  for (const x of [-12, -4.7, 4.7, 12]) {
    const light = c.createRadialGradient(x, -5, 0, x, -5, 3.5);
    light.addColorStop(0, "rgba(255,247,220,.17)");
    light.addColorStop(0.27, "rgba(255,249,221,.09)");
    light.addColorStop(1, "rgba(255,255,244,0)");
    c.fillStyle = light;
    c.fillRect(x - 3.5, -8.5, 7, 7);
  }
  c.restore();
  return image;
}
function board(ctx, P, x0, x1, z, baseY, height, color, text, ink) {
  const a = P(x0, baseY + height, z),
    b = P(x1, baseY + height, z),
    d = P(x0, baseY, z);
  ctx.save();
  ctx.transform(b.x - a.x, b.y - a.y, d.x - a.x, d.y - a.y, a.x, a.y);
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 1, 1);
  ctx.strokeStyle = "rgba(220,235,235,.39)";
  ctx.lineWidth = 0.009;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(1, 0);
  ctx.stroke();
  // Use a pixel-sized font before scaling; subpixel CSS font sizes are clamped in some browsers.
  ctx.scale(1 / 360, 1 / 44);
  ctx.fillStyle = ink;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "italic 800 25px Arial,sans-serif";
  ctx.fillText(text, 180, 23, 332);
  ctx.restore();
}
function makeBackdrop(w, h, P, home, away, detail) {
  const back = document.createElement("canvas");
  back.width = w;
  back.height = h;
  const c = back.getContext("2d", { alpha: false });
  const random = rng(9521);
  const bg = c.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, "#101723");
  bg.addColorStop(0.49, "#192532");
  bg.addColorStop(1, "#0d141c");
  c.fillStyle = bg;
  c.fillRect(0, 0, w, h);
  const sides = (points, color) =>
    poly(
      c,
      points.map((p) => P(...p)),
      color,
    );
  // The seating bowl continues around both baselines.
  sides(
    [
      [-29, 0, -9.6],
      [29, 0, -9.6],
      [30, 10, -23],
      [-30, 10, -23],
    ],
    "#202b36",
  );
  for (const d of [-1, 1])
    sides(
      [
        [d * 16, 0, -12],
        [d * 16, 0, 13],
        [d * 27, 5.3, 14],
        [d * 27, 6, -22],
      ],
      "#202b36",
    );
  for (let row = 20; row >= 0; --row) {
    const z = -9.6 - row * 0.72,
      y = 0.35 + row * 0.38;
    const edge = P(0, y, z);
    if (edge.y < -15) continue;
    const left = P(-27, y, z),
      right = P(27, y, z);
    segment(c, left, right, "rgba(136,151,166,.26)", Math.max(1, left.scale * 0.055));
    const step = detail ? 0.53 : 0.74;
    const count = Math.floor(52 / step);
    for (let j = 0; j < count; j++) {
      const x = -26 + j * step + (row % 2) * step * 0.5;
      // Four radial aisles divide the bowl into recognizable blocks.
      if (Math.abs(((x + 32 + row * 0.065) % 7.45) - 3.72) < 0.37) continue;
      const person = P(x, y + 0.13, z);
      if (person.x < -10 || person.x > w + 10) continue;
      crowdPerson(c, person, random, home, away, row, detail);
    }
  }
  for (const d of [-1, 1])
    for (let row = 7; row >= 0; --row) {
      const x = d * (16.7 + row * 0.77),
        y = 0.25 + row * 0.38;
      for (let j = 0; j < 33; j++) {
        const z = -9 + j * 0.6;
        if (j === 12 || j === 23) continue;
        const person = P(x, y, z);
        if (person.x < -9 || person.x > w + 9) continue;
        crowdPerson(c, person, random, home, away, row, detail);
      }
    }
  // Darken the highest rows and leave clear linear roof luminaires at the top.
  const shade = c.createLinearGradient(0, 0, 0, h * 0.47);
  shade.addColorStop(0, "rgba(6,12,22,.71)");
  shade.addColorStop(0.7, "rgba(8,13,22,.17)");
  shade.addColorStop(1, "rgba(8,13,22,0)");
  c.fillStyle = shade;
  c.fillRect(0, 0, w, h * 0.47);
  // The upper seating tier is cantilevered over the lower bowl. Keeping the
  // fascia in the same projection connects the dark stands to the bright floor.
  for (let i = -5; i <= 5; i++) {
    const x0 = i * 4.4 - 2.18,
      x1 = i * 4.4 + 2.18;
    board(
      c,
      P,
      x0,
      x1,
      -23,
      6.63,
      0.4,
      i % 2 === 0 ? "#23474d" : "#3c3b42",
      i % 3 === 0
        ? home.city.toUpperCase()
        : i % 3 === 1
          ? "AFTER TIMEOUT"
          : home.name.toUpperCase(),
      i % 2 === 0 ? "#c6e6e4" : "#eee2bf",
    );
  }
  const lights = P(0, 7.0, -23.3);
  const start = P(-28, 7.0, -23.3),
    end = P(28, 7.0, -23.3);
  segment(c, start, end, "#3c4b56", Math.max(1, lights.scale * 0.08));
  for (let i = -8; i <= 8; i++) {
    const p = P(i * 3.1, 7.04, -23.3);
    const r = lights.scale * 0.29;
    const halo = c.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 2.25);
    halo.addColorStop(0, "rgba(212,232,255,.43)");
    halo.addColorStop(1, "rgba(210,231,255,0)");
    c.fillStyle = halo;
    c.fillRect(p.x - r * 2.25, p.y - r * 2.25, r * 4.5, r * 4.5);
    c.fillStyle = "#d2dfdf";
    c.fillRect(p.x - r * 0.7, p.y - 1, r * 1.4, 2);
  }
  // Broadcast-side barrier, LED board and scorers' table.
  for (let i = -3; i <= 3; i++)
    board(
      c,
      P,
      i * 4.8 - 2.36,
      i * 4.8 + 2.36,
      -9.18,
      0.02,
      0.75,
      i % 2 === 0 ? "#152329" : tint(home.accent, 0.005),
      i % 2 === 0 ? "AFTER  TIMEOUT" : (home.city + "  " + home.name).toUpperCase(),
      i % 2 === 0 ? "#dfedc5" : home.color,
    );
  const floor = makeFloor(home);
  // On a level sideline camera horizontal lines stay horizontal. Project strips to
  // sample the hardwood and its painted markings in perspective once per resize.
  const stripes = 350;
  for (let row = 0; row < stripes; ++row) {
    const z0 = -9 + (18 * row) / stripes,
      z1 = -9 + (18 * (row + 1)) / stripes;
    const l = P(-16, 0, z0),
      r = P(16, 0, z0),
      b = P(0, 0, z1);
    c.drawImage(
      floor,
      0,
      (floor.height * row) / stripes,
      floor.width,
      floor.height / stripes + 0.4,
      l.x,
      l.y,
      r.x - l.x,
      Math.max(0.22, b.y - l.y + 0.34),
    );
  }
  const near = P(0, 0, 8.96);
  const v = c.createLinearGradient(0, near.y, 0, h);
  v.addColorStop(0, "rgba(13,20,29,.89)");
  v.addColorStop(1, "#0e1721");
  if (near.y < h) {
    c.fillStyle = v;
    c.fillRect(0, near.y + 1, w, h - near.y);
  }
  const frontY = Math.max(near.y + 20, h * 0.985);
  for (let j = 0; j < Math.ceil(w / 29); j++) {
    if (j % 14 === 0 || j % 14 === 1) continue;
    const sx = (j + 0.5) * 29,
      sy = frontY + random() * 8,
      rad = 5 + random() * 3;
    ellipse(c, sx, sy + rad * 2.3, rad * 1.65, rad * 1.86, "#19232b");
    ellipse(c, sx, sy, rad * 0.8, rad * 1.03, "#272b2e");
  }
  return back;
}
function crowdPerson(ctx, p, rand, home, away, row, detail) {
  const s = p.scale * (0.82 + rand() * 0.15),
    k = rand();
  const color =
    k > 0.91
      ? tint(home.color, -0.36)
      : k > 0.87
        ? tint(away.color, -0.4)
        : clothes[Math.floor(rand() * clothes.length)];
  const x = p.x + s * (rand() - 0.5) * 0.13,
    y = p.y - s * (0.49 + rand() * 0.12);
  ctx.fillStyle = seats[Math.floor(rand() * seats.length)];
  ctx.fillRect(x - s * 0.2, y + s * 0.16, s * 0.4, s * 0.28);
  const width = s * (0.15 + rand() * 0.034);
  poly(
    ctx,
    [
      { x: x - width * 0.42, y: y + s * 0.011 },
      { x: x + width * 0.55, y: y + s * 0.012 },
      { x: x + width * 1.08, y: y + s * 0.13 },
      { x: x + width * 0.88, y: y + s * 0.36 },
      { x: x - width * 0.88, y: y + s * 0.36 },
      { x: x - width * 1.04, y: y + s * 0.11 },
    ],
    color,
  );
  ellipse(
    ctx,
    x,
    y - s * 0.085,
    s * 0.09,
    s * 0.123,
    skinTones[Math.floor(rand() * skinTones.length)],
  );
  if (detail && row < 10) {
    ellipse(ctx, x - s * 0.011, y - s * 0.139, s * 0.086, s * 0.062, "#2d2c30");
    segment(
      ctx,
      { x: x - s * 0.13, y: y + s * 0.17 },
      { x: x - s * 0.18, y: y + s * 0.33 },
      color,
      s * 0.075,
    );
  }
}
function hoop(ctx, P, d, ripple = 0) {
  const n = 18;
  const floor = P(d * 14.85, 0, 0),
    column = P(d * 14.92, 2.65, 0),
    arm = P(d * 12.88, 3.31, 0),
    s = arm.scale;
  ctx.lineCap = "round";
  segment(ctx, floor, column, "#15202b", s * 0.3);
  segment(ctx, column, arm, "#263647", s * 0.17);
  segment(ctx, P(d * 14.92, 1.85, 0), P(d * 12.93, 3.23, 0), "#506372", s * 0.082);
  poly(
    ctx,
    [
      [d * 15.18, 0, -0.33],
      [d * 14.5, 0, -0.33],
      [d * 14.5, 1.75, -0.25],
      [d * 15.13, 1.86, -0.25],
    ].map((p) => P(...p)),
    "#1c2935",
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
  panel(2.89, 4.0, -0.915, 0.915, "rgba(174,204,214,.36)", "#d7e4e5", Math.max(0.8, s * 0.035));
  panel(3.05, 3.5, -0.295, 0.295, null, "#f4eee6", Math.max(0.7, s * 0.029));
  segment(ctx, P(bx, 2.9, -0.94), P(bx, 2.9, 0.94), "#344958", s * 0.08);
  for (let i = 0; i < 9; i++) {
    const a = (i * TAU) / 9;
    const top = P(d * 12.4 + Math.cos(a) * 0.232, 3.045, Math.sin(a) * 0.232);
    const lowerY = 2.67 - ripple * 0.1,
      lowerX = d * (12.4 + ripple * 0.075);
    const flare = 0.145 + Math.max(0, ripple) * 0.038;
    const bottom = P(lowerX + Math.cos(a + 0.33) * flare, lowerY, Math.sin(a + 0.33) * flare);
    const other = P(lowerX + Math.cos(a - 0.33) * flare, lowerY, Math.sin(a - 0.33) * flare);
    segment(ctx, top, bottom, "rgba(238,243,237,.91)", Math.max(0.6, s * 0.012));
    segment(ctx, top, other, "rgba(226,234,230,.80)", Math.max(0.5, s * 0.011));
  }
  const rim = [];
  for (let i = 0; i < n; i++)
    rim.push(P(d * 12.4 + Math.cos((i * TAU) / n) * 0.239, 3.05, Math.sin((i * TAU) / n) * 0.239));
  poly(ctx, rim, null, "#f16627", Math.max(1.45, s * 0.052));
  // Backboard frame and its short connector stay visible against the crowd.
  segment(ctx, P(bx, 3.06, 0), P(d * 12.62, 3.06, 0), "#f77539", Math.max(1.2, s * 0.065));
}
function athlete(ctx, P, p, kit, ball, time) {
  const key = hash(p.id),
    sk = skinTones[key % skinTones.length],
    face = tint(sk, 0.1),
    shade = tint(sk, -0.24);
  const jump = clamp(Number(p.jump) || 0, 0, 1.05),
    heading = Number.isFinite(p.heading) ? p.heading : p.team ? Math.PI : 0;
  const cs = Math.cos(heading),
    sn = Math.sin(heading);
  const move = clamp(Number(p.moving) || 0, 0, 10);
  const phase = Number.isFinite(p.phase) ? p.phase : time * (5 + move * 0.95) + (key % 19);
  const stride = clamp(move / 4.4, 0, 1) * Math.sin(phase),
    crouch = p.anim === "shoot" || p.anim === "block" ? 0.04 : 0.065;
  const h = 0.96 + (key % 13) / 100;
  // Local forward, side and vertical pose. Team colors stay readable from the far sideline.
  const point = (forward, side, up) =>
    P(
      p.x + forward * cs - side * sn,
      (up - crouch + Math.abs(stride) * 0.035) * h + jump,
      p.z + forward * sn + side * cs,
    );
  const root = P(p.x, 0, p.z),
    s = root.scale * h;
  const toAim = ball?.holder === p.id ? 1 : 0;
  const air = p.anim === "shoot" || p.anim === "dunk" || p.anim === "block" || p.anim === "rebound";
  const pass = p.anim === "pass",
    dribble = toAim && !air;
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
      const step = stride * side;
      return {
        side,
        hip: point(0, side * 0.135, 0.96),
        knee: point(0.1 + step * 0.3, side * 0.15, 0.54 + Math.max(0, step) * 0.09),
        ankle: point(-0.04 + step * 0.5, side * 0.17, 0.135 + Math.max(0, -step) * 0.25),
        toe: point(0.13 + step * 0.5, side * 0.17, 0.125 + Math.max(0, -step) * 0.25),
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
    limb(leg.ankle, leg.toe, 0.15, 0.125, key % 4 === 0 ? trim : "#e8e3d7");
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
      const elbow = air
        ? point(0.19, side * 0.29, 1.73)
        : pass
          ? point(0.31, side * 0.22, 1.42)
          : point(0.035 - stride * side * 0.26, side * 0.31, 1.225);
      const hand = air
        ? point(0.31, side * 0.13, 1.98)
        : pass
          ? point(0.55, side * 0.16, 1.48)
          : dribble && side === 1
            ? point(0.2, side * 0.32, 0.94 + 0.12 * Math.sin(time * 13))
            : point(
                0.16 - stride * side * 0.34,
                side * 0.285,
                1.06 + Math.max(0, -stride * side) * 0.18,
              );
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
  segment(
    ctx,
    { x: hip.x - ww * 0.88, y: hip.y - s * 0.025 },
    { x: hip.x + ww * 0.7, y: hip.y - s * 0.008 },
    trim,
    s * 0.032,
  );
  const chest = point(0.065, 0, 1.39);
  if (front && s > 12) {
    const wordSize = Math.max(3.4, s * 0.096);
    ctx.font = "800 " + wordSize + "px Arial, sans-serif";
    ctx.fillStyle = kit.number;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(kit.word, chest.x, chest.y, hw * 1.6);
  }
  const num = point(0.07, 0, 1.24);
  if (s > 12) {
    ctx.save();
    ctx.translate(num.x, num.y);
    ctx.scale(0.7 + 0.28 * view, 1);
    ctx.font = "900 " + Math.max(4, s * 0.207) + "px Arial,sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = kit.number;
    ctx.fillText(String(p.number ?? ""), 0, 0);
    ctx.restore();
  }
  arm(arms[1]);
  const neck = point(0.082, 0, 1.63);
  limb(collar, neck, 0.13, 0.129, shade);
  const head = point(0.08, 0, 1.77),
    hr = s * 0.137;
  ellipse(ctx, head.x, head.y, hr * (0.9 + 0.09 * view), hr * 1.28, shade, cs * 0.06);
  ellipse(ctx, head.x + cs * hr * 0.155, head.y - hr * 0.04, hr * 0.85, hr * 1.12, sk, cs * 0.05);
  if (front) ellipse(ctx, head.x + cs * hr * 0.62, head.y + hr * 0.07, hr * 0.33, hr * 0.29, face);
  if (s >= 16 && sn > -0.55) {
    const sx = cs === 0 ? 1 : Math.sign(cs);
    const ex = head.x + cs * hr * 0.52,
      ey = head.y - hr * 0.22;
    segment(
      ctx,
      { x: ex - hr * 0.22, y: ey },
      { x: ex + hr * 0.14, y: ey - sx * 0.1 },
      "#3b2923",
      Math.max(0.58, hr * 0.092),
    );
    segment(
      ctx,
      { x: head.x + cs * hr * 0.36 - hr * 0.15, y: head.y + hr * 0.56 },
      { x: head.x + cs * hr * 0.36 + hr * 0.17, y: head.y + hr * 0.53 },
      shade,
      Math.max(0.5, hr * 0.09),
    );
    ellipse(ctx, head.x - cs * hr * 0.76, head.y + hr * 0.1, hr * 0.2, hr * 0.27, face);
  }
  const hair = key % 5;
  if (hair !== 3) {
    const top = head.y - hr * 0.77,
      hairColor = hair === 2 ? "#382a24" : "#211e20";
    ctx.beginPath();
    ctx.ellipse(
      head.x - hr * cs * 0.12,
      top,
      hr * (hair === 0 ? 1.08 : 0.91),
      hr * (hair === 0 ? 0.72 : 0.52),
      0,
      0,
      TAU,
    );
    ctx.fillStyle = hairColor;
    ctx.fill();
    if (hair === 0) {
      ellipse(ctx, head.x - hr * 0.68, top + hr * 0.12, hr * 0.43, hr * 0.4, hairColor);
      ellipse(ctx, head.x + hr * 0.61, top + hr * 0.01, hr * 0.45, hr * 0.41, hairColor);
    }
    if (hair === 4)
      segment(
        ctx,
        { x: head.x - hr * 0.85, y: top + hr * 0.22 },
        { x: head.x + hr * 0.78, y: top + hr * 0.23 },
        kit.piping,
        Math.max(0.7, s * 0.034),
      );
  }
}
function teamKits(home, away) {
  const kit = (primary, accent, light, word) => {
    const jersey = light ? "#eee8d7" : primary;
    return {
      jersey,
      word,
      number: light ? "#202a34" : "#f5f0d6",
      piping: light ? primary : "#e3dabe",
      stripe: accent,
      panel: tint(jersey, -0.25),
      sleeve: dark,
    };
  };
  const homeKit = kit(home.color, home.accent, false, home.short || home.name);
  if (home.id === "davis" || home.color === defaultTeams[0].color)
    homeKit.number = home.accent || dark;
  return [homeKit, kit(away.color, away.accent, true, away.short || away.name)];
}
function showBall(ctx, P, ball) {
  if (!ball || !Number.isFinite(ball.x)) return;
  const g = P(ball.x, 0, ball.z),
    p = P(ball.x, Math.max(0.08, Number(ball.y) || 0.08), ball.z),
    r = Math.max(2.8, p.scale * 0.132);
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
  ctx.strokeStyle = "#48321b";
  ctx.stroke();
  ctx.lineWidth = Math.max(1.5, radius * 0.095);
  ctx.strokeStyle = "#ffc45b";
  ctx.stroke();
  ctx.font = "bold " + fontSize + "px Arial,sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const width = ctx.measureText(label).width + 8,
    height = fontSize + 5;
  ctx.fillStyle = "#352819";
  ctx.fillRect(head.x - width / 2, head.y - height, width, height);
  ctx.fillStyle = "#ffc45b";
  ctx.fillText(label, head.x, head.y - height / 2);
  ctx.restore();
}
function selection(ctx, P, p, power, attract) {
  const g = P(p.x, 0, p.z),
    w = Math.max(8, g.scale * 0.58),
    h = w * 0.46;
  ctx.beginPath();
  ctx.ellipse(g.x, g.y, w, h, 0, 0, TAU);
  ctx.strokeStyle = "#20302b";
  ctx.lineWidth = Math.max(2, w * 0.2);
  ctx.stroke();
  ctx.strokeStyle = "#b6f1a8";
  ctx.lineWidth = Math.max(1.4, w * 0.11);
  ctx.stroke();
  if (typeof power === "number" && power > 0) {
    ctx.beginPath();
    ctx.ellipse(
      g.x,
      g.y,
      w + 3,
      h + 2,
      0,
      -Math.PI * 0.5,
      -Math.PI * 0.5 + TAU * clamp(power, 0, 1),
    );
    ctx.strokeStyle = "#f1e16b";
    ctx.lineWidth = 2.6;
    ctx.stroke();
  }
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
  ctx.fillStyle = "#fffce8";
  ctx.fillText(name, g.x, y + 2);
}
export function createArena(canvas) {
  if (!canvas || typeof canvas.getContext !== "function") throw new Error("A canvas is required");
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) throw new Error("Canvas 2D is unavailable.");
  let scenery = null,
    projection = null,
    signature = "",
    kits = null,
    destroyed = false;
  function render(state = {}, options = {}) {
    if (destroyed) return;
    const {
      home = defaultTeams[0],
      away = defaultTeams[1],
      camera = "broadcast",
      attract = false,
      quality = "high",
    } = options;
    const dpr = Math.min(quality === "low" ? 1 : 1.5, Math.max(1, window.devicePixelRatio || 1));
    const width = Math.max(1, Math.round((canvas.clientWidth || canvas.width || 640) * dpr));
    const height = Math.max(1, Math.round((canvas.clientHeight || canvas.height || 360) * dpr));
    const key = [
      width,
      height,
      camera,
      attract,
      quality,
      home.color,
      home.accent,
      home.city,
      home.name,
      away.color,
    ].join("|");
    if (key !== signature) {
      canvas.width = width;
      canvas.height = height;
      signature = key;
      projection = cameraFor(width, height, camera, attract);
      scenery = makeBackdrop(width, height, projection, home, away, quality !== "low");
      kits = teamKits(home, away);
    }
    const P = projection;
    const time = Number.isFinite(options.time) ? options.time : performance.now() / 1000;
    ctx.drawImage(scenery, 0, 0);
    const players = state.players || [];
    ctx.save();
    for (const p of players) {
      const g = P(p.x, 0, p.z),
        s = g.scale;
      ellipse(
        ctx,
        g.x + s * 0.11,
        g.y + s * 0.016,
        s * 0.38,
        s * 0.12,
        "rgba(39,29,23,.14)",
        -0.09,
      );
      ellipse(ctx, g.x + s * 0.065, g.y, s * 0.235, s * 0.071, "rgba(67,39,26,.23)");
    }
    const selected = players.find((p) => p.id === state.controlled);
    if (selected) selection(ctx, P, selected, state.shotPower, attract);
    const scored = state.lastEvent?.type === "score" ? state.lastEvent : null;
    const age = scored ? state.elapsed - scored.time : 1;
    const ripple = age >= 0 && age < 0.85 ? Math.sin(age * 26) * Math.exp(-age * 4.3) : 0;
    const entities = players.map((p) => ({ z: p.z, p }));
    entities.push({ z: -0.18, hoop: -1 }, { z: -0.18, hoop: 1 });
    if (state.ball) entities.push({ z: state.ball.z + 0.15, ball: true });
    entities.sort((a, b) => a.z - b.z);
    for (const obj of entities) {
      if (obj.p) athlete(ctx, P, obj.p, kits[obj.p.team === 1 ? 1 : 0], state.ball, time);
      else if (obj.hoop)
        hoop(ctx, P, obj.hoop, obj.hoop === (scored?.team === 0 ? 1 : -1) ? ripple : 0);
      else if (obj.ball) showBall(ctx, P, state.ball);
    }
    const call = state.playCall;
    if (
      !attract &&
      state.phase === "live" &&
      call &&
      (call.stage === "setting" || call.stage === "screen" || call.stage === "roll")
    ) {
      const screener = players.find((p) => p.id === call.screenerId);
      if (screener) playCue(ctx, P, screener, call.stage);
    }
    ctx.restore();
  }
  return {
    render,
    destroy() {
      destroyed = true;
      scenery = null;
    },
  };
}
