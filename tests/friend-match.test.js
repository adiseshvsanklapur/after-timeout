import test from "node:test";
import assert from "node:assert/strict";
import { createMatch, viewForSide } from "../src/engine.js";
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

test("both ends of a complete friend game agree on score, period and box score", () => {
  const host = createMatch(fixture);
  const guest = viewForSide(createMatch(fixture).state, 1);
  let last = 0,
    updates = 0;
  for (let i = 0; i < 20000; i++) {
    // Exercise real shots on both ends; the away draw and guide are mirrored.
    const cycle = i % 73;
    const input =
      cycle < 20
        ? { pullShot: { phase: "aim", aim: 0, power: 0.7 } }
        : cycle === 20
          ? { pullShot: { phase: "release", aim: 0, power: 0.7 } }
          : { x: 1 };
    host.update(1 / 60, input, { ...input, x: -1 });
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
