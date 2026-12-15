import { drawWake } from "./mark.js";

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
  const ink = "#111a1b",
    chalk = "#f4f2e9",
    mint = "#adffca",
    quiet = "#afbcb5";
  const date = utcDate(dateKey);
  const rule = (y) => {
    ctx.fillStyle = "#44514f";
    ctx.fillRect(62, y, 1076, 2);
  };
  const display = 'Broadcast, "Arial Narrow", Arial, sans-serif';
  const label = "Arial, sans-serif";

  ctx.fillStyle = ink;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  drawWake(ctx, 90, 73, 78, mint);
  ctx.save();
  ctx.letterSpacing = "-3px";
  displayText(ctx, "rimwake", 142, 88, 430, 56, 40, chalk, "800", label);
  ctx.restore();
  ctx.save();
  ctx.textAlign = "right";
  displayText(ctx, date, 1136, 80, 290, 27, 24, quiet, "500", label);
  ctx.restore();
  rule(122);

  const mode = modeTitle.split(" · ")[0];
  displayText(ctx, mode.toUpperCase(), 64, 198, 820, 58, 32, chalk, "italic 800", display);
  ctx.save();
  ctx.textAlign = "right";
  displayText(ctx, "FINAL", 1135, 193, 230, 29, 24, mint, "700", label);
  ctx.restore();

  function row(team, points, homeTeam, y, won) {
    const club = clubName(team);
    const status = (homeTeam ? "HOME" : "AWAY") + (won ? "  /  WINNER" : "");
    ctx.fillStyle = "#1d2929";
    ctx.fillRect(62, y, 1076, 191);
    ctx.fillStyle = hexColor(team?.color, quiet);
    ctx.fillRect(62, y, 8, 191);
    displayText(ctx, status, 99, y + 48, 650, 23, 20, won ? mint : quiet, "700", label);
    displayText(ctx, club, 97, y + 142, 693, 79, 48, chalk);
    ctx.save();
    ctx.textAlign = "right";
    displayText(ctx, points, 1098, y + 148, 266, 140, 64, won ? mint : chalk);
    ctx.restore();
  }

  row(home, score[0], true, 236, score[0] > score[1]);
  row(away, score[1], false, 435, score[1] > score[0]);
  rule(665);
  const recap =
    detail ||
    (score[0] === score[1]
      ? "Even at the buzzer."
      : clubName(score[0] > score[1] ? home : away) + " win at the buzzer.");
  ctx.font = "500 37px Arial, sans-serif";
  const lines = noteLines(ctx, recap, 1030, 2);
  lines.forEach((line, i) =>
    displayText(ctx, line, 64, 724 + i * 42, 1040, 37, 30, chalk, "500", label),
  );

  // PNG export is synchronous to retain the browser's click gesture on mobile.
  const anchor = document.createElement("a");
  anchor.download = "rimwake-" + date + "-" + score[0] + "-" + score[1] + ".png";
  anchor.href = canvas.toDataURL("image/png");
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  return anchor.download;
}
