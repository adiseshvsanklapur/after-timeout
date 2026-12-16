import test from "node:test";
import assert from "node:assert/strict";
import {
  COSMETICS,
  PROFILE_PREFIX,
  createProfileStore,
  sanitizeProfileName,
  validPublicProfile,
} from "../src/profile.js";

function setup() {
  const data = new Map();
  const storage = {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => data.set(k, v),
  };
  let day = "2026-12-15";
  const open = () => createProfileStore(storage, { today: () => day });
  return {
    data,
    storage,
    open,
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

test("each mode awards once per UTC day across tabs, previous courses and imports give no XP", () => {
  const f = setup(),
    a = f.open(),
    b = f.open();
  assert.deepEqual(a.award("dailyFive", "2026-12-14"), { xp: 0, gained: 0, unlocked: [] });
  assert.equal(a.award("share").gained, 0);
  assert.equal(a.award("practice").gained, 0);
  assert.equal(a.award("import").gained, 0);
  assert.deepEqual(a.award("dailyFive", "2026-12-15"), { xp: 20, gained: 20, unlocked: ["orbit"] });
  assert.equal(b.award("dailyFive", "2026-12-15").gained, 0);
  for (const mode of ["quick", "daily", "career", "friend", "playerGame"]) {
    assert.equal(b.award(mode).gained, 10);
    assert.equal(a.award(mode).gained, 0);
  }
  assert.equal(a.read().xp, 70);
  f.setDay("2026-12-16");
  assert.equal(b.award("dailyFive", "2026-12-15").gained, 0);
  assert.equal(b.award("dailyFive", "2026-12-16").xp, 90);
  const size = f.data.size;
  for (let i = 17; i <= 29; i++) {
    f.setDay("2026-12-" + i);
    a.award("dailyFive");
    b.award("friend");
  }
  assert.equal(f.data.size, size);
  f.setDay("2026-12-16");
  assert.equal(a.award("friend").gained, 0);
});

test("earned styles preview against real XP and remain selectable after reload", () => {
  const f = setup(),
    a = f.open(),
    b = f.open();
  assert.equal(a.read().next, COSMETICS.orbit);
  assert.equal(a.equip("orbit"), false);
  assert.equal(a.equip("toString"), false);
  b.award("dailyFive");
  assert.equal(a.equip("orbit"), true);
  assert.equal(b.read().cosmetic, "orbit");
  assert.equal(a.read().next, COSMETICS.flight);
  for (const mode of ["quick", "daily", "career", "friend"]) a.award(mode);
  assert.equal(a.read().next, COSMETICS.eclipse);
  assert.equal(a.equip("flight"), true);
  f.setDay("2026-12-16");
  for (const mode of ["dailyFive", "quick", "daily", "career", "friend"]) b.award(mode);
  assert.equal(f.open().read().next, null);
  assert.ok(a.equip("eclipse"));
  assert.equal(f.open().publicProfile().cosmetic, "eclipse");
  f.storage.setItem(PROFILE_PREFIX + "appearance", "<svg>");
  assert.equal(a.read().cosmetic, "baseline");
  f.storage.setItem(PROFILE_PREFIX + "xp.friend", JSON.stringify({ count: -1, day: "2026-12-16" }));
  assert.equal(a.read().xp, 100);
});

test("blocked storage keeps a stable callsign, XP and equipped style for the session", () => {
  const denied = () => {
    throw new Error("disabled");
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
    assert.equal(a.rename("Rim Runner"), true);
    assert.equal(a.award("dailyFive").gained, 20);
    assert.equal(a.award("dailyFive").gained, 0);
    assert.equal(a.equip("orbit"), true);
    assert.deepEqual(a.publicProfile(), { id, name: "Rim Runner", cosmetic: "orbit", rev: 2 });
  }
});

test("only appearance changes advance the public revision and stale tabs preserve other changes", () => {
  const f = setup(),
    a = f.open(),
    b = f.open();
  assert.equal(a.publicProfile().rev, 0);
  a.rename("Lin");
  b.award("dailyFive");
  b.rename(" Lin ");
  assert.equal(b.publicProfile().rev, 1);
  b.equip("orbit");
  a.rename("Ash");
  assert.equal(a.publicProfile().rev, 3);
  assert.equal(a.publicProfile().cosmetic, "orbit");
  assert.equal(b.equip("orbit"), true);
  assert.equal(b.publicProfile().rev, 3);
  assert.deepEqual(f.open().publicProfile(), a.publicProfile());
});
