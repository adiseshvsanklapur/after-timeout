import { node } from "./career-menu.js";
import { ARCHETYPES, SCOUT_RATINGS, archetypeIcon, scoutingReport } from "./scouting.js";

const BOX = [
  ["points", "PTS", "Points"],
  ["rebounds", "REB", "Rebounds"],
  ["assists", "AST", "Assists"],
  ["steals", "STL", "Steals"],
];

function setText(cell, value) {
  const text = value == null ? "—" : String(value);
  if (cell.textContent !== text) cell.textContent = text;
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
export function createStatSheet(root, state, config, { title, id, final = false }) {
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
  if (config.start?.homeScore || config.start?.awayScore) {
    content.append(node(doc, "p", "Player stats cover this closing stretch.", "sheetSpanNote"));
  }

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
    const { fields, shooting } = profileFields;
    setText(shooting, player.fgm == null || player.fga == null ? null : player.fgm + "/" + player.fga);
    for (const key of Object.keys(fields)) setText(fields[key], player[key]);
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
      ["fg", "FGM/A"], ["threes", "3PM"], ["blocks", "BLK"], ["turnovers", "TO"],
    ], "scoutExtra");
    // Compact older peer packets only carry PTS/REB/AST/STL.
    const { fg: shooting, ...fields } = extras.values;
    profileFields = { fields, shooting };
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
    if (!practice) {
      const reserves = reserveList(doc, team, players);
      if (reserves) group.append(reserves);
    }
    groups.push({ side: index, score });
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
    for (const { side, score } of groups) setText(score, state.score[side]);
    for (const { player, counts, line } of rows) {
      line.classList.toggle("controlled", !final && player.id === state.controlled);
      BOX.forEach(([key], index) => setText(counts[index], player[key]));
    }
    detailNumbers();
    lastEvent = event;
    lastControlled = state.controlled;
  }
  update();
  if (practice && rows.length === 1) select(rows[0]);
  return { update };
}
