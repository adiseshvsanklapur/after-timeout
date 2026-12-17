import { menuButton, node } from "./career-menu.js";
import { drawProfileLogo, profileLogos } from "./profile-logos.js";
import { sanitizeProfileName } from "./profile.js";
import { deliverShare } from "./invite.js";

const points = new Intl.NumberFormat();
const compact = new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 });
const utcDate = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});
const boards = {
  comeback: {
    title: "Daily Comeback",
    metric: "XP",
    intro: "Down three. 45 seconds. Every ranked finish earns XP.",
    rules:
      "A win earns 18 XP plus 2 per point of winning margin, up to 14 points. A loss earns 14 minus the losing margin, with a floor of 3. Add 2 per assist and 1 per steal or block, and subtract 1 per turnover. Only the first three of each count. The minimum award is 1 XP. Medium multiplies the award by 1.25, Hard by 1.5.",
    play: "Play today’s comeback",
    empty: "Finish today’s comeback to take first place.",
  },
  career: {
    title: "Player Career",
    metric: "XP",
    intro: "Your guard’s box score earns career XP each game.",
    rules:
      "Each ranked appearance earns the same game XP as your locker room. Your guard’s assists, steals and blocks count toward tiebreaks.",
    play: "Open player career",
    empty: "Complete a ranked appearance to take first place.",
  },
  franchise: {
    title: "Franchise",
    metric: "League pts",
    intro: "Play a fixture. Earn 3 points for a win or 1 for a loss.",
    rules:
      "A played win earns 3 league points. A played loss earns 1. The board counts finished ranked fixtures across your franchises.",
    play: "Open franchise",
    empty: "Play a ranked franchise fixture to take first place.",
  },
  dailyFive: {
    title: "Daily Five",
    metric: "XP",
    intro: "Finish five shots online for 10 XP plus 2 per make. Every round counts.",
    rules: "This board keeps lifetime Daily Five XP. Players with the same total share a rank.",
    play: "Play Daily Five",
    empty: "Complete a ranked round to take first place.",
  },
};
const tieRules =
  "Equal totals are settled by wins, total point differential, assists, defensive stops, then fewer turnovers. If those also match, the earlier result places first.";

export function renderHomeProfile(link, player) {
  if (!link) return;
  const edit = link.ownerDocument.location.protocol === "file:" ? "Edit local profile" : "Edit ranked profile";
  link.querySelector("bdi").textContent = player.rev ? player.name : "My profile";
  link.querySelector("small").textContent = edit;
  link.title = edit;
  link.setAttribute("aria-label", edit + " for " + player.name);
  drawProfileLogo(link.querySelector("canvas"), player.avatar);
}

function logoCanvas(doc, avatar) {
  const canvas = node(doc, "canvas", undefined, "profileLogo");
  canvas.setAttribute("aria-hidden", "true");
  drawProfileLogo(canvas, avatar);
  return canvas;
}

function scoreText(board, value) {
  const unit = board === "franchise" ? (value === 1 ? "league point" : "league points") : "XP";
  return points.format(value) + " " + unit;
}

// Use a strict score lead so the target also holds when equal totals are settled by box score.
export function standingTarget(board, { self, rows, ahead }) {
  if (self?.rank == null) {
    if (!rows.length) return boards[board].empty;
    return board === "dailyFive" ? "Finish a ranked round to join the board." : "Finish a ranked game to join the board.";
  }
  const rival = (row) => "\u2068" + row.name + "\u2069";
  if (self.rank === 1) {
    const other = rows.find((row) => row.id !== self.id);
    if (!other) return "You posted the first score. Your next finish raises the target.";
    const gap = self.xp - other.xp;
    if (!gap) return "Level on points with " + rival(other) + (board === "dailyFive" ? " for first place." : ". You lead on tiebreaks.");
    return "You lead " + rival(other) + " by " + scoreText(board, gap) + ".";
  }
  if (board === "dailyFive" && !rows.some((row) => row.id === self.id)) {
    const cutoff = rows.at(-1);
    return !cutoff || cutoff.xp <= self.xp
      ? "Your next verified round can break the points tie."
      : scoreText(board, cutoff.xp - self.xp + 1) + " to outscore the top-50 cutoff.";
  }
  const previous = rows.find((row) => row.rank === self.rank - 1) || ahead;
  const target = previous || rows.filter((row) => row.rank < self.rank).at(-1);
  if (!target) return "Your next ranked finish adds to this total.";
  const gap = scoreText(board, target.xp - self.xp + 1);
  return gap + " to outscore #" + points.format(target.rank) + " " + rival(target) + ".";
}

export function standingSlip(board, { self, day }, href) {
  if (board === "dailyFive" || self?.rank == null || !self.xp) return null;
  let url = new URL(href);
  if (!["https:", "http:"].includes(url.protocol)) url = new URL("https://rimwake.adivsanklapur.workers.dev/");
  url.search = url.hash = "";
  url.searchParams.set("mode", "leaderboard");
  if (board !== "comeback") url.searchParams.set("board", board);
  const title = "Rimwake · " + boards[board].title;
  const period = board === "comeback" ? day + " UTC" : "All time";
  const action = board === "comeback" ? "Play today’s challenge." : "Take a run at my score.";
  const text = title + " · " + period + "\n" + self.name + " reached #" + points.format(self.rank) + " with " + scoreText(board, self.xp) + ". " + action;
  return { title, text, url: url.href };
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
      identity.append(logoCanvas(doc, row.avatar ?? 0));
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
  const section = node(doc, "section", undefined, "worldProgress");
  const details = node(doc, "details", undefined, "worldProgressBody");
  details.append(node(doc, "summary", "All personal milestones"));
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
    node(doc, "strong", next.title),
    node(doc, "span", points.format(next.xp - data.xp) + " personal XP to go"),
    bar,
  );
  section.append(node(doc, "h2", "Next unlock", "worldSmallHeading"), meter);
  details.append(
    node(
      doc,
      "p",
      points.format(data.xp) + " personal XP earned across game modes.",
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
  section.append(details);
  return section;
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
  nav.setAttribute("aria-label", "Player navigation");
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
  const onlineProfile = world?.rankedPlayUrl?.("profile");
  const profileTitle = onlineProfile ? "Local profile" : "Ranked profile";

  function rankings() {
    shell.classList.add("worldLadder");
    const date = kicker;
    date.className = "worldEyebrow worldScope";
    date.textContent = "Leaderboard · All time";
    function showDay(day) {
      date.textContent =
        "Leaderboard · " + utcDate.format(new Date(day + "T12:00:00Z")) + " UTC";
    }
    const today = () => new Date().toISOString().slice(0, 10);
    let localDay = today();
    if (board === "comeback") showDay(localDay);
    const intro = el("p", meta.intro, "worldDescription");
    const entry = el("div", undefined, "worldEntry");
    entry.append(intro);
    const standings = el("div", undefined, "worldBoard");
    const scoreline = el("div", undefined, "worldScoreline");
    const place = el("strong", "", "worldRank");
    const total = el("b", "", "worldTotal");
    scoreline.append(el("span", "Your rank", "worldSmallHeading"), place, total);
    scoreline.hidden = true;
    const target = el("p", "", "worldTarget");
    const actions = el("div", undefined, "worldBoardActions");
    const rankedUrl = world?.rankedPlayUrl?.(board);
    const playClass = "actionButton actionKeep worldPlay";
    const rankedPlay = rankedUrl ? el("a", "Play ranked online", playClass) : null;
    if (rankedPlay) {
      rankedPlay.href = rankedUrl;
      actions.append(rankedPlay);
    }
    const localPlay = onPlay ? button(rankedUrl ? "Play here" : meta.play, () => onPlay(board), playClass) : null;
    if (localPlay) actions.append(localPlay);
    let snapshot = null;
    const shareNotice = el("p", "", "worldNotice");
    shareNotice.setAttribute("role", "status");
    const manual = el("textarea", undefined, "worldShareText");
    manual.setAttribute("aria-label", "Copy your standing and leaderboard link");
    manual.rows = 3;
    manual.readOnly = true;
    manual.hidden = true;
    const share = button("Share standing", async () => {
      if (!snapshot) return;
      const slip = snapshot;
      const value = slip.text + "\n" + slip.url;
      const delivery = await deliverShare(slip, value, doc.defaultView.navigator);
      if (snapshot !== slip || !root.contains(share)) return;
      if (delivery.status === "copied") shareNotice.textContent = "Standing and link copied.";
      if (delivery.status === "manual") {
        shareNotice.textContent = "Copy your standing and link below.";
        manual.value = value;
        manual.hidden = false;
        manual.focus();
        manual.select();
      }
    }, "worldShare");
    share.hidden = true;
    actions.append(share);
    const status = el("p", "", "worldStatus");
    status.setAttribute("role", "status");
    const scores = el("div", undefined, "worldScores");
    const listHeader = el("div", undefined, "worldListHeader");
    const listTitle = el("h2", "Worldwide standings", "worldSmallHeading");
    const refresh = button("Refresh", () => {
      if (!standings.hasAttribute("aria-busy")) load();
    }, "worldRefresh");
    refresh.setAttribute("aria-label", "Refresh standings");
    listHeader.append(listTitle, refresh);
    const rules = el("details", undefined, "worldRules");
    rules.append(el("summary", "How ranking works"), el("p", meta.rules));
    if (board !== "dailyFive") rules.append(el("p", tieRules));
    const competition = el("div", undefined, "worldCompetition");
    competition.append(scoreline, target, status, actions, shareNotice, manual);
    const order = el("div", undefined, "worldOrder");
    order.append(listHeader, scores, rules);
    standings.append(competition, order);
    pane.replaceChildren(entry, standings);

    let latest = 0, loaded = false;
    load = async () => {
      const sequence = ++latest;
      const online = doc.defaultView.navigator.onLine !== false;
      if (rankedPlay) {
        rankedPlay.hidden = !online;
        if (localPlay) localPlay.className = online ? "worldShare" : playClass;
      }
      standings.setAttribute("aria-busy", "true");
      if (!loaded) status.textContent = "Loading standings…";
      refresh.setAttribute("aria-disabled", "true");
      refresh.textContent = "Refreshing…";
      try {
        if (!online) throw Error("Offline");
        const result = await world.board(board);
        if (sequence !== latest || !root.contains(standings)) return;
        loaded = true;
        if (board === "comeback" && result.day) showDay(result.day);
        const { self, rows } = result;
        const ranked = self?.rank != null;
        scoreline.hidden = !ranked;
        if (ranked) {
          place.textContent = "#" + points.format(self.rank);
          total.textContent = scoreText(board, self.xp);
        }
        target.textContent = rows.length ? standingTarget(board, result) : "";
        snapshot = standingSlip(board, result, doc.location.href);
        share.hidden = !snapshot;
        shareNotice.textContent = "";
        manual.hidden = true;
        scores.replaceChildren();
        listTitle.textContent = rows.length === 50 ? "Worldwide · Top 50" : "Worldwide standings";
        if (rows.length) {
          scores.append(standingsTable(doc, board, rows, self));
          status.textContent = "";
        } else status.textContent = meta.empty;
        refresh.textContent = "Refresh";
        refresh.setAttribute("aria-label", "Refresh standings");
        refresh.classList.remove("worldRetry");
      } catch (error) {
        if (sequence !== latest || !root.contains(standings)) return;
        clearStanding();
        const offline = doc.defaultView.navigator.onLine === false;
        status.textContent = offline
          ? "You’re offline. Reconnect to see the standings."
          : error?.code === "NOT_CONFIGURED"
            ? "World standings are unavailable on this site."
            : "Couldn’t load the standings. Try again.";
        refresh.textContent = "Try again";
        refresh.setAttribute("aria-label", "Try again");
        refresh.classList.add("worldRetry");
      } finally {
        if (sequence === latest && root.contains(standings)) {
          refresh.removeAttribute("aria-disabled");
          standings.removeAttribute("aria-busy");
        }
      }
    };
    function clearStanding() {
      loaded = false;
      listTitle.textContent = "Worldwide standings";
      snapshot = null;
      scoreline.hidden = share.hidden = manual.hidden = true;
      shareNotice.textContent = target.textContent = "";
      scores.replaceChildren();
    }
    let timer;
    function checkDay() {
      clearTimeout(timer);
      if (doc.hidden) return;
      const now = new Date();
      const day = now.toISOString().slice(0, 10);
      if (day !== localDay) {
        localDay = day;
        showDay(day);
        clearStanding();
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
    shell.classList.remove("worldLadder");
    kicker.className = "worldEyebrow";
    let initial = store.read();
    let editing = false,
      saving = false;
    const form = el("form", undefined, "worldNameForm");
    const chosen = logoCanvas(doc, initial.avatar);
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
    const picks = el("fieldset", undefined, "worldLogoPicker");
    picks.append(el("legend", "Profile logo"));
    const choices = el("div");
    let selected = initial.avatar;
    const options = profileLogos.map((name, i) => {
      const choice = el("label", undefined, "worldLogoChoice");
      const radio = el("input");
      radio.type = "radio";
      radio.name = "logo";
      radio.value = String(i);
      radio.setAttribute("aria-label", name);
      radio.checked = i === selected;
      radio.addEventListener("change", () => {
        selected = i;
        editing = true;
        notice.textContent = "";
        drawProfileLogo(chosen, i);
      });
      choice.append(radio, logoCanvas(doc, i), el("span", name));
      choices.append(choice);
      return radio;
    });
    picks.append(choices);
    const save = el("button", "Save profile", "actionButton actionKeep worldNameSave");
    save.type = "submit";
    const help = el(
      "small",
      onlineProfile
        ? "This downloaded game saves your name and logo here. "
        : "Your name and logo appear on the leaderboards. Your profile is saved in this browser.",
    );
    if (onlineProfile) {
      const visit = el("a", "Edit online profile");
      visit.href = onlineProfile;
      help.append(visit);
    }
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
        if (!onlineProfile) await world?.ready();
        if (!world?.configured) {
          if (root.contains(form)) notice.textContent = "Saved on this device.";
          return;
        }
        if (doc.defaultView.navigator.onLine === false) throw Error("Offline");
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
        drawProfileLogo(chosen, selected);
      }
      if (initial.xp !== data.xp) {
        const replacement = profileProgress(doc, data);
        replacement.querySelector("details").open = progress.querySelector("details").open;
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
    title.textContent = isProfile ? profileTitle : meta.title;
    toggle.textContent = isProfile ? "Leaderboard" : profileTitle;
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
