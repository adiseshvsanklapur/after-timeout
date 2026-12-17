import assert from "node:assert/strict";
import { test } from "node:test";
import { createProfileStore } from "../src/profile.js";
import { createWorldClient, createWorldConnection } from "../src/world-client.js";
import { MATCH_RULES, newTape } from "../src/checkpoint.js";
import { postRankedMatch, trackRankedMatch } from "../src/ranked-play.js";

function device() {
  const data = new Map();
  return {
    get length() {
      return data.size;
    },
    key(index) {
      return [...data.keys()][index];
    },
    getItem(key) {
      return data.get(key) ?? null;
    },
    setItem(key, value) {
      data.set(key, String(value));
    },
    removeItem(key) {
      data.delete(key);
    },
  };
}

test("ranked tipoff requires both an all-current recording and a matching server ruleset", async () => {
  const today = "2026-12-16";
  const fixture = { type: "daily", dateKey: today, receiptId: "e".repeat(24), difficulty: "medium" };
  const tape = newTape(fixture, { revision: 0 });
  let starts = 0, rules = 10;
  const world = { configured: true, ready: async () => {},
    async startMatch(kind, spec) {
      starts++;
      assert.equal(kind, "comeback");
      assert.equal(spec.rules, MATCH_RULES);
      return { id: "issued", rules };
    },
  };
  for (const checkpoint of [{ ...tape, v: 10 }, { ...tape, heaveFrom: 40 }]) {
    const tracked = trackRankedMatch(world, fixture, checkpoint, today);
    assert.match(tracked.note, /earlier ruleset/);
    assert.equal(tracked.ticket, null);
  }
  assert.equal(starts, 0);
  assert.equal(await trackRankedMatch(world, fixture, tape, today).ticket, null);
  rules = MATCH_RULES;
  assert.equal((await trackRankedMatch(world, fixture, tape, today).ticket).id, "issued");
  assert.equal(starts, 2);
});

test("public portraits, offline name edits and ranked credentials survive a browser reload", async () => {
  const storage = device();
  const store = createProfileStore(storage);
  const requests = [];
  let online = false;
  let self = { name: "Player 123ABC", avatar: 0 };
  const open = () =>
    createWorldClient({
      endpoint: "https://scores.example",
      storage,
      profile: store,
      fetcher: async (url, init) => {
        const path = new URL(url).pathname;
        requests.push([path, init.method, init.headers.Authorization]);
        if (!online) throw Error("Offline");
        if (path === "/v1/me") self = JSON.parse(init.body);
        return Response.json({ self, rows: [] });
      },
    });
  const client = open();
  assert.ok(store.rename("River", 6));
  await assert.rejects(client.syncProfile(), { code: "UNAVAILABLE" });
  assert.equal(store.identity().avatar, 6);
  assert.equal(store.rename("Bad", 9), false);
  assert.equal(store.rename("River West"), true);
  assert.equal(store.identity().avatar, 6);
  online = true;
  assert.deepEqual((await open().board("comeback")).self, { name: "River West", avatar: 6 });
  assert.deepEqual(
    requests.map((r) => r[0]),
    ["/v1/players", "/v1/players", "/v1/me", "/v1/boards/comeback"],
  );
  assert.equal(new Set(requests.map((r) => r[2])).size, 1);
  await open().board("career");
  assert.equal(
    requests.filter((r) => r[0] === "/v1/me").length,
    1,
    "synced edits are not sent again",
  );
  assert.equal(requests.at(-1)[0], "/v1/boards/career");
  assert.equal(createProfileStore(storage).identity().avatar, 6);
});

test("a pending match replays the original input receipt on the next board visit", async () => {
  const storage = device();
  const token = "1".repeat(32);
  const receipt = {
    tick: 3600,
    changes: [
      [0, 0, 0, 1],
      [120, 30, 0, 0],
    ],
  };
  let online = true;
  const paths = [],
    submissions = [];
  const client = () =>
    createWorldClient({
      endpoint: "https://scores.example",
      storage,
      fetcher: async (url, options) => {
        const path = new URL(url).pathname;
        paths.push(path);
        if (path.endsWith("/matches")) return Response.json({ id: token });
        if (path.endsWith("/" + token)) {
          submissions.push(JSON.parse(options.body));
          if (!online) throw Error("Dropped response");
        }
        return Response.json({ self: null, rows: [] });
      },
    });
  const starter = client();
  assert.equal((await starter.startMatch("franchise", { id: "fixture" })).id, token);
  online = false;
  await assert.rejects(starter.finishMatch(token, receipt), { code: "UNAVAILABLE" });
  assert.equal(storage.length, 2);
  online = true;
  await client().board("franchise");
  assert.equal(storage.length, 1);
  assert.deepEqual(submissions, [receipt, receipt]);
  assert.equal(paths.at(-1), "/v1/boards/franchise");
  await assert.rejects(client().board("other"), { code: "INVALID_BOARD" });
});

test("a leaderboard retry replaces the pending result with the matching server receipt", async () => {
  const id = "a".repeat(32);
  let attempts = 0;
  const world = createWorldConnection({
    pageUrl: "https://rimwake.adivsanklapur.workers.dev/",
    storage: device(),
    fetcher: async (url) => {
      const path = new URL(url).pathname;
      if (path === "/v1/matches") return Response.json({ id });
      if (path === "/v1/matches/" + id) {
        if (++attempts === 1) throw Error("Dropped response");
        return Response.json({ self: { rank: 3, xp: 87 }, gained: 18, replayed: true });
      }
      return Response.json({ rows: [] });
    },
  });
  const ticket = await world.startMatch("comeback", {});
  const messages = [];
  await postRankedMatch(world, { kind: "comeback", ticket, tape: { tick: 3000, changes: [] } },
    message => messages.push(message));
  assert.match(messages.at(-1), /Saved for submission/);
  await world.board("dailyFive");
  assert.equal(attempts, 1);
  await world.board("comeback");
  assert.equal(messages.at(-1), "+18 Comeback XP · Ranked #3 · 87 total");
  await world.board("comeback");
  assert.equal(attempts, 2);
  assert.equal(messages.length, 3);
});
