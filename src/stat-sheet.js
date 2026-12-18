import { node } from "./career-menu.js";
import { ARCHETYPES, SCOUT_RATINGS, archetypeIcon, scoutingReport } from "./scouting.js";
import { drawCourtDiagram } from "./film-room.js";

const BOX = [
  ["points", "PTS", "Points"],
  ["rebounds", "REB", "Rebounds"],
  ["assists", "AST", "Assists"],
  ["steals", "STL", "Steals"],
  ["blocks", "BLK", "Blocks"],
];

// Use the players on this device's side of the court. A guest receives
// player lines but no separate live team counters. Old snapshots omit BLK.
function playerTotal(players, key) {
  let total = 0;
  for (const player of players) {
    if (!Number.isFinite(player[key])) return null;
    total += player[key];
  }
  return total;
}

export function statComparison(state) {
  const sides = [0, 1].map(side => state.players.filter(player => player.team === side));
  return [
    ["Points", ...state.score],
    ...BOX.slice(1).map(([key, , label]) => [
      label, ...sides.map(players => playerTotal(players, key) ?? "—"),
    ]),
  ];
}

function setText(cell, value) {
  const text = value == null ? "—" : String(value);
  if (cell.textContent !== text) cell.textContent = text;
}

// Practice re-creates the simulation at each fixed spot. Own the session
// totals here and resolve the pending release only on the actual rim event.
export function createShotLog(events = []) {
  const log = { pending: null, recent: [], fga: 0, fgm: 0, points: 0, threes: 0, streak: 0, best: 0 };
  for (const event of events) recordShot(log, event);
  return log;
}

export function recordShot(log, event) {
  if (event.type === "shot") {
    log.pending = event.team === 0 ? event : null;
    return;
  }
  if (!log.pending || !["score", "miss", "block"].includes(event.type)) return;
  const made = event.type === "score";
  const shot = log.pending;
  log.pending = null;
  log.fga++;
  if (made) {
    log.fgm++;
    log.points += event.points;
    if (event.points === 3) log.threes++;
  }
  log.streak = made ? log.streak + 1 : 0;
  log.best = Math.max(log.best, log.streak);
  log.recent.push({ ...shot, made, result: event.type, settledAt: event.time });
  if (log.recent.length > 12) log.recent.shift();
}

export function shotAdvice(shot) {
  if (!shot) return "";
  if (shot.result === "block") return "Blocked · Create space";
  if (Number.isInteger(shot.releaseMs) && shot.releaseMs !== 0)
    return Math.abs(shot.releaseMs) + " ms " + (shot.releaseMs < 0 ? "early" : "late");
  if (shot.release === "Left of rim") return "Left · Aim right";
  if (shot.release === "Right of rim") return "Right · Aim left";
  if (shot.release === "Long") return "Long · Release earlier";
  if (shot.release === "Short") {
    if (shot.power === 0 && shot.range <= 8) return "Release inside the box";
    if (shot.dunk) return "Short · Extend the dunk";
    return shot.range >= 9 ? "Short · Hold longer" : "Short · Add power";
  }
  return "";
}

// Fixed practice spots often produce identical release coordinates. Keep
// the true location and show one makes/attempts badge for that stack.
export function chartLocations(shots) {
  const groups = new Map();
  for (const shot of shots) {
    if (!Array.isArray(shot.spot) || shot.spot.length !== 2 || !shot.spot.every(Number.isFinite)) continue;
    const key = shot.spot.join(",");
    const group = groups.get(key) ?? { spot: shot.spot, makes: 0, attempts: 0 };
    group.attempts++;
    if (shot.made) group.makes++;
    group.latest = shot;
    groups.delete(key);
    groups.set(key, group);
  }
  return [...groups.values()];
}

function paintChart(canvas, shots) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.setTransform(3, 0, 0, 3, 0, 0);
  ctx.clearRect(0, 0, 224, 124);
  const { x, z } = drawCourtDiagram(ctx, 224, 124);
  ctx.lineCap = "round";
  for (const { latest: shot, makes, attempts } of chartLocations(shots)) {
    const cx = x(shot.spot[0]), cy = z(shot.spot[1]);
    if (attempts > 1) {
      const label = makes + "/" + attempts;
      ctx.font = "700 14px Score, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const width = Math.ceil(ctx.measureText(label).width) + 8;
      const left = Math.max(1, Math.min(223 - width, cx - width / 2));
      const top = Math.max(1, Math.min(105, cy - 9));
      ctx.fillStyle = "#0b1020";
      ctx.fillRect(left, top, width, 18);
      ctx.lineWidth = 1;
      ctx.strokeStyle = shot === shots.at(-1) ? "#f4f6ff" : "#596893";
      ctx.strokeRect(left, top, width, 18);
      ctx.fillStyle = shot.made ? "#bcc9ff" : "#ffad82";
      ctx.fillText(label, left + width / 2, top + 9);
      continue;
    }
    ctx.beginPath();
    ctx.arc(cx, cy, 5.6, 0, Math.PI * 2);
    ctx.fillStyle = "#0b1020";
    ctx.fill();
    if (shot === shots.at(-1)) {
      ctx.strokeStyle = "#f4f6ff";
      ctx.lineWidth = 1.1;
      ctx.stroke();
    }
    ctx.beginPath();
    if (shot.made) {
      ctx.fillStyle = "#94aaff";
      ctx.arc(cx, cy, 3.6, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.strokeStyle = "#ff9561";
      ctx.lineWidth = 2;
      ctx.moveTo(cx - 2.5, cy - 2.5);
      ctx.lineTo(cx + 2.5, cy + 2.5);
      ctx.moveTo(cx + 2.5, cy - 2.5);
      ctx.lineTo(cx - 2.5, cy + 2.5);
      ctx.stroke();
    }
  }
}

function shotChart(doc, log, practice) {
  const details = node(doc, "details", undefined, "shotChart");
  details.open = true;
  const title = node(doc, "summary", practice ? "Shot chart" : "Team shots");
  const line = node(doc, "b");
  title.append(line);
  const graph = node(doc, "div", undefined, "shotDiagram");
  const canvas = node(doc, "canvas");
  canvas.width = 672;
  canvas.height = 372;
  canvas.setAttribute("role", "img");
  const key = node(doc, "div", undefined, "shotLegend");
  key.append(node(doc, "span", "Made", "madeKey"), node(doc, "span", "Missed", "missedKey"));
  const streak = node(doc, "b");
  if (practice) key.append(streak);
  const last = node(doc, "p");
  graph.append(canvas, key);
  details.append(title, graph, last);
  let attempts = -1;
  function update() {
    if (attempts === log.fga) return;
    attempts = log.fga;
    const shots = log.recent;
    const latest = shots.at(-1);
    const makes = shots.filter(shot => shot.made).length;
    const count = practice ? log.fga : shots.length;
    const total = practice ? log.fgm : makes;
    const ratio = count ? total + "/" + count + " · " + Math.round(total * 100 / count) + "%" : "";
    setText(line, !practice && shots.length === 12 ? "Last 12 · " + ratio : ratio);
    paintChart(canvas, shots);
    canvas.setAttribute("aria-label", shots.length
      ? shots.map(shot => (shot.made ? "Made" : "Missed") + (Number.isFinite(shot.range)
          ? " from " + Math.round(shot.range * 3.28084) + " feet" : "")).join(". ")
      : "No shots yet");
    if (practice) {
      streak.hidden = !log.best;
      setText(streak, log.streak + " straight · Best " + log.best);
    }
    last.hidden = !latest;
    if (latest) {
      const distance = Number.isFinite(latest.range) ? Math.round(latest.range * 3.28084) + " ft" : "";
      const result = latest.made ? "Made" : latest.result === "block" ? "Blocked" : "Missed";
      const note = practice && !latest.made ? shotAdvice(latest) : "";
      setText(last, ["Last shot", distance, note || result].filter(Boolean).join(" · "));
    }
  }
  return { details, update };
}

export function scoutIdentity(doc, player) {
  const report = scoutingReport(player);
  const role = ARCHETYPES[report.role];
  const label = node(doc, "span", undefined, "scoutIdentity");
  label.append(archetypeIcon(doc, report.role), node(doc, "span", role.name));
  const overall = node(doc, "b", report.overall + " OVR", "scoutOverall");
  overall.title = "Overall rating · average of shooting, finishing, speed and defense";
  label.append(overall);
  return label;
}

function reserveList(doc, team, participants) {
  const active = new Set(participants.map((p) => p.rosterId));
  const reserves = team.players.filter((player, slot) => !active.has(player.id ?? slot));
  if (!reserves.length) return null;
  const details = node(doc, "details", undefined, "sheetReserves");
  const summary = node(doc, "summary", "Reserves · " + reserves.length);
  const list = node(doc, "ul");
  for (const player of reserves) {
    const row = node(doc, "li");
    const status = node(doc, "abbr", "DNP");
    status.title = "Did not play";
    row.append(node(doc, "b", player.name), status, scoutIdentity(doc, player));
    list.append(row);
  }
  details.append(summary, list);
  return details;
}

// Uses the actual match roster, including a rotated starter or a drafted guard.
// Both peers' team zero is their own team, even though the array order and the
// IDs received over the wire still belong to the authoritative host.
export function createStatSheet(root, state, config, { title, id, final = false, shotLog }) {
  const doc = root.ownerDocument;
  const content = node(doc, "div", undefined, "playerSheet");
  const practice = !!state.practiceShooterId;
  const teams = [config.home, config.away];
  const groups = [];
  const rows = [];
  let selected = null;
  let lastEvent = -1;
  let lastControlled = null;
  const panel = node(doc, "section", undefined, "scoutProfile");
  panel.id = id + "-profile";
  panel.hidden = true;
  const expansion = node(doc, "tr", undefined, "scoutExpansion");
  expansion.hidden = true;
  const detailCell = expansion.insertCell();
  detailCell.colSpan = BOX.length + 2;
  let profileFields;
  if (title) content.append(node(doc, "h2", title));
  const closingStretch = config.start?.homeScore || config.start?.awayScore;
  if (closingStretch) {
    content.append(node(doc, "p", "Player stats cover this closing stretch.", "sheetSpanNote"));
  }
  const chart = shotLog && shotChart(doc, shotLog, practice);
  if (chart) content.append(chart.details);

  function detailLine(items, cls) {
    const line = node(doc, "dl", undefined, cls);
    const values = {};
    for (const [key, title] of items) {
      const pair = node(doc, "div");
      const value = node(doc, "dd", "—");
      pair.append(node(doc, "dt", title), value);
      line.append(pair);
      values[key] = value;
    }
    return { line, values };
  }
  function detailNumbers() {
    if (!selected) return;
    const { player } = selected;
    const totals = practice && shotLog ? shotLog : player;
    const { fields, shooting, percentage } = profileFields;
    const inFlight = !practice && shotLog?.pending?.playerId === player.id;
    const attempts = totals.fga == null ? null : Math.max(0, totals.fga - Number(inFlight));
    setText(shooting, totals.fgm == null || attempts == null ? null : totals.fgm + "/" + attempts);
    setText(percentage, totals.fgm != null && attempts ? Math.round(100 * totals.fgm / attempts) + "%" : null);
    for (const key of Object.keys(fields)) setText(fields[key], totals[key] ?? player[key]);
  }
  function select(row) {
    const close = selected === row;
    if (selected) selected.button.setAttribute("aria-expanded", "false");
    selected = close ? null : row;
    expansion.hidden = panel.hidden = !selected;
    if (!selected) {
      content.append(panel);
      expansion.remove();
      return;
    }
    detailCell.append(panel);
    row.button.setAttribute("aria-expanded", "true");
    const { player, report } = row;
    const role = ARCHETYPES[report.role];
    const heading = node(doc, "h3", player.name);
    heading.id = id + "-player-name";
    panel.setAttribute("aria-labelledby", heading.id);
    const info = node(doc, "div", undefined, "scoutHeading");
    const rosterPlayer = teams[player.team].players.find((member) => member.id === player.rosterId);
    const position = [rosterPlayer?.position, "#" + player.number].filter(Boolean).join(" · ");
    info.append(heading, node(doc, "span", position));
    const skills = detailLine(Object.entries(SCOUT_RATINGS), "scoutSkills");
    const extras = detailLine([
      ["fg", "FGM/A"], ["percentage", "FG%"], ["threes", "3PM"], ["turnovers", "TO"],
    ], "scoutExtra");
    const { fg: shooting, percentage, ...fields } = extras.values;
    profileFields = { fields, shooting, percentage };
    for (const [key, value] of Object.entries(report.ratings)) setText(skills.values[key], value);
    const strategy = node(doc, "p", role.cue);
    panel.replaceChildren(info, scoutIdentity(doc, player), strategy, skills.line, extras.line);
    row.line.after(expansion);
    detailNumbers();
  }

  for (const [index, team] of teams.entries()) {
    const players = state.players.filter((p) => p.team === index && (!practice || p.id === state.practiceShooterId));
    if (!players.length) continue;
    const group = node(doc, "section", undefined, "sheetTeam");
    group.dataset.side = index;
    const band = node(doc, "div", undefined, "sheetTeamHead");
    const name = node(doc, "h3", team.name);
    const score = node(doc, "b");
    score.hidden = practice;
    band.append(name, node(doc, "small", index ? "Opponent" : "Your team"), score);
    const table = node(doc, "table", undefined, "sheetTable");
    table.setAttribute("aria-label", team.name + " player statistics");
    const head = table.createTHead().insertRow();
    for (const [label, help] of [["Player", "Player profile"], ["OVR", "Overall rating"], ...BOX.map(([, abbr, full]) => [abbr, full])]) {
      const th = node(doc, "th", label);
      th.scope = "col";
      th.title = help;
      th.setAttribute("aria-label", help);
      head.append(th);
    }
    const body = table.createTBody();
    if (final) players.sort((a, b) => b.points - a.points || b.rebounds - a.rebounds);
    for (const player of players) {
      const line = body.insertRow();
      const nameCell = node(doc, "th");
      nameCell.scope = "row";
      const button = node(doc, "button", undefined, "scoutPlayer");
      button.type = "button";
      button.setAttribute("aria-expanded", "false");
      button.setAttribute("aria-controls", panel.id);
      const report = scoutingReport(player);
      const role = ARCHETYPES[report.role];
      const identity = node(doc, "span");
      identity.append(node(doc, "b", player.name), node(doc, "small", role.name));
      button.append(archetypeIcon(doc, report.role), identity);
      nameCell.append(button);
      line.append(nameCell);
      const rating = line.insertCell();
      rating.className = "sheetRating";
      rating.textContent = report.overall;
      const counts = BOX.map(() => line.insertCell());
      const row = { player, report, button, line, counts };
      rows.push(row);
      button.addEventListener("click", () => select(row));
    }
    group.append(band, table);
    let totals;
    if (!practice) {
      const footer = table.createTFoot().insertRow();
      const label = node(doc, "th", closingStretch ? "This stretch" : "Team total");
      label.scope = "row";
      label.colSpan = 2;
      footer.append(label);
      totals = BOX.map(() => footer.insertCell());
      const reserves = reserveList(doc, team, players);
      if (reserves) group.append(reserves);
    }
    groups.push({ side: index, score, players, totals });
    content.append(group);
  }
  content.append(panel);
  if (final && state.chemistry) {
    const note = node(doc, "p", "Final chemistry · " + teams.map((t, i) =>
      t.name + " " + state.chemistry[i].value + "/100").join(" · "), "sheetSpanNote");
    content.append(note);
  }
  root.replaceChildren(content);
  function update() {
    const event = state.lastEvent?.id ?? 0;
    if (lastEvent === event && lastControlled === state.controlled) return;
    for (const { side, score, players, totals } of groups) {
      setText(score, state.score[side]);
      if (totals) BOX.forEach(([key], index) => setText(totals[index], playerTotal(players, key)));
    }
    for (const { player, counts, line } of rows) {
      line.classList.toggle("controlled", !final && player.id === state.controlled);
      BOX.forEach(([key], index) => setText(counts[index], practice && shotLog && key === "points" ? shotLog.points : player[key]));
    }
    chart?.update();
    detailNumbers();
    lastEvent = event;
    lastControlled = state.controlled;
  }
  update();
  if (practice && rows.length === 1) select(rows[0]);
  return { update };
}
