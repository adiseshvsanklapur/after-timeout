import assert from "node:assert/strict";
import test from "node:test";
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
  const context = { owner: "q1:home:nico", possession: 0, active: true };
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
