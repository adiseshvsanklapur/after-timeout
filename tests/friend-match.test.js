import test from "node:test";
import assert from "node:assert/strict";
import {
  aimShotGuide,
  createMatch,
  skillReleaseCue,
  shotMode,
  shotTiming,
  timedShotPower,
  viewForSide,
} from "../src/engine.js";
import { TEAMS } from "../src/franchise.js";
import {
  createRemoteControls,
  guestControl,
  createGuestSender,
  courtPacket,
  applyCourt,
} from "../src/friend-match.js";

const fixture = { home: TEAMS[0], away: TEAMS[1], multiplayer: true, seed: 104, quarterSeconds: 9 };
const asWire = (m) => JSON.parse(JSON.stringify(m));

test("a guest backcourt heave has the host's sweep, release band and final score despite delayed transport", () => {
  for (const [elapsed, made] of [[0.106, true], [0.25, false], [0.52, false]]) {
    const host = createMatch(fixture), s = host.state;
    s.shotClock = 0.001;
    host.update(1 / 60);
    for (let i = 0; i < 90 && s.phase !== "live"; i++) host.update(1 / 60);
    const p = s.players.find(p => p.id === s.ball.holder);
    assert.equal(p.team, 1);
    Object.assign(p, { x: 12.4, z: 0 });
    const view = viewForSide(s, 1);
    const guest = view.players.find(member => member.id === p.id);
    const timing = shotTiming(guest);
    assert.deepEqual(timing, shotTiming(p));
    const power = timedShotPower(elapsed, timing), aim = 0;
    const cue = skillReleaseCue(view, guest, "jump", power, aimShotGuide(guest, {power, aim}));
    const remote = createRemoteControls();
    for (const [phase, now] of [["aim", 310], ["release", 380]]) {
      const packet = guestControl({ x: 0, z: 0, pullShot: {phase, aim, power} }, view);
      remote.push(asWire(packet), now);
      host.update(1/60, {}, remote.read(s, now+60));
      if (phase === "aim") assert.equal(s.releaseCue.ready, cue.ready);
    }
    assert.equal(s.lastEvent.range, 24.8);
    assert.equal(s.lastEvent.release, cue.reason);
    for (let i = 0; i < 100; i++) host.update(1 / 60);
    assert.equal(p.fgm, Number(made));
  }
});

test("a guest dunk and interrupted keyboard gather survive the wire as distinct controls", () => {
  const s = createMatch(fixture).state,
    view = viewForSide(s, 1),
    controls = createRemoteControls();
  const dunk = { phase: "aim", kind: "dunk", power: 0.9, aim: -0.5 };
  const packet = (input) => asWire(guestControl({ x: 0, z: 0, ...input }, view));
  controls.push(packet({ pullShot: dunk }), 10);
  assert.deepEqual(controls.read(s, 12).pullShot, dunk);
  controls.push(packet({ pullShot: { ...dunk, phase: "release" } }), 20);
  assert.equal(controls.read(s, 23).pullShot.kind, "dunk");
  controls.push(packet({ cancelShot: true }), 40);
  assert.equal(controls.read(s, 41).cancelShot, true);
  assert.equal(controls.read(s, 55).cancelShot, false);
  controls.push({ ...packet({}), pull: ["aim", 1, 0, "other"] }, 60);
  assert.equal(controls.read(s, 63).pullShot, undefined);
  const layup = { phase: "release", kind: "layup", power: 0.87, aim: -0.1 };
  controls.push(packet({ pullShot: layup }), 70);
  assert.deepEqual(controls.read(s, 71).pullShot, layup);
  const cue = {
    mode: "layup",
    phase: "set",
    start: 0.18,
    end: 1,
    progress: 0.87,
    aligned: true,
    blocked: false,
    ready: true,
    reason: "Clean layup",
  };
  const snapshot = asWire(courtPacket({ ...view, releaseCue: cue }, 0));
  assert.ok(applyCourt(view, { ...snapshot, elapsed: 1.2, assistCatchAt: 1.1 }));
  assert.equal(view.assistCatchAt, 1.1);
  assert.deepEqual(view.releaseCue, cue);
  assert.equal(
    applyCourt(view, { ...snapshot, elapsed: 1.25, releaseCue: { ...cue, progress: 2 } }),
    false,
  );
});

test("a post-release block replaces a guest shooter's clean grade at contact", () => {
  for (const kind of ["jump", "layup", "dunk"]) {
    const host = createMatch(fixture);
    const s = host.state;
    s.shotClock = 0.001;
    host.update(1 / 60);
    for (let i = 0; i < 90 && s.phase !== "live"; i++) host.update(1 / 60);
    const shooter = s.players.find((p) => p.id === s.ball.holder);
    const defender = s.players.find((p) => p.id === s.controlled);
    assert.equal(shooter.team, 1);
    shooter.x = kind === "jump" ? -5.8 : -11.25;
    shooter.z = 0;
    for (const p of s.players.filter((p) => p.team === 0)) {
      p.x = 8;
      p.z = 6;
    }
    defender.x = shooter.x - 0.45;
    defender.z = 0;
    const pull = { kind, power: kind === "jump" ? 0.64 : 0.9, aim: 0 };
    host.update(1 / 60, {}, { pullShot: { ...pull, phase: "aim" } });
    assert.equal(s.releaseCue.ready, true);
    host.update(1 / 60, {}, { pullShot: { ...pull, phase: "release" } });
    const release = s.lastEvent;
    assert.equal(release.type, "shot");
    const guest = viewForSide(createMatch(fixture).state, 1);
    assert.ok(applyCourt(guest, asWire(courtPacket(viewForSide(s, 1), 0))));
    assert.equal(guest.shotFeedback.text, release.release);
    const contact = { x: s.ball.x, z: s.ball.z };
    host.update(1 / 60, { contest: true });
    assert.ok(applyCourt(guest, asWire(courtPacket(viewForSide(s, 1), release.id))));
    assert.equal(guest.lastEvent.type, "block");
    assert.equal(guest.lastEvent.team, 1);
    assert.equal(guest.shotFeedback.text, "Blocked by " + defender.name.split(" ").at(-1));
    assert.equal(guest.shotFeedback.tone, "neutral");
    assert.equal(shooter.fga, 1);
    assert.equal(shooter.fgm, 0);
    assert.equal(defender.blocks, 1);
    assert.deepEqual([s.ball.x, s.ball.z], [contact.x, contact.z]);
  }
});

test("both ends of a complete friend game agree on score, period and box score", () => {
  const host = createMatch(fixture);
  const guest = viewForSide(createMatch(fixture).state, 1);
  let last = 0,
    updates = 0;
  for (let i = 0; i < 20000; i++) {
    // Exercise real shots on both ends; the away draw and guide are mirrored.
    const state = host.state,
      ballhandler = state.players.find((p) => p.id === state.ball.holder);
    const controls = [{}, {}];
    if (ballhandler) {
      const side = ballhandler.team,
        forward = side ? -1 : 1;
      if (ballhandler.x * forward < 6.5) controls[side] = { x: forward, sprint: true };
      else {
        const dunk = shotMode(ballhandler) === "dunk";
        const mode = dunk ? "dunk" : "jump";
        const guide = aimShotGuide(ballhandler, { power: 0.7, aim: 0 });
        const band = skillReleaseCue(state, ballhandler, mode, 0.7, guide);
        controls[side] = {
          pullShot: {
            phase: state.releaseCue?.phase === "set" ? "release" : "aim",
            aim: guide.idealAim,
            power: (band.start + band.end) / 2,
            ...(dunk ? { kind: "dunk" } : {}),
          },
        };
      }
    }
    host.update(1 / 60, ...controls);
    if (i % 2 === 0 || host.state.phase === "final") {
      const view = viewForSide(host.state, 1);
      const packet = asWire(courtPacket(view, last));
      assert.ok(JSON.stringify(packet).length < 8192);
      assert.ok(applyCourt(guest, packet));
      assert.deepEqual(guest.score, [host.state.score[1], host.state.score[0]]);
      assert.equal(guest.ball.holder, host.state.ball.holder);
      assert.equal(guest.controlled, host.state.awayControlled);
      assert.equal(guest.lastEvent.id, host.state.lastEvent.id);
      last = guest.lastEvent.id;
      updates++;
    }
    if (host.state.phase === "final") break;
  }
  assert.equal(guest.phase, "final");
  assert.ok(updates > 100);
  assert.ok(guest.score[0] + guest.score[1] > 0);
  assert.deepEqual(
    guest.players.map((p) => [p.id, p.points, p.assists, p.rebounds, p.steals]),
    host.state.players.map((p) => [p.id, p.points, p.assists, p.rebounds, p.steals]),
  );
  const bad = asWire(courtPacket(viewForSide(host.state, 1), last));
  bad.chemistry[0].value = "100";
  assert.equal(applyCourt(guest, bad), false);
});

test("network controls consume one pass per press and expire old gathers", () => {
  const s = createMatch(fixture).state,
    controls = createRemoteControls();
  const input = {
    x: 0,
    z: -1,
    pass: true,
    passAim: { x: 1, z: 0 },
    pullShot: { phase: "release", power: 0.8, aim: 0 },
  };
  const packet = guestControl(input, viewForSide(s, 1));
  controls.push(asWire(packet), 10);
  const first = controls.read(s, 10);
  assert.equal(first.pass, true);
  assert.equal(first.z, 1);
  assert.equal(first.pullShot.phase, "release");
  const held = controls.read(s, 20);
  assert.equal(held.pass, false);
  assert.equal(held.x, 1);
  assert.equal(held.pullShot, undefined);
  controls.push(packet, 30);
  const stale = controls.read({ ...s, catchId: s.catchId + 1 }, 35);
  assert.equal(stale.pullShot, undefined);
  assert.ok(!stale.pass);
  assert.deepEqual(controls.read(s, 850), {});
  controls.push({ ...packet, keys: 999 }, 900);
  assert.deepEqual(controls.read(s, 901), {});
});

test("a stalled guest retries taps and lifts exactly once and preserves keyboard charging edges", () => {
  const view = viewForSide(createMatch(fixture).state, 1);
  const sent = [];
  let writable = false;
  const guest = createGuestSender((packet) => {
    if (writable) sent.push(packet);
    return writable;
  });
  const idle = { x: 0, z: 0 };
  guest.update({ ...idle, pullShot: { phase: "release", power: 0.42, aim: 0 } }, view, 10);
  guest.update({ ...idle, pass: true }, view, 20);
  guest.update({ ...idle, shoot: true }, view, 30);
  guest.update(idle, view, 40);
  assert.deepEqual(sent, []);
  writable = true;
  guest.update(idle, view, 55);
  guest.update(idle, view, 70);
  assert.deepEqual(
    sent.map((p) => [p.pull?.[0], p.keys]),
    [
      ["release", 0],
      [undefined, 1],
      [undefined, 64],
      [undefined, 0],
    ],
  );
  const remote = createRemoteControls(),
    state = createMatch(fixture).state;
  for (const p of sent) remote.push(p, 55);
  assert.equal(remote.read(state, 60).pullShot.phase, "release");
  assert.ok(remote.read(state, 75).pass);
  assert.ok(remote.read(state, 90).shoot);
  assert.equal(remote.read(state, 105).shoot, false);
});

test("guest drops blocked actions after a catch change, a pause, a dead ball or a prolonged outage", () => {
  const view = viewForSide(createMatch(fixture).state, 1);
  const idle = { x: 0, z: 0 },
    pass = { ...idle, pass: true };
  for (const reason of ["new catch", "pause", "dead ball", "expired"]) {
    const sent = [];
    let writable = false;
    const guest = createGuestSender((packet) => {
      if (writable) sent.push(packet);
      return writable;
    });
    guest.update(pass, view, 10);
    if (reason === "pause") guest.clear();
    if (reason === "dead ball") guest.update(idle, { ...view, phase: "inbound" }, 20);
    const current = reason === "new catch" ? { ...view, catchId: view.catchId + 1 } : view;
    writable = true;
    guest.update(idle, current, reason === "expired" ? 1000 : 40);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].keys, 0);
    assert.equal(sent[0].catchId, current.catchId);
  }
});

test("bursts of delayed steering samples cannot evict a pass or shot release from the host queue", () => {
  const state = createMatch(fixture).state,
    view = viewForSide(state, 1),
    remote = createRemoteControls();
  const packet = (input) => guestControl({ x: 0, z: 0, ...input }, view);
  remote.push(packet({ pass: true }), 10);
  for (let i = 0; i < 30; i++) remote.push(packet({ x: i / 30 }), 11);
  remote.push(packet({ pullShot: { phase: "release", power: 0.74, aim: 0 } }), 12);
  for (let i = 0; i < 30; i++) remote.push(packet({ z: -i / 30 }), 15);
  const decoded = Array.from({ length: 5 }, (_, i) => remote.read(state, 20 + 17 * i));
  assert.equal(decoded.filter((c) => c.pass).length, 1);
  assert.equal(decoded.filter((c) => c.pullShot?.phase === "release").length, 1);
  assert.equal(decoded.at(-1).x, 29 / 30);
});

test("a batched touch dunk resolves the actual release stroke on the next live tick exactly once", () => {
  const idle = { x: 0, z: 0 },
    view = { catchId: 2, quarter: 1, possession: 0, phase: "live" };
  const remote = createRemoteControls();
  const wire = [];
  let writable = false,
    now = 0;
  const guest = createGuestSender((m) => {
    if (!writable) return false;
    const msg = asWire(m);
    wire.push(msg);
    remote.push(msg, now);
    return true;
  });
  const shot = { kind: "dunk", phase: "aim", power: 1, aim: 0 };
  for (now = 0; now < 450; now += 15) guest.update({ ...idle, pullShot: shot }, view, now);
  writable = true;
  now = 450;
  guest.update({ ...idle, pullShot: { ...shot, phase: "release" } }, view, now);
  assert.deepEqual(
    wire.map((m) => m.pull[0]),
    ["aim", "release"],
  );
  assert.equal(wire[1].heldMs, undefined);
  const state = {
    ...view,
    possession: 1,
    elapsed: 5,
    ball: { holder: "guest" },
    awayControlled: "guest",
    releaseCue: null,
  };
  const first = remote.read(state, now);
  assert.equal(first.pullShot.phase, "aim");
  state.releaseCue = { mode: "dunk" };
  state.elapsed += 1 / 60;
  const release = remote.read(state, 467);
  assert.equal(release.pullShot.phase, "release");
  assert.equal(release.pullShot.power, 1);
  assert.equal(remote.read(state, 484).pullShot, undefined);
});

test("host plays an on-time lift without adding ticks and cancels a key held across a disconnect", () => {
  const idle = { x: 0, z: 0 },
    view = { phase: "live", catchId: 4, quarter: 2, possession: 0 };
  const state = {
    ...view,
    possession: 1,
    elapsed: 0,
    ball: { holder: "guest" },
    awayControlled: "guest",
    releaseCue: { mode: "jump" },
  };
  const remote = createRemoteControls(),
    send = (input, now) => remote.push(guestControl({ ...idle, ...input }, view), now);
  send({ shoot: true }, 0);
  assert.equal(remote.read(state, 0).shoot, true);
  state.elapsed = 0.5;
  remote.push({ ...guestControl(idle, view), heldMs: 500 }, 500);
  const lifted = remote.read(state, 510);
  assert.equal(lifted.shoot, false);
  assert.equal(lifted.keyReleaseSeconds, 0.5);
  assert.equal(remote.read(state, 522).keyReleaseSeconds, undefined);
  send({ shoot: true }, 600);
  assert.equal(remote.read(state, 600).shoot, true);
  assert.deepEqual(remote.read(state, 1251), { cancelShot: true });
  assert.deepEqual(remote.read(state, 1270), {});
  send({ pullShot: { phase: "aim", kind: "dunk", power: 1, aim: 0 } }, 1400);
  remote.read(state, 1400);
  remote.push(
    {
      ...guestControl(
        { ...idle, pullShot: { phase: "release", kind: "dunk", power: 1, aim: 0 } },
        view,
      ),
      heldMs: 450,
    },
    1400,
  );
  state.catchId++;
  assert.equal(remote.read(state, 1401).pullShot, undefined);
});

test("the guest meter and release retain subpixel positions and fractional key duration", () => {
  const state = createMatch(fixture).state;
  const view = viewForSide(state, 1);
  const shooter = view.players.find((p) => p.id === view.controlled);
  shooter.x = 5.20049991;
  shooter.z = 0.05210013;
  shooter.actionTimer = 0.14042;
  view.elapsed = 3.000311;
  view.assistCatchAt = 1.00031;
  const copy = viewForSide(createMatch(fixture).state, 1);
  assert.ok(applyCourt(copy, asWire(courtPacket(view, 0))));
  const restored = copy.players.find((p) => p.id === view.controlled);
  for (const field of ["x", "z", "actionTimer"]) assert.equal(restored[field], shooter[field]);
  assert.equal(copy.elapsed - copy.assistCatchAt, view.elapsed - view.assistCatchAt);
  const remote = createRemoteControls();
  let now = 10;
  const sender = createGuestSender((m) => {
    remote.push(asWire(m), now);
    return true;
  });
  const input = { x: 0, z: 0, shoot: true };
  sender.update(input, view, now);
  assert.equal(remote.read(state, now).shoot, true);
  now = 470;
  sender.update(input, view, now);
  assert.equal(remote.read(state, now).shoot, true);
  now = 740.375;
  sender.update({ ...input, shoot: false }, view, now);
  assert.equal(remote.read(state, now).keyReleaseSeconds, 0.730375);
});

test("guest scouting detail keeps extended box stats, handles older hosts and rejects corrupt snapshots atomically", () => {
  const host = createMatch(fixture).state;
  Object.assign(host.players[3], { fgm: 2, fga: 5, threes: 1, blocks: 2, turnovers: 1 });
  const guest = viewForSide(createMatch(fixture).state, 1);
  const packet = asWire(courtPacket(viewForSide(host, 1), 0));
  const extended = (p) => [p.fgm, p.fga, p.threes, p.blocks, p.turnovers];
  assert.equal(applyCourt(guest, packet), true);
  assert.deepEqual(extended(guest.players[3]), extended(host.players[3]));
  for (const bad of [[], packet.box.slice(1), [[0, 0, 0, -1, 0], ...packet.box.slice(1)],
    [[1, 0, 0, 0, 0], ...packet.box.slice(1)]]) {
    assert.equal(applyCourt(guest, { ...packet, score: [75, 90], box: bad }), false);
    assert.deepEqual(guest.score, [0, 0]);
    assert.deepEqual(extended(guest.players[3]), extended(host.players[3]));
  }
  const legacy = { ...packet };
  delete legacy.box;
  assert.equal(applyCourt(guest, legacy), true);
  assert.deepEqual(extended(guest.players[3]), [null, null, null, null, null]);
});
