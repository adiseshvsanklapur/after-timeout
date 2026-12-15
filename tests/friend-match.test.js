import test from "node:test";
import assert from "node:assert/strict";
import { createMatch, viewForSide } from "../src/engine.js";
import { TEAMS } from "../src/franchise.js";
import {
  createRemoteControls,
  guestControl,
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
