import { drawWake, RIMWAKE } from "./mark.js";
import { clubSeedKey } from "./league-ids.js";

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

// Each ordered club pairing appears once per cycle. The seeding keys keep old
// dated invitations on their original rosters after a club rename.
export function dailyFixture(dateKey, teams) {
  const key = utcDate(dateKey);
  if (!Array.isArray(teams) || teams.length < 2) throw new RangeError("A fixture needs two clubs.");
  const clubs = teams.slice().sort((a, b) => {
    const first = clubSeedKey(a.id),
      second = clubSeedKey(b.id);
    return first < second ? -1 : first > second ? 1 : 0;
  });
  if (
    clubs.some((team) => !team.id) ||
    new Set(clubs.map((team) => clubSeedKey(team.id))).size !== clubs.length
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
  for (const c of ["clutch-v1", key, clubSeedKey(home.id), clubSeedKey(away.id)].join("/")) {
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
  return team?.name || "Rimwake club";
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

// Called directly by the final scorecard button. Everything is drawn locally.
export function downloadScorecard({
  home,
  away,
  score,
  modeTitle = "Exhibition",
  detail = "",
  dateKey,
  chemistry,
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
  const { ink, paper, accent, homeKit } = RIMWAKE;
  const quiet = "#bdc8ed";
  const date = utcDate(dateKey);
  const rule = (y) => {
    ctx.fillStyle = "#343f63";
    ctx.fillRect(62, y, 1076, 2);
  };
  const display = 'Broadcast, "Arial Narrow", Arial, sans-serif';
  const label = "Arial, sans-serif";

  ctx.fillStyle = ink;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  // Reuse the decoded title art without delaying a mobile download gesture.
  const art = (selector) => document.querySelector?.(selector);
  const wordmark = art(".homeSelection h1 img");
  const jumper = art(".jumper");
  if (wordmark?.naturalWidth) {
    ctx.drawImage(wordmark, 64, 25, 305, 81);
  } else {
    drawWake(ctx, 90, 73, 78, accent);
    displayText(ctx, "RIMWAKE", 142, 88, 252, 56, 40, paper, "italic 800", display);
  }
  if (jumper?.naturalWidth) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(590, 0, 240, 235);
    ctx.clip();
    ctx.drawImage(jumper, 585, 8, 244, 254);
    ctx.restore();
  }
  ctx.save();
  ctx.textAlign = "right";
  displayText(ctx, date, 1136, 80, 290, 27, 24, quiet, "500", label);
  ctx.restore();
  rule(122);

  const mode = modeTitle.split(" · ")[0];
  displayText(ctx, mode.toUpperCase(), 64, 198, 519, 58, 32, paper, "italic 800", display);
  ctx.save();
  ctx.textAlign = "right";
  displayText(ctx, "FINAL", 1135, 193, 230, 29, 24, "#ff975b", "700", label);
  ctx.restore();

  function row(team, points, side, y, won) {
    const club = clubName(team);
    const homeTeam = side === 0;
    const status = (homeTeam ? "HOME" : "AWAY") + (won ? "  /  WINNER" : "");
    const primary = homeTeam ? paper : ink;
    const trim = homeTeam ? accent : homeKit;
    ctx.fillStyle = homeTeam ? homeKit : paper;
    ctx.fillRect(62, y, 1076, 191);
    ctx.fillStyle = homeTeam ? trim : ink;
    ctx.fillRect(62, y, 8, 191);
    displayText(ctx, status, 99, y + 44, 650, 23, 20, primary, "700", label);
    displayText(ctx, club, 97, y + 130, 693, 79, 48, primary);
    const value = chemistry?.[side];
    if (Number.isFinite(value) && value >= 0 && value <= 100) {
      displayText(
        ctx,
        "CHEMISTRY  " + Math.round(value) + "%",
        100,
        y + 168,
        205,
        20,
        18,
        primary,
        "700",
        label,
      );
      ctx.fillStyle = homeTeam ? "#202b60" : "#bed0f7";
      ctx.fillRect(314, y + 155, 150, 9);
      ctx.fillStyle = trim;
      ctx.fillRect(314, y + 155, (150 * value) / 100, 9);
    }
    ctx.save();
    ctx.textAlign = "right";
    displayText(ctx, points, 1098, y + 148, 266, 140, 64, won ? trim : primary);
    ctx.restore();
  }

  row(home, score[0], 0, 236, score[0] > score[1]);
  row(away, score[1], 1, 435, score[1] > score[0]);
  rule(665);
  const recap =
    detail ||
    (score[0] === score[1]
      ? "Even at the buzzer."
      : clubName(score[0] > score[1] ? home : away) + " win at the buzzer.");
  ctx.font = "500 37px Arial, sans-serif";
  const lines = noteLines(ctx, recap, 1030, 2);
  lines.forEach((line, i) =>
    displayText(ctx, line, 64, 724 + i * 42, 1040, 37, 30, paper, "500", label),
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

// Walk the retained scoring plays backward from the actual final. Only credit
// a player if that basket gave the winning team its last uninterrupted lead.
export function decidingBasket(state) {
  const winner = state.score[0] > state.score[1] ? 0 : 1;
  let margin = state.score[winner] - state.score[1 - winner];
  if (margin <= 0) return "";
  for (let i = state.events.length - 1; i >= 0; i--) {
    const e = state.events[i];
    if (e.type !== "score" || ![2,3].includes(e.points)) continue;
    margin -= e.team === winner ? e.points : -e.points;
    if (margin > 0) continue;
    const player = state.players.find(p => p.id === e.playerId);
    if (!player) return "";
    return player.name + (e.dunk ? " dunked" : e.points === 3 ? " hit a three" : " scored") + " to take the lead for good.";
  }
  return "";
}
