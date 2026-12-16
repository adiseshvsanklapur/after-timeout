import assert from "node:assert/strict";
import test from "node:test";
import { createMatch } from "../src/engine.js";
import { TEAMS } from "../src/franchise.js";
import { measurePull, measurePass, shotTravel } from "../src/gesture.js";
import { createInputs, screenToCourt } from "../src/inputs.js";

class Surface extends EventTarget {
  constructor(action) {
    super();
    this.style = {};
    this.dataset = { input: action };
    this.captured = new Set();
  }
  closest(selector) {
    return selector === "[data-input]" && this.dataset.input ? this : null;
  }
  contains(node) {
    return node === this;
  }
  setPointerCapture(id) {
    this.captured.add(id);
  }
  hasPointerCapture(id) {
    return this.captured.has(id);
  }
  releasePointerCapture(id) {
    this.captured.delete(id);
  }
  getBoundingClientRect() {
    return { left: 0, top: 0, width: 100, height: 100 };
  }
  send(type, properties = {}) {
    const event = new Event(type, { cancelable: true });
    for (const [name, value] of Object.entries(properties))
      Object.defineProperty(event, name, { value });
    this.dispatchEvent(event);
  }
}

function controls() {
  const win = new Surface(),
    doc = new Surface(),
    root = new Surface(),
    stick = new Surface();
  const shoot = new Surface("shoot"),
    pass = new Surface("pass"),
    canvas = new Surface();
  const context = { owner: "q1:home:nico", possession: 0, active: true, shotMode: "jump" };
  doc.defaultView = win;
  win.innerHeight = 844;
  win.getComputedStyle = () => ({ getPropertyValue: () => "86px" });
  root.ownerDocument = doc;
  root.querySelector = () => shoot;
  const inputs = createInputs({
    stick,
    knob: new Surface(),
    touchRoot: root,
    shotSurface: canvas,
    isActive: () => context.active,
    onPause: () => {},
    getPossession: () => context.possession,
    getShooterId: () => context.owner,
    getShotMode: () => context.shotMode,
    canCallPass: () => context.canCallPass === true,
  });
  const send = (surface, type, target, id, x, y, pointerType = "touch") =>
    surface.send(type, { target, button: 0, pointerId: id, clientX: x, clientY: y, pointerType });
  const down = (target, id, x, y, pointerType = "touch") =>
    send(target === canvas ? canvas : root, "pointerdown", target, id, x, y, pointerType);
  const move = (target, id, x, y) => send(win, "pointermove", target, id, x, y);
  const up = (target, id, x, y) => send(win, "pointerup", target, id, x, y);
  return { context, inputs, root, win, doc, stick, shoot, pass, canvas, down, move, up };
}

test("draw length controls power, lateral pull aims oppositely, and returning to origin disarms", () => {
  assert.equal(shotTravel(86, 704, 844), 86);
  assert.equal(shotTravel(86, 340, 390), 45);
  const weak = measurePull(34, 600, 34, 610, 80);
  assert.ok(weak.armed);
  assert.equal(weak.power, 0.125);
  assert.equal(measurePull(34, 600, 34, 597, 80).armed, false);
  assert.equal(measurePull(34, 600, 10, 605, 80).armed, false);
  const firm = measurePull(80, 600, -20, 720, 80);
  assert.equal(firm.power, 1);
  assert.equal(firm.aim, 1);
  assert.ok(measurePull(80, 600, 102, 655, 80).aim < 0);
  assert.deepEqual(measurePass(50, 40, 20, 40).direction, { x: -1, z: 0 });
  assert.equal(measurePass(50, 40, 56, 46).direction, null);
});

test("movement and shooting use independently captured fingers; release fires exactly once", () => {
  const h = controls();
  const { inputs, stick, shoot } = h;
  h.down(stick, 1, 50, 18);
  h.down(shoot, 2, 200, 650);
  h.down(shoot, 3, 203, 650);
  h.up(shoot, 3, 203, 720);
  h.move(shoot, 2, 184, 695);
  const first = inputs.poll();
  assert.ok(first.z < -0.5);
  assert.equal(first.pullShot.phase, "aim");
  assert.ok(first.pullShot.aim > 0);
  assert.ok(first.pullShot.power > 0.5);
  assert.deepEqual(inputs.poll().pullShot, first.pullShot, "waiting alone cannot add power");
  h.up(shoot, 2, 185, 710);
  const release = inputs.poll();
  assert.equal(release.pullShot.phase, "release");
  assert.ok(release.pullShot.power > first.pullShot.power);
  assert.equal(inputs.poll().pullShot, undefined);
  assert.ok(inputs.poll().z < -0.5);
  h.up(stick, 1, 50, 18);
  assert.equal(inputs.poll().z, 0);
  inputs.destroy();
});

test("tiny taps, cancelled pulls and possession changes cannot generate shots", () => {
  const h = controls();
  h.down(h.shoot, 1, 200, 650);
  h.up(h.shoot, 1, 200, 652);
  assert.equal(h.inputs.poll().pullShot, undefined);
  h.down(h.shoot, 2, 200, 650);
  h.move(h.shoot, 2, 200, 720);
  h.up(h.shoot, 2, 200, 652);
  assert.equal(h.inputs.poll().pullShot, undefined);
  for (const interruption of [
    "pointercancel",
    "lostpointercapture",
    "blur",
    "resize",
    "visibilitychange",
  ]) {
    h.down(h.shoot, 3, 200, 650);
    h.move(h.shoot, 3, 200, 722);
    if (interruption === "lostpointercapture") h.root.send(interruption, { pointerId: 3 });
    else if (interruption === "visibilitychange") {
      h.doc.hidden = true;
      h.doc.send(interruption);
      h.doc.hidden = false;
    } else h.win.send(interruption, { pointerId: 3 });
    assert.equal(h.inputs.getPullGesture(), null, interruption);
    h.up(h.shoot, 3, 200, 722);
    assert.equal(h.inputs.poll().pullShot, undefined, interruption);
  }
  h.down(h.shoot, 4, 200, 650);
  h.context.owner = "q1:home:other";
  h.up(h.shoot, 4, 210, 730);
  assert.equal(h.inputs.poll().pullShot, undefined);
  h.down(h.shoot, 5, 200, 650);
  h.up(h.shoot, 5, 205, 710);
  h.context.owner = null;
  assert.equal(
    h.inputs.poll().pullShot,
    undefined,
    "possession changed before the simulation tick",
  );
  h.inputs.destroy();
});

test("flick-pass aims the pass tick while the stick continues moving independently", () => {
  const h = controls();
  h.down(h.stick, 1, 50, 20);
  h.down(h.pass, 2, 190, 700);
  h.move(h.pass, 2, 220, 700);
  assert.deepEqual(h.inputs.getPassGesture().direction, { x: 1, z: 0 });
  h.up(h.pass, 2, 220, 700);
  const pass = h.inputs.poll();
  assert.ok(pass.pass);
  assert.deepEqual(pass.passAim, { x: 1, z: 0 });
  const world = screenToCourt(pass, 0);
  assert.equal(world.x, 0);
  assert.equal(world.z, 1);
  const running = screenToCourt(h.inputs.poll(), 0);
  assert.ok(running.x > 0.5);
  assert.equal(running.z, 0);
  h.up(h.stick, 1, 50, 20);
  h.down(h.pass, 3, 190, 700);
  h.up(h.pass, 3, 192, 703);
  const tap = h.inputs.poll();
  assert.ok(tap.pass);
  assert.equal(tap.passAim, undefined);
  h.context.owner = null;
  h.context.possession = 1;
  h.down(h.pass, 4, 190, 700);
  h.down(h.shoot, 5, 205, 690);
  const defense = h.inputs.poll();
  assert.ok(defense.switch);
  assert.ok(defense.contest);
  assert.equal(defense.steal, false);
  assert.equal(defense.action, false);
  assert.equal(defense.pullShot, undefined);
  h.win.send("keydown", { code: "KeyL" });
  assert.ok(h.inputs.poll().steal);
  assert.equal(h.inputs.poll().steal, false);
  h.win.send("keydown", { code: "KeyK" });
  const contest = h.inputs.poll();
  assert.ok(contest.contest);
  assert.equal(contest.steal, false);
  assert.equal(h.inputs.poll().contest, false);
  h.inputs.destroy();
});

test("mouse and pen can draw on the court, and bare-court touch stays free for phone controls", () => {
  const h = controls();
  for (const kind of ["mouse", "pen"]) {
    h.down(h.canvas, 8, 140, 310, kind);
    h.up(h.canvas, 8, 140, 370);
    assert.equal(h.inputs.poll().pullShot.phase, "release");
  }
  h.down(h.canvas, 9, 140, 310, "touch");
  h.up(h.canvas, 9, 140, 370);
  assert.equal(h.inputs.poll().pullShot, undefined);
  h.inputs.destroy();
});

test("holding the desktop Shoot button times one shot and interrupted mouse holds cancel", () => {
  const h = controls();
  const hold = () => h.down(h.shoot, 8, 140, 839, "mouse");
  hold();
  assert.equal(h.inputs.poll().shoot, true);
  assert.equal(h.inputs.poll().shoot, true);
  assert.equal(h.inputs.getPullGesture(), null);
  h.up(h.shoot, 8, 140, 839);
  const release = h.inputs.poll();
  assert.equal(release.shoot, false);
  assert.equal(release.cancelShot, undefined);
  for (const [where, event] of [[h.win, "pointercancel"], [h.root, "lostpointercapture"]]) {
    hold();
    assert.equal(h.inputs.poll().shoot, true);
    where.send(event, { pointerId: 8 });
    const next = h.inputs.poll();
    assert.equal(next.shoot, false);
    assert.equal(next.cancelShot, true);
    assert.equal(h.shoot.dataset.held, undefined);
  }
  h.inputs.destroy();
});

test("focused controls retain native Space activation and a screen call fires once", () => {
  const h = controls();
  const focused = { closest: (selector) => selector === "button, a[href]" ? h.pass : null };
  h.win.send("keydown", { code: "Space", target: focused });
  assert.equal(h.inputs.poll().shoot, false);
  h.root.send("click", { target: h.pass, detail: 0 });
  assert.equal(h.inputs.poll().pass, true);
  const screen = new Surface("screen");
  h.down(screen, 1, 100, 300);
  h.up(screen, 1, 100, 300);
  h.root.send("click", { target: screen, detail: 1 });
  assert.equal(h.inputs.poll().screen, true);
  assert.equal(h.inputs.poll().screen, false);
  screen.disabled = true;
  h.down(screen, 2, 100, 300);
  h.root.send("click", { target: screen, detail: 0 });
  assert.equal(h.inputs.poll().screen, false);
  h.inputs.destroy();
});

test("a dunk reaches up and toward the swiping hand on a short court", () => {
  assert.equal(shotTravel(88, 365, 390, "dunk"), 64);
  assert.equal(shotTravel(54, 365, 390, "dunk"), 54);
  assert.equal(shotTravel(88, 45, 390, "dunk"), 40);
  const flick = measurePull(80, 210, 111, 155, 64, "dunk");
  assert.equal(flick.kind, "dunk");
  assert.equal(flick.armed, true);
  assert.ok(flick.power >= 0.85 && flick.power < 1);
  assert.ok(flick.aim > 0.42);
  assert.ok(measurePull(80, 210, 49, 155, 64, "dunk").aim < -0.42);
  assert.equal(measurePull(80, 210, 80, 224, 64, "dunk").armed, false);
  assert.equal(measurePull(80, 210, 111, 203, 64, "dunk").armed, false);
});

test("the grip locks its gesture at takeoff and sends one dunk release from the final coordinate", () => {
  const h = controls();
  h.context.shotMode = "dunk";
  h.down(h.stick, 1, 60, 20);
  h.down(h.shoot, 2, 220, 700);
  h.context.shotMode = "jump";
  assert.deepEqual(
    h.inputs.poll().pullShot,
    { phase: "aim", kind: "layup", power: 0, aim: 0 },
    "idle touch plants a provisional gather",
  );
  h.move(h.shoot, 2, 220, 660);
  assert.equal(h.inputs.getPullGesture().kind, "dunk");
  assert.equal(h.inputs.getPullGesture().travel, 64);
  h.up(h.shoot, 2, 185, 646);
  const sample = h.inputs.poll();
  assert.equal(sample.pullShot.kind, "dunk");
  assert.equal(sample.pullShot.phase, "release");
  assert.equal(sample.pullShot.power, 54 / 64);
  assert.ok(sample.pullShot.aim < -0.42);
  assert.ok(sample.z < -0.5);
  assert.equal(h.inputs.poll().pullShot, undefined);
  h.up(h.stick, 1, 60, 20);
  h.down(h.shoot, 4, 220, 700);
  h.context.shotMode = "dunk";
  h.up(h.shoot, 4, 220, 754);
  assert.equal(h.inputs.poll().pullShot.kind, undefined, "an underway jumper stays a jumper");
  h.inputs.destroy();
});

test("dunk gesture honors cancel, interrupted catches, passing and untouched defense controls", () => {
  const h = controls();
  h.context.shotMode = "dunk";
  for (const stop of [
    "origin",
    "down",
    "sideways",
    "cancel",
    "lost",
    "resize",
    "blur",
    "hidden",
    "catch",
    "pass",
  ]) {
    h.down(h.shoot, 2, 220, 700);
    h.move(h.shoot, 2, 220, 640);
    assert.equal(h.inputs.poll().pullShot.kind, "dunk");
    if (stop === "origin") h.up(h.shoot, 2, 220, 700);
    else if (stop === "down") h.up(h.shoot, 2, 220, 750);
    else if (stop === "sideways") h.up(h.shoot, 2, 260, 699);
    else {
      if (stop === "cancel") h.win.send("pointercancel", { pointerId: 2 });
      else if (stop === "lost") h.root.send("lostpointercapture", { pointerId: 2 });
      else if (stop === "hidden") {
        h.doc.hidden = true;
        h.doc.send("visibilitychange");
        h.doc.hidden = false;
      } else if (stop === "catch") h.context.owner += "x";
      else if (stop === "pass") {
        h.down(h.pass, 3, 180, 650);
        h.up(h.pass, 3, 180, 650);
      } else h.win.send(stop);
      h.up(h.shoot, 2, 220, 640);
    }
    const next = h.inputs.poll();
    assert.equal(next.pullShot, undefined, stop);
    assert.equal(next.pass, stop === "pass", stop);
    assert.equal(h.inputs.getPullGesture(), null, stop);
  }
  for (const type of ["mouse", "pen"]) {
    h.down(h.canvas, 1, 210, 500, type);
    h.up(h.canvas, 1, 210, 432);
    assert.deepEqual(h.inputs.poll().pullShot, {
      phase: "release",
      power: 1,
      aim: 0,
      kind: "dunk",
    });
  }
  h.context.owner = null;
  h.win.send("keydown", { code: "Space" });
  assert.equal(h.inputs.poll().shoot, false, "no keyboard gather without a handler");
  h.win.send("keyup", { code: "Space" });
  h.context.owner = "rim:2";
  h.win.send("keydown", { code: "KeyK" });
  assert.equal(h.inputs.poll().shoot, true);
  h.win.send("keyup", { code: "KeyK" });
  assert.equal(h.inputs.poll().shoot, false);
  h.context.owner = null;
  h.context.possession = 1;
  h.down(h.shoot, 1, 220, 700);
  h.up(h.shoot, 1, 220, 640);
  const contest = h.inputs.poll();
  assert.ok(contest.contest);
  assert.equal(contest.pullShot, undefined);
  h.inputs.destroy();
});

test("keyboard dunk charge cancels across interruptions and cannot transfer to a new handler", () => {
  const h = controls();
  h.context.shotMode = "dunk";
  for (const reason of ["resize", "blur", "hidden", "catch", "pause"]) {
    h.win.send("keydown", { code: "KeyK" });
    assert.equal(h.inputs.poll().shoot, true);
    if (reason === "hidden") {
      h.doc.hidden = true;
      h.doc.send("visibilitychange");
      h.context.active = false;
      assert.equal(h.inputs.poll().shoot, false);
      h.context.active = true;
      h.doc.hidden = false;
    } else if (reason === "catch") h.context.owner += "x";
    else if (reason === "pause") h.win.send("keydown", { code: "Escape" });
    else h.win.send(reason);
    const stopped = h.inputs.poll();
    assert.equal(stopped.shoot, false, reason);
    assert.equal(stopped.cancelShot, true, reason);
    assert.equal(h.inputs.poll().cancelShot, undefined, reason);
    h.win.send("keyup", { code: "KeyK" });
  }
  h.win.send("keydown", { code: "Space" });
  h.win.send("keyup", { code: "Space" });
  assert.equal(h.inputs.poll().shoot, true, "a keyboard tap between frames still starts once");
  const release = h.inputs.poll();
  assert.equal(release.shoot, false);
  assert.equal(release.cancelShot, undefined);
  h.inputs.destroy();
});

test("the release meter receives the exact physical stroke for a jumper or finish", () => {
  const h = controls();
  for (const [kind, dy, travel] of [
    ["jump", 10, 86],
    ["dunk", -13, 64],
    ["layup", 10, 86],
  ]) {
    h.context.shotMode = kind === "jump" ? "jump" : "dunk";
    h.down(h.shoot, 1, 200, 650);
    h.move(h.shoot, 1, 200, 650 + dy);
    assert.ok(h.inputs.getPullGesture().armed);
    assert.equal(h.inputs.poll().pullShot.power, Math.abs(dy) / travel);
    h.up(h.shoot, 1, 200, 650 + dy);
    assert.equal(h.inputs.poll().pullShot.power, Math.abs(dy) / travel);
    assert.equal(h.inputs.poll().pullShot, undefined);
    h.down(h.shoot, 1, 200, 650);
    h.up(h.shoot, 1, 200, 650 + dy / 2);
    assert.equal(h.inputs.poll().pullShot, undefined);
  }
  h.inputs.destroy();
});

test("a rim finish waits for a direction, locks a layup, and uses the last finger coordinate", () => {
  const h = controls();
  h.context.shotMode = "dunk";
  h.down(h.shoot, 1, 200, 650);
  h.move(h.shoot, 1, 201, 646);
  assert.deepEqual(h.inputs.poll().pullShot, { phase: "aim", kind: "layup", power: 0, aim: 0 });
  h.move(h.shoot, 1, 200, 670);
  const gather = h.inputs.poll().pullShot;
  assert.equal(gather.kind, "layup");
  assert.equal(gather.power, 20 / 86);
  h.up(h.shoot, 1, 190, 697);
  const release = h.inputs.poll().pullShot;
  assert.equal(release.kind, "layup");
  assert.equal(release.power, 47 / 86);
  assert.ok(release.aim > 0);
  assert.equal(h.inputs.poll().pullShot, undefined);
  h.down(h.shoot, 1, 200, 650);
  h.move(h.shoot, 1, 200, 690);
  h.up(h.shoot, 1, 200, 600);
  assert.equal(
    h.inputs.poll().pullShot,
    undefined,
    "crossing back cannot turn a layup into a dunk",
  );
  h.down(h.canvas, 2, 230, 840, "mouse");
  h.up(h.canvas, 2, 230, 797);
  assert.equal(
    h.inputs.poll().pullShot.kind,
    "dunk",
    "the topward stroke works near the bottom of the screen",
  );
  h.inputs.destroy();
});

test("keyboard finish choice remembers Shift at the shot-key press when edges land in one tick", () => {
  const h = controls();
  h.context.shotMode = "dunk";
  h.win.send("keydown", { code: "ShiftLeft" });
  h.win.send("keydown", { code: "KeyK" });
  h.win.send("keyup", { code: "ShiftLeft" });
  const first = h.inputs.poll();
  assert.equal(first.sprint, true);
  assert.equal(first.shoot, true);
  h.win.send("keyup", { code: "KeyK" });
  assert.equal(h.inputs.poll().shoot, false);
  h.win.send("keydown", { code: "Space" });
  h.win.send("keydown", { code: "ShiftLeft" });
  assert.equal(h.inputs.poll().sprint, false);
  h.inputs.destroy();
});

test("button-only activation can hold a layup to the release band and lift it once", () => {
  const h = controls();
  h.context.shotMode = "dunk";
  const match = createMatch({
    home: TEAMS[0],
    away: TEAMS[1],
    seed: 3,
    practiceSpot: { x: 11, z: 0 },
  });
  const activate = () => h.root.send("click", { target: h.shoot, detail: 0 });
  const advance = (ticks) => {
    for (let i = 0; i < ticks; i++) match.update(1 / 60, h.inputs.poll());
  };
  activate();
  advance(30);
  assert.equal(h.inputs.isActivationHeld(), true);
  assert.equal(match.state.releaseCue.ready, true);
  activate();
  advance(90);
  assert.equal(h.inputs.isActivationHeld(), false);
  assert.equal(match.state.events.filter((e) => e.type === "shot").length, 1);
  assert.equal(match.state.score[0], 2);
  activate();
  h.win.send("blur");
  assert.equal(h.inputs.isActivationHeld(), false);
  h.inputs.destroy();
});

test("a short diagonal dunk and a long almost-straight dunk keep their intended directions", () => {
  const h = controls();
  h.context.shotMode = "dunk";
  for (const [dx, dy, expectedStyle] of [
    [30, -30, "reverse"],
    [-30, -30, "reverse"],
    [19, -63, "tomahawk"],
  ]) {
    h.down(h.shoot, 1, 220, 700);
    h.up(h.shoot, 1, 220 + dx, 700 + dy);
    const match = createMatch({
      home: TEAMS[0],
      away: TEAMS[1],
      seed: 179,
      practiceSpot: { x: 11, z: 0 },
    });
    match.update(1 / 60, h.inputs.poll());
    assert.equal(
      match.state.events.find((event) => event.type === "shot")?.dunkStyle,
      expectedStyle,
    );
  }
  h.inputs.destroy();
});

test("off-ball pass calls belong to the player career, and release never sends a second pass", () => {
  const c = controls();
  c.context.owner = null;
  c.down(c.pass, 1, 210, 450);
  c.up(c.pass, 1, 210, 450);
  assert.equal(c.inputs.poll().pass, false);
  c.context.canCallPass = true;
  c.down(c.pass, 2, 210, 450);
  assert.equal(c.inputs.poll().pass, true);
  c.up(c.pass, 2, 210, 450);
  assert.equal(c.inputs.poll().pass, false);
  c.inputs.destroy();
});
