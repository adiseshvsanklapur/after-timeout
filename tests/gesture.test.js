import assert from "node:assert/strict";
import test from "node:test";
import { aimShotGuide, createMatch, shotCenter, shotTiming, skillReleaseCue } from "../src/engine.js";
import { runFixture } from "../src/run.js";
import { gradeRivalsShot, rivalsCourse } from "../src/rivals.js";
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
  const context = { owner: "q1:home:nico", possession: 0, active: true, shotMode: "jump", time: 0 };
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
    getDefender: () => context.defender,
    getShotMode: () => context.shotMode,
    getShotCenter: (mode) => context.player ? shotCenter(context.player, mode) : 0,
    getShotTiming: (mode) => shotTiming(context.player, mode),
    now: () => context.time,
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

test("the meter keeps its regulation pace through the wing and accelerates to both far corners", () => {
  for (const team of [0, 1]) {
    const direction = team === 0 ? 1 : -1;
    const wing = { team, x: direction * (12.4 - 8), z: 0 };
    const normal = shotTiming(wing);
    assert.equal(normal.timedWeight, 0);
    assert.equal(normal.duration, 0.78);
    let previous = normal.duration;
    for (const [x, z] of [[3.9, 0], [3.4, 0], [0, 0], [-8, 0], [-12.4, 0], [-13.4, 6.8]]) {
      const player = { team, x: direction * x, z };
      const timing = shotTiming(player);
      assert.ok(timing.duration < previous);
      assert.deepEqual(shotTiming(player, "layup"), normal);
      assert.deepEqual(shotTiming(player, "dunk"), normal);
      previous = timing.duration;
    }
    assert.ok(previous < 0.15);
  }
});

test("deep shots accelerate and pass through the band once on the grip, court, dock and keyboard", () => {
  for (const difficulty of ["easy", "medium", "hard"]) {
    for (const device of ["touch", "pen", "mouse", "keyboard"]) {
      const windows = [];
      const drag = device === "touch" || device === "pen";
      for (const range of [7, 9, 12.4, 18, 24.8]) {
        const h = controls();
        const m = createMatch({ home: TEAMS[0], away: TEAMS[1], seed: 7, difficulty,
          practiceSpot: { x: 12.4 - range, z: 0 } });
        const p = h.context.player = m.state.players[0];
        const target = device === "pen" ? h.canvas : h.shoot;
        // A natural pull is deliberately parked at an otherwise good depth.
        const y = 450 + 0.82 * 86;
        if (device === "keyboard") h.win.send("keydown", { code: "KeyK" });
        else h.down(target, 1, 120, 450, device);
        if (drag) h.move(target, 1, 120, y);
        let entries = 0, open = false;
        const readyAt = [];
        for (let tick = 0; tick <= 65; tick++) {
          h.context.time = tick * 1000 / 60;
          const sample = h.inputs.getPullGesture();
          const cue = skillReleaseCue(m.state, p, "jump", sample.power, aimShotGuide(p, sample));
          if (cue.ready) readyAt.push(tick);
          if (cue.ready && !open) entries++;
          open = cue.ready;
        }
        if (range > 7 || !drag) {
          assert.equal(entries, 1);
          assert.equal(open, false);
          assert.ok(readyAt.length >= 1, "the band must be visible on a 60 Hz display");
          assert.equal(readyAt.at(-1) - readyAt[0] + 1, readyAt.length);
        }
        windows.push(readyAt);
        if (range > 7) {
          if (device === "keyboard") h.win.send("keyup", { code: "KeyK" });
          else h.up(target, 1, 120, drag ? y : 450);
          m.update(1 / 60, h.inputs.poll());
          for (let t = 0; t < 100; t++) m.update(1 / 60);
          assert.equal(p.fga, 1);
          assert.equal(p.fgm, 0, "saturating a backcourt release always misses");
        }
        h.inputs.destroy();
      }
      for (let i = 2; i < windows.length; i++) {
        assert.ok(windows[i][0] < windows[i - 1][0], "distance requires an earlier release");
        assert.ok(windows[i].length <= windows[i - 1].length);
      }
      if (!drag) assert.ok(windows[0].length > windows[1].length);
      assert.ok(windows.at(-1).length <= 2, "the backcourt band closes quickly");
    }
  }
});

test("a parked heave follows the clock and an aligned lift at the displayed target scores", () => {
  for (const [range, ms, shouldMake] of [
    [24.8, 0, false], [24.8, 75, false], [24.8, 106, true], [24.8, 150, false],
    [24.8, 250, false], [24.8, 520, false],
    [12.4, 106, false], [12.4, 208, true], [12.4, 316, false],
  ]) {
    const h = controls();
    const m = createMatch({ home: TEAMS[0], away: TEAMS[1], seed: 53, difficulty: "hard",
      practiceSpot: { x: 12.4 - range, z: 0 } });
    const p = h.context.player = m.state.players[0];
    h.down(h.shoot, 1, 130, 450);
    h.move(h.shoot, 1, 130, 537);
    m.update(1 / 60, h.inputs.poll());
    h.context.time = ms;
    const preview = h.inputs.getPullGesture();
    m.update(1 / 60, h.inputs.poll());
    assert.equal(m.state.releaseCue.ready, shouldMake);
    h.up(h.shoot, 1, 130, 537);
    const input = h.inputs.poll();
    assert.equal(input.pullShot.power, preview.power);
    m.update(1 / 60, input);
    assert.equal(m.state.lastEvent.range, range);
    for (let i = 0; i < 110; i++) m.update(1 / 60);
    assert.equal(p.fgm, Number(shouldMake));
    h.inputs.destroy();
  }
});

test("parking a thumb at a good depth beyond the wing cannot freeze the release window", () => {
  for (const range of [8.1, 8.5, 9, 10, 12.4]) {
    for (const depth of [0.45, 0.64, 0.82]) {
      const h = controls();
      const m = createMatch({ home: TEAMS[0], away: TEAMS[1], seed: 53,
        practiceSpot: { x: 12.4 - range, z: 0 } });
      const p = h.context.player = m.state.players[0];
      const y = 450 + depth * 86;
      h.down(h.shoot, 1, 130, 450);
      h.move(h.shoot, 1, 130, y);
      m.update(1 / 60, h.inputs.poll());
      h.context.time = 1500;
      assert.equal(h.inputs.getPullGesture().power, 1);
      h.up(h.shoot, 1, 130, y);
      m.update(1 / 60, h.inputs.poll());
      for (let t = 0; t < 110; t++) m.update(1 / 60);
      assert.deepEqual([p.fgm, p.fga], [0, 1]);
      h.inputs.destroy();
    }
  }
});

test("heaves use the physical release time when browser input delivery is delayed", () => {
  for (const device of ["keyboard", "mouse", "touch"]) {
    const h = controls();
    const m = createMatch({ home: TEAMS[0], away: TEAMS[1], seed: 53, difficulty: "hard",
      practiceSpot: { x: -12.4, z: 0 } });
    const p = h.context.player = m.state.players[0];
    const pointer = { pointerId: 1, pointerType: device, button: 0, target: h.shoot, clientX: 130, clientY: 450 };
    const key = { code: "KeyK" };
    h.context.time = 1020;
    if (device === "keyboard") h.win.send("keydown", { ...key, isTrusted: true, timeStamp: 1000 });
    else {
      h.root.send("pointerdown", { ...pointer, isTrusted: true, timeStamp: device === "touch" ? 986 : 1000 });
      if (device === "touch") {
        pointer.clientY = 537;
        h.win.send("pointermove", { ...pointer, isTrusted: true, timeStamp: 1000 });
      }
    }
    m.update(1 / 60, h.inputs.poll());
    // Event handlers ran 132 ms apart, but the player released after 106 ms.
    h.context.time = 1152;
    if (device === "keyboard") h.win.send("keyup", { ...key, isTrusted: true, timeStamp: 1106 });
    else h.win.send("pointerup", { ...pointer, isTrusted: true, timeStamp: 1106 });
    m.update(1 / 60, h.inputs.poll());
    for (let t = 0; t < 110; t++) m.update(1 / 60);
    assert.deepEqual([p.fgm, p.fga], [1, 1], device);
    h.inputs.destroy();
  }
});

test("a late keyup uses the aiming direction at lift even after a later frame was drawn", () => {
  const h = controls();
  h.context.time = 1012;
  h.win.send("keydown", { code: "KeyK", isTrusted: true, timeStamp: 1000 });
  h.context.time = 1023;
  h.win.send("keydown", { code: "KeyD", isTrusted: true, timeStamp: 1020 });
  h.context.time = 1150;
  assert.ok(h.inputs.getPullGesture().aim > 0.16);
  h.context.time = 1160;
  h.win.send("keyup", { code: "KeyK", isTrusted: true, timeStamp: 1106 });
  const shot = h.inputs.poll().pullShot;
  assert.ok(Math.abs(shot.aim - 1.3 * 0.086) < 1e-9);
  assert.equal(shot.power, 0.106 / 0.78);
  h.inputs.destroy();
});

test("draw length controls power, sideways movement directly steers the ball, and returning to origin disarms", () => {
  assert.equal(shotTravel(86, 704, 844), 86);
  assert.equal(shotTravel(86, 340, 390), 45);
  const weak = measurePull(34, 600, 34, 610, 80);
  assert.ok(weak.armed);
  assert.equal(weak.power, 0.125);
  assert.equal(measurePull(34, 600, 34, 597, 80).armed, false);
  assert.equal(measurePull(34, 600, 10, 605, 80).armed, false);
  const firm = measurePull(80, 600, -20, 720, 80);
  assert.equal(firm.power, 1);
  assert.ok(firm.aim < -0.75);
  assert.ok(measurePull(80, 600, 102, 655, 80).aim > 0);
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
  assert.ok(first.pullShot.aim < 0);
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
  assert.equal(h.inputs.poll().pullShot.phase, "aim");
  assert.equal(h.inputs.poll().pullShot.phase, "aim");
  assert.equal(h.inputs.getPullGesture().timed, true);
  h.context.time += 570;
  h.up(h.shoot, 8, 140, 839);
  const release = h.inputs.poll();
  assert.equal(release.pullShot.phase, "release");
  assert.equal(release.pullShot.power, 0.57 / 0.78);
  assert.equal(h.inputs.poll().pullShot, undefined);
  assert.equal(release.cancelShot, undefined);
  for (const [where, event] of [[h.win, "pointercancel"], [h.root, "lostpointercapture"]]) {
    hold();
    assert.equal(h.inputs.poll().pullShot.phase, "aim");
    where.send(event, { pointerId: 8 });
    const next = h.inputs.poll();
    assert.equal(next.pullShot, undefined);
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
  assert.equal(h.inputs.poll().pullShot, undefined, "no keyboard gather without a handler");
  h.win.send("keyup", { code: "Space" });
  h.context.owner = "rim:2";
  h.win.send("keydown", { code: "KeyK" });
  assert.equal(h.inputs.poll().pullShot.phase, "aim");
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
    assert.equal(h.inputs.poll().pullShot.phase, "aim");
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
    assert.equal(stopped.pullShot, undefined, reason);
    assert.equal(stopped.cancelShot, true, reason);
    assert.equal(h.inputs.poll().cancelShot, undefined, reason);
    h.win.send("keyup", { code: "KeyK" });
  }
  h.win.send("keydown", { code: "Space" });
  h.win.send("keyup", { code: "Space" });
  assert.equal(h.inputs.poll().pullShot.phase, "release", "a keyboard tap between frames still releases once");
  const release = h.inputs.poll();
  assert.equal(release.shoot, false);
  assert.equal(release.cancelShot, undefined);
  h.inputs.destroy();
});

test("the backboard target receives the exact physical stroke for a jumper or finish", () => {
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
  assert.ok(release.aim < 0);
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
  assert.equal(first.pullShot.kind, "dunk");
  h.win.send("keyup", { code: "KeyK" });
  assert.equal(h.inputs.poll().shoot, false);
  h.win.send("keydown", { code: "Space" });
  h.win.send("keydown", { code: "ShiftLeft" });
  assert.equal(h.inputs.poll().pullShot.kind, "layup");
  h.inputs.destroy();
});

test("button-only activation can hold a layup into the target and lift it once", () => {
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
    for (let i = 0; i < ticks; i++) {
      h.context.time += 1000 / 60;
      match.update(1 / 60, h.inputs.poll());
    }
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

test("straight thumb and keyboard strokes center both wings, and graded shots match the preview", () => {
  const day = "2026-12-15";
  for (const station of [0, 2]) {
    for (const [device, offset, success] of [
      ["touch", 0, true], ["touch", 6, true], ["touch", 31, false], ["touch", -31, false],
      ["keyboard", 0, true], ["keyboard", 1, false], ["keyboard", -1, false],
    ]) {
      const h = controls(), match = createMatch({ ...rivalsCourse(day)[station], recordSkillInput: true });
      const state = match.state, p = state.players.find((player) => player.id === state.controlled);
      h.context.player = p;
      const cue = skillReleaseCue(state, p, "jump", 0, null);
      const middle = (cue.start + cue.end) / 2;
      if (device === "touch") {
        h.down(h.shoot, 1, 100, 510);
        h.move(h.shoot, 1, 100 + offset, 510 + 86 * middle);
      } else {
        h.win.send("keydown", { code: "KeyK" });
        if (offset) h.win.send("keydown", { code: offset > 0 ? "KeyD" : "KeyA" });
        h.context.time = 780 * middle;
      }
      const preview = h.inputs.getPullGesture();
      const guide = aimShotGuide(p, preview);
      assert.equal(skillReleaseCue(state, p, "jump", preview.power, guide).ready, success);
      if (offset) assert.equal(Math.sign(guide.aimError), Math.sign(offset));
      match.update(1 / 60, h.inputs.poll());
      if (device === "touch") h.up(h.shoot, 1, 100 + offset, 510 + 86 * middle);
      else h.win.send("keyup", { code: "KeyK" });
      const release = h.inputs.poll().pullShot;
      assert.equal(release.aim, preview.aim);
      assert.equal(release.power, preview.power);
      match.update(1 / 60, { pullShot: release });
      const event = state.events.find((e) => e.type === "shot");
      assert.equal(gradeRivalsShot(day, station, event.skillInput).made, success);
      for (let i = 0; i < 110; i++) match.update(1 / 60);
      assert.equal(state.score[0] > 0, success);
      h.inputs.destroy();
    }
  }
});

test("running sideways before holding K plants the shooter on line until a new steering input", () => {
  const h = controls();
  h.context.player = { team: 0, x: 5, z: 4 };
  h.win.send("keydown", { code: "KeyD" });
  h.win.send("keydown", { code: "KeyK" });
  h.context.time = 460;
  assert.equal(h.inputs.getPullGesture().aim, shotCenter(h.context.player));
  h.win.send("keyup", { code: "KeyD" });
  h.win.send("keydown", { code: "KeyA" });
  h.context.time = 600;
  assert.ok(h.inputs.getPullGesture().aim < shotCenter(h.context.player));
  h.inputs.destroy();
});

test("a defensive action tapped between simulation ticks fires immediately and exactly once", () => {
  const h = controls();
  h.context.owner = null;
  h.context.possession = 1;
  for (const [code, action] of [["KeyK", "contest"], ["KeyL", "steal"], ["KeyJ", "switch"]]) {
    h.win.send("keydown", { code });
    h.win.send("keyup", { code });
    assert.ok(h.inputs.poll()[action]);
    assert.equal(h.inputs.poll()[action], false);
  }
  h.inputs.destroy();
});

test("defense buffers a late press for its defender and releases it exactly once", () => {
  const h = controls();
  h.context.possession = 1;
  const p = h.context.defender = { id: "guard", cooldown: 0.35 };
  const press = (code) => {
    h.win.send("keydown", { code });
    h.win.send("keyup", { code });
  };
  press("KeyL");
  assert.equal(h.inputs.poll().steal, false);
  p.cooldown = .11;
  press("KeyK");
  assert.equal(h.inputs.poll().contest, false);
  p.cooldown = 0;
  assert.equal(h.inputs.poll().contest, true);
  assert.equal(h.inputs.poll().contest, false);
  for (const cancel of ["switch", "blur", "offense", "expire"]) {
    h.context.possession = 1;
    p.cooldown = .1;
    press("KeyL");
    if (cancel === "switch") press("KeyJ");
    if (cancel === "blur") h.win.send("blur");
    if (cancel === "offense") h.context.possession = 0;
    if (cancel === "expire") h.context.time += 300;
    p.cooldown = 0;
    assert.equal(h.inputs.poll().steal, false, cancel);
  }
  h.inputs.destroy();
});

test("the Run scouts repeated unassisted K threes; real J passes and movement free a different scorer", () => {
  for (const respond of [false, true]) {
    for (let stage = 1; stage <= 6; stage++) {
      const h = controls(), m = createMatch(runFixture(stage)), s = m.state;
      let catchId = -1, age = 0, holding = false, marked = false;
      let blockedReads = 0, checks = 0, countedMakes = 0;
      let previousPhase = s.phase;
      const key = (code, down) => h.win.send(down ? "keydown" : "keyup", { code });
      for (let tick = 0; tick < 9000 && s.phase !== "final"; tick++) {
        const p = s.players.find(player => player.id === s.controlled);
        const hasBall = s.phase === "live" && s.possession === 0 && p.id === s.ball.holder;
        h.context.time += 1000 / 60;
        h.context.player = p;
        h.context.possession = s.possession;
        h.context.owner = hasBall ? String(s.catchId) : null;
        if (s.phase === "live" && previousPhase === "inbound") {
          const ballhandler = s.players.find(player => player.id === s.ball.holder);
          const direction = ballhandler.team === 0 ? 1 : -1;
          assert.equal(ballhandler.x, 5.2 * direction);
          assert.equal(Math.abs(ballhandler.z), 0);
          checks++;
        }
        previousPhase = s.phase;
        if (hasBall) {
          if (s.catchId !== catchId) {
            catchId = s.catchId;
            age = 0;
            holding = false;
          }
          if (respond && marked && p.slot === 0 && age === 0) {
            key("KeyA", true);
            key("KeyJ", true);
            key("KeyJ", false);
          } else if (respond && marked && p.slot !== 0 && age < 12) {
            if (age === 0) key("KeyA", true);
          } else if (!holding) {
            key("KeyA", false);
            key("KeyK", true);
            holding = true;
          } else {
            const stroke = h.inputs.getPullGesture();
            const guide = aimShotGuide(p, stroke);
            const cue = skillReleaseCue(s, p, "jump", stroke.power, guide);
            if (stroke.power >= (cue.start + cue.end) / 2) {
              if (cue.blocked) blockedReads++;
              key("KeyK", false);
            }
          }
          age++;
        } else {
          key("KeyK", false);
          key("KeyA", false);
        }
        const before = s.lastEvent?.id ?? 0;
        m.update(1 / 60, screenToCourt(h.inputs.poll(), s.possession));
        for (const e of s.events.filter(event => event.id > before)) {
          if (e.type === "coverage") {
            assert.equal(countedMakes, 1);
            assert.match(e.text, /Tight coverage on Lin/);
            marked = true;
          }
          if (e.type === "score" && e.team === 0 && e.points === 3) countedMakes++;
        }
      }
      assert.equal(s.phase, "final", "fixture " + stage);
      assert.ok(marked && checks > 0);
      if (respond) {
        assert.ok(s.teamStats[0].assists > 0);
        assert.ok(s.score[0] > s.score[1], "playing the matchup can clear court " + stage);
      } else {
        assert.ok(blockedReads > 0 && s.teamStats[1].blocks > 0);
        assert.equal(s.teamStats[0].assists, 0);
        assert.ok(s.score[0] < s.score[1], "standing at the check should lose court " + stage);
      }
      h.inputs.destroy();
    }
  }
});

test("a button has one release window, from the same preview as the shot, while a drag stays set", () => {
  for (const kind of ["jump", "dunk", "layup"]) {
    for (const device of ["keyboard", "mouse", "activation"]) {
      const h = controls();
      const near = kind !== "jump";
      const m = createMatch({
        home: TEAMS[0], away: TEAMS[1], seed: 11,
        practiceSpot: { x: near ? 11 : 4.9, z: 0 },
      });
      h.context.shotMode = near ? "dunk" : "jump";
      const p = h.context.player = m.state.players[0];
      if (kind === "dunk") h.win.send("keydown", { code: "ShiftLeft" });
      const activate = () => h.root.send("click", { target: h.shoot, detail: 0 });
      if (device === "activation") activate();
      else if (device === "mouse") h.down(h.shoot, 1, 200, 400, "mouse");
      else h.win.send("keydown", { code: "KeyK" });
      let windows = 0, wasReady = false;
      for (let t = 0; t <= 1200; t += 10) {
        h.context.time = t;
        const { power, aim } = h.inputs.getPullGesture();
        const guide = kind !== "dunk" ? aimShotGuide(p, { power, aim }, kind) : null;
        const cue = skillReleaseCue(m.state, p, kind, power, guide);
        if (cue.ready && !wasReady) windows++;
        wasReady = cue.ready;
      }
      assert.equal(windows, 1, kind + " / " + device);
      assert.equal(wasReady, false);
      assert.equal(h.inputs.getPullGesture().expired, true);
      if (device === "activation") activate();
      else if (device === "mouse") h.up(h.shoot, 1, 200, 400);
      else h.win.send("keyup", { code: "KeyK" });
      const late = h.inputs.poll();
      assert.equal(late.pullShot.power, 0);
      m.update(1 / 60, late);
      for (let t = 0; t < 110; t++) m.update(1 / 60);
      assert.equal(p.fga, 1);
      assert.equal(p.fgm, 0);
      h.inputs.destroy();
    }
  }
  const h = controls();
  h.down(h.shoot, 3, 110, 450);
  h.move(h.shoot, 3, 110, 505);
  const sample = h.inputs.poll().pullShot;
  h.context.time = 1200;
  assert.deepEqual(h.inputs.poll().pullShot, sample);
  h.up(h.shoot, 3, 110, 505);
  assert.equal(h.inputs.poll().pullShot.power, sample.power);
  h.win.send("keydown", { code: "KeyL" });
  const offense = h.inputs.poll();
  assert.equal(offense.steal, false);
  assert.equal(offense.action, false);
  h.inputs.destroy();
});
