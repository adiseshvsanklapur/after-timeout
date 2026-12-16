import test from "node:test";
import assert from "node:assert/strict";
import { aimShotGuide, createMatch, skillReleaseCue } from "../src/engine.js";
import { dailyFixture } from "../src/challenge.js";
import { TEAMS } from "../src/franchise.js";
import {
  courseAwardDay,
  createRivalsStore,
  gradeRivalsShot,
  readRivalsLink,
  rivalsCourse,
  RIVALS_PREFIX,
} from "../src/rivals.js";

const day = "2026-12-15";
test("a live five can finish across midnight while an archived or expired course remains practice", () => {
  const started = Date.parse(day + "T23:59:45Z");
  const closed = started + 30000;
  assert.equal(courseAwardDay(day, started, closed), "2026-12-16");
  assert.equal(courseAwardDay(day, started, started + 3600000), day);
  assert.equal(courseAwardDay(day, closed, closed + 10000), day);
  assert.equal(courseAwardDay(day, null, closed), day);
});
const base = "https://example.com/arcade/?mode=player#old";
const profile = (n, name = "Player " + n) => ({
  id: n.toString(16).padStart(16, "0"),
  name,
  cosmetic: "baseline",
});
const storeFor = (storage) => createRivalsStore(storage, () => day);
function memoryStorage() {
  const db = new Map();
  return {
    get length() {
      return db.size;
    },
    key(i) {
      return [...db.keys()][i] ?? null;
    },
    getItem(k) {
      return db.get(k) ?? null;
    },
    setItem(k, v) {
      db.set(k, v);
    },
    removeItem(k) {
      db.delete(k);
    },
  };
}
function band(date, i, kind) {
  const state = createMatch(rivalsCourse(date)[i]).state;
  const player = state.players.find((p) => p.id === state.ball.holder);
  const neutral = aimShotGuide(player, { power: 1, aim: 0 }, kind);
  const cue = skillReleaseCue(state, player, kind, 1, neutral);
  return { aim: neutral.idealAim, cue, player };
}
function cleanCard(date = day, finish = "dunk") {
  return rivalsCourse(date).map((_, i) => {
    const kind = i === 4 ? finish : "jump";
    const { aim, cue } = band(date, i, kind);
    return { kind, aim, power: kind === "dunk" ? 1 : (cue.start + cue.end) / 2 };
  });
}
function wire(payload) {
  return (
    base.split("#")[0] + "#rivals=" + Buffer.from(JSON.stringify(payload)).toString("base64url")
  );
}
function payload(href) {
  return JSON.parse(Buffer.from(new URL(href).hash.slice(8), "base64url"));
}
function oneRow(n, shots = cleanCard(), p = profile(n), date = day) {
  const s = storeFor();
  s.post(date, p, shots);
  return readRivalsLink(s.link(date, p, base), day);
}

test("daily stations share the dated starter, correct court side, fixed Medium and legal distances", () => {
  const fixture = dailyFixture(day, TEAMS),
    course = rivalsCourse(day);
  assert.equal(course.length, 5);
  assert.equal(course, rivalsCourse(day));
  for (const [i, station] of course.entries()) {
    assert.equal(station.home, fixture.home);
    assert.equal(station.away, fixture.away);
    assert.equal(station.difficulty, "medium");
    assert.equal(station.seed, fixture.seed);
    const { x, z } = station.practiceSpot;
    const range = Math.hypot(12.4 - x, z);
    assert.equal(i === 4, range <= 2.15);
    if (station.label.startsWith("Left")) assert.ok(z < 0);
    if (station.label.startsWith("Right")) assert.ok(z > 0);
    if (station.label.endsWith("wing")) assert.ok(range >= 6.75);
  }
  assert.notDeepEqual(
    rivalsCourse("2026-12-16").map((s) => s.practiceSpot),
    course.map((s) => s.practiceSpot),
  );
  assert.throws(() => rivalsCourse("2026-02-30"), RangeError);
});

test("receipt grades match live makes at all five stations, including either rim finish and float boundaries", () => {
  for (const [i, config] of rivalsCourse(day).entries()) {
    for (const kind of i === 4 ? ["layup", "dunk"] : ["jump"]) {
      const { cue, aim, player } = band(day, i, kind);
      const guide = aimShotGuide(player, { aim, power: 1 }, kind);
      const epsilon = 1e-9;
      for (const power of [
        cue.start,
        cue.start - epsilon,
        cue.start + epsilon,
        (cue.start + cue.end) / 2,
        Math.min(cue.end + epsilon, 1),
        1,
      ]) {
        for (const angle of [aim, Math.min(1, aim + guide.aimTolerance + epsilon), 0.86]) {
          const input = { kind, power, aim: angle };
          const grade = gradeRivalsShot(day, i, input);
          assert.ok(
            grade &&
              Number.isInteger(grade.precision) &&
              grade.precision >= 0 &&
              grade.precision <= 100,
          );
          const match = createMatch(config);
          match.update(1 / 60, { pullShot: { phase: "release", ...input } });
          for (let t = 0; t < 100; t++) match.update(1 / 60, {});
          assert.equal(
            match.state.events.some((e) => e.type === "score"),
            grade.made,
            JSON.stringify(input),
          );
          if (!grade.made) assert.equal(grade.precision, 0);
        }
      }
    }
  }
  for (const [i, shot] of cleanCard().entries())
    assert.deepEqual(gradeRivalsShot(day, i, shot), { made: true, precision: 100 });
  assert.equal(
    gradeRivalsShot(day, 4, { power: 1, aim: 1, kind: "dunk" }).precision,
    100,
    "full reverse earns full dunk precision",
  );
  assert.deepEqual(gradeRivalsShot(day, 4, cleanCard(day, "layup")[4]), {
    made: true,
    precision: 100,
  });
  for (const [i, shot] of [
    [0, { kind: "dunk", power: 1, aim: 0 }],
    [4, { kind: "jump", power: 1, aim: 0 }],
    [4, { kind: "layup", power: NaN, aim: 0 }],
  ])
    assert.equal(gradeRivalsShot(day, i, shot), null);
});

test("two players exchange, improve, tie, replay, and keep their own row independently of received links", () => {
  const db = memoryStorage(),
    a = storeFor(db),
    b = storeFor(memoryStorage()),
    alice = profile(1, "Mina"),
    bob = profile(2, "Bo");
  const shots = cleanCard();
  shots[0] = { ...shots[0], power: 0.1389109300192482 };
  assert.equal(a.post(day, alice, shots.slice(1)), null);
  const first = a.post(day, alice, shots);
  assert.equal(first.best.makes, 4);
  const href = a.link(day, alice, base),
    shared = readRivalsLink(href, day);
  assert.deepEqual(shared.rows[0].shots, shots);
  assert.equal(new URL(href).search, "");
  assert.deepEqual(b.merge(shared, bob.id), { added: 1, improved: 0 });
  assert.deepEqual(b.merge(shared, bob.id), { added: 0, improved: 0 });
  b.post(day, bob, cleanCard());
  a.merge(readRivalsLink(b.link(day, bob, base), day), alice.id);
  assert.deepEqual(
    a.rows(day).map((r) => [r.name, r.rank, r.makes, r.precision]),
    [
      ["Bo", 1, 5, 500],
      ["Mina", 2, 4, 400],
    ],
  );
  const impostor = oneRow(1, cleanCard(), { ...alice, name: "Fake" });
  assert.deepEqual(a.merge(impostor, alice.id), { added: 0, improved: 0 });
  assert.equal(a.rows(day)[1].name, "Mina");
  assert.equal(a.post(day, alice, cleanCard()).improved, true);
  assert.equal(a.post(day, alice, shots).improved, false);
  a.merge(oneRow(2, cleanCard(), { ...bob, name: "Old", cosmetic: "eclipse" }), alice.id);
  assert.equal(a.rows(day).find((r) => r.id === bob.id).name, "Bo");
  const newKit = { ...alice, cosmetic: "orbit", name: "Mina Hoops" };
  assert.deepEqual(
    a.rows(day, newKit).map((r) => r.rank),
    [1, 1],
  );
  assert.equal(readRivalsLink(a.link(day, newKit, base), day).rows[0].cosmetic, "orbit");
  assert.equal(storeFor(db).rows(day).length, 2);
  assert.deepEqual(storeFor(db).days(), [day]);
  const next = storeFor(db);
  next.post("2026-12-14", alice, cleanCard("2026-12-14"));
  assert.deepEqual(a.days(), [day, "2026-12-14"]);
  const blank = storeFor();
  const empty = readRivalsLink(blank.link(day, bob, "file:///games/index.html"), day);
  assert.deepEqual(empty, { day, rows: [] });
  assert.match(
    blank.link(day, bob, "file:///games/index.html"),
    /^https:\/\/adiseshvsanklapur.github.io\/after-timeout\/#rivals=/,
  );
});

test("import rejects damaged or incompatible boards in full and derives numbers only from the receipt", () => {
  const owner = profile(1),
    receiver = profile(5),
    a = storeFor();
  a.post(day, owner, cleanCard());
  const good = a.link(day, owner, base);
  const encoded = payload(good)[2][0];
  const edited = (p) => wire([1, day, p]);
  for (const bad of [
    wire([0, day, [encoded]]),
    wire([1, "2026-12-16", [encoded]]),
    wire([1, "2026-02-29", [encoded]]),
    edited([encoded, encoded]),
    edited(Array(9).fill(encoded)),
    edited([encoded, ["wat"]]),
    edited([[owner.id, owner.name, "invisible", encoded[3]]]),
    edited([[owner.id, "<tag>", "baseline", encoded[3]]]),
    edited([[owner.id, owner.name, "baseline", "NaN"]]),
    edited([[owner.id, owner.name, "baseline", encoded[3], -2]]),
    good + "=",
    good + "#other",
    base.split("#")[0] + "#rivals=" + "A".repeat(5000),
  ])
    assert.equal(readRivalsLink(bad, day), null);
  const badBits = Buffer.from(encoded[3], "base64url");
  badBits.writeDoubleBE(NaN, 1);
  assert.equal(
    readRivalsLink(edited([[...encoded.slice(0, 3), badBits.toString("base64url")]]), day),
    null,
  );
  const forged = { ...readRivalsLink(good, day).rows[0], makes: 99, precision: 999999, rank: -1 };
  const b = storeFor();
  assert.deepEqual(b.merge({ day, rows: [forged] }, receiver.id), { added: 1, improved: 0 });
  assert.equal(b.rows(day)[0].makes, 5);
  assert.equal(b.rows(day)[0].precision, 500);
  assert.deepEqual(
    b.merge({ day, rows: [forged, { ...forged, id: receiver.id, shots: [] }] }, receiver.id),
    { added: 0, improved: 0 },
  );
});

test("leaderboards cap size with equal ranks and keep the sender's own run when friends are ahead", () => {
  const db = memoryStorage(),
    a = storeFor(db),
    me = profile(100);
  a.post(
    day,
    me,
    cleanCard().map((s) => ({ ...s, power: 0.05 })),
  );
  for (let n = 1; n <= 30; n++) a.merge(oneRow(n), me.id);
  const board = a.rows(day);
  assert.equal(board.length, 25);
  assert.deepEqual(
    board.slice(0, 24).map((r) => r.id),
    Array.from({ length: 24 }, (_, i) => profile(i + 1).id),
  );
  assert.ok(board.slice(0, 24).every((r) => r.rank === 1));
  assert.equal(board[24].id, me.id);
  assert.equal(board[24].rank, 25);
  const href = a.link(day, me, base),
    snapshot = readRivalsLink(href, day);
  assert.ok(href.length < 2000);
  assert.equal(snapshot.rows.length, 8);
  assert.equal(snapshot.rows[7].id, me.id);
  assert.equal(snapshot.rows[7].rank, 8);
  assert.deepEqual(a.merge(oneRow(30), me.id), { added: 0, improved: 0 });
  const otherTab = storeFor(db);
  assert.equal(otherTab.rows(day).length, 25);
  db.removeItem(RIVALS_PREFIX + day + "." + profile(1).id + ".5.500.0");
  assert.equal(a.rows(day).length, 24, "other tabs observe removal");
});
test("sealed private storage retains a session, archived links do not displace recent dates", () => {
  const denied = {
    get length() {
      throw Error("denied");
    },
    getItem() {
      throw Error("denied");
    },
    setItem() {
      throw Error("denied");
    },
  };
  let now = day;
  const a = createRivalsStore(denied, () => now),
    p = profile(7);
  a.post(day, p, cleanCard());
  assert.equal(a.rows(day, p)[0].makes, 5);
  a.post("2026-10-14", p, cleanCard("2026-10-14"));
  assert.deepEqual(a.days(), [day, "2026-10-14"]);
  assert.equal(a.rows("2026-10-14").length, 1);
  assert.deepEqual(a.merge({ day: "2029-12-16", rows: [] }, p.id), { added: 0, improved: 0 });
  assert.deepEqual(a.days(), [day, "2026-10-14"]);
  a.post("2026-12-14", p, cleanCard("2026-12-14"));
  assert.deepEqual(a.days(), [day, "2026-12-14"]);
  now = "2027-01-16";
  a.post(now, p, cleanCard(now));
  assert.deepEqual(a.days(), [now]);
});

test("a newer kit and callsign travel on an equal or lower score, old links cannot undo either", () => {
  const mine = profile(2),
    start = { ...profile(1, "Mina"), rev: 0 };
  const orbit = { ...start, name: "Mina Blue", cosmetic: "orbit", rev: 4 };
  const archive = cleanCard();
  archive[0] = { ...archive[0], power: 0 };
  const b = storeFor(),
    fresh = storeFor(),
    host = storeFor();
  host.post(day, start, cleanCard());
  const first = readRivalsLink(host.link(day, start, base), day);
  b.merge(first, mine.id);
  const equipped = readRivalsLink(host.link(day, orbit, base), day);
  assert.equal(equipped.rows[0].rev, 4);
  b.merge(equipped, mine.id);
  b.merge(first, mine.id);
  assert.equal(b.rows(day)[0].name, orbit.name);
  assert.equal(b.rows(day)[0].cosmetic, "orbit");
  assert.equal(b.rows(day)[0].makes, 5);
  const then = b.rows(day)[0];
  fresh.merge(first, mine.id);
  const lower = oneRow(1, archive, orbit);
  fresh.merge(lower, mine.id);
  assert.deepEqual(fresh.rows(day), [then]);
  const oldBetter = storeFor();
  oldBetter.merge(lower, mine.id);
  oldBetter.merge(first, mine.id);
  assert.deepEqual(oldBetter.rows(day), [then]);
  b.merge(oneRow(1, cleanCard(), { ...start, cosmetic: "flight", rev: 4 }), mine.id);
  assert.deepEqual(
    b.rows(day),
    [then],
    "a conflicting identity with same revision cannot replace the known one",
  );
});

test("a simultaneous weaker finish cannot overwrite the better five or newer identity", () => {
  const backing = memoryStorage(),
    original = backing.setItem.bind(backing);
  let onWrite = null;
  backing.setItem = (k, v) => {
    if (onWrite) {
      const fn = onWrite;
      onWrite = null;
      fn();
    }
    original(k, v);
  };
  const phone = storeFor(backing),
    otherTab = storeFor(backing),
    reader = storeFor(backing);
  const p = profile(1),
    kit = { ...p, name: "New kit", cosmetic: "orbit", rev: 1 };
  const weaker = cleanCard().map((s) => ({ ...s, power: 0 }));
  // Interrupt A after its initial read, just before its write, with B's full
  // read/write/compact sequence. Then let A write using its stale baseline.
  onWrite = () => otherTab.post(day, p, cleanCard());
  phone.post(day, kit, weaker);
  const combined = reader.rows(day)[0];
  assert.equal(combined.makes, 5);
  assert.equal(combined.rev, 1);
  assert.equal(combined.cosmetic, "orbit");
  assert.equal(reader.post(day, kit, cleanCard()).improved, false);
  assert.equal(storeFor(backing).rows(day)[0].precision, 500);
});

test("expired rows are pruned on reopening and UTC rollover without a new score or import", () => {
  let date = day;
  const db = memoryStorage(),
    p = profile(1);
  const a = createRivalsStore(db, () => date);
  a.post(day, p, cleanCard());
  db.setItem("unrelated", "kept");
  date = "2027-01-13";
  assert.deepEqual(a.days(), [day]);
  date = "2027-01-14";
  assert.deepEqual(a.days(), []);
  assert.equal(a.rows(day).length, 0);
  assert.equal(db.length, 1);
  date = day;
  a.post(day, p, cleanCard());
  date = "2027-01-15";
  const fresh = createRivalsStore(db, () => date);
  assert.deepEqual(fresh.days(), []);
  assert.equal(db.length, 1);
  assert.equal(db.getItem("unrelated"), "kept");
});
