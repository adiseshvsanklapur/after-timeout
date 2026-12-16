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
  BUILDS,
  COMBINE_ATTEMPTS,
  NAMEPLATES,
  RANKS,
  STATIONS,
  createProspectStore,
  draftPick,
  enterDraft,
  equipPlate,
  finishAppearance,
  issueAppearance,
  newProspect,
  nextAppearance,
  nextDrill,
  rankOf,
  scoreDrill,
} from "./player-career.js";

export function createPlayerCareer({
  storage,
  onDrill,
  onGame,
  onReturn,
  onHome,
  onSettings,
  onBook,
  getDifficulty,
}) {
  const store = createProspectStore(storage);
  let root = null,
    activeDrill = null,
    completedDrill = null,
    notice = "",
    displayed = null,
    section = "Play";

  const el = (tag, text, cls) => node(root.ownerDocument, tag, text, cls);
  const button = (label, fn, cls) => menuButton(root.ownerDocument, label, fn, cls);
  const action = (label, fn) => button(label, fn, "playerAction");
  const overline = (label) => el("p", label, "playerKicker");
  function note(msg) {
    return el("p", msg, "playerNote");
  }
  const properMode = (value) => value[0].toUpperCase() + value.slice(1);
  function update(previous, next) {
    if (store.commit(previous, next)) return true;
    notice = "Your player changed in another tab. The latest record is here.";
    return false;
  }

  function readSummary() {
    const p = store.read();
    if (!p) return null;
    if (p.drafted) return rankOf(p).name + " · " + draftPick(p).club.name;
    return p.shots.length === COMBINE_ATTEMPTS
      ? "Your draft pick is in"
      : "Combine · " + p.shots.length + " / 9 attempts";
  }
  function launchDrill(p) {
    const run = nextDrill(p);
    if (!run) {
      onReturn();
      return;
    }
    activeDrill = run.id;
    completedDrill = null;
    onDrill(run);
  }
  function recordDrill(id, made) {
    if (activeDrill !== id) return false;
    activeDrill = null;
    const p = store.read();
    if (!update(p, scoreDrill(p, id, made))) {
      completedDrill = null;
      return false;
    }
    completedDrill = store.read()?.revision;
    return true;
  }
  function continueDrill() {
    const p = store.read();
    if (completedDrill == null || p?.revision !== completedDrill) {
      completedDrill = null;
      onReturn();
      return;
    }
    completedDrill = null;
    launchDrill(p);
  }
  function launchGame(p) {
    const live = store.read();
    if (!live || live.seed !== p.seed || live.revision !== p.revision) {
      notice = "Your player changed in another tab. The latest record is here.";
      show(root);
      return;
    }
    if (!live.gameMode && !update(live, issueAppearance(live, getDifficulty()))) {
      show(root);
      return;
    }
    onGame(nextAppearance(store.read()));
  }
  function recordGame(id, state) {
    const p = store.read(),
      finish = finishAppearance(p, id, state);
    if (!finish || !update(p, finish.next)) return null;
    return finish.result;
  }
  function createForm(previous = null) {
    const intro = el("header", undefined, "playerHeading");
    intro.append(
      overline("Player career"),
      el("h1", previous ? "New prospect" : "Create player"),
      note("Earn a draft pick in nine shots. Play your club’s final 45 seconds."),
    );
    const form = el("form", undefined, "playerForm");
    const nameRow = el("label", "Player name");
    const name = el("input");
    name.id = "prospectName";
    name.type = "text";
    name.maxLength = 24;
    name.required = true;
    name.placeholder = "Your court name";
    name.autocomplete = "off";
    name.oninput = () => name.setCustomValidity("");
    nameRow.append(name);
    const field = el("fieldset");
    field.append(el("legend", "Playing style"));
    const scouting = el("details", undefined, "buildScout");
    const ratingsLabel = el("summary", "Build ratings");
    const scoutingBody = el("div", undefined, "buildScoutBody");
    const scoutStats = el("dl", undefined, "buildRatings");
    const kit = jersey(root.ownerDocument, "RIMWAKE", "PG");
    scoutingBody.append(kit, scoutStats);
    scouting.append(ratingsLabel, scoutingBody);
    function scout(build) {
      scoutStats.replaceChildren();
      for (const [key, title] of [
        ["shoot", "Shot"],
        ["finish", "Finish"],
        ["speed", "Speed"],
        ["defense", "Defense"],
      ]) {
        const stat = el("div");
        stat.append(el("dt", title), el("dd", build[key]));
        scoutStats.append(stat);
      }
    }
    scout(BUILDS.shooter);
    for (const [id, build] of Object.entries(BUILDS)) {
      const label = el("label", undefined, "buildChoice"),
        radio = el("input");
      radio.type = "radio";
      radio.name = "build";
      radio.value = id;
      radio.checked = id === "shooter";
      radio.onchange = () => scout(build);
      const text = el("span");
      text.append(el("strong", build.name), el("small", build.skill));
      label.append(radio, text);
      field.append(label);
    }
    const submit = el("button", previous ? "Review restart →" : "Enter combine →", "playerAction");
    submit.type = "submit";
    const mode = note("");
    mode.append(
      difficultyText(root.ownerDocument, properMode(getDifficulty())),
      " difficulty for all nine attempts",
    );
    form.append(nameRow, field, scouting, mode, submit);
    form.onsubmit = (event) => {
      event.preventDefault();
      if (!name.value.trim()) {
        name.setCustomValidity("Enter a player name.");
        name.reportValidity();
        return;
      }
      let seed = crypto.getRandomValues(new Uint32Array(1))[0];
      if (seed === previous?.seed) seed = (seed + 1) >>> 0;
      const profile = newProspect({
        name: name.value,
        seed,
        build: form.elements.build.value,
        difficulty: getDifficulty(),
      });
      const enter = () => {
        if (update(previous, profile)) {
          section = "Play";
          launchDrill(store.read());
        } else show(root);
      };
      if (previous) {
        confirmReplacement(
          root,
          "Restart player career?",
          "Replace " +
            previous.name +
            " with " +
            profile.name +
            "? Their combine, draft, career stats and nameplates will be cleared.",
          "Restart career",
          enter,
        );
      } else enter();
    };
    root.append(intro, form);
  }

  function shootingCard(p) {
    const card = el("details", undefined, "combineCard");
    const summary = el("summary");
    summary.append(el("b", "Combine card"), el("span", p.shots.length + " / 9 taken"));
    card.append(summary);
    const rows = el("ol", undefined, "combineStations");
    STATIONS.forEach((station, i) => {
      const row = el("li");
      row.append(el("strong", station.title));
      const balls = el("span", undefined, "combineMarks");
      const marks = p.shots.slice(i * 3, i * 3 + 3);
      const summary = marks.filter(Boolean).length + " made in " + marks.length + " attempts";
      balls.setAttribute("role", "img");
      balls.setAttribute("aria-label", summary);
      for (let j = 0; j < 3; j++) {
        const result = marks[j];
        const mark = el("i", result === undefined ? "·" : result ? "●" : "×");
        mark.dataset.made = String(result);
        mark.setAttribute("aria-hidden", "true");
        balls.append(mark);
      }
      row.append(balls);
      rows.append(row);
    });
    card.append(rows, note(properMode(p.difficulty) + " · three shots at each station"));
    return card;
  }
  function combine(p) {
    const pick = draftPick(p);
    const header = el("header", undefined, "playerHeading");
    header.append(
      overline("Player career · " + p.name),
      el("h1", pick ? "Draft night" : "The combine"),
    );
    const panel = el("section", undefined, "playerFixture");
    if (pick) {
      panel.dataset.club = pick.club.short;
      panel.append(
        overline("House League draft"),
        el("h2", "Pick " + String(pick.pick).padStart(2, "0")),
        el(
          "p",
          pick.club.fullName + " select " + p.name + ". " + pick.makes + " of 9 at the combine.",
          "draftLine",
        ),
        action("Sign with " + pick.club.name + " →", () => {
          update(p, enterDraft(p));
          show(root);
        }),
      );
    } else {
      const drill = nextDrill(p);
      panel.dataset.club = String(drill.ordinal).padStart(2, "0");
      panel.append(
        overline("Up next · attempt " + drill.ordinal + " of " + drill.total),
        el("h2", drill.label),
        action("Continue combine →", () => launchDrill(store.read())),
      );
    }
    root.append(header, panel, shootingCard(p));
  }

  function careerRoom(p) {
    const rank = rankOf(p),
      { pick, club } = draftPick(p);
    const head = el("header", undefined, "playerHeading");
    const titles = el("div", undefined, "playerTitles");
    titles.append(overline("Player career · " + club.name), el("h1", p.name));
    const identity = el(
      "p",
      rank.name + " · " + BUILDS[p.build].name + " · Pick " + pick,
      "playerIdentity",
    );
    if (p.equipped) identity.append(el("span", NAMEPLATES[p.equipped].title, "wornPlate"));
    titles.append(identity);
    const fixture = nextAppearance(p, getDifficulty());
    head.append(jersey(root.ownerDocument, club.short, fixture.home.players[0].number), titles);
    head.classList.add("rosterIdentity");
    const body = el("section", undefined, "playerMenuPane");
    body.id = "player-content";
    const tabs = menuTabs(
      root.ownerDocument,
      "Player career sections",
      ["Play", "Progress", "Locker"],
      body,
      section,
      (tab) => {
        section = tab;
        renderSection();
      },
    );
    const panel = el("section", undefined, "playerFixture");
    panel.dataset.club = fixture.away.short;
    const period = el("div", undefined, "appearanceHeading");
    period.append(el("h2", "Fourth quarter"), el("p", "0:45", "appearanceClock"));
    const board = el("div", undefined, "appearanceScore");
    for (const [team, score] of [
      [club, fixture.start.homeScore],
      [fixture.away, fixture.start.awayScore],
    ]) {
      const row = el("div");
      row.append(el("span", team.name), el("b", score));
      board.append(row);
    }
    const appearance = overline("Appearance " + (p.games + 1) + " · ");
    const appearanceDifficulty = difficultyText(
      root.ownerDocument,
      properMode(fixture.difficulty),
      !!p.gameMode,
    );
    appearance.append(appearanceDifficulty);
    panel.append(
      appearance,
      period,
      board,
      el("p", fixture.goal + " for +3 XP.", "draftLine"),
      action(p.gameMode ? "Restart appearance →" : "Take the floor →", () => launchGame(p)),
    );
    const path = el("section", undefined, "playerProgress");
    path.append(el("h2", "Rotation"));
    const rankLine = el("div", undefined, "rankLine");
    rankLine.append(
      el("strong", rank.name),
      el("span", rank.next ? p.xp + " / " + rank.next.xp + " XP" : p.xp + " XP"),
    );
    path.append(rankLine);
    if (rank.next) {
      const progress = el("progress");
      progress.max = rank.next.xp - rank.xp;
      progress.value = p.xp - rank.xp;
      progress.setAttribute("aria-label", "Progress to " + rank.next.name);
      path.append(
        progress,
        note(rank.next.name + " at " + rank.next.xp + " XP · +2 to all ratings"),
      );
    }
    const stats = el("dl", undefined, "careerStats");
    for (const [key, value] of [
      ["Games", p.games],
      ["Wins", p.wins],
      ["Points", p.totals.points],
      ["Assists", p.totals.assists],
      ["Rebounds", p.totals.rebounds],
      ["Steals", p.totals.steals],
      ["Blocks", p.totals.blocks],
    ]) {
      const col = el("div");
      col.append(el("dt", key), el("dd", String(value)));
      stats.append(col);
    }
    path.append(stats);
    if (p.last)
      path.append(
        note(
          "Last game · " +
            (p.last.won ? "W" : "L") +
            " " +
            p.last.score.join("–") +
            " · " +
            p.last.points +
            " PTS · +" +
            p.last.xp +
            " XP",
        ),
      );
    const ladder = el("ol", undefined, "rankLadder");
    ladder.setAttribute("aria-label", "Career ranks");
    for (const [i, tier] of RANKS.entries()) {
      const row = el("li", undefined, i <= rank.index ? "reached" : "");
      if (i === rank.index) row.setAttribute("aria-current", "step");
      row.append(el("b", tier.name), el("span", tier.xp + " XP"));
      ladder.append(row);
    }
    path.append(ladder);
    const kit = el("section", undefined, "playerLocker");
    kit.append(
      el("h2", "Nameplates · " + p.plates.length + " / " + Object.keys(NAMEPLATES).length),
    );
    for (const [key, value] of Object.entries(NAMEPLATES)) {
      const row = el("div", undefined, "plateRow");
      const text = el("div");
      text.append(el("strong", value.title), el("small", value.hint));
      row.append(text);
      if (p.plates.includes(key)) {
        const isEquipped = p.equipped === key;
        const use = button(
          isEquipped ? "Wearing" : "Wear",
          () => {
            update(p, equipPlate(p, isEquipped ? null : key));
            show(root);
            const locker = root.querySelector(".playerLocker");
            locker?.querySelector('[data-plate="' + key + '"]')?.focus();
          },
          "plateButton",
        );
        use.dataset.plate = key;
        use.setAttribute("aria-pressed", String(isEquipped));
        row.append(use);
      }
      kit.append(row);
    }
    if (onBook) kit.append(button("Signature book →", onBook, "playerLink bookLink"));
    function renderSection() {
      if (section === "Play") {
        appearanceDifficulty.textContent = properMode(p.gameMode ?? getDifficulty());
        body.replaceChildren(panel);
      } else if (section === "Progress") {
        body.replaceChildren(path);
      } else body.replaceChildren(kit);
    }
    renderSection();
    root.append(head, tabs, body);
  }

  function show(container) {
    root = container;
    root.replaceChildren();
    root.classList.add("playerRoom");
    activeDrill = completedDrill = null;
    const p = store.read();
    if (p?.seed !== displayed?.seed) section = "Play";
    displayed = p;
    function restart() {
      root.replaceChildren(
        careerNav(root, {
          backLabel: "Player career",
          onBack: () => {
            show(root);
            root.querySelector(".careerSettings")?.focus({ preventScroll: true });
          },
          onSettings,
        }),
      );
      createForm(p);
      root.querySelector("#prospectName").focus({ preventScroll: true });
      root.ownerDocument.defaultView.scrollTo(0, 0);
    }
    root.append(
      careerNav(root, {
        onBack: onHome,
        onSettings,
        onRestart: p ? restart : undefined,
      }),
    );
    if (!p) createForm();
    else if (p.drafted) careerRoom(p);
    else combine(p);
    if (!p?.drafted && onBook) {
      root.append(button("Signature book →", onBook, "playerLink bookLink"));
    }
    if (store.sessionOnly || notice) {
      const info = note(notice || "Storage is unavailable. Your player stays in this session.");
      info.setAttribute("role", "status");
      root.append(info);
    }
    notice = "";
  }
  function refresh() {
    if (!root || root.querySelector(".playerForm")) return;
    const live = store.read();
    if (displayed?.revision !== live?.revision || displayed?.seed !== live?.seed) show(root);
  }
  return { show, refresh, readSummary, recordDrill, continueDrill, recordGame };
}
