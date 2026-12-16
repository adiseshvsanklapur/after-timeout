import {
  BUILDS,
  COMBINE_ATTEMPTS,
  NAMEPLATES,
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
  onBook,
  getDifficulty,
}) {
  const store = createProspectStore(storage);
  let root = null,
    activeDrill = null,
    completedDrill = null,
    notice = "";

  function el(tag, content, cls) {
    const node = root.ownerDocument.createElement(tag);
    if (content !== undefined) node.textContent = content;
    if (cls) node.className = cls;
    return node;
  }
  function button(label, action, cls) {
    const btn = el("button", label, cls);
    btn.type = "button";
    btn.onclick = action;
    return btn;
  }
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
  function createForm() {
    const intro = el("header", undefined, "playerHeading");
    intro.append(
      overline("Player career"),
      el("h1", "The combine"),
      note("Take nine shots. Earn your draft pick. Play the closing 45 seconds for your club."),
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
    for (const [id, build] of Object.entries(BUILDS)) {
      const label = el("label", undefined, "buildChoice"),
        radio = el("input");
      radio.type = "radio";
      radio.name = "build";
      radio.value = id;
      radio.checked = id === "shooter";
      const text = el("span");
      text.append(el("strong", build.name), el("small", build.skill));
      label.append(radio, text);
      field.append(label);
    }
    const submit = el("button", "Enter combine →", "playerAction");
    submit.type = "submit";
    form.append(
      nameRow,
      field,
      note(properMode(getDifficulty()) + " difficulty for all nine attempts"),
      submit,
    );
    form.onsubmit = (event) => {
      event.preventDefault();
      if (!name.value.trim()) {
        name.setCustomValidity("Enter a player name.");
        name.reportValidity();
        return;
      }
      const profile = newProspect({
        name: name.value,
        seed: crypto.getRandomValues(new Uint32Array(1))[0],
        build: form.elements.build.value,
        difficulty: getDifficulty(),
      });
      if (update(null, profile)) launchDrill(store.read());
      else show(root);
    };
    root.append(intro, form);
  }

  function shootingCard(p) {
    const card = el("section", undefined, "combineCard");
    card.append(el("h2", "Combine card"));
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
    head.append(overline("Player career · " + club.name), el("h1", p.name));
    const identity = el(
      "p",
      rank.name + " · " + BUILDS[p.build].name + " · Pick " + pick,
      "playerIdentity",
    );
    if (p.equipped) identity.append(el("span", NAMEPLATES[p.equipped].title, "wornPlate"));
    head.append(identity);
    const fixture = nextAppearance(p, getDifficulty());
    const panel = el("section", undefined, "playerFixture");
    const deficit = fixture.start.awayScore - fixture.start.homeScore;
    const scenario = deficit === 0 ? "Tied" : (deficit > 0 ? "Down " : "Up ") + Math.abs(deficit);
    panel.append(
      overline("Appearance " + (p.games + 1) + " · " + properMode(fixture.difficulty)),
      el("h2", "vs " + fixture.away.name),
      el("p", scenario + " with 45 seconds left. " + fixture.goal + " for +3 XP.", "draftLine"),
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
    const kit = el("details", undefined, "playerLocker");
    kit.append(
      el("summary", "Nameplates · " + p.plates.length + " / " + Object.keys(NAMEPLATES).length),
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
            locker.open = true;
            locker.querySelector('[data-plate="' + key + '"]')?.focus();
          },
          "plateButton",
        );
        use.dataset.plate = key;
        use.setAttribute("aria-pressed", String(isEquipped));
        row.append(use);
      }
      kit.append(row);
    }
    root.append(head, panel, path, kit);
  }

  function show(container) {
    root = container;
    root.replaceChildren();
    root.classList.add("playerRoom");
    activeDrill = completedDrill = null;
    const p = store.read();
    if (!p) createForm();
    else if (p.drafted) careerRoom(p);
    else combine(p);
    const footer = el("footer", undefined, "playerFoot");
    footer.append(button("Main menu", onHome, "playerLink"));
    if (onBook) footer.append(button("Signature book", onBook, "playerLink"));
    root.append(footer);
    if (store.sessionOnly || notice) {
      const info = note(notice || "Storage is unavailable. Your player stays in this session.");
      info.setAttribute("role", "status");
      root.append(info);
    }
    notice = "";
  }
  return { show, readSummary, recordDrill, continueDrill, recordGame };
}
