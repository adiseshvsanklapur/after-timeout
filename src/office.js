import { TEAMS, TRAINING_COST, getTeam, getStandings, nextFixture } from "./franchise.js";

const skills = { shoot: "Shooting", defense: "Defense", speed: "Speed", finish: "Finishing" };
const results = {
  champion: "League champions",
  "runner-up": "League runners-up",
  semifinalist: "Semifinal finish",
  "missed playoffs": "Regular season complete",
};

export function mountOffice(
  root,
  {
    career,
    teamList = TEAMS,
    onPlay,
    onTrain,
    onRotate,
    onNextSeason,
    onHome,
    hasCheckpoint = false,
    saveMessage = "",
  },
) {
  const doc = root.ownerDocument;
  const clubs = new Map(teamList.map((team) => [team.id, team]));
  const team = getTeam(career);
  const fixture = nextFixture(career);
  const standings = getStandings(career);
  const record = standings.find((row) => row.teamId === career.teamId);
  const latest = career.honors.at(-1);
  const clubName = (club) => club.city + " " + club.name;

  function el(tag, text, cls) {
    const node = doc.createElement(tag);
    if (text !== undefined) node.textContent = String(text);
    if (cls) node.className = cls;
    return node;
  }
  function button(text, callback, cls) {
    const b = el("button", text, cls);
    b.type = "button";
    b.addEventListener("click", () => callback?.());
    return b;
  }
  function section(title, className = "panel") {
    const node = el("section", undefined, className);
    node.append(el("h2", title));
    return node;
  }
  function pill(club) {
    const mark = el("span", undefined, "teamPill");
    mark.style.backgroundColor = club.color;
    mark.setAttribute("aria-hidden", "true");
    return mark;
  }
  function table(columns, title) {
    const table = el("table"),
      header = el("thead"),
      row = el("tr"),
      body = el("tbody");
    table.setAttribute("aria-label", title);
    for (const name of columns) {
      const heading = el("th", name);
      heading.scope = "col";
      row.append(heading);
    }
    header.append(row);
    table.append(header, body);
    return { table, body };
  }
  function select(parent, name, options) {
    const label = el("label", name);
    const field = el("select");
    field.setAttribute("aria-label", name);
    for (const [value, text] of options) {
      const option = el("option", text);
      option.value = value;
      field.append(option);
    }
    field.disabled = hasCheckpoint;
    label.append(field);
    parent.append(label);
    return field;
  }
  function details(parent, title) {
    const node = el("details");
    const summary = el("summary", title, "utilityButton");
    summary.style.cursor = "pointer";
    node.append(summary);
    parent.append(node);
    return node;
  }

  root.classList.add("frontOffice");
  const head = el("div", undefined, "screenHead"),
    intro = el("div");
  intro.append(el("p", `Franchise · Season ${career.season}`, "eyebrow"), el("h1", clubName(team)));
  intro.append(
    el("p", `${record.wins}–${record.losses} record · ${career.funds} development credits`),
  );
  head.append(intro, button("Back to arena", onHome, "utilityButton"));

  const grid = el("div", undefined, "officeGrid"),
    league = el("div"),
    roster = el("div");
  grid.append(league, roster);
  const next = el("section", undefined, "panel nextGame");
  league.append(next);
  if (fixture) {
    next.append(
      el("span", fixture.roundLabel, "eyebrow"),
      el("h2", "vs. " + clubName(fixture.away)),
    );
    const status =
      fixture.stage === "regular"
        ? `Regular season · Top four qualify for the playoffs`
        : fixture.stage === "semifinal"
          ? "Single elimination · Winner advances to the league final"
          : "Championship game · Winner takes the league title";
    next.append(el("p", status));
    const actions = el("div", undefined, "buttons");
    actions.append(button(hasCheckpoint ? "Resume game" : "Play game", onPlay, "primary"));
    next.append(actions);
  } else if (latest) {
    next.append(el("span", "Final result", "eyebrow"), el("h2", results[latest.result]));
    next.append(
      el("p", `${clubName(clubs.get(latest.championId))} won the season ${latest.season} title.`),
    );
    const actions = el("div", undefined, "buttons");
    actions.append(button("Start season " + (career.season + 1), onNextSeason, "primary"));
    next.append(actions);
  }

  const board = section("League standings"),
    ranking = table(["#", "Club", "W", "L", "+ / −"], "League standings");
  for (const row of standings) {
    const club = clubs.get(row.teamId);
    const tr = el("tr", undefined, row.teamId === career.teamId ? "yourTeam" : "");
    const name = el("td");
    name.append(pill(club), doc.createTextNode(club.city));
    tr.append(
      el("td", row.rank),
      name,
      el("td", row.wins),
      el("td", row.losses),
      el("td", row.differential > 0 ? "+" + row.differential : row.differential),
    );
    ranking.body.append(tr);
  }
  board.append(ranking.table);
  league.append(board);

  if (career.playoffSeeds.length) {
    const playoffs = section("Playoff bracket");
    const [a, b, c, d] = career.playoffSeeds;
    const rows = table(["Round", "Matchup", "Result"], "Playoff bracket");
    function playoffRow(stage, label, pair) {
      const game = career.games.find(
        (g) => g.stage === stage && pair.includes(g.homeId) && pair.includes(g.awayId),
      );
      const [one, two] = game ? [game.homeId, game.awayId] : pair;
      const tr = el("tr");
      tr.append(
        el("td", label),
        el("td", clubs.get(one).short + " · " + clubs.get(two).short),
        el("td", game ? game.homeScore + "–" + game.awayScore : "Upcoming"),
      );
      rows.body.append(tr);
    }
    playoffRow("semifinal", "Semifinal", [a, d]);
    playoffRow("semifinal", "Semifinal", [b, c]);
    if (career.finalists.length === 2) playoffRow("final", "Final", career.finalists);
    playoffs.append(rows.table);
    league.append(playoffs);
  }
  const seasonGames = career.history.filter((g) => g.season === career.season);
  if (seasonGames.length) {
    const schedule = section("Game log"),
      log = table(["Round", "Opponent", "Result"], "This season’s results");
    for (const [i, game] of seasonGames.entries()) {
      const row = el("tr");
      row.append(
        el(
          "td",
          game.stage === "regular"
            ? "Game " + (i + 1)
            : game.stage === "final"
              ? "Final"
              : "Semifinal",
        ),
        el("td", clubs.get(game.opponentId).city),
        el("td", (game.won ? "W  " : "L  ") + game.homeScore + "–" + game.awayScore),
      );
      log.body.prepend(row);
    }
    schedule.append(log.table);
    league.append(schedule);
  }
  if (career.honors.length) {
    const archive = section("Season history");
    const past = table(["Year", "Record", "Outcome"], "Season history");
    for (const honor of career.honors) {
      const tr = el("tr");
      tr.append(
        el("td", honor.season),
        el("td", honor.wins + "–" + honor.losses),
        el("td", results[honor.result]),
      );
      past.body.prepend(tr);
    }
    archive.append(past.table);
    league.append(archive);
  }

  const lineup = section("Rotation");
  roster.append(lineup);
  for (const [index, player] of team.players.entries()) {
    if (index === 0 || index === 5)
      lineup.append(el("h3", index === 0 ? "Starting five" : "Bench"));
    const row = el("div", undefined, "rosterLine");
    const name = el("div");
    name.append(
      el("b", player.name),
      el(
        "small",
        `Shot ${player.shoot} · Defense ${player.defense} · Speed ${player.speed} · Finish ${player.finish}`,
      ),
    );
    row.append(el("span", player.number, "jersey"), name, el("b", player.position));
    lineup.append(row);
  }
  if (hasCheckpoint) lineup.append(el("p", "The lineup is locked for the game in progress."));
  const changes = details(lineup, "Edit starting five");
  const options = (group) => group.map((p) => [p.id, p.name + " · " + p.position]);
  const starter = select(changes, "Move to bench", options(team.players.slice(0, 5)));
  const substitute = select(changes, "Move into starting five", options(team.players.slice(5)));
  const swap = button(
    "Swap players",
    () => onRotate?.(starter.value, substitute.value),
    "secondary",
  );
  swap.disabled = hasCheckpoint;
  const swapButtons = el("div", undefined, "buttons");
  swapButtons.append(swap);
  changes.append(swapButtons);

  const training = section("Player development");
  training.append(
    el(
      "p",
      `Spend ${TRAINING_COST} credits to add 3 rating points to one skill, up to 99. Each game earns a credit. Wins earn one more.`,
    ),
  );
  const athlete = select(training, "Player", options(team.players));
  const stat = select(training, "Skill", Object.entries(skills));
  const train = button("Train player", () => onTrain?.(athlete.value, stat.value), "primary");
  const preview = el("p", undefined, "dataLabel");
  function updatePreview() {
    const rating = team.players.find((p) => p.id === athlete.value)[stat.value];
    preview.textContent = `${skills[stat.value]} · ${rating} → ${Math.min(99, rating + 3)} · ${career.funds} credits available`;
    train.disabled = hasCheckpoint || career.funds < TRAINING_COST || rating >= 99;
  }
  athlete.addEventListener("change", updatePreview);
  stat.addEventListener("change", updatePreview);
  updatePreview();
  const trainButtons = el("div", undefined, "buttons");
  trainButtons.append(train);
  training.append(preview, trainButtons);
  roster.append(training);

  const save = el("p", saveMessage || "Save location · This browser", "dataLabel");
  save.setAttribute("role", "status");
  root.replaceChildren(head, grid, save);
}
