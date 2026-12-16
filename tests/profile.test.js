import test from "node:test";
import assert from "node:assert/strict";
import {
  progressionAt,
  PROFILE_PREFIX,
  createProfileStore,
  sanitizeProfileName,
  validPublicProfile,
} from "../src/profile.js";
import { createRivalsStore, readRivalsLink } from "../src/rivals.js";

function setup() {
  const data = new Map();
  const storage = {
    get length() {
      return data.size;
    },
    key: (i) => [...data.keys()][i] ?? null,
    removeItem: (k) => data.delete(k),
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => data.set(k, v),
  };
  let day = "2026-12-15";
  const open = () => createProfileStore(storage, { today: () => day });
  return {
    data,
    storage,
    open,
    today: () => day,
    setDay: (next) => {
      day = next;
    },
  };
}

test("local identity remains stable across reloads and unrelated career restarts", () => {
  const f = setup(),
    a = f.open(),
    b = f.open();
  const first = a.publicProfile();
  assert.ok(validPublicProfile(first));
  assert.deepEqual(b.publicProfile(), first);
  assert.equal(a.rename("  A\u0301da   海  "), true);
  assert.equal(b.read().name, "Áda 海");
  assert.equal(a.rename("  \u202eBad  "), false);
  assert.equal(a.rename("x".repeat(21)), false);
  for (const key of ["rimwake.player.v1", "rimwake.franchise.v2"]) {
    f.storage.setItem(key, "{}");
    f.data.delete(key);
  }
  assert.equal(f.open().read().id, first.id);
  assert.equal(f.open().read().sessionOnly, false);
  assert.deepEqual(Object.keys(a.publicProfile()).sort(), ["id", "name", "cosmetic", "rev"].sort());
});

test("untrusted names, unknown finishes and malformed public player IDs stay out of score links", () => {
  const valid = { id: "0123456789abcdef", name: "🏀 Rae", cosmetic: "baseline" };
  assert.ok(validPublicProfile(valid));
  for (const name of [
    "",
    "wrong  space",
    "\u0000x",
    "<img>",
    "\u2066fake",
    "\u200b",
    " ",
    "a".repeat(21),
    "\u0301",
  ]) {
    assert.equal(validPublicProfile({ ...valid, name }), false);
  }
  for (const id of ["0123456789ABCDEF", "01", "x23456789abcdef0", 12345678]) {
    assert.equal(validPublicProfile({ ...valid, id }), false);
  }
  assert.equal(validPublicProfile({ ...valid, cosmetic: "__proto__" }), false);
  assert.equal(validPublicProfile({ ...valid, cosmetic: "constructor" }), false);
  for (const rev of [-1, 1.5, "2", null, Number.MAX_SAFE_INTEGER + 1]) {
    assert.equal(validPublicProfile({ ...valid, rev }), false);
  }
  assert.equal(sanitizeProfileName("Jean-Luc O’Neal"), "Jean-Luc O’Neal");
  assert.ok(validPublicProfile({ ...valid, name: "🏀".repeat(20) }));
});

test("legacy names and lifetime XP survive migration and still parse on old Daily Five links", () => {
  const f = setup();
  const old = { id: "5555555555555555", name: "Ari", rev: 3, cosmetic: "flight" };
  f.storage.setItem(PROFILE_PREFIX + "id", old.id);
  f.storage.setItem(PROFILE_PREFIX + "appearance", JSON.stringify(old));
  for (const [mode, count] of [
    ["dailyFive", 4],
    ["quick", 2],
    ["friend", 1],
  ])
    f.storage.setItem(PROFILE_PREFIX + "xp." + mode, JSON.stringify({ count, day: "2026-12-14" }));
  const owner = f.open();
  assert.deepEqual(owner.publicProfile(), { ...old, cosmetic: "baseline" });
  assert.equal(owner.read().xp, 110);
  assert.equal(owner.read().nextMilestone.title, "Catch & Shoot");
  assert.equal(owner.award("quick", { id: "local/1" }).xp, 120);
  assert.equal(f.open().read().xp, 120);
  assert.ok(owner.rename("Ari West"));
  assert.equal(owner.publicProfile().rev, 4);
  assert.ok(owner.rename(" Ari West "));
  assert.equal(owner.publicProfile().rev, 4);

  // Original unversioned player card embedded in the version-one shared board format.
  const guest = "6666666666666666";
  const bytes = new Uint8Array(81);
  bytes[0] = 1;
  const oldRow = [guest, "West", "orbit", Buffer.from(bytes).toString("base64url")];
  const fragment = Buffer.from(JSON.stringify([1, f.today(), [oldRow]])).toString("base64url");
  const snapshot = readRivalsLink("https://example.com/#rivals=" + fragment, f.today());
  assert.ok(snapshot);
  assert.equal(snapshot.rows[0].cosmetic, "orbit");
  const archive = createRivalsStore(f.storage, f.today);
  assert.equal(archive.merge(snapshot, old.id).added, 1);
  assert.equal(owner.read().xp, 120);
});

test("each completed run awards 10 XP and Daily Five adds 2 per make; the receipt makes retries harmless", () => {
  const f = setup(),
    store = f.open(),
    second = f.open();
  let total = 0;
  for (let makes = 0; makes <= 5; makes++) {
    const options = { id: "round/" + makes, day: f.today(), makes };
    const gained = 10 + 2 * makes;
    total += gained;
    const award = store.award("dailyFive", options);
    assert.equal(award.gained, gained);
    assert.equal(award.xp, total);
    assert.equal(second.award("dailyFive", { ...options, makes: 5 }).gained, 0);
  }
  for (const mode of ["quick", "friend", "daily", "career", "playerGame"]) {
    for (const id of ["finish:1", "finish:2"]) {
      total += 10;
      assert.equal(second.award(mode, { id }).xp, total);
      assert.equal(store.award(mode, { id }).gained, 0);
    }
  }
  assert.equal(f.open().read().xp, total);
});

test("tab finishes overlapping at the storage write preserve both independent receipts", () => {
  const f = setup(),
    a = f.open(),
    b = f.open();
  const profile = a.publicProfile();
  assert.deepEqual(b.publicProfile(), profile);
  const write = f.storage.setItem;
  let overlap = true;
  f.storage.setItem = (key, value) => {
    if (overlap && key.endsWith("simultaneous-a")) {
      overlap = false;
      b.award("dailyFive", { id: "simultaneous-b", makes: 3 });
    }
    write(key, value);
  };
  a.award("dailyFive", { id: "simultaneous-a", makes: 4 });
  for (const store of [a, b, f.open()]) assert.equal(store.read().xp, 34);
  assert.equal(b.award("dailyFive", { id: "simultaneous-a", makes: 4 }).gained, 0);
  assert.ok(b.rename("Mia"));
  assert.equal(a.read().name, "Mia");
});

test("awards reject malformed receipts, unknown modes, old courses, and future course dates", () => {
  const f = setup(),
    store = f.open();
  const noReward = { xp: 0, gained: 0, unlocked: [] };
  for (const mode of ["practice", "import", "share", "__proto__", "constructor", null, ["quick"]])
    assert.deepEqual(store.award(mode, { id: "a" }), noReward);
  for (const value of [
    null,
    undefined,
    false,
    "2026-12-15",
    {},
    { id: "x".repeat(201) },
    { id: "" },
    { id: "a b" },
    { id: 5 },
    { id: "ok", day: "2026-12-14" },
    { id: "ok", day: "2026-12-16" },
    { id: "ok", day: false },
    ...[-1, 6, 0.3, NaN, Infinity, "1", null].map((makes) => ({ id: "ok", makes })),
  ])
    assert.deepEqual(store.award("dailyFive", value), noReward);
  f.setDay("2026-02-30");
  assert.deepEqual(store.award("dailyFive", { id: "bad-clock" }), noReward);
  assert.equal(store.read().xp, 0);
});

test("session fallback keeps the player name and repeatable XP when reads or writes are denied", () => {
  const denied = () => {
    throw Error("storage unavailable");
  };
  for (const storage of [
    null,
    { getItem: denied, setItem: denied },
    { getItem: () => null, setItem: denied },
  ]) {
    const a = createProfileStore(storage, { today: () => "2026-12-15" });
    const { id } = a.read();
    assert.equal(a.read().id, id);
    assert.equal(a.read().sessionOnly, true);
    assert.ok(a.rename("Rim Runner"));
    assert.equal(a.award("dailyFive", { id: "f1", makes: 5 }).gained, 20);
    assert.equal(a.award("dailyFive", { id: "f1", makes: 5 }).gained, 0);
    assert.equal(a.award("quick", { id: "g2" }).xp, 30);
    assert.deepEqual(a.publicProfile(), { id, name: "Rim Runner", cosmetic: "baseline", rev: 1 });
    assert.equal(a.read().xp, 30);
  }
});

test("daily compaction survives interrupted cleanup, then keeps today's and yesterday’s active receipts", () => {
  const f = setup(),
    a = f.open();
  a.award("dailyFive", { id: "five", makes: 3 });
  a.award("quick", { id: "quick" });
  f.setDay("2026-12-16");
  a.award("friend", { id: "live" });
  f.setDay("2026-12-17");
  const remove = f.storage.removeItem;
  f.storage.removeItem = () => {
    throw Error("temporarily unavailable");
  };
  assert.equal(a.read().xp, 36);
  assert.equal(f.open().read().xp, 36);
  f.storage.removeItem = remove;
  assert.equal(f.open().read().xp, 36);
  assert.equal(f.data.get(PROFILE_PREFIX + "total.2026-12-15"), "26");
  assert.ok(![...f.data.keys()].some((k) => k.startsWith(PROFILE_PREFIX + "earned.2026-12-15")));
  assert.ok([...f.data.keys()].some((k) => k.startsWith(PROFILE_PREFIX + "earned.2026-12-16")));
  assert.equal(a.award("dailyFive", { id: "new", makes: 5 }).xp, 56);
  assert.equal(f.open().read().xp, 56);
});

test("compacted dates cannot be paid again after the device clock rolls back", () => {
  const f = setup(),
    a = f.open();
  a.award("quick", { id: "paid" });
  f.setDay("2026-12-19");
  assert.equal(a.read().xp, 10);
  f.setDay("2026-12-15");
  for (const id of ["paid", "new"])
    assert.deepEqual(f.open().award("quick", { id }), { xp: 10, gained: 0, unlocked: [] });
  assert.equal(a.read().xp, 10);
});

test("a second tab compacting closed receipts during a read cannot make earned XP disappear", () => {
  const f = setup(),
    a = f.open(),
    b = f.open();
  a.award("quick", { id: "a" });
  a.award("quick", { id: "b" });
  f.setDay("2026-12-19");
  const get = f.storage.getItem;
  let hook = true;
  f.storage.getItem = (key) => {
    if (hook && key.startsWith(PROFILE_PREFIX + "earned.")) {
      hook = false;
      assert.equal(b.read().xp, 20);
    }
    return get(key);
  };
  assert.equal(a.read().xp, 20);
  assert.equal(a.award("dailyFive", { id: "today", makes: 2 }).xp, 34);
  assert.equal(b.read().xp, 34);
});

test("milestones cross once and XP keeps increasing through recurring tiers", () => {
  const f = setup(),
    a = f.open();
  const unlocks = [];
  for (let i = 1; i <= 151; i++) {
    const options = { id: "run-" + i, makes: 5 };
    const paid = a.award("dailyFive", options);
    if (paid.unlocked.length) {
      unlocks.push(...paid.unlocked);
      assert.deepEqual(a.award("dailyFive", options).unlocked, []);
    }
  }
  assert.deepEqual(unlocks, [
    "Game Winner",
    "Catch & Shoot",
    "Rim Echo",
    "Afterglow",
    "Afterglow 2",
    "Afterglow 3",
  ]);
  assert.equal(a.read().xp, 3020);
  assert.equal(a.read().nextMilestone.xp, 4000);
  assert.equal(progressionAt(1_000_000).nextMilestone.xp, 1_001_000);
  assert.equal(progressionAt(1_000_000).milestones.length, 6);
  assert.equal(f.open().read().xp, 3020);
});
