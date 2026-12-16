import { careerFace, drawPortrait, faceOptions } from "./appearance.js";
import { activityScene } from "./activity-scene.js";
import {
  ACTIVITIES, CHEMISTRY_THRESHOLD, answerCareerFilm, appearancePreparation, careerFilm, scheduleActivity,
} from "./career-activities.js";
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
  ATTRIBUTES,
  BUILDS,
  COMBINE_ATTEMPTS,
  RANKS,
  STATIONS,
  createProspectStore,
  draftPick,
  enterDraft,
  finishAppearance,
  issueAppearance,
  newProspect,
  nextAppearance,
  nextDrill,
  playerDevelopment,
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
  onLeaderboard,
  getProfileName,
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
    section = "Play";
    onGame(nextAppearance(store.read()));
  }
  function recordGame(id, state) {
    const p = store.read(),
      finish = finishAppearance(p, id, state);
    if (!finish || !update(p, finish.next)) return null;
    return finish.result;
  }
  function portrait(face) {
    const canvas = el("canvas", undefined, "prospectPortrait");
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", "Your player's face");
    drawPortrait(canvas, face);
    return canvas;
  }

  function faceControls(initial, onChange) {
    const face = careerFace(initial);
    const panel = el("div", undefined, "faceControls");
    const canvas = portrait(face);
    const fields = el("div", undefined, "faceFields");
    for (const [key, title] of [
      ["skin", "Skin tone"],
      ["hair", "Hairstyle"],
      ["beard", "Facial hair"],
    ]) {
      const row = el("label", title);
      const select = el("select");
      select.id = "face-" + key;
      row.htmlFor = select.id;
      faceOptions[key].forEach((value, index) => {
        const option = el("option", value);
        option.value = String(index);
        select.append(option);
      });
      select.value = String(face[key]);
      select.onchange = () => {
        face[key] = Number(select.value);
        drawPortrait(canvas, face);
        onChange?.(face);
      };
      row.append(select);
      fields.append(row);
    }
    panel.append(canvas, fields);
    return { panel, face };
  }

  function editAppearance(p) {
    const restore = () => {
      show(root);
      root.querySelector(".editAppearance")?.focus({ preventScroll: true });
    };
    const controls = faceControls(p.appearance);
    const header = el("header", undefined, "playerHeading");
    header.append(overline(p.name), el("h1", "Appearance"));
    const settings = el("section", undefined, "appearanceStudio");
    settings.append(
      controls.panel,
      action("Save appearance", () => {
        update(p, { ...p, appearance: controls.face });
        restore();
      }),
    );
    root.replaceChildren(
      careerNav(root, { backLabel: "Player career", onBack: restore, onLeaderboard }),
      header,
      settings,
    );
    root.querySelector("#face-skin")?.focus({ preventScroll: true });
  }

  function editFaceButton(p) {
    const edit = button("", () => editAppearance(p), "editAppearance");
    edit.setAttribute("aria-label", "Edit appearance");
    edit.append(portrait(p.appearance), el("span", "Edit face"));
    return edit;
  }

  function createForm(previous = null) {
    const intro = el("header", undefined, "playerHeading");
    const titles = el("div", undefined, "playerTitles");
    titles.append(
      overline("Player career"),
      el("h1", previous ? "New prospect" : "Create player"),
      note("Take nine shots to get drafted. Play your club’s closing 45 seconds."),
    );
    const form = el("form", undefined, "playerForm");
    const nameRow = el("label", "Athlete name");
    const name = el("input");
    name.id = "prospectName";
    name.type = "text";
    name.maxLength = 24;
    name.required = true;
    name.placeholder = "Athlete name";
    name.autocomplete = "off";
    name.value = (getProfileName?.() ?? "").slice(0, name.maxLength);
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
    const submit = el("button", previous ? "Review restart" : "Enter combine", "playerAction");
    submit.type = "submit";
    const mode = note("");
    mode.append(
      difficultyText(root.ownerDocument, properMode(getDifficulty())),
      " difficulty for all nine attempts",
    );
    const options = el("details", undefined, "buildScout faceDisclosure");
    const preview = portrait();
    const appearance = faceControls(undefined, (face) => drawPortrait(preview, face));
    options.append(el("summary", "Appearance"), appearance.panel);
    const customize = button("", () => {
      options.open = true;
      options.querySelector("select").focus();
    }, "editAppearance");
    customize.setAttribute("aria-label", "Customize your prospect’s appearance");
    customize.append(preview, el("span", "Edit face"));
    intro.classList.add("rosterIdentity");
    intro.append(customize, titles);
    form.append(nameRow, field, mode, submit, options, scouting);
    form.onsubmit = (event) => {
      event.preventDefault();
      if (!name.value.trim()) {
        name.setCustomValidity("Enter an athlete name.");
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
        appearance: appearance.face,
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
            "? Their combine, draft, ratings and career record will be cleared.",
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
    summary.append(el("b", "Combine results"), el("span", p.shots.length + " / 9 taken"));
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
    const titles = el("div", undefined, "playerTitles");
    titles.append(
      overline("Player career · " + p.name),
      el("h1", pick ? "Draft night" : "The combine"),
    );
    header.classList.add("rosterIdentity");
    header.append(editFaceButton(p), titles);
    const panel = el("section", undefined, "playerFixture matchPreview");
    if (pick) {
      panel.append(
        overline("Rimwake draft"),
        el("h2", "Pick " + String(pick.pick).padStart(2, "0")),
        el(
          "p",
          pick.club.fullName + " select " + p.name + ". " + pick.makes + " of 9 at the combine.",
          "draftLine",
        ),
        action("Sign with " + pick.club.name, () => {
          update(p, enterDraft(p));
          show(root);
        }),
      );
    } else {
      const drill = nextDrill(p);
      panel.append(
        overline("Up next · attempt " + drill.ordinal + " of " + drill.total),
        el("h2", drill.label),
        action("Continue combine", () => launchDrill(store.read())),
      );
    }
    root.append(header, panel, shootingCard(p));
  }

  let animateActivity = false;
  function offCourtPanel(p) {
    const record = p.offCourt, prep = appearancePreparation(p);
    const panel = el("section", undefined, "offCourtPanel");
    const relations = el("div", undefined, "chemRelations");
    for (const [key, title, bonus] of [
      ["team", "Team chemistry", "+2 speed and finishing"],
      ["coach", "Coach chemistry", "+2 shooting and defense"],
    ]) {
      const row = el("div", undefined, "chemRelation");
      const heading = el("div");
      const label = el("label", title);
      const meter = el("meter");
      meter.id = "chem-" + key;
      label.htmlFor = meter.id;
      meter.min = 0;
      meter.max = 100;
      meter.value = record[key];
      meter.setAttribute("aria-valuetext", record[key] + " percent");
      heading.append(label, el("b", record[key] + "%"));
      const track = el("div", undefined, "chemTrack");
      track.append(meter);
      row.classList.toggle("chemActive", prep[key]);
      row.append(heading, track, el("small", prep[key] ? bonus + " active" : bonus + " at " + CHEMISTRY_THRESHOLD + "%"));
      relations.append(row);
    }
    panel.append(relations);
    const session = el("div", undefined, "offCourtSession");
    const heading = el("h2", record.activity ? ACTIVITIES[record.activity].name : "Before tipoff");
    heading.id = "activityTitle";
    heading.tabIndex = -1;
    session.append(heading);

    function apply(next, playScene) {
      const committed = update(p, next);
      animateActivity = committed && playScene;
      show(root);
      const title = root.querySelector("#activityTitle");
      title?.focus({ preventScroll: true });
      if (title && root.ownerDocument.defaultView.matchMedia("(max-width: 640px)").matches)
        title.scrollIntoView({ block: "start" });
    }
    if (!record.activity) {
      session.append(note(p.gameMode
        ? "This appearance is underway. Activities open again after the final horn."
        : "Choose one activity before this appearance."));
      if (!p.gameMode) {
        const choices = el("div", undefined, "activityChoices");
        for (const [id, item] of Object.entries(ACTIVITIES)) {
          const choice = button("", () => apply(scheduleActivity(p, id), true), "activityChoice");
          choice.dataset.activity = id;
          choice.append(el("strong", item.name), el("small", item.description), el("span", "›"));
          choice.lastChild.setAttribute("aria-hidden", "true");
          choices.append(choice);
        }
        session.append(choices);
      }
    } else {
      const clip = careerFilm(p);
      let scene = activityScene(root.ownerDocument, record.activity, p.appearance, clip, animateActivity);
      animateActivity = false;
      session.append(scene);
      if (record.activity !== "film") {
        session.append(note(record.activity === "dinner"
          ? "You shared dinner with the team and coaching staff."
          : "The team stayed out together. Coach wanted an early night."));
      } else {
        const read = el("div", undefined, "filmRead");
        const replay = button("Replay clip", () => {
          const next = activityScene(root.ownerDocument, "film", p.appearance, clip, true);
          scene.replaceWith(next);
          scene = next;
        }, "playerLink");
        const filmHeader = el("div", undefined, "filmReadHead");
        filmHeader.append(el("h3", clip.title), replay);
        read.append(filmHeader, note(clip.situation));
        if (record.answer === null && !p.gameMode) {
          const answers = el("fieldset", undefined, "filmAnswers");
          answers.append(el("legend", clip.question));
          clip.options.forEach((choice, index) => {
            answers.append(button(choice, () => apply(answerCareerFilm(p, index), false), "filmAnswer"));
          });
          read.append(answers, note("One answer. A correct read earns +16 coach chemistry and +2 shooting and defense for this appearance."));
        } else {
          const result = el("p", prep.film ? "Correct read" : record.answer === null ? "Film unfinished" : "Missed read", "filmResult");
          read.append(result, note(clip.why), note(prep.film
            ? "+16 coach chemistry · +2 shooting and defense this appearance."
            : "No film bonus this appearance."));
        }
        session.append(read);
      }
      if (record.activity !== "film" || record.answer !== null || p.gameMode) {
        session.append(action(p.gameMode ? "Restart appearance" : "Play appearance", () => launchGame(p)));
      }
    }
    const rules = el("details", undefined, "careerDetail chemRules");
    rules.append(el("summary", "How chemistry works"), note(
      "At 70%, each relationship boosts your guard’s ratings. Both can be active together. After each appearance, chemistry moves two points toward 55%. Ratings cap at 99.",
    ));
    panel.append(session, rules);
    return panel;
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
    titles.append(identity);
    const fixture = nextAppearance(p, getDifficulty());
    head.append(editFaceButton(p), titles);
    head.classList.add("rosterIdentity");
    const body = el("section", undefined, "playerMenuPane");
    body.id = "player-content";
    const tabs = menuTabs(
      root.ownerDocument,
      "Player career sections",
      ["Play", "Off court", "Progress"],
      body,
      section,
      (tab) => {
        section = tab;
        renderSection();
      },
    );
    const panel = el("section", undefined, "playerFixture matchPreview");
    const period = el("div", undefined, "appearanceHeading");
    const seconds = fixture.start.seconds;
    const clock = Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
    period.append(el("h2", "Fourth quarter"), el("p", clock, "appearanceClock"));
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
      el("p", fixture.goal + " for +3 career XP.", "draftLine"),
      action(p.gameMode ? "Restart appearance" : "Play appearance", () => launchGame(p)),
    );
    const prep = appearancePreparation(p);
    const buffs = [];
    if (prep.team) buffs.push("Team chemistry · +2 finishing and speed");
    if (prep.coach) buffs.push("Coach chemistry · +2 shooting and defense");
    if (prep.film) buffs.push("Film · +2 shooting and defense");
    if (buffs.length) {
      const applied = el("ul", undefined, "gameDayBuffs");
      applied.setAttribute("aria-label", "Active boosts for this appearance");
      buffs.forEach((buff) => applied.append(el("li", buff)));
      const details = el("details", undefined, "careerDetail prepDetails");
      details.append(el("summary", "Active boosts · " + buffs.length), applied);
      panel.append(details);
    } else if (p.offCourt.activity === "film" && p.offCourt.answer === null && !p.gameMode) {
      panel.append(note("Your film question is waiting in Off court. Answer before tipoff for a bonus."));
    }
    const promotion = el("section", undefined, "careerGoal");
    const nextTarget = rank.next?.xp ?? (Math.floor(p.xp / 50) + 1) * 50;
    const from = rank.next ? rank.xp : Math.max(rank.xp, nextTarget - 50);
    const target = rank.next ? rank.next.name : nextTarget.toLocaleString() + " career XP";
    const goalHead = el("div", undefined, "careerGoalHead");
    goalHead.append(el("h2", rank.next ? "Next promotion" : "Next XP target"), el("span", p.xp.toLocaleString() + " XP on this guard"));
    const toGo = nextTarget - p.xp;
    const goalText = el("p", rank.next
      ? toGo.toLocaleString() + " XP to " + target
      : target + " · " + toGo.toLocaleString() + " to go");
    const meter = el("progress");
    meter.max = nextTarget - from;
    meter.value = p.xp - from;
    meter.setAttribute("aria-label", "Career progress toward " + target);
    meter.setAttribute("aria-valuetext", goalText.textContent);
    promotion.append(goalHead, goalText, meter);
    const path = el("section", undefined, "playerProgress");
    const { current, potential, nextXp } = playerDevelopment(p);
    const ratingHead = el("div", undefined, "ratingHead");
    ratingHead.append(el("h2", "Ratings"), el("span", "Base / potential"));
    path.append(ratingHead, scoutIdentity(root.ownerDocument, current));
    for (const [key, title] of Object.entries(ATTRIBUTES)) {
      const row = el("div", undefined, "ratingRow");
      const label = el("label", title);
      const rating = el("meter");
      rating.id = "career-rating-" + key;
      label.htmlFor = rating.id;
      rating.min = 0;
      rating.max = potential[key];
      rating.value = current[key];
      rating.setAttribute(
        "aria-valuetext",
        current[key] + " out of " + potential[key] + " potential",
      );
      const values = el("span", undefined, "ratingValues");
      values.append(el("b", current[key]), " / " + potential[key]);
      row.append(label, values, rating);
      path.append(row);
    }
    path.append(
      note(
        nextXp === null
          ? p.xp + " career XP · Full potential reached."
          : p.xp + " career XP · " + (nextXp - p.xp) + " more for +1 to every rating.",
      ),
    );
    const records = el("details", undefined, "careerDetail");
    records.append(el("summary", "Career totals"));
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
    records.append(stats);
    if (p.last)
      records.append(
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
    const ranks = el("details", undefined, "careerDetail");
    ranks.append(el("summary", "Career ranks"), ladder);
    path.append(records, ranks);
    if (onBook) path.append(button("Signature book →", onBook, "playerLink bookLink"));
    function renderSection() {
      if (section === "Play") {
        appearanceDifficulty.textContent = properMode(p.gameMode ?? getDifficulty());
        body.replaceChildren(panel, promotion);
      } else if (section === "Off court") body.replaceChildren(offCourtPanel(p));
      else body.replaceChildren(path);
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
          onLeaderboard,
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
        onLeaderboard,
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
  return { show, refresh, readSummary, readPlayer: store.read, recordDrill, continueDrill, recordGame };
}
