// Shared game-menu controls for the club and player save slots.
export function node(doc, tag, text, cls) {
  const item = doc.createElement(tag);
  if (text !== undefined) item.textContent = text;
  if (cls) item.className = cls;
  return item;
}

export function menuButton(doc, label, action, cls) {
  const button = node(doc, "button", label, cls);
  button.type = "button";
  button.addEventListener("click", action);
  return button;
}

export function careerNav(root, { backLabel = "Home", onBack, onSettings, onRestart, onLeaderboard }) {
  const doc = root.ownerDocument;
  const nav = node(doc, "nav", undefined, "careerNav");
  nav.setAttribute("aria-label", "Career navigation");
  const back = menuButton(doc, backLabel, onBack, "careerBack");
  const arrow = node(doc, "span", "←");
  arrow.setAttribute("aria-hidden", "true");
  back.prepend(arrow);
  nav.append(back);
  const tools = node(doc, "div", undefined, "careerTools");
  if (onLeaderboard) tools.append(menuButton(doc, "Leaderboard", onLeaderboard, "careerLeaderboard"));
  if (onSettings) {
    const settings = menuButton(
      doc,
      "Settings",
      () => onSettings(onRestart, settings),
      "careerSettings",
    );
    settings.setAttribute("aria-haspopup", "dialog");
    tools.append(settings);
  }
  if (tools.childElementCount) nav.append(tools);
  return nav;
}

// Update the displayed preference in place, including while a prospect is being named.
// Issued games and combines retain the difficulty stored with the save.
if (typeof document !== "undefined") {
  document.addEventListener("rimwake:settingschange", (event) => {
    const label = event.detail?.difficultyLabel;
    if (label) {
      for (const mode of document.querySelectorAll("[data-career-difficulty]")) {
        mode.textContent = label;
      }
    }
  });
}

export function difficultyText(doc, label, fixed = false) {
  const mode = node(doc, "span", label);
  if (!fixed) mode.dataset.careerDifficulty = "";
  return mode;
}

export function jersey(doc, club, number) {
  const kit = node(doc, "div", undefined, "uniform");
  kit.setAttribute("aria-hidden", "true");
  kit.append(node(doc, "span", club), node(doc, "b", number));
  return kit;
}

export function menuTabs(doc, label, choices, panel, selected, onSelect) {
  const tabs = node(doc, "div", undefined, "officeTabs");
  tabs.setAttribute("role", "tablist");
  tabs.setAttribute("aria-label", label);
  panel.setAttribute("role", "tabpanel");
  panel.tabIndex = 0;

  function select(name, notify) {
    for (const tab of tabs.children) {
      const active = tab.textContent === name;
      tab.setAttribute("aria-selected", String(active));
      tab.tabIndex = active ? 0 : -1;
      if (active) panel.setAttribute("aria-labelledby", tab.id);
    }
    if (notify) onSelect(name);
  }
  for (const [index, name] of choices.entries()) {
    const tab = menuButton(doc, name, () => select(name, true));
    tab.id = panel.id.split("-")[0] + "-tab-" + name.toLowerCase().replaceAll(" ", "-");
    tab.setAttribute("role", "tab");
    tab.setAttribute("aria-controls", panel.id);
    tab.addEventListener("keydown", (event) => {
      const count = choices.length;
      const dest = {
        ArrowRight: (index + 1) % count,
        ArrowLeft: (index - 1 + count) % count,
        Home: 0,
        End: count - 1,
      }[event.key];
      if (dest === undefined) return;
      event.preventDefault();
      tabs.children[dest].click();
      tabs.children[dest].focus();
    });
    tabs.append(tab);
  }
  select(selected, false);
  return tabs;
}

// The default action keeps the save. The replacement is written only after the
// named new prospect or club has been chosen and confirmed.
export function confirmReplacement(root, title, description, confirmLabel, onConfirm) {
  const doc = root.ownerDocument;
  if (root.querySelector(".careerConfirm")) return;
  const dialog = node(doc, "dialog", undefined, "careerConfirm");
  const heading = node(doc, "h2", title);
  heading.id = "career-reset-title";
  const copy = node(doc, "p", description);
  copy.id = "career-reset-description";
  dialog.setAttribute("aria-labelledby", heading.id);
  dialog.setAttribute("aria-describedby", copy.id);
  const actions = node(doc, "div", undefined, "decisionActions");
  const keep = menuButton(doc, "Cancel", () => dialog.close(), "actionButton actionKeep");
  keep.autofocus = true;
  actions.append(
    keep,
    menuButton(
      doc,
      confirmLabel,
      () => {
        dialog.close();
        onConfirm();
      },
      "actionButton actionDanger",
    ),
  );
  dialog.addEventListener("close", () => dialog.remove(), { once: true });
  dialog.append(heading, copy, actions);
  root.append(dialog);
  dialog.showModal();
}
