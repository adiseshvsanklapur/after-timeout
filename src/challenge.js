const DAY_MS = 86400000;

function utcDate(key = new Date().toISOString().slice(0, 10)) {
  if (typeof key !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(key)) {
    throw new RangeError("Use a UTC date in YYYY-MM-DD format.");
  }
  const ms = Date.parse(key + "T00:00:00.000Z");
  if (!Number.isFinite(ms) || new Date(ms).toISOString().slice(0, 10) !== key) {
    throw new RangeError("Choose a valid calendar date.");
  }
  return key;
}

// Each ordered club pairing appears once per cycle. Sorting by club ID lets
// the same link survive a rearrangement of the team picker.
export function dailyFixture(dateKey, teams) {
  const key = utcDate(dateKey);
  if (!Array.isArray(teams) || teams.length < 2) throw new RangeError("A fixture needs two clubs.");
  const clubs = teams.slice().sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  if (
    clubs.some((team) => !team.id) ||
    new Set(clubs.map((team) => team.id)).size !== clubs.length
  ) {
    throw new RangeError("Each club needs a distinct ID.");
  }
  const cycle = clubs.length * (clubs.length - 1);
  const day = Date.parse(key + "T00:00:00Z") / DAY_MS;
  const slot = ((day % cycle) + cycle) % cycle;
  const homeIndex = slot % clubs.length;
  const awayIndex = (homeIndex + 1 + Math.floor(slot / clubs.length)) % clubs.length;
  const home = clubs[homeIndex],
    away = clubs[awayIndex];
  let seed = 2166136261;
  for (const c of ["clutch-v1", key, home.id, away.id].join("/")) {
    seed = Math.imul(seed ^ c.charCodeAt(0), 16777619) >>> 0;
  }
  return {
    home,
    away,
    seed,
    dateKey: key,
    start: { quarter: 4, seconds: 45, homeScore: 74, awayScore: 77 },
  };
}

export function challengeUrl(dateKey, locationHref = globalThis.location?.href) {
  const key = utcDate(dateKey);
  const url = new URL(locationHref);
  url.searchParams.set("clutch", key);
  url.hash = "";
  return url.href;
}

function clubName(team) {
  if (typeof team === "string") return team;
  return [team?.city, team?.name].filter(Boolean).join(" ") || "Club";
}

function displayText(
  ctx,
  text,
  x,
  baseline,
  width,
  maxSize,
  minSize,
  color,
  style = "700",
  family = 'Score, "Arial Narrow", Arial, sans-serif',
) {
  const content = String(text);
  let size = maxSize;
  ctx.font = style + " " + size + "px " + family;
  while (size > minSize && ctx.measureText(content).width > width) {
    size -= 1;
    ctx.font = style + " " + size + "px " + family;
  }
  ctx.fillStyle = color;
  ctx.fillText(content, x, baseline, width);
}

function noteLines(ctx, text, width, limit) {
  const tokens = String(text || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const lines = [];
  let current = "";
  for (const word of tokens) {
    const candidate = current ? current + " " + word : word;
    if (current && ctx.measureText(candidate).width > width) {
      lines.push(current);
      current = word;
    } else current = candidate;
  }
  if (current) lines.push(current);
  if (lines.length > limit) {
    lines.length = limit;
    lines[limit - 1] = lines[limit - 1].replace(/[.,;:!?]+$/, "") + "…";
  }
  return lines;
}

function hexColor(value, fallback) {
  return typeof value === "string" && /^#[a-f0-9]{3}(?:[a-f0-9]{3})?$/i.test(value)
    ? value
    : fallback;
}

// Called directly by the final scorecard button. Everything is drawn locally.
export function downloadScorecard({
  home,
  away,
  score,
  modeTitle = "Exhibition",
  detail = "",
  dateKey,
} = {}) {
  if (
    !Array.isArray(score) ||
    score.length !== 2 ||
    !score.every((n) => Number.isInteger(n) && n >= 0)
  ) {
    throw new TypeError("A scorecard needs the two final point totals.");
  }
  const canvas = document.createElement("canvas");
  canvas.width = 1200;
  canvas.height = 800;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas drawing is unavailable.");
  const dark = "#11171a",
    cream = "#f6f2e8",
    lime = "#d1ef51",
    subdued = "#a8b4b1";
  const date = utcDate(dateKey);
  const rect = (x, y, w, h, color) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  };

  rect(0, 0, 1200, 800, dark);
  rect(32, 30, 1136, 740, "#1b2428");
  rect(32, 30, 14, 740, lime);
  // A partial half-court graphic grounds the match ticket in the sport.
  ctx.save();
  ctx.beginPath();
  ctx.rect(760, 30, 408, 150);
  ctx.clip();
  ctx.strokeStyle = "#354145";
  ctx.lineWidth = 3;
  ctx.strokeRect(907, -19, 102, 133);
  for (const radius of [42, 153, 177]) {
    ctx.beginPath();
    ctx.arc(958, 10, radius, 0, Math.PI);
    ctx.stroke();
  }
  ctx.restore();

  displayText(
    ctx,
    "AFTER TIMEOUT",
    76,
    95,
    590,
    65,
    38,
    cream,
    "italic 800",
    'Broadcast, "Arial Narrow", Arial, sans-serif',
  );
  displayText(ctx, modeTitle.toUpperCase(), 76, 144, 715, 26, 15, subdued);
  displayText(ctx, "FINAL SCORE", 930, 145, 195, 35, 20, lime);

  const row = (team, points, label, y, winner, fallback) => {
    rect(70, y, 1060, 192, "#252e31");
    rect(70, y, 12, 192, hexColor(team?.color, fallback));
    displayText(ctx, label, 108, y + 46, 385, 22, 15, subdued);
    displayText(ctx, clubName(team).toUpperCase(), 105, y + 142, 723, 75, 32, cream);
    ctx.save();
    ctx.textAlign = "right";
    displayText(ctx, String(points), 1092, y + 150, 236, 127, 51, winner ? lime : cream);
    ctx.restore();
  };
  row(home, score[0], "HOME", 183, score[0] > score[1], "#d7b53a");
  row(away, score[1], "AWAY", 383, score[1] > score[0], "#7db3a6");

  ctx.strokeStyle = "#80908c";
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 10]);
  ctx.beginPath();
  ctx.moveTo(70, 609);
  ctx.lineTo(1132, 609);
  ctx.stroke();
  ctx.setLineDash([]);
  const winner = score[0] >= score[1] ? home : away;
  const recap =
    detail ||
    (score[0] === score[1] ? "Even at the buzzer." : clubName(winner) + " win at the buzzer.");
  ctx.font = "500 25px Arial, sans-serif";
  const lines = noteLines(ctx, recap, 880, 2);
  lines.forEach((line, i) =>
    displayText(ctx, line, 77, 660 + i * 34, 910, 25, 20, cream, "500", "Arial, sans-serif"),
  );
  displayText(ctx, date, 77, 742, 320, 23, 14, subdued);
  // Decorative perforations and a small basketball seal.
  for (let x = 822; x < 1010; x += 8) rect(x, 724, x % 3 === 0 ? 5 : 2, 18, subdued);
  ctx.strokeStyle = lime;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(1084, 686, 31, 0, 2 * Math.PI);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(1053, 686);
  ctx.lineTo(1115, 686);
  ctx.moveTo(1084, 655);
  ctx.lineTo(1084, 717);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(1064, 663);
  ctx.quadraticCurveTo(1084, 685, 1064, 709);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(1104, 663);
  ctx.quadraticCurveTo(1084, 685, 1104, 709);
  ctx.stroke();

  // PNG export is synchronous to retain the browser's click gesture on mobile.
  const anchor = document.createElement("a");
  anchor.download = "after-timeout-" + date + "-" + score[0] + "-" + score[1] + ".png";
  anchor.href = canvas.toDataURL("image/png");
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  return anchor.download;
}
