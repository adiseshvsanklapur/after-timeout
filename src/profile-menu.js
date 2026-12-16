import { menuButton, node } from "./career-menu.js";
import { drawPortrait } from "./appearance.js";
import { sanitizeProfileName } from "./profile.js";

const points = new Intl.NumberFormat();
const compact = new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 });
const utcDate = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});
const portraits = [
  ["High top", 3, 1, 0],
  ["Headband and stubble", 0, 4, 1],
  ["Short curls", 2, 0, 0],
  ["Twists", 5, 2, 0],
  ["Close shave and beard", 1, 3, 2],
  ["High top and beard", 4, 1, 2],
  ["Curls and stubble", 6, 0, 1],
  ["Headband", 7, 4, 0],
];
const boards = {
  comeback: {
    title: "Daily Comeback",
    scope: "Today’s challenge",
    metric: "XP",
    intro: "Start down three with 45 seconds left. Every ranked finish adds to today’s XP.",
    rules:
      "A win earns 18 XP plus 2 per point of winning margin, up to 14 points. A loss earns 14 minus the losing margin, with a floor of 3. Add 2 per assist and 1 per steal or block, and subtract 1 per turnover. Only the first three of each count. The minimum award is 1 XP. Medium multiplies the award by 1.25, Hard by 1.5.",
    play: "Play today’s comeback",
    empty: "The court is open. Finish today’s comeback to take the first spot.",
  },
  career: {
    title: "Player Career",
    scope: "Worldwide · All time",
    metric: "XP",
    intro: "Earn career XP from your guard’s played appearances.",
    rules:
      "Each ranked appearance earns the same game XP as your locker room. Your guard’s assists, steals and blocks count toward tiebreaks.",
    play: "Open player career",
    empty: "The standings open with the first ranked career appearance.",
  },
  franchise: {
    title: "Franchise",
    scope: "Worldwide · All time",
    metric: "League pts",
    intro: "Earn league points by playing out your city’s fixtures.",
    rules:
      "A played win earns 3 league points. A played loss earns 1. The board counts finished ranked fixtures across your franchises.",
    play: "Open franchise",
    empty: "Finish a ranked franchise fixture to post the first result.",
  },
  dailyFive: {
    title: "Daily Five",
    scope: "Worldwide · All time",
    metric: "XP",
    intro: "Finish five shots online for 10 XP plus 2 per make. Every round counts.",
    rules: "This board keeps lifetime Daily Five XP. Players with the same total share a rank.",
    play: "Play Daily Five",
    empty: "Complete a ranked Daily Five round to post the first score.",
  },
};
const tieRules =
  "Equal totals are settled by wins, total point differential, assists, defensive stops, then fewer turnovers. If those also match, the earlier result places first.";

function paintPortrait(canvas, avatar) {
  const [, skin, hair, beard] = portraits[avatar] ?? portraits[0];
  if (canvas.dataset.avatar === String(avatar)) return;
  drawPortrait(canvas, { skin, hair, beard });
  canvas.dataset.avatar = String(avatar);
}

export function renderHomeProfile(link, player) {
  if (!link) return;
  link.querySelector("bdi").textContent = player.name;
  link.title = "Edit profile";
  link.setAttribute("aria-label", "Edit profile for " + player.name);
  paintPortrait(link.querySelector("canvas"), player.avatar);
}

function roundPortrait(doc, avatar) {
  const canvas = node(doc, "canvas", undefined, "profilePortrait");
  canvas.setAttribute("aria-hidden", "true");
  paintPortrait(canvas, avatar);
  return canvas;
}

function standingsTable(doc, board, rows, self) {
  const table = node(doc, "table", undefined, "worldStandings");
  const meta = boards[board];
  table.setAttribute("aria-label", meta.title + " worldwide leaderboard");
  const head = table.createTHead().insertRow();
  for (const label of ["Rank", "Player", meta.metric]) {
    const th = node(doc, "th", label);
    th.scope = "col";
    head.append(th);
  }
  const body = table.createTBody();
  for (const row of rows) {
    const tr = body.insertRow();
    tr.insertCell().textContent = points.format(row.rank);
    const person = tr.insertCell();
    const identity = node(doc, "div", undefined, "worldRowIdentity");
    if (board !== "dailyFive" || Number.isInteger(row.avatar))
      identity.append(roundPortrait(doc, row.avatar ?? 0));
    const name = node(doc, "div");
    name.append(node(doc, "bdi", row.name));
    if (row.id === self?.id) {
      tr.className = "worldSelf";
      name.append(node(doc, "span", "You", "worldYou"));
    }
    if (board !== "dailyFive") {
      name.append(
        node(
          doc,
          "small",
          points.format(row.wins) + "W · " + points.format(row.games - row.wins) + "L",
          "worldRecord",
        ),
      );
    }
    identity.append(name);
    person.append(identity);
    const score = tr.insertCell();
    score.textContent = row.xp >= 1_000_000 ? compact.format(row.xp) : points.format(row.xp);
    if (row.xp >= 1_000_000) {
      score.title = points.format(row.xp);
      score.setAttribute("aria-label", score.title + " " + meta.metric);
    }
  }
  return table;
}

function profileProgress(doc, data) {
  const details = node(doc, "details", undefined, "worldProgressBody");
  details.append(node(doc, "summary", "Personal milestones"));
  const meter = node(doc, "div", undefined, "worldMeter");
  const next = data.nextMilestone;
  const bar = node(doc, "progress");
  const prev = data.milestones.reduce(
    (n, item) => (item.xp <= data.xp ? Math.max(n, item.xp) : n),
    0,
  );
  bar.max = Math.max(1, next.xp - prev);
  bar.value = Math.max(0, Math.min(data.xp - prev, bar.max));
  bar.setAttribute("aria-label", "Progress to " + next.title);
  bar.setAttribute(
    "aria-valuetext",
    points.format(data.xp) + " of " + points.format(next.xp) + " XP",
  );
  meter.append(
    node(doc, "strong", points.format(data.xp) + " XP"),
    node(doc, "span", next.title + " at " + points.format(next.xp) + " XP"),
    bar,
  );
  details.append(
    meter,
    node(
      doc,
      "p",
      "Played games across modes earn personal XP for these abilities.",
      "worldDescription",
    ),
  );
  const list = node(doc, "ul", undefined, "worldMilestones");
  for (const item of data.milestones) {
    const row = node(doc, "li");
    const info = node(doc, "div");
    info.append(node(doc, "b", item.title), node(doc, "small", item.description));
    const earned = data.xp >= item.xp;
    if (earned) row.className = "earned";
    row.append(info, node(doc, "span", earned ? "Unlocked" : points.format(item.xp) + " XP"));
    list.append(row);
  }
  details.append(list);
  return details;
}

export function mountProfileMenu(
  root,
  {
    store,
    onBack,
    backLabel = "Home",
    world,
    onPlay,
    onChange,
    board = "comeback",
    view = "rankings",
    onViewChange,
  },
) {
  if (board === "player") board = "career";
  if (!Object.hasOwn(boards, board)) board = "comeback";
  const doc = root.ownerDocument;
  const el = (tag, content, cls) => node(doc, tag, content, cls);
  const button = (label, run, cls) => menuButton(doc, label, run, cls);
  const shell = el("div", undefined, "worldMenu");
  const nav = el("nav", undefined, "worldNav");
  const back = button("← " + backLabel, onBack, "rwProfileBack");
  let current = view === "profile" ? "profile" : "rankings";
  const toggle = button(
    "",
    () => show(current === "profile" ? "rankings" : "profile", true),
    "worldViewSwitch",
  );
  nav.append(back, toggle);
  const header = el("header", undefined, "worldHead");
  const kicker = el("p", undefined, "worldEyebrow");
  const title = el("h1");
  title.tabIndex = -1;
  header.append(kicker, title);
  const pane = el("div");
  shell.append(nav, header, pane);
  root.replaceChildren(shell);

  let load = () => {};
  let update = () => {};
  let cleanView = () => {};
  const meta = boards[board];

  function rankings() {
    const date = el("p", meta.scope, "worldScope");
    function showDay(day) {
      date.textContent =
        "Today’s challenge · " + utcDate.format(new Date(day + "T12:00:00Z")) + " UTC";
    }
    const today = () => new Date().toISOString().slice(0, 10);
    let localDay = today();
    if (board === "comeback") showDay(localDay);
    const intro = el("p", meta.intro, "worldDescription");
    const entry = el("section", undefined, "worldEntry");
    entry.append(date, intro);
    if (onPlay) entry.append(button(meta.play, () => onPlay(board), "worldPlay"));
    const standings = el("section", undefined, "worldBoard");
    const yourRank = el("p", "", "worldRank");
    yourRank.hidden = true;
    const status = el("p", "", "worldStatus");
    status.setAttribute("role", "status");
    const scores = el("div");
    const retry = button("Try again", () => load(), "worldRetry");
    retry.hidden = true;
    const rules = el("details", undefined, "worldRules");
    rules.append(el("summary", "How ranking works"), el("p", meta.rules));
    if (board !== "dailyFive") rules.append(el("p", tieRules));
    standings.append(yourRank, status, scores, retry);
    pane.replaceChildren(entry, standings, rules);

    let latest = 0;
    load = async () => {
      const sequence = ++latest;
      standings.setAttribute("aria-busy", "true");
      status.textContent = "Loading standings…";
      retry.disabled = true;
      try {
        if (doc.defaultView.navigator.onLine === false) throw Error("Offline");
        const result = await world.board(board);
        if (sequence !== latest || !root.contains(standings)) return;
        if (board === "comeback" && result.day) showDay(result.day);
        const self = result.self;
        yourRank.hidden = self?.rank == null;
        if (self?.rank != null) {
          yourRank.textContent =
            "You · #" +
            points.format(self.rank) +
            " · " +
            points.format(self.xp) +
            " " +
            meta.metric;
        }
        scores.replaceChildren();
        if (result.rows.length) {
          scores.append(standingsTable(doc, board, result.rows, self));
          status.textContent = "";
        } else status.textContent = meta.empty;
        if (doc.activeElement === retry) {
          const target = scores.querySelector("table") || status;
          target.tabIndex = -1;
          target.focus({ preventScroll: true });
        }
        retry.hidden = true;
      } catch (error) {
        if (sequence !== latest || !root.contains(standings)) return;
        scores.replaceChildren();
        yourRank.hidden = true;
        const offline = doc.defaultView.navigator.onLine === false;
        status.textContent = offline
          ? "You’re offline. Reconnect to see the standings."
          : error?.code === "NOT_CONFIGURED"
            ? "This copy hasn’t connected to a standings server."
            : "Couldn’t load the standings. Try again.";
        retry.hidden = false;
      } finally {
        if (sequence === latest && root.contains(standings)) {
          retry.disabled = false;
          standings.removeAttribute("aria-busy");
        }
      }
    };
    let timer;
    function checkDay() {
      clearTimeout(timer);
      if (doc.hidden) return;
      const now = new Date();
      const day = now.toISOString().slice(0, 10);
      if (day !== localDay) {
        localDay = day;
        showDay(day);
        yourRank.hidden = true;
        scores.replaceChildren();
        load();
      }
      const midnight = now.setUTCHours(24, 0, 0, 0);
      timer = setTimeout(checkDay, Math.max(1, midnight - Date.now()));
    }
    if (board === "comeback") {
      doc.addEventListener("visibilitychange", checkDay);
      doc.defaultView.addEventListener("pageshow", checkDay);
      checkDay();
    }
    cleanView = () => {
      ++latest;
      clearTimeout(timer);
      doc.removeEventListener("visibilitychange", checkDay);
      doc.defaultView.removeEventListener("pageshow", checkDay);
    };
    load();
  }

  function profile() {
    let initial = store.read();
    let editing = false,
      saving = false;
    const form = el("form", undefined, "worldNameForm");
    const chosen = roundPortrait(doc, initial.avatar);
    const label = el("label", "Display name");
    label.htmlFor = "worldPlayerName";
    const input = el("input");
    input.id = label.htmlFor;
    input.name = "playerName";
    input.dir = "auto";
    input.maxLength = 40;
    input.autocomplete = "off";
    input.spellcheck = false;
    input.required = true;
    input.value = initial.name;
    const nameField = el("div", undefined, "worldNameField");
    nameField.append(label, input);
    const identity = el("div", undefined, "worldProfileFields");
    identity.append(chosen, nameField);
    const picks = el("fieldset", undefined, "worldPortraitPicker");
    picks.append(el("legend", "Portrait"));
    const choices = el("div");
    let selected = initial.avatar;
    const options = portraits.map(([name], i) => {
      const choice = el("label", undefined, "worldPortraitChoice");
      const radio = el("input");
      radio.type = "radio";
      radio.name = "portrait";
      radio.value = String(i);
      radio.setAttribute("aria-label", name);
      radio.checked = i === selected;
      radio.addEventListener("change", () => {
        selected = i;
        editing = true;
        notice.textContent = "";
        paintPortrait(chosen, i);
      });
      choice.title = name;
      choice.append(radio, roundPortrait(doc, i));
      choices.append(choice);
      return radio;
    });
    picks.append(choices);
    const save = el("button", "Save profile", "worldNameSave");
    save.type = "submit";
    const help = el(
      "small",
      "Your name and portrait appear beside your scores. Your profile stays in this browser.",
    );
    help.id = "worldNameHelp";
    input.setAttribute("aria-describedby", help.id);
    const notice = el("p", "", "worldNotice");
    notice.setAttribute("role", "status");
    notice.id = "worldNameNotice";
    const actions = el("div", undefined, "worldSaveActions");
    actions.append(save, notice);
    form.append(identity, picks, help, actions);
    let progress = profileProgress(doc, initial);
    const session = el("p", "", "worldNotice");
    pane.replaceChildren(form, progress, session);
    input.addEventListener("input", () => {
      editing = true;
      input.removeAttribute("aria-invalid");
      input.setAttribute("aria-describedby", help.id);
      notice.textContent = "";
    });
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (saving) return;
      const name = sanitizeProfileName(input.value);
      if (!name || !store.rename(name, selected)) {
        input.setAttribute("aria-invalid", "true");
        input.setAttribute("aria-describedby", help.id + " " + notice.id);
        notice.textContent = "Use 1–20 characters with a letter, number or symbol.";
        input.focus();
        return;
      }
      saving = true;
      editing = false;
      save.disabled = true;
      input.value = name;
      onChange?.();
      notice.textContent = "Saving profile…";
      try {
        await world?.ready();
        if (!world?.configured || doc.defaultView.navigator.onLine === false)
          throw Error("Offline");
        await world.syncProfile();
        if (root.contains(form)) notice.textContent = "Profile saved.";
      } catch {
        if (root.contains(form))
          notice.textContent = "Saved here. Your profile syncs when you reconnect.";
      } finally {
        saving = false;
        save.disabled = false;
        if (root.contains(form)) update();
      }
    });
    update = () => {
      const data = store.read();
      if (!editing && !saving) {
        input.value = data.name;
        selected = data.avatar;
        options[selected].checked = true;
        paintPortrait(chosen, selected);
      }
      if (initial.xp !== data.xp) {
        const replacement = profileProgress(doc, data);
        replacement.open = progress.open;
        progress.replaceWith(replacement);
        progress = replacement;
      }
      initial = data;
      session.textContent = data.sessionOnly
        ? "This browser can keep progress for this session only."
        : "";
    };
    update();
    load = async () => {
      // Reconnect can deliver an offline edit while this screen is still open.
      if (doc.defaultView.navigator.onLine && store.identity().rev > 0 && world?.configured) {
        try {
          await world.syncProfile();
        } catch {
          return;
        }
        if (root.contains(form) && !editing && !saving) {
          update();
          if (notice.textContent.startsWith("Saved here.")) notice.textContent = "Profile saved.";
        }
      }
    };
  }
  function show(next, navigated = false) {
    cleanView();
    current = next;
    cleanView = update = load = () => {};
    const isProfile = current === "profile";
    kicker.hidden = isProfile;
    kicker.textContent = "Leaderboard";
    title.textContent = isProfile ? "Player profile" : meta.title;
    toggle.textContent = isProfile ? "Leaderboard" : "My profile";
    if (isProfile) profile();
    else rankings();
    if (navigated) {
      title.focus({ preventScroll: true });
      onViewChange?.(current, board);
    }
  }
  show(current);
  return { refresh: () => update(), loadBoard: () => load(), destroy: () => cleanView() };
}
