import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createWorldService, withCors } from "../backend/world.js";
import { openWorldDatabase } from "../backend/sqlite.js";
import { createWorldClient, createWorldConnection } from "../src/world-client.js";
import { gradeRivalsShot } from "../src/rivals.js";

const endpoint = "https://world.example";
const day = "2026-12-16";
const shots = Array.from({ length: 5 }, (_, i) => ({
  kind: i === 4 ? "dunk" : "jump",
  power: i === 4 ? 1 : 0.72,
  aim: 0,
}));
const grades = shots.map((shot, i) => gradeRivalsShot(day, i, shot));
const makes = grades.filter((grade) => grade.made).length;
const award = 10 + 2 * makes;

function localStorage() {
  const records = new Map();
  return {
    get length() {
      return records.size;
    },
    key: (i) => [...records.keys()][i],
    getItem: (k) => records.get(k) ?? null,
    removeItem: (k) => records.delete(k),
    setItem: (k, v) => records.set(k, String(v)),
  };
}
function setup(t, file = ":memory:", start = day + "T17:00:00Z") {
  let ms = Date.parse(start);
  const db = openWorldDatabase(file);
  t.after(() => db.close());
  const serve = createWorldService(db, { now: () => ms });
  const fetcher = (url, init) => serve(new Request(url, init), "test-network");
  return {
    db,
    serve,
    fetcher,
    advance: (time) => {
      ms += time;
    },
    client: (storage = localStorage(), fetch = fetcher) =>
      createWorldClient({ endpoint, storage, fetcher: fetch }),
  };
}

test("public world board is empty until a verified first round and ties share a rank", async (t) => {
  const env = setup(t);
  const a = env.client(),
    b = env.client(),
    viewer = env.client();
  assert.deepEqual(await viewer.board(), { rows: [], self: null });
  assert.equal(env.db.exec("SELECT count(*) AS n FROM players")[0].n, 0);
  const named = await b.rename("  Pip   One  ");
  assert.equal(named.self.name, "Pip One");
  assert.equal(named.self.rank, null);
  const [one, two] = await Promise.all([a.start(day), b.start(day)]);
  assert.equal((await a.start(day)).id, one.id, "retry resumes the issued ticket");
  assert.deepEqual((await viewer.board()).rows, []);
  env.advance(6000);
  const results = await Promise.all([a.finish(one.id, shots), b.finish(two.id, shots)]);
  const expectedPrecision = grades.reduce((sum, grade) => sum + grade.precision, 0);
  for (const result of results) {
    assert.equal(result.gained, award);
    assert.equal(result.precision, expectedPrecision);
    assert.equal(result.self.rank, 1);
  }
  const board = await viewer.board();
  assert.equal(board.self, null);
  assert.deepEqual(
    board.rows.map((row) => row.rank),
    [1, 1],
  );
  assert.ok(board.rows.every((row) => Object.keys(row).sort().join() === "avatar,id,name,rank,xp"));
  await b.rename("Pip One", 5);
  const withLogos = await b.board();
  assert.equal(withLogos.self.avatar, 5);
  assert.equal(withLogos.rows.find((row) => row.name === "Pip One").avatar, 5);
  const legacy = await (await env.fetcher(endpoint + "/v1/board")).json();
  assert.ok(legacy.rows.every((row) => Object.keys(row).sort().join() === "id,name,rank,xp"));
  const next = await a.start(day);
  assert.notEqual(next.id, one.id);
  env.advance(6000);
  await a.finish(next.id, shots);
  const later = await b.board();
  assert.equal(later.self.rank, 2);
  assert.deepEqual(
    later.rows.map((row) => row.xp),
    [2 * award, award],
  );
  await b.rename("New name");
  assert.equal((await a.board()).rows[1].name, "New name");
});

test("a timed-out submission resumes on reload and a duplicate response never pays twice", async (t) => {
  const env = setup(t);
  const storage = localStorage();
  const client = env.client(storage);
  const ticket = await client.start(day);
  env.advance(6000);
  const lost = env.client(storage, async (url, options) => {
    await env.fetcher(url, options);
    throw new Error("Connection closed after posting");
  });
  await assert.rejects(lost.finish(ticket.id, shots), { code: "UNAVAILABLE" });
  const restored = env.client(storage);
  assert.equal((await restored.board()).self.xp, award);
  assert.equal(storage.length, 1, "receipt was delivered and only the device identity remains");
  const duplicates = await Promise.all([
    client.finish(ticket.id, shots),
    restored.finish(ticket.id, shots),
  ]);
  assert.ok(duplicates.every((result) => result.replayed && result.self.xp === award));
});

test("round validation preserves rankings for wrong tickets, mismatched inputs and expired attempts", async (t) => {
  const env = setup(t);
  const a = env.client(),
    b = env.client();
  const round = await a.start(day);
  await b.start(day);
  await assert.rejects(a.finish(round.id, shots), { code: "TOO_EARLY", status: 429 });
  env.advance(6000);
  await assert.rejects(b.finish(round.id, shots), { code: "TICKET_NOT_FOUND", status: 404 });
  await a.board(); // Delivers the previous early finish.
  const second = await a.start(day);
  env.advance(6000);
  await assert.rejects(a.finish(second.id, [shots[4], ...shots.slice(1)]), {
    code: "INVALID_ROUND",
  });
  await assert.rejects(a.start("2026-12-15"), { code: "COURSE_DATE" });
  await assert.rejects(b.rename("<tag>"), { code: "INVALID_NAME" });
  env.advance(3600_000);
  await assert.rejects(a.finish(second.id, shots), { code: "TICKET_EXPIRED" });
  const board = await b.board();
  assert.equal(board.rows.length, 1);
  assert.equal(board.rows[0].xp, award);
});

test("a ranked ticket spans midnight and a stored player resumes after server restart", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "rimwake-world-"));
  try {
    const filename = join(directory, "world.sqlite");
    const storage = localStorage();
    const db = openWorldDatabase(filename);
    try {
      let time = Date.parse(day + "T23:59:58Z");
      const serve = createWorldService(db, { now: () => time });
      const a = createWorldClient({
        endpoint,
        storage,
        fetcher: (url, init) => serve(new Request(url, init), "local"),
      });
      const ticket = await a.start(day);
      time += 6000;
      assert.equal((await a.finish(ticket.id, shots)).gained, award);
    } finally {
      db.close();
    }
    const env = setup(t, filename, "2026-12-17T00:01:00Z");
    const resumed = env.client(storage);
    assert.equal((await resumed.board()).self.xp, award);
    assert.equal((await resumed.start("2026-12-17")).day, "2026-12-17");
  } finally {
    t.after(() => rm(directory, { recursive: true, force: true }));
  }
});

test("new accounts are throttled per network and existing accounts can continue", async (t) => {
  const env = setup(t);
  const older = env.client();
  await older.start(day);
  for (let i = 0; i < 19; i++) await env.client().start(day);
  await assert.rejects(env.client().start(day), { code: "JOIN_LIMIT", status: 429 });
  assert.equal((await older.start(day)).day, day);
  env.advance(3600_000);
  assert.equal((await env.client().start(day)).day, day);
});

test("world top list includes own position below its cutoff", async (t) => {
  const env = setup(t);
  const a = env.client();
  const ticket = await a.start(day);
  env.advance(6000);
  await a.finish(ticket.id, shots);
  for (let i = 0; i < 55; i++)
    env.db.exec(
      "INSERT INTO players (id, secret_hash, name, xp) VALUES (?, ?, ?, ?)",
      "seeded-" + i,
      "fixture-" + i,
      "Player " + i,
      award + 1,
    );
  const board = await a.board();
  assert.equal(board.rows.length, 50);
  assert.ok(board.rows.every((row) => row.rank === 1));
  assert.equal(board.self.rank, 56);
});

test("service permits the game origin, rejects unknown origins and omits secrets on the public board", async (t) => {
  const env = setup(t);
  const url = endpoint + "/v1/board";
  const game = "https://game.example";
  const through = (origin, method) => {
    const req = new Request(url, { method, headers: { Origin: origin } });
    return withCors(req, [game], () => env.serve(req, "test-network"));
  };
  const preflight = await through(game, "OPTIONS");
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("Access-Control-Allow-Origin"), game);
  assert.equal((await through(endpoint, "GET")).status, 200);
  assert.equal((await through("https://elsewhere.example", "GET")).status, 403);
  assert.equal(
    (await env.serve(new Request(url, { headers: { Authorization: "Bearer missing" } }), "local"))
      .status,
    401,
  );
  const offline = createWorldClient({ endpoint: "", storage: localStorage() });
  assert.equal(offline.configured, false);
  await assert.rejects(offline.board(), { code: "NOT_CONFIGURED" });
});

test("blocked pending writes leave authoritative standings readable and preserve the receipt", async (t) => {
  const env = setup(t);
  const storage = localStorage();
  const first = env.client(storage);
  const round = await first.start(day);
  env.advance(6000);
  const blocked = env.client(storage, (url, options) =>
    options.method === "POST"
      ? Promise.reject(new Error("Writes unavailable"))
      : env.fetcher(url, options),
  );
  await assert.rejects(blocked.finish(round.id, shots));
  assert.deepEqual((await blocked.board()).rows, []);
  assert.equal(storage.length, 2);
  assert.equal((await first.board()).self.xp, award);
  assert.equal(storage.length, 1);
});

test("official hosts can read before config returns and third-party copies retry local discovery", async () => {
  const worker = "https://rimwake.adivsanklapur.workers.dev";
  for (const pageUrl of [
    worker + "/?mode=leaderboard",
    "https://adiseshvsanklapur.github.io/after-timeout/?mode=leaderboard",
  ]) {
    const seen = [];
    const connection = createWorldConnection({
      pageUrl,
      fetcher: async (url) => {
        seen.push(String(url));
        return Response.json({ rows: [], self: null });
      },
    });
    assert.ok(connection.configured);
    await connection.board();
    assert.deepEqual(seen, [worker + "/v1/board?logos=1"]);
    assert.equal(connection.rankedPlayUrl("career"), null);
  }
  for (const pageUrl of [
    "http://127.0.0.1:8000/index.html",
    "https://other.example/rimwake/",
    "https://adiseshvsanklapur.github.io/other/",
  ]) {
    let online = false;
    const seen = [];
    const connection = createWorldConnection({
      pageUrl,
      fetcher: async (url) => {
        seen.push(String(url));
        if (!online) throw new Error("Network unavailable");
        return Response.json(
          String(url).endsWith("/world-config.json") ? { apiBase: "." } : { rows: [], self: null },
        );
      },
    });
    assert.equal(connection.configured, false);
    await assert.rejects(connection.board(), { code: "NOT_CONFIGURED" });
    online = true;
    await connection.board();
    assert.equal(seen.at(-1), new URL("v1/board?logos=1", pageUrl).href);
    assert.ok(seen.every((url) => !url.startsWith(worker)));
  }
});

test("a cold Pages visit with a stale cache and a mirror changing endpoints both find the live board", async () => {
  const canonical = "https://rimwake.adivsanklapur.workers.dev";
  const pages = createWorldConnection({
    pageUrl: "https://adiseshvsanklapur.github.io/after-timeout/",
    cachedEndpoint: ".",
    fetcher: async (url) => {
      assert.equal(String(url), canonical + "/v1/board?logos=1");
      return Response.json({ rows: [], self: null });
    },
  });
  assert.deepEqual((await pages.board()).rows, []);
  let releaseDiscovery;
  const waitForConfig = new Promise((resolve) => {
    releaseDiscovery = resolve;
  });
  const connection = createWorldConnection({
    pageUrl: "https://game.example/",
    cachedEndpoint: "https://old.example",
    fetcher: async (url) => {
      if (String(url).endsWith("world-config.json")) {
        await waitForConfig;
        return Response.json({ apiBase: "https://new.example" });
      }
      if (String(url).startsWith("https://old.example/")) {
        releaseDiscovery();
        throw Error("Old origin went away");
      }
      assert.equal(String(url), "https://new.example/v1/board?logos=1");
      return Response.json({ rows: [], self: null });
    },
  });
  const config = connection.reconnect();
  assert.deepEqual((await connection.board()).rows, []);
  await config;
});

test("a downloaded game reads all live boards without sending a local key, edit or pending score", async (t) => {
  const env = setup(t);
  const disk = localStorage();
  const worker = "https://rimwake.adivsanklapur.workers.dev";
  const prefix = "rimwake.world.v1." + worker + ".";
  disk.setItem(prefix + "secret", "f".repeat(64));
  disk.setItem(prefix + "round." + "a".repeat(32), JSON.stringify(shots));
  const before = disk.length;
  const seen = [];
  let online = false;
  const connection = createWorldConnection({
    pageUrl: "file:///tmp/Rimwake/index.html?mode=leaderboard",
    cachedEndpoint: "https://stale.example",
    profile: { identity: () => ({ name: "Player", avatar: 6, rev: 4 }) },
    storage: disk,
    fetcher: async (url, options) => {
      assert.equal(new URL(url).origin, worker);
      assert.equal(options.credentials, "omit");
      assert.equal(options.method, "GET");
      assert.deepEqual(options.headers, {});
      if (!online) throw Error("Connection interrupted");
      const req = new Request(url, { ...options, headers: { Origin: "null" } });
      const res = await withCors(req, [], () => env.serve(req, "file-test"));
      assert.equal(res.headers.get("Access-Control-Allow-Origin"), "*");
      seen.push(new URL(url).pathname);
      return res;
    },
  });
  assert.equal(connection.configured, false);
  const modes = { comeback: "comeback", career: "player", franchise: "franchise", dailyFive: "rivals" };
  await assert.rejects(connection.board(), { code: "UNAVAILABLE" });
  online = true;
  await connection.reconnectProfile();
  for (const [board, mode] of Object.entries(modes)) {
    assert.equal(connection.rankedPlayUrl(board), worker + "/?mode=" + mode);
    assert.equal((await connection.board(board)).self, null);
  }
  assert.equal(connection.rankedPlayUrl("profile"), worker + "/?mode=profile");
  assert.deepEqual(seen, ["/v1/boards/comeback", "/v1/boards/career", "/v1/boards/franchise", "/v1/board"]);
  await assert.rejects(connection.start(day), { code: "NOT_CONFIGURED" });
  assert.equal(disk.length, before);
  assert.equal(env.db.exec("SELECT count(*) AS n FROM players")[0].n, 0);
});

test("file-origin access is limited to anonymous public leaderboard reads", async () => {
  for (const [path, method, headers] of [
    ["board", "GET", { Authorization: "Bearer " + "b".repeat(64) }],
    ["board", "GET", { Cookie: "session=example" }],
    ["board", "OPTIONS", { "Access-Control-Request-Headers": "authorization" }],
    ["boards/comeback", "POST", {}],
    ["boards/unknown", "GET", {}],
    ["players", "POST", {}],
    ["me", "PATCH", {}],
    ["matches", "GET", {}],
  ]) {
    const request = new Request(endpoint + "/v1/" + path, { method, headers: { Origin: "null", ...headers } });
    const res = await withCors(request, ["null"], () => assert.fail("Restricted request reached the store"));
    assert.equal(res.status, 403);
    assert.equal(res.headers.get("Access-Control-Allow-Origin"), null);
  }
});
