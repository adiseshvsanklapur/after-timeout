import { CIRCUIT_SIZE, runFixture } from "./run.js";
import { node, menuButton } from "./career-menu.js";

function circuitPennant(doc, store, circuit) {
  const start = (circuit - 1) * CIRCUIT_SIZE + 1;
  const total = CIRCUIT_SIZE * 3;
  let earned = 0;
  for (let stage = start; stage < start + CIRCUIT_SIZE; stage++) {
    earned += store.marks(stage).filter(Boolean).length;
  }
  const badge = node(doc, "div", undefined, "runPennant");
  badge.classList.toggle("perfect", earned === total);
  badge.append(
    node(doc, "b", "C" + circuit, "pennantFlag"),
    node(doc, "strong", earned === total ? "Perfect circuit" : "Circuit champion"),
    node(doc, "small", "Backspin · " + earned + "/" + total + " marks"),
  );
  return badge;
}

export function mountRunMap(root, store, page, play, showCircuit, goHome, restart) {
  const doc = root.ownerDocument;
  const el = (tag, content, cls) => node(doc, tag, content, cls);
  const button = (label, action, cls) => menuButton(doc, label, action, cls);
  const current = store.next(),
    active = runFixture(current);
  const archived = page < active.circuit;
  const entries = Array.from({ length: CIRCUIT_SIZE }, (_, i) => {
    const fixture = runFixture((page - 1) * CIRCUIT_SIZE + i + 1);
    return { fixture, marks: store.marks(fixture.stage) };
  });
  const featured = archived
    ? entries.find(({ marks }) => marks.some((earned) => !earned))
    : entries[active.court - 1];
  const cleared = entries.filter(({ marks }) => marks[0]).length;
  const nav = el("nav", undefined, "challengeNav");
  nav.setAttribute("aria-label", "Campaign navigation");
  nav.append(button("← Home", goHome));
  if (archived && featured) {
    const latest = button("Current circuit →", () => showCircuit(active.circuit));
    latest.id = "currentCircuit";
    nav.append(latest);
  }
  const hero = el("header", undefined, "runMapHero");
  hero.append(el("p", "The Run · Circuit " + page, "challengeKicker"), el("h1", "Court map"));
  const panel = el("section", undefined, "runSpotlight");
  if (featured) {
    const { fixture, marks } = featured;
    panel.append(
      el("p", archived ? "Replay for a missing mark" : "Up next · Court " + fixture.court + " of " + CIRCUIT_SIZE, "challengeKicker"),
      el("h2", fixture.venue),
      el("p", "Backspin vs. " + fixture.away.name, "runSituation"),
    );
    const scoreboard = el("div", undefined, "runScoreLine");
    const gap = fixture.start.awayScore - fixture.start.homeScore;
    scoreboard.setAttribute("aria-label", "Backspin " + fixture.start.homeScore + ", " + fixture.away.name + " " + fixture.start.awayScore + ". Fourth quarter, " + fixture.start.seconds + " seconds left.");
    scoreboard.append(el("b", fixture.start.homeScore + "–" + fixture.start.awayScore),
      el("span", "Q4 · 0:" + String(fixture.start.seconds).padStart(2, "0")),
      el("span", gap ? "Down " + gap : "Tied", "runGap"));
    panel.append(scoreboard);
    const target = archived
      ? "Win and " + (marks[1] ? "finish ahead by " + fixture.winMargin + "+" : fixture.objective.toLowerCase()) + " to add a mark."
      : fixture.court === CIRCUIT_SIZE ? "Win to claim the circuit and unlock Circuit " + (page + 1) + "."
        : "Win to unlock " + runFixture(fixture.stage + 1).venue + ".";
    panel.append(el("p", target, "runTarget"));
    const label = (archived ? "Replay " : "Play ") + fixture.venue;
    panel.append(button(label, () => play(fixture.stage), "challengePlay"));
  } else {
    panel.append(circuitPennant(doc, store, page),
      el("p", "You’ve collected every court mark in this circuit.", "runTarget"),
      button("Continue Circuit " + active.circuit, () => showCircuit(active.circuit), "challengePlay"));
  }

  const route = el("section", undefined, "runRoute");
  const routeHead = el("header", undefined, "runRouteHead");
  routeHead.append(el("h2", archived ? "Circuit " + page + " results" : "Circuit route"),
    el("span", cleared + "/" + CIRCUIT_SIZE + " cleared"));
  const track = el("div", undefined, "runTrack");
  track.setAttribute("aria-hidden", "true");
  for (const { fixture, marks } of entries) {
    track.append(el("i", undefined, marks[0] ? "cleared" : fixture.stage === current ? "current" : undefined));
  }
  route.append(routeHead, track);
  if (archived && featured) route.append(circuitPennant(doc, store, page));
  const courts = el("ol", undefined, "runCourts");
  for (const entry of entries) {
    const { fixture, marks } = entry;
    const item = el("li", undefined, fixture.stage === current ? "runCurrent" : undefined);
    if (fixture.stage === current) item.setAttribute("aria-current", "step");
    const order = el("span", String(fixture.court).padStart(2, "0"), "runCourtNumber");
    order.setAttribute("aria-hidden", "true");
    const body = el("div");
    body.append(el("h3", fixture.venue));
    if (marks[0]) {
      const needed = [];
      if (!marks[1]) needed.push(fixture.objective);
      if (!marks[2]) needed.push("Win by " + fixture.winMargin + "+");
      body.append(el("small", marks.filter(Boolean).length + "/3 marks" + (needed.length ? " · " + needed.join(" · ") : " · Complete")));
    } else if (fixture.stage === current) {
      body.append(el("small", fixture.difficulty + " · Bonus: " + fixture.objective, "runBonus"));
    } else body.append(el("small", fixture.away.name));
    item.append(order, body);
    if (fixture.stage < current && entry !== featured) {
      const action = button("Replay", () => play(fixture.stage), "runReplay");
      action.setAttribute("aria-label", "Replay " + fixture.venue);
      item.append(action);
    } else if (fixture.stage > current) item.append(el("small", "Locked", "runLocked"));
    else item.append(el("small", entry === featured && archived ? "Selected" : "Up next", "runNext"));
    courts.append(item);
  }
  route.append(courts);
  const pager = el("nav", undefined, "runPager");
  pager.setAttribute("aria-label", "Browse circuits");
  if (page > 1) pager.append(button("← Circuit " + (page - 1), () => showCircuit(page - 1)));
  if (page < active.circuit) pager.append(button("Circuit " + (page + 1) + " →", () => showCircuit(page + 1)));

  const options = el("details", undefined, "runOptions");
  options.append(el("summary", "Campaign rules & options"),
    el("p", "You play the final possessions as Backspin. Win six fourth quarters in order to take the circuit. A tie goes to overtime. After a defensive stop, the new offense starts beyond the arc."),
    el("p", "Winning banks one mark. Complete the court’s bonus and winning margin for two more. Replay cleared courts to collect all 18 marks."));
  if (restart) {
    const reset = button("Restart The Run", restart, "actionButton actionDanger");
    reset.setAttribute("aria-haspopup", "dialog");
    options.append(reset);
  }
  root.replaceChildren(nav, hero, panel, route);
  if (pager.childElementCount) root.append(pager);
  root.append(options);
  if (store.sessionOnly) root.append(el("p", "Progress lasts for this session.", "runTarget"));
}

export function mountRunResult(root, fixture, result, store, cleared) {
  const doc = root.ownerDocument;
  const title = cleared
    ? fixture.court === CIRCUIT_SIZE
      ? "Circuit " + fixture.circuit + " won"
      : "Court cleared"
    : "Court unfinished";
  const heading = node(doc, "h2", title);
  const stored = store.marks(fixture.stage).filter(Boolean).length;
  const balance = node(doc, "small", stored + "/3 marks banked", "marksBanked");
  heading.append(balance);
  root.append(heading);
  if (cleared && fixture.court === CIRCUIT_SIZE)
    root.append(circuitPennant(doc, store, fixture.circuit));
  const list = node(doc, "ul");
  for (const mark of result.marks) {
    const item = node(doc, "li");
    const symbol = node(doc, "b", mark.earned ? "✓" : "–");
    symbol.setAttribute("aria-hidden", "true");
    item.append(symbol, node(doc, "span", mark.earned ? "Met. " : "Missed. ", "runSr"), mark.label);
    list.append(item);
  }
  root.append(list);
  if (!cleared) root.append(node(doc, "p", "Win to bank this round’s marks. " + fixture.tip));
  if (result.sessionOnly) root.append(node(doc, "p", "Progress lasts for this session."));
}
