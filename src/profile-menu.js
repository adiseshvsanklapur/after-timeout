import { menuButton, menuTabs, node } from "./career-menu.js";

const points = new Intl.NumberFormat();
const compactPoints = new Intl.NumberFormat(undefined, {
  notation: "compact",
  maximumFractionDigits: 1,
});

function standingsTable(doc, rows, self) {
  const table = node(doc, "table", undefined, "worldStandings");
  table.setAttribute("aria-label", "All-time worldwide XP standings");
  const head = table.createTHead().insertRow();
  for (const label of ["Rank", "Player", "XP"]) {
    const th = node(doc, "th", label);
    th.scope = "col";
    head.append(th);
  }
  const body = table.createTBody();
  for (const row of rows) {
    const isSelf = row.id === self?.id;
    const tr = body.insertRow();
    if (isSelf) tr.className = "worldSelf";
    tr.insertCell().textContent = points.format(row.rank);
    const name = tr.insertCell();
    name.append(node(doc, "bdi", row.name));
    if (isSelf) name.append(node(doc, "span", "You", "worldYou"));
    const xp = tr.insertCell();
    xp.textContent = row.xp >= 1_000_000 ? compactPoints.format(row.xp) : points.format(row.xp);
    if (row.xp >= 1_000_000) {
      xp.title = points.format(row.xp);
      xp.setAttribute("aria-label", xp.title + " XP");
    }
  }
  return table;
}

function leaderboardFrame(root, onBack, backLabel) {
  const doc = root.ownerDocument;
  const shell = node(doc, "div", undefined, "worldMenu");
  const nav = node(doc, "nav", undefined, "worldNav");
  nav.setAttribute("aria-label", "Leaderboard menu");
  nav.append(menuButton(doc, "← " + backLabel, onBack, "rwProfileBack"));
  const header = node(doc, "header", undefined, "worldHead");
  header.append(node(doc, "h1", "Leaderboard"), node(doc, "p", "Worldwide · All time"));
  shell.append(nav, header);
  return shell;
}

export function showLeaderboardLoading(root, onBack, backLabel) {
  const shell = leaderboardFrame(root, onBack, backLabel);
  const message = node(root.ownerDocument, "p", "Loading standings…", "worldStatus");
  message.setAttribute("role", "status");
  shell.append(message);
  root.replaceChildren(shell);
  return shell;
}

export function mountProfileMenu(
  root,
  { store, onBack, backLabel = "Home", world, onPlay, onRename, onChange, loadingFrame },
) {
  const doc = root.ownerDocument;
  const shell = loadingFrame || leaderboardFrame(root, onBack, backLabel);
  const el = (tag, content, cls) => node(doc, tag, content, cls);
  const button = (label, run, cls) => menuButton(doc, label, run, cls);
  const entry = el("section", undefined, "worldEntry");
  const yourRank = el("p", undefined, "worldRank");
  yourRank.hidden = true;
  const description = el(
    "p",
    world?.configured
      ? "Finish Daily Five online for 10 global XP, plus 2 per make. Replays count."
      : "Play Daily Five to earn XP.",
    "worldDescription",
  );
  entry.append(yourRank, description);
  if (onPlay) entry.append(button("Play Daily Five", onPlay, "worldPlay"));

  const progressArea = el("section", undefined, "worldProgressBody");
  const xp = el("strong");
  const next = el("span");
  const bar = el("progress");
  const meter = el("div", undefined, "worldMeter");
  meter.append(xp, next, bar);
  const milestones = el("ul", undefined, "worldMilestones");
  milestones.setAttribute("aria-label", "Ability milestones");
  const edit = el("details", undefined, "worldEdit");
  const editSummary = el("summary", "Edit player name");
  const form = el("form", undefined, "worldNameForm");
  const label = el("label", "Player name");
  label.htmlFor = "worldPlayerName";
  const input = el("input");
  input.id = label.htmlFor;
  input.name = "playerName";
  input.maxLength = 40;
  input.dir = "auto";
  input.autocomplete = "off";
  input.spellcheck = false;
  input.required = true;
  const save = el("button", "Save name", "worldNameSave");
  save.type = "submit";
  const fields = el("div");
  fields.append(input, save);
  const help = el(
    "small",
    world?.configured
      ? "Save to show this name on the worldwide leaderboard."
      : "Saves your player name on this device.",
  );
  help.id = "worldNameHelp";
  input.setAttribute("aria-describedby", help.id);
  const nameNotice = el("p", "", "worldNotice");
  nameNotice.id = "worldNameNotice";
  nameNotice.setAttribute("role", "status");
  const persistence = el("p", "", "worldNotice");
  form.append(label, fields, help);
  edit.append(editSummary, form);
  progressArea.append(
    meter,
    el(
      "p",
      "Earn personal XP in Daily Five, Quick game, Daily comeback and career matches. Online Daily Five also earns worldwide XP. The Run awards court marks.",
      "worldDescription",
    ),
    milestones,
    edit,
    nameNotice,
    persistence,
  );
  const standings = el("section", undefined, "worldBoard");
  standings.setAttribute("aria-label", "World rankings");
  const status = el("p", "", "worldStatus");
  status.setAttribute("role", "status");
  const scores = el("div");
  const retry = button(
    "Try again",
    () => {
      if (retry.getAttribute("aria-disabled") !== "true") loadBoard();
    },
    "worldRetry",
  );
  retry.hidden = true;
  standings.append(status, scores, retry);
  if (loadingFrame) loadingFrame.querySelector(".worldStatus").remove();
  const panel = el("div");
  panel.id = "world-panel";
  function select(section) {
    const rankings = section === "Rankings";
    entry.hidden = standings.hidden = !rankings;
    progressArea.hidden = rankings;
  }
  const tabs = menuTabs(doc, "Leaderboard views", ["Rankings", "Progress"], panel, "Rankings", select);
  panel.append(entry, standings, progressArea);
  select("Rankings");
  shell.append(tabs, panel);
  if (!loadingFrame) root.replaceChildren(shell);

  let self = null;
  let latestRequest = 0;
  let editing = false;
  let savingName = false;
  function refresh() {
    const data = store.read();
    if (!editing && !savingName) input.value = self?.name || data.name;
    xp.textContent = points.format(data.xp) + " XP";
    const upcoming = data.nextMilestone;
    next.hidden = bar.hidden = !upcoming;
    if (upcoming) {
      next.textContent = upcoming.title + " at " + points.format(upcoming.xp) + " XP";
      const previous = (data.milestones ?? []).reduce(
        (threshold, item) => (item.xp <= data.xp ? Math.max(threshold, item.xp) : threshold),
        0,
      );
      bar.max = Math.max(1, upcoming.xp - previous);
      bar.value = Math.max(0, Math.min(data.xp - previous, bar.max));
      bar.setAttribute("aria-label", "Progress to " + upcoming.title);
      bar.setAttribute(
        "aria-valuetext",
        points.format(data.xp) + " of " + points.format(upcoming.xp) + " XP",
      );
    }
    const items = data.milestones ?? [];
    milestones.replaceChildren(
      ...items.map((item) => {
        const earned = data.xp >= item.xp;
        const row = el("li");
        const text = el("div");
        text.append(el("b", item.title), el("small", item.description));
        row.append(text, el("span", earned ? "Unlocked" : points.format(item.xp) + " XP"));
        if (earned) row.className = "earned";
        return row;
      }),
    );
    persistence.textContent = data.sessionOnly
      ? "Progress lasts for this session on this browser."
      : "";
  }

  async function loadBoard() {
    const request = ++latestRequest;
    if (!world?.configured) {
      status.textContent = "Worldwide standings aren’t connected on this site yet.";
      return;
    }
    retry.setAttribute("aria-disabled", "true");
    status.textContent = "Loading standings…";
    standings.setAttribute("aria-busy", "true");
    try {
      const board = await world.board();
      if (request !== latestRequest || !root.contains(shell)) return;
      self = board.self;
      const ranked = self?.rank != null;
      yourRank.hidden = !ranked;
      if (ranked)
        yourRank.textContent =
          "Your rank #" + points.format(self.rank) + " · " + points.format(self.xp) + " global XP";
      scores.replaceChildren();
      if (board.rows.length) {
        scores.append(standingsTable(doc, board.rows, self));
        status.textContent = "";
      } else {
        status.textContent =
          "The leaderboard is open. Finish a ranked round to post the first score.";
      }
      refresh();
      if (doc.activeElement === retry) {
        const destination = scores.querySelector("table") || status;
        destination.tabIndex = -1;
        destination.focus({ preventScroll: true });
      }
      retry.hidden = true;
    } catch {
      if (request !== latestRequest || !root.contains(shell)) return;
      const offline = doc.defaultView.navigator.onLine === false;
      status.textContent = offline
        ? "You’re offline. Reconnect to see worldwide standings."
        : "Couldn’t load worldwide standings.";
      retry.hidden = false;
    } finally {
      if (request === latestRequest) {
        standings.removeAttribute("aria-busy");
        retry.removeAttribute("aria-disabled");
      }
    }
  }

  input.addEventListener("input", () => {
    editing = true;
    input.removeAttribute("aria-invalid");
    input.setAttribute("aria-describedby", help.id);
    nameNotice.textContent = "";
  });
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (savingName) return;
    savingName = true;
    save.setAttribute("aria-disabled", "true");
    input.readOnly = true;
    try {
      const saved = await (onRename ? onRename(input.value) : store.rename(input.value));
      if (!root.contains(shell)) return;
      if (saved === false) {
        nameNotice.textContent = "Use 1–20 characters, including a letter, number or symbol.";
        input.setAttribute("aria-invalid", "true");
        input.setAttribute("aria-describedby", help.id + " " + nameNotice.id);
        input.focus();
        return;
      }
      editing = false;
      input.removeAttribute("aria-invalid");
      input.setAttribute("aria-describedby", help.id);
      nameNotice.textContent = "Player name saved.";
      edit.open = false;
      editSummary.focus({ preventScroll: true });
      onChange?.();
      // The server owns public names, including the initially assigned guest name.
      if (world?.configured) await loadBoard();
    } catch (error) {
      if (root.contains(shell)) {
        nameNotice.textContent = error?.message || "Couldn’t save your name. Try again.";
      }
    } finally {
      savingName = false;
      input.readOnly = false;
      save.removeAttribute("aria-disabled");
      refresh();
    }
  });
  refresh();
  loadBoard();
  return { refresh };
}
