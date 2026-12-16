import { CIRCUIT_SIZE, runFixture, runSituation } from "./run.js";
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
  const nav = el("nav");
  nav.append(button("← Home", goHome, "resultHome"));
  if (restart) nav.append(button("Restart The Run", restart, "restartRun"));
  const hero = el("header", undefined, "runMapHero");
  hero.append(el("p", "The Run  /  Circuit " + page, "eyebrow"), el("h1", "Court map"));
  const subtitle = el("p", "Play the final possessions as Backspin. Beat six teams in order to win the circuit.");
  const rules = el("details", undefined, "runRules");
  rules.append(
    el("summary", "How to play The Run"),
    el("p", "You control Backspin. Start with the ball and finish the fourth quarter ahead. A tie goes to overtime. After a defensive stop, the new offense starts at the three-point line."),
    el("p", "A win earns one mark. The listed bonus and the winning margin can earn two more. Replay any cleared court to collect the rest."),
  );
  hero.append(subtitle, rules);
  if (page < active.circuit) hero.append(circuitPennant(doc, store, page));
  const courts = el("ol", undefined, "runCourts");
  for (let i = 1; i <= CIRCUIT_SIZE; i++) {
    const stage = (page - 1) * CIRCUIT_SIZE + i,
      fixture = runFixture(stage);
    const stamps = store.marks(stage);
    const item = el("li", undefined, stage === current ? "runCurrent" : "");
    const order = el("span", String(i).padStart(2, "0"), "runCourtNumber");
    order.setAttribute("aria-hidden", "true");
    const body = el("div");
    body.append(
      el("h2", fixture.venue),
      el("p", fixture.away.name + " · " + runSituation(fixture)),
    );
    if (stage === current) {
      body.append(el("small", fixture.difficulty.toUpperCase() + " · Bonus: " + fixture.objective));
    }
    item.append(order, body);
    if (stage <= current) {
      const label = stage === current ? "Play" : "Replay";
      const action = button(label, () => play(stage), stage === current ? "primary" : "");
      action.setAttribute("aria-label", label + " " + fixture.venue);
      if (stage < current) {
        const needed = [];
        if (!stamps[1]) needed.push(fixture.objective);
        if (!stamps[2]) needed.push("Win by " + fixture.winMargin + "+");
        body.append(
          el(
            "small",
            stamps.filter(Boolean).length +
              "/3 marks" +
              (needed.length ? " · Remaining: " + needed.join(" and ") : " · Complete"),
          ),
        );
      }
      item.append(action);
    } else item.append(el("small", "Locked", "runLocked"));
    courts.append(item);
  }
  const pager = el("div", undefined, "runPager");
  if (page > 1) pager.append(button("← Circuit " + (page - 1), () => showCircuit(page - 1)));
  if (page < active.circuit)
    pager.append(button("Circuit " + (page + 1) + " →", () => showCircuit(page + 1)));
  root.replaceChildren(nav, hero, courts, pager);
  if (store.sessionOnly)
    root.append(el("p", "Storage is unavailable. Progress lasts for this session."));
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
