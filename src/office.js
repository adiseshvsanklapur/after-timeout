import { scoutIdentity } from "./stat-sheet.js";
import {
  careerNav,
  confirmReplacement,
  difficultyText,
  jersey,
  menuButton,
  menuTabs,
  node,
} from "./career-menu.js";
import {
  CITY_TEAMS,
  franchiseTeams,
  playoffPairings,
  rivalryRecord,
  TRAINING_COST,
  getTeam,
  getStandings,
  nextFixture,
  seasonSchedule,
} from "./franchise.js";

const skills = {
  shoot: "Shooting",
  defense: "Defense",
  speed: "Speed",
  finish: "Finishing",
};
const outcomes = {
  champion: "League champions",
  "runner-up": "League runners-up",
  quarterfinalist: "Quarterfinal finish",
  semifinalist: "Semifinal finish",
  "missed playoffs": "Missed playoffs",
};
const sections = ["Season", "Roster", "League"];

export function mountOffice(
  root,
  {
    career,
    teamList = franchiseTeams(career),
    onPlay,
    onTrain,
    onRotate,
    onNextSeason,
    onRestart,
    onHome,
    onSettings,
    onLeaderboard,
    hasCheckpoint = false,
    difficultyLabel = "Medium",
    getDifficultyLabel = () => difficultyLabel,
    saveMessage = "",
    view = {},
  },
) {
  const doc = root.ownerDocument;
  const clubs = new Map(teamList.map((club) => [club.id, club]));
  const team = getTeam(career);
  const fixture = nextFixture(career);
  const standings = getStandings(career);
  const record = standings.find((row) => row.teamId === career.teamId);
  const priorFocus = root.contains(doc.activeElement) ? doc.activeElement.id : "";
  view.tab ??= "Season";
  view.skill ??= "shoot";

  const el = (tag, text, cls) => node(doc, tag, text, cls);
  const button = (label, action, cls) => menuButton(doc, label, action, cls);
  function select(label, id, options, value) {
    const wrapper = el("label", label, "officeField");
    const control = el("select");
    control.id = id;
    for (const [key, label] of options) {
      const option = el("option", label);
      option.value = key;
      control.append(option);
    }
    if (value && options.some(([key]) => key === value)) control.value = value;
    wrapper.append(control);
    return { wrapper, control };
  }
  function section(title, description) {
    const node = el("section", undefined, "officeSection");
    node.append(el("h2", title));
    if (description) node.append(el("p", description, "officeNote"));
    return node;
  }
  function table(label, columns) {
    const node = el("table", undefined, "officeTable");
    node.setAttribute("aria-label", label);
    const thead = node.createTHead();
    const headings = thead.insertRow();
    for (const col of columns) {
      const th = el("th", col);
      th.scope = "col";
      headings.append(th);
    }
    return { node, rows: node.createTBody() };
  }
  function scoreText(score) {
    const [us, them] = score;
    return (us > them ? "W" : "L") + " · " + us + "–" + them;
  }

  const head = el("header", undefined, "officeHead");
  const clubHeading = el("div");
  clubHeading.append(
    el("p", "Franchise · Season " + career.season, "officeKicker"),
    el("h1", team.name),
  );
  const stats = el("dl", undefined, "officeSummary");
  const standing = el("div");
  standing.append(el("dt", "Record"), el("dd", record.wins + "–" + record.losses));
  stats.append(standing);
  head.append(jersey(doc, team.short, team.players[0].number), clubHeading, stats);
  const content = el("div", undefined, "officeContent");
  content.id = "office-content";
  const tabs = menuTabs(doc, "Franchise sections", sections, content, view.tab, (tab) => {
    view.tab = tab;
    render();
  });
  function season() {
    const card = el("section", undefined, "officeFixture matchPreview");
    if (fixture) {
      const fixtureHead = el("p", undefined, "officeKicker");
      fixtureHead.append(
        fixture.roundLabel + " · ",
        difficultyText(doc, hasCheckpoint ? difficultyLabel : getDifficultyLabel(), hasCheckpoint),
      );
      const matchup = el("div", undefined, "fixtureTeams");
      const opponent = el("h2", fixture.away.name);
      opponent.prepend(el("small", "vs. "));
      matchup.append(opponent);
      card.append(fixtureHead, matchup);
      if (fixture.rivalry) {
        const record = rivalryRecord(career, fixture.away.id);
        const line = record.last
          ? "Series " +
            record.wins +
            "–" +
            record.losses +
            " · Last meeting " +
            (record.last.won ? "W " : "L ") +
            record.last.homeScore +
            "–" +
            record.last.awayScore
          : "First meeting";
        card.append(el("p", fixture.rivalry + " · " + line, "officeNote derbyLedger"));
      }
      card.append(button(hasCheckpoint ? "Resume game" : "Play game", onPlay, "officePlay"));
    } else {
      const honor = career.honors.at(-1);
      card.append(
        el("p", "Season " + career.season + " complete", "officeKicker"),
        el("h2", outcomes[honor.result], "fixtureOutcome"),
        el("p", clubs.get(honor.championId).name + " won the league title.", "officeNote"),
        button("Start season " + (career.season + 1), onNextSeason, "officePlay"),
      );
    }
    const calendar = el("details", undefined, "seasonCalendar");
    calendar.open = view.scheduleOpen ?? false;
    const schedule = seasonSchedule(career);
    const playoffLabel = (stage) => stage[0].toUpperCase() + stage.slice(1);
    const summary = el("summary");
    summary.append(
      el("b", "Season schedule"),
      el("span", career.round + " / " + schedule.length + " played"),
    );
    calendar.append(summary);
    calendar.ontoggle = () => {
      view.scheduleOpen = calendar.open;
    };
    const list = el("ol", undefined, "officeSchedule");
    function addFixture(round, opponentId, result, upNext) {
      const row = el("li", undefined, upNext ? "currentFixture" : "");
      if (upNext) row.setAttribute("aria-current", "step");
      row.append(
        el("span", round),
        el("strong", clubs.get(opponentId).name),
        el("span", result || (upNext ? (hasCheckpoint ? "In progress" : "Up next") : "—")),
      );
      list.append(row);
    }
    schedule.forEach((row, i) =>
      addFixture("Game " + (i + 1), row.opponentId, row.score && scoreText(row.score), row.upNext),
    );
    for (const game of career.history.filter(
      (g) => g.season === career.season && g.stage !== "regular",
    )) {
      addFixture(
        playoffLabel(game.stage),
        game.opponentId,
        scoreText([game.homeScore, game.awayScore]),
        false,
      );
    }
    if (fixture && fixture.stage !== "regular") {
      addFixture(playoffLabel(fixture.stage), fixture.away.id, null, true);
    }
    calendar.append(list);
    const layout = el("div", undefined, "officeSeason");
    layout.append(card);
    if (fixture && career.stage === "regular") {
      const cut = career.league === "cities" ? 8 : 4;
      const goal = el("section", undefined, "careerGoal");
      const goalHead = el("div", undefined, "careerGoalHead");
      const left = schedule.length - career.round;
      goalHead.append(el("h2", "Playoff race"), el("span", left + (left === 1 ? " game left" : " games left")));
      const aim = career.round
        ? "#" + record.rank + " of " + standings.length + " · " + (record.rank <= cut ? "Hold" : "Reach") + " a top-" + cut + " finish"
        : "Finish in the top " + cut + " to qualify";
      goal.append(goalHead, el("p", aim));
      const runway = el("ol", undefined, "seasonTrack");
      runway.setAttribute("aria-label", "Regular season results");
      for (const [i, game] of schedule.entries()) {
        const mark = el("li");
        if (game.upNext) mark.setAttribute("aria-current", "step");
        const result = game.score ? (game.score[0] > game.score[1] ? "W" : "L") : "";
        mark.textContent = result || (game.upNext ? "▲" : "–");
        mark.dataset.result = result;
        const hint = "Game " + (i + 1) + " vs " + clubs.get(game.opponentId).name + " · " +
          (game.score ? scoreText(game.score) : game.upNext ? "Up next" : "Scheduled");
        mark.setAttribute("aria-label", hint);
        mark.title = hint;
        runway.append(mark);
      }
      goal.append(runway);
      layout.append(goal);
    } else if (fixture) {
      const goal = el("section", undefined, "careerGoal");
      const head = el("div", undefined, "careerGoalHead");
      const winsLeft = { quarterfinal: 3, semifinal: 2, final: 1 }[career.stage];
      head.append(el("h2", "Title run"), el("span", "Single elimination"));
      goal.append(head, el("p", winsLeft === 1 ? "Win the final to take the title" : winsLeft + " wins to the title"));
      layout.append(goal);
    }
    layout.append(calendar);
    content.append(layout);
  }

  function playerEditor(player, isStarter) {
    const body = el("div", undefined, "officePlayerDetail");
    body.id = "office-player-detail";
    const ratings = el("dl", undefined, "officeRatings");
    for (const [skill, label] of Object.entries(skills)) {
      const stat = el("div");
      stat.append(el("dt", label), el("dd", player[skill]));
      ratings.append(stat);
    }
    body.append(ratings);
    if (hasCheckpoint) {
      body.append(
        el("p", "The rotation and ratings are locked until this game ends.", "officeNote"),
      );
      return body;
    }
    const training = el("div", undefined, "officeAction");
    const skill = select("Train a skill", "office-skill", Object.entries(skills), view.skill);
    const train = button("", () => onTrain(player.id, skill.control.value), "officeButton");
    train.id = "office-train";
    const preview = el("p", undefined, "officeNote");
    function updateTraining() {
      view.skill = skill.control.value;
      const rating = player[view.skill];
      const newRating = Math.min(99, rating + 3);
      const shortfall = TRAINING_COST - career.funds;
      train.disabled = shortfall > 0 || newRating === rating;
      train.textContent = "Train · " + TRAINING_COST + " credits";
      preview.textContent =
        newRating === rating
          ? "This skill is at its maximum."
          : skills[view.skill] +
            " " +
            rating +
            " → " +
            newRating +
            (shortfall > 0
              ? ". Earn " + shortfall + " more credit" + (shortfall === 1 ? "" : "s") + " to train."
              : "");
    }
    skill.control.addEventListener("change", updateTraining);
    updateTraining();
    training.append(skill.wrapper, train, preview);
    const rotation = el("div", undefined, "officeAction");
    const peers = isStarter ? team.players.slice(5) : team.players.slice(0, 5);
    const sub = select(
      isStarter ? "Send to bench for" : "Start in place of",
      "office-swap-target",
      peers.map((p) => [p.id, p.name + " · " + p.position]),
      view.swapId,
    );
    sub.control.addEventListener("change", () => {
      view.swapId = sub.control.value;
    });
    const swap = button(
      "Swap players",
      () => {
        if (isStarter) onRotate(player.id, sub.control.value);
        else onRotate(sub.control.value, player.id);
      },
      "officeButton",
    );
    swap.id = "office-swap";
    rotation.append(sub.wrapper, swap);
    body.append(training, rotation);
    return body;
  }
  function roster() {
    const lineup = section("Rotation");
    const title = el("div", undefined, "rosterTitle");
    title.append(
      lineup.firstElementChild,
      el("span", career.funds + (career.funds === 1 ? " credit" : " credits")),
    );
    lineup.append(title, el("p", "Select a player to train or swap.", "officeNote"));
    for (const [i, player] of team.players.entries()) {
      const isStarter = i < 5;
      if (i === 0 || i === 5)
        lineup.append(el("h3", isStarter ? "Starting five" : "Bench", "officeGroup"));
      const expanded = view.playerId === player.id;
      const toggle = button(
        "",
        () => {
          view.playerId = expanded ? null : player.id;
          view.swapId = null;
          render();
          doc.getElementById(toggle.id)?.focus();
        },
        "officePlayer",
      );
      toggle.id = "office-" + player.id;
      toggle.setAttribute("aria-expanded", String(expanded));
      if (expanded) toggle.setAttribute("aria-controls", "office-player-detail");
      const identity = el("span", undefined, "officePlayerName");
      identity.append(el("strong", player.name), scoutIdentity(doc, player));
      toggle.append(
        el("span", "#" + player.number, "officeNumber"),
        identity,
        el("span", player.position),
        el("span", expanded ? "−" : "+", "officeChevron"),
      );
      toggle.lastChild.setAttribute("aria-hidden", "true");
      lineup.append(toggle);
      if (expanded) lineup.append(playerEditor(player, isStarter));
    }
    content.append(lineup);
  }
  function league() {
    const board = section(
      "Season standings",
      (career.league === "cities" ? "The top eight cities qualify." : "The top four qualify.") +
        " Ties go to point differential, then points scored.",
    );
    const ranking = table("League standings", ["Rank", "Club", "W", "L", "+/−"]);
    const cityLeague = career.league === "cities";
    const leagueFilter = view.leagueFilter ?? (career.round ? "cut" : team.conference);
    if (cityLeague) {
      const filter = select(
        "Show",
        "office-standings-filter",
        [
          ["cut", "Playoff places"],
          ["all", "All 30 cities"],
          ["East", "Eastern conference"],
          ["West", "Western conference"],
        ],
        leagueFilter,
      );
      filter.control.onchange = () => {
        view.leagueFilter = filter.control.value;
        render();
        doc.getElementById("office-standings-filter")?.focus({ preventScroll: true });
      };
      board.append(filter.wrapper);
    }
    const visible = standings.filter((row) => {
      if (!cityLeague || leagueFilter === "all") return true;
      if (leagueFilter === "East" || leagueFilter === "West") {
        return clubs.get(row.teamId).conference === leagueFilter;
      }
      return row.rank <= 8 || row.teamId === career.teamId;
    });
    for (const row of visible) {
      const tr = ranking.rows.insertRow();
      if (row.teamId === career.teamId) tr.className = "yourTeam";
      tr.append(
        el("td", career.round ? row.rank : "–"),
        el("td", clubs.get(row.teamId).name),
        el("td", row.wins),
        el("td", row.losses),
        el("td", row.differential > 0 ? "+" + row.differential : row.differential),
      );
    }
    board.append(ranking.node);
    if (career.playoffSeeds.length) {
      const bracket = section("Playoff bracket");
      const sheet = table("Playoff bracket", ["Round", "Matchup", "Score"]);
      function pairing(stage, label, pair) {
        const game = career.games.find(
          (g) => g.stage === stage && pair.includes(g.homeId) && pair.includes(g.awayId),
        );
        const [one, two] = game ? [game.homeId, game.awayId] : pair;
        const tr = sheet.rows.insertRow();
        tr.append(
          el("td", label),
          el("td", clubs.get(one).name + " vs. " + clubs.get(two).name),
          el("td", game ? game.homeScore + "–" + game.awayScore : "Upcoming"),
        );
      }
      for (const stage of ["quarterfinal", "semifinal", "final"]) {
        for (const pair of playoffPairings(career, stage))
          pairing(stage, stage[0].toUpperCase() + stage.slice(1), pair);
      }
      bracket.append(sheet.node);
      content.append(bracket);
    }
    content.append(board);
    if (career.honors.length) {
      const history = section("Season history");
      const archive = table("Season history", ["Season", "Record", "Finish"]);
      for (const honor of [...career.honors].reverse()) {
        const tr = archive.rows.insertRow();
        tr.append(
          el("td", honor.season),
          el("td", honor.wins + "–" + honor.losses),
          el("td", outcomes[honor.result]),
        );
      }
      history.append(archive.node);
      content.append(history);
    }
  }
  function render() {
    content.replaceChildren();
    if (view.tab === "Season") season();
    else if (view.tab === "Roster") roster();
    else league();
  }
  render();
  root.classList.remove("clubSelect");
  root.replaceChildren(
    careerNav(root, { onBack: onHome, onSettings, onRestart, onLeaderboard }),
    head,
    tabs,
    content,
  );
  if (saveMessage && !saveMessage.startsWith("Season saved")) {
    const status = el("p", saveMessage, "officeStatus");
    status.setAttribute("role", "status");
    root.append(status);
  }
  if (priorFocus) {
    const target = doc.getElementById(priorFocus);
    (target && !target.disabled
      ? target
      : doc.getElementById("office-" + view.playerId) ||
        tabs.querySelector('[aria-selected="true"]')
    )?.focus({ preventScroll: true });
  }
}

export function mountClubSelect(root, { selectedId, previous, onSign, onCancel, onSettings, onLeaderboard }) {
  const doc = root.ownerDocument;
  const el = (tag, text, cls) => node(doc, tag, text, cls);
  const button = (label, action, cls) => menuButton(doc, label, action, cls);
  const head = el("header", undefined, "officeHead");
  const titles = el("div");
  titles.append(el("p", "Franchise", "officeKicker"), el("h1", "Choose your club"),
    el("p", "30 cities. Finish in the top eight after ten games.", "officeNote"));
  head.append(titles);

  const setup = el("div", undefined, "clubSetup");
  const scout = el("div", undefined, "clubScouting");
  const control = el("select");
  control.id = "club";
  const pick = el("label", "Club", "officeField");
  pick.htmlFor = "club";
  for (const conference of ["East", "West"]) {
    const group = el("optgroup");
    group.label = conference === "East" ? "Eastern conference" : "Western conference";
    const teams = CITY_TEAMS.filter((team) => team.conference === conference).sort((a, b) =>
      a.name.localeCompare(b.name),
    );
    for (const team of teams) {
      const option = el("option", team.name);
      option.value = team.id;
      group.append(option);
    }
    control.append(group);
  }
  control.value = CITY_TEAMS.find((t) => t.id === selectedId)?.id ?? "backspin";
  const step = (direction) => {
    control.selectedIndex = (control.selectedIndex + direction + control.length) % control.length;
    render();
  };
  const arrows = el("div", undefined, "clubSelector");
  const back = button("‹", () => step(-1), "clubArrow");
  back.setAttribute("aria-label", "Previous club");
  const next = button("›", () => step(1), "clubArrow");
  next.setAttribute("aria-label", "Next club");
  arrows.append(back, control, next);
  const sign = button(
    previous ? "Review restart" : "Start franchise",
    () => {
      const team = CITY_TEAMS.find((team) => team.id === control.value);
      if (!previous) return onSign(team.id);
      confirmReplacement(
        root,
        "Restart franchise?",
        "Replace " +
          getTeam(previous).name +
          " with " +
          team.name +
          " in Season 1? Your current seasons, roster changes and unfinished game will be cleared.",
        "Restart franchise",
        () => onSign(team.id),
      );
    },
    "officePlay",
  );
  sign.id = "sign";
  const choice = el("section", undefined, "clubSelectControls");
  choice.append(pick, arrows);
  function render() {
    const team = CITY_TEAMS.find((team) => team.id === control.value);
    const starters = team.players.slice(0, 5);
    let skill = "shoot",
      star = starters[0];
    for (const p of starters) {
      for (const key of Object.keys(skills)) {
        if (p[key] > star[skill]) {
          star = p;
          skill = key;
        }
      }
    }
    const kit = jersey(doc, team.short, star.number);
    kit.firstElementChild.id = "clubCode";
    kit.lastElementChild.id = "clubNumber";
    const profile = el("div", undefined, "scoutAthlete");
    const playerName = el("b", star.name);
    playerName.id = "clubStandout";
    const playerSkill = el("span", star.position + " · " + skills[skill] + " " + star[skill]);
    playerSkill.id = "clubSkill";
    profile.append(el("p", "Player to watch", "officeKicker"), playerName, playerSkill);
    const guards = el("p", undefined, "scoutGuards");
    const names = el(
      "span",
      starters
        .slice(0, 2)
        .map((p) => p.name)
        .join(" / "),
    );
    names.id = "clubBackcourt";
    guards.append(el("small", "Starting backcourt"), names);
    scout.replaceChildren(kit, profile, guards);
    scout.setAttribute("aria-live", "polite");
  }
  render();
  control.onchange = render;
  setup.append(choice, scout, sign);
  root.classList.add("clubSelect");
  root.replaceChildren(
    careerNav(root, {
      backLabel: previous ? "Franchise" : "Home",
      onLeaderboard,
      onBack: () => {
        onCancel();
        if (previous) root.querySelector(".careerSettings")?.focus({ preventScroll: true });
      },
      onSettings,
    }),
    head,
    setup,
  );
  if (previous) control.focus({ preventScroll: true });
}
