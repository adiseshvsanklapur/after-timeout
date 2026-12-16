import test from "node:test";
import assert from "node:assert/strict";
import { createMatch, pullShotGuide, shotMode, viewForSide } from "../src/engine.js";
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
  const cue = { mode: "dunk", phase: "set", start: 0.42, end: 0.64, progress: 0.54 };
  const snapshot = asWire(courtPacket({ ...view, releaseCue: cue }, 0));
  assert.ok(applyCourt(view, snapshot));
  assert.deepEqual(view.releaseCue, cue);
  assert.equal(applyCourt(view, { ...snapshot, releaseCue: { ...cue, progress: 2 } }), false);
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
        controls[side] = {
          pullShot: {
            phase: state.releaseCue?.phase === "set" ? "release" : "aim",
            aim: 0,
            power: dunk ? 0.85 : pullShotGuide(ballhandler).target,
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

test("a batched dunk replays its gather up to the guest lift on the host clock exactly once", () => {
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
  assert.equal(wire[1].heldMs, 450);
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
  for (let i = 1; i < 27; i++) {
    state.elapsed = 5 + i / 60;
    assert.equal(remote.read(state, 450 + (i * 1000) / 60).pullShot.phase, "aim");
  }
  state.elapsed = 5 + 27 / 60;
  assert.equal(remote.read(state, 900).pullShot.phase, "release");
  assert.equal(remote.read(state, 917).pullShot, undefined);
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
  assert.equal(remote.read(state, 500).shoot, false);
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
