import { menuButton, node } from "./career-menu.js";
import { COSMETICS } from "./profile.js";

function insignia(doc, cosmetic) {
  const mark = node(doc, "span", undefined, "rwProfileMark");
  mark.dataset.kit = cosmetic;
  mark.setAttribute("aria-hidden", "true");
  return mark;
}

export function profileBadge(doc, profile) {
  const kit = Object.hasOwn(COSMETICS, profile.cosmetic) ? profile.cosmetic : "baseline";
  const badge = node(doc, "span", undefined, "rwProfileBadge");
  const name = node(doc, "bdi", profile.name);
  badge.title = profile.name + " · " + COSMETICS[kit].title;
  badge.append(insignia(doc, kit), name);
  return badge;
}

export function mountProfileMenu(
  root,
  { store, onBack, backLabel = "Home", onChange = () => {} },
) {
  const doc = root.ownerDocument;
  const el = (tag, text, cls) => node(doc, tag, text, cls);
  const button = (title, action, cls) => menuButton(doc, title, action, cls);
  const shell = el("div", undefined, "rwProfileMenu");
  const nav = el("nav", undefined, "rwProfileNav");
  nav.setAttribute("aria-label", "Profile menu");
  nav.append(button("← " + backLabel, onBack, "rwProfileBack"));
  const head = el("header", undefined, "rwProfileHeader");
  head.append(el("h1", "My profile"));
  const card = el("section", undefined, "rwProfileCard");
  const cardTop = el("div", undefined, "rwProfileCardTop");
  const kitTitle = el("span");
  cardTop.append(el("span", "Rimwake"), kitTitle);
  const cardFoot = el("div", undefined, "rwProfileCardFoot");
  const initialMark = insignia(doc, "baseline");
  const tag = el("bdi");
  cardFoot.append(initialMark, tag);
  card.append(cardTop, cardFoot);

  const meterPanel = el("div", undefined, "rwProfileMeter");
  const meterLine = el("div");
  const xp = el("strong"),
    next = el("span"),
    meter = el("progress");
  meterLine.append(xp, next);
  meterPanel.append(meterLine, meter);
  const collection = el("section", undefined, "rwProfileCollection");
  const collectionTitle = el("h2", "Card finishes");
  const choices = el("div", undefined, "rwProfileChoices");
  choices.setAttribute("role", "group");
  choices.setAttribute("aria-label", "Preview a card finish");
  let preview = null;
  const tiles = new Map();
  for (const [id, kit] of Object.entries(COSMETICS)) {
    const tile = button(
      "",
      () => {
        preview = id;
        refresh();
      },
      "rwProfileChoice",
    );
    const lines = el("span", undefined, "rwProfileChoiceText");
    const state = el("small");
    lines.append(el("b", kit.title), state);
    tile.dataset.kit = id;
    tile.append(insignia(doc, id), lines);
    choices.append(tile);
    tiles.set(id, { tile, state });
  }
  const use = button(
    "",
    () => {
      if (preview && store.equip(preview)) {
        notice.textContent = COSMETICS[preview].title + " equipped.";
        onChange();
      }
      refresh();
    },
    "rwProfileEquip",
  );
  const lock = el("p", undefined, "rwProfileLock");
  lock.setAttribute("role", "status");
  collection.append(collectionTitle, choices, lock, use);

  const identitySettings = el("details", undefined, "rwProfileEdit");
  const edit = el("summary", "Edit callsign");
  identitySettings.append(edit);
  const form = el("form", undefined, "rwProfileNameForm");
  const label = el("label", "Callsign");
  label.htmlFor = "profileCallsign";
  const nameLine = el("div");
  const input = el("input");
  input.id = label.htmlFor;
  input.name = "callsign";
  input.maxLength = 40;
  input.autocomplete = "off";
  input.spellcheck = false;
  input.dir = "auto";
  input.required = true;
  const save = el("button", "Save", "rwProfileSave");
  save.type = "submit";
  let editing = false;
  input.addEventListener("input", () => {
    editing = true;
    input.removeAttribute("aria-invalid");
    input.removeAttribute("aria-describedby");
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!store.rename(input.value)) {
      notice.textContent = "Use a callsign of 1–20 characters, with a letter, number or symbol.";
      input.setAttribute("aria-invalid", "true");
      input.setAttribute("aria-describedby", notice.id);
      input.focus();
      return;
    }
    editing = false;
    input.removeAttribute("aria-invalid");
    input.removeAttribute("aria-describedby");
    notice.textContent = "Callsign saved.";
    onChange();
    refresh();
    identitySettings.open = false;
    edit.focus();
  });
  nameLine.append(input, save);
  form.append(label, nameLine, el("small", "Shown with the scores you share."));
  identitySettings.append(form);
  const earning = el("details", undefined, "rwProfileEarning");
  earning.append(
    el("summary", "How to earn XP"),
    el(
      "p",
      "Finish today’s Daily Five for 20 XP. Play to the buzzer in Daily comeback, Quick game, Franchise, Player career or a friend game to earn 10 XP in each mode. Each award resets at midnight UTC.",
    ),
  );
  const persistence = el("p", undefined, "rwProfilePersistence");
  const notice = el("p", undefined, "rwProfileNotice");
  notice.id = "profileNotice";
  notice.setAttribute("role", "status");
  const left = el("div", undefined, "rwProfileIdentity");
  left.append(card, meterPanel);
  const right = el("div", undefined, "rwProfileInventory");
  right.append(collection, identitySettings, notice, earning);
  const columns = el("div", undefined, "rwProfileColumns");
  columns.append(left, right);
  shell.append(nav, head, columns, persistence);
  root.replaceChildren(shell);
  function refresh() {
    const data = store.read();
    const selected = preview ?? data.cosmetic;
    const kit = COSMETICS[selected];
    if (!editing) input.value = data.name;
    tag.textContent = data.name;
    card.dataset.kit = initialMark.dataset.kit = selected;
    kitTitle.textContent = kit.title + (selected === data.cosmetic ? " · Equipped" : " · Preview");
    xp.textContent = data.xp + " XP";
    next.textContent = data.next
      ? data.next.title + " at " + data.next.xp + " XP"
      : "All finishes unlocked";
    meter.max = data.next?.xp ?? COSMETICS.eclipse.xp;
    meter.value = Math.min(meter.max, data.xp);
    meter.setAttribute(
      "aria-label",
      data.next ? "Progress to " + data.next.title : "Card collection complete",
    );
    for (const [id, { tile, state }] of tiles) {
      tile.setAttribute("aria-pressed", String(id === selected));
      state.textContent =
        id === data.cosmetic
          ? "Equipped"
          : COSMETICS[id].xp <= data.xp
            ? "Unlocked"
            : COSMETICS[id].xp + " XP";
    }
    const moveFocus = doc.activeElement === use;
    use.hidden = use.disabled = selected === data.cosmetic || data.xp < kit.xp;
    use.textContent = "Equip " + kit.title;
    if (use.hidden && moveFocus) tiles.get(selected).tile.focus({ preventScroll: true });
    lock.textContent = data.xp < kit.xp ? kit.xp - data.xp + " XP to unlock " + kit.title : "";
    persistence.textContent = data.sessionOnly
      ? "Storage is unavailable. Your profile lasts for this session."
      : "Profile saved on this device.";
  }
  refresh();
  return { refresh };
}
