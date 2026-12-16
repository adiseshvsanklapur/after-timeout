import { gradeRivalsShot } from "../src/rivals.js";
import { sanitizeProfileName } from "../src/profile.js";
import { createModeBoards } from "./mode-boards.js";

const HOUR = 3_600_000;
const MIN_ROUND_MS = 5_000;
const TOP = 50;
const TOKEN = /^[a-f0-9]{64}$/;
const ID = /^[a-f0-9]{32}$/;
const rule = (status, code, message, retryAfter = 0) =>
  Object.assign(new Error(message), { status, code, retryAfter });

function hex(bytes) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}
const key = () => hex(crypto.getRandomValues(new Uint8Array(16)));
const digest = async (text) =>
  hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))));

// Both adapters use the same schema, prepared bindings and synchronous transaction boundary.
export function createWorldService(db, { now = Date.now } = {}) {
  db.exec(
    "CREATE TABLE IF NOT EXISTS players (id TEXT PRIMARY KEY, secret_hash TEXT UNIQUE NOT NULL, name TEXT NOT NULL, xp INTEGER NOT NULL DEFAULT 0 CHECK(xp >= 0))",
  );
  if (!db.exec("PRAGMA table_info(players)").some((column) => column.name === "avatar"))
    db.exec("ALTER TABLE players ADD COLUMN avatar INTEGER NOT NULL DEFAULT 0");
  const modes = createModeBoards(db, now, key);
  db.exec("CREATE INDEX IF NOT EXISTS scores ON players(xp DESC, id)");
  db.exec(
    "CREATE TABLE IF NOT EXISTS rounds (id TEXT PRIMARY KEY, player_id TEXT NOT NULL, day TEXT NOT NULL, started INTEGER NOT NULL, completed INTEGER, makes INTEGER, precision INTEGER, gained INTEGER)",
  );
  db.exec("CREATE INDEX IF NOT EXISTS active_rounds ON rounds(player_id, day, completed, started)");
  db.exec("CREATE INDEX IF NOT EXISTS round_age ON rounds(started)");
  db.exec(
    "CREATE TABLE IF NOT EXISTS joins (bucket TEXT PRIMARY KEY, expires INTEGER NOT NULL, count INTEGER NOT NULL)",
  );
  db.exec("CREATE INDEX IF NOT EXISTS join_age ON joins(expires)");

  function player(secretHash) {
    return (
      secretHash &&
      db.exec("SELECT id, name, avatar, xp FROM players WHERE secret_hash = ?", secretHash)[0]
    );
  }
  function standing(p) {
    if (!p) return null;
    const rank =
      p.xp > 0
        ? db.exec("SELECT count(*) + 1 AS rank FROM players WHERE xp > ?", p.xp)[0].rank
        : null;
    return { id: p.id, name: p.name, xp: p.xp, rank };
  }
  function board(self, logos) {
    const rows = db.exec(
      "SELECT id, name, xp" + (logos ? ", avatar" : "") + " FROM players WHERE xp > 0 ORDER BY xp DESC, id LIMIT ?",
      TOP,
    );
    let rank = 0;
    return {
      rows: rows.map((p, i) => {
        if (i === 0 || p.xp !== rows[i - 1].xp) rank = i + 1;
        return { ...p, rank };
      }),
      self: logos && self ? { ...standing(self), avatar: self.avatar } : standing(self),
    };
  }
  function join(secretHash, scope, bucketEnd) {
    const known = player(secretHash);
    if (known) return { self: { ...standing(known), avatar: known.avatar } };
    const used = db.exec("SELECT count FROM joins WHERE bucket = ?", scope)[0];
    if (used?.count >= 20) {
      throw rule(
        429,
        "JOIN_LIMIT",
        "This network has created several players. Try again later.",
        Math.max(1, Math.ceil((bucketEnd - now()) / 1000)),
      );
    }
    db.exec("DELETE FROM joins WHERE expires <= ?", now());
    db.exec(
      "INSERT INTO joins(bucket, expires, count) VALUES (?, ?, 1) ON CONFLICT(bucket) DO UPDATE SET count = count + 1",
      scope,
      bucketEnd,
    );
    const id = key();
    db.exec(
      "INSERT INTO players(id, secret_hash, name) VALUES (?, ?, ?)",
      id,
      secretHash,
      "Player " + id.slice(0, 6).toUpperCase(),
    );
    return { self: { ...standing(player(secretHash)), avatar: 0 } };
  }
  function start(p, day) {
    const time = now();
    if (day !== new Date(time).toISOString().slice(0, 10))
      throw rule(400, "COURSE_DATE", "Ranked rounds start on today’s UTC course.");
    const open = db.exec(
      "SELECT id, started FROM rounds WHERE player_id = ? AND day = ? AND completed IS NULL AND started > ? ORDER BY started DESC LIMIT 1",
      p.id,
      day,
      time - HOUR,
    )[0];
    if (open) return { id: open.id, day, expiresAt: open.started + HOUR };
    // The lifetime total is independent of retention for individual receipts.
    db.exec("DELETE FROM rounds WHERE started < ?", time - 48 * HOUR);
    const id = key();
    db.exec(
      "INSERT INTO rounds(id, player_id, day, started) VALUES (?, ?, ?, ?)",
      id,
      p.id,
      day,
      time,
    );
    return { id, day, expiresAt: time + HOUR };
  }
  function finish(p, ticket, shots) {
    const round = db.exec("SELECT * FROM rounds WHERE id = ? AND player_id = ?", ticket, p.id)[0];
    if (!round) throw rule(404, "TICKET_NOT_FOUND", "This ranked round could not be found.");
    if (round.completed !== null) {
      return {
        self: standing(p),
        gained: round.gained,
        makes: round.makes,
        precision: round.precision,
        replayed: true,
      };
    }
    const elapsed = now() - round.started;
    if (elapsed >= HOUR)
      throw rule(410, "TICKET_EXPIRED", "The ranked round expired. Play a new five.");
    if (elapsed < MIN_ROUND_MS)
      throw rule(
        429,
        "TOO_EARLY",
        "Your round is still opening.",
        Math.ceil((MIN_ROUND_MS - elapsed) / 1000),
      );
    if (!Array.isArray(shots) || shots.length !== 5)
      throw rule(400, "INVALID_ROUND", "A ranked round needs five valid releases.");
    let makes = 0,
      precision = 0;
    for (let i = 0; i < shots.length; i++) {
      const result = gradeRivalsShot(round.day, i, shots[i]);
      if (!result) throw rule(400, "INVALID_ROUND", "A release did not match this course.");
      makes += Number(result.made);
      precision += result.precision;
    }
    const gained = 10 + 2 * makes;
    db.exec("UPDATE players SET xp = xp + ? WHERE id = ?", gained, p.id);
    db.exec(
      "UPDATE rounds SET completed = ?, makes = ?, precision = ?, gained = ? WHERE id = ?",
      now(),
      makes,
      precision,
      gained,
      ticket,
    );
    return {
      self: standing({ ...p, xp: p.xp + gained }),
      gained,
      makes,
      precision,
      replayed: false,
    };
  }
  async function route(request, network) {
    const { pathname, searchParams } = new URL(request.url);
    const method = request.method;
    const auth = request.headers.get("Authorization");
    const token = auth?.startsWith("Bearer ") ? auth.slice(7) : "";
    if (auth && !TOKEN.test(token))
      throw rule(401, "SESSION_INVALID", "This player session could not be read.");
    const hash = token ? await digest(token) : null;
    const p = player(hash);
    if (method === "GET" && pathname.startsWith("/v1/boards/")) {
      if (hash && !p) throw rule(401, "SESSION_INVALID", "This player session could not be found.");
      return modes.board(p, pathname.slice("/v1/boards/".length), searchParams.get("day"));
    }
    if (method === "GET" && pathname === "/v1/board") {
      if (hash && !p) throw rule(401, "SESSION_INVALID", "This player session could not be found.");
      return board(p, searchParams.get("logos") === "1");
    }
    if (!hash) throw rule(401, "SESSION_INVALID", "Open a player session to play ranked.");
    if (method === "POST" && pathname === "/v1/players") {
      const hour = Math.floor(now() / HOUR);
      // Persist an hourly bucket instead of network addresses. The caller supplies
      // the edge's actual client IP in production and the socket's IP in development.
      const bucket = await digest(hour + "/" + network);
      return db.transaction(() => join(hash, bucket, (hour + 1) * HOUR));
    }
    if (!p) throw rule(401, "SESSION_INVALID", "This player session could not be found.");
    const matchId = pathname.startsWith("/v1/matches/")
      ? pathname.slice("/v1/matches/".length)
      : "";
    const finishMatch = method === "POST" && ID.test(matchId);
    const args = await readJson(request, finishMatch ? 1_500_000 : 4096);
    if (finishMatch) return modes.finish(player(hash), matchId, args);
    return db.transaction(() => {
      // Refresh after the async body read; overlapping requests may have changed XP.
      const current = player(hash);
      if (method === "POST" && pathname === "/v1/matches")
        return modes.start(current, args.kind, args.fixture);
      if (method === "POST" && pathname === "/v1/rounds") return start(current, args.day);
      if (method === "PATCH" && pathname === "/v1/me") {
        const name = args.name === undefined ? current.name : sanitizeProfileName(args.name);
        const avatar = args.avatar === undefined ? current.avatar : args.avatar;
        if (!Number.isInteger(avatar) || avatar < 0 || avatar > 7)
          throw rule(400, "INVALID_AVATAR", "Choose a profile icon.");
        if (!name) throw rule(400, "INVALID_NAME", "Use a player name of 1–20 characters.");
        db.exec("UPDATE players SET name = ?, avatar = ? WHERE id = ?", name, avatar, current.id);
        return { self: { ...standing({ ...current, name }), avatar } };
      }
      const id = pathname.slice("/v1/rounds/".length);
      if (method === "POST" && pathname.startsWith("/v1/rounds/") && ID.test(id))
        return finish(current, id, args.shots);
      throw rule(404, "NOT_FOUND", "This leaderboard route does not exist.");
    });
  }
  return async (request, network) => {
    try {
      const data = await route(request, network);
      return Response.json(data, { headers: { "Cache-Control": "no-store" } });
    } catch (error) {
      const known = Number.isInteger(error.status) && error.code;
      if (!known) console.error("Rimwake ranking service error", error.name);
      return Response.json(
        {
          code: known ? error.code : "UNAVAILABLE",
          message: known ? error.message : "The world rankings are unavailable. Try again.",
        },
        {
          status: known ? error.status : 503,
          headers: {
            "Cache-Control": "no-store",
            ...(error.retryAfter ? { "Retry-After": String(error.retryAfter) } : {}),
          },
        },
      );
    }
  };
}

async function readJson(request, maxBody) {
  if (request.headers.get("Content-Type")?.split(";")[0].trim() !== "application/json")
    throw rule(415, "INVALID_BODY", "Send a JSON request.");
  if (Number(request.headers.get("Content-Length")) > maxBody)
    throw rule(413, "INVALID_BODY", "The request is too large.");
  const reader = request.body?.getReader();
  let size = 0;
  const chunks = [];
  if (reader) {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > maxBody) {
        await reader.cancel();
        throw rule(413, "INVALID_BODY", "The request is too large.");
      }
      chunks.push(value);
    }
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  try {
    const body = JSON.parse(new TextDecoder().decode(bytes));
    if (body && typeof body === "object" && !Array.isArray(body)) return body;
  } catch {
    /* Invalid bodies share the same response. */
  }
  throw rule(400, "INVALID_BODY", "The request could not be read.");
}

export async function withCors(request, allowed, run) {
  const origin = request.headers.get("Origin");
  const url = new URL(request.url);
  // A local file and a sandboxed web page can both send Origin: null. Expose
  // only the same anonymous standings the game already publishes on the web.
  if (origin === "null" && request.method === "GET" &&
      /^\/v1\/(board|boards\/(comeback|career|franchise))$/.test(url.pathname) &&
      !request.headers.has("Authorization") && !request.headers.has("Cookie")) {
    const res = await run();
    const headers = new Headers(res.headers);
    headers.set("Vary", "Origin");
    headers.set("Access-Control-Allow-Origin", "*");
    return new Response(res.body, { status: res.status, headers });
  }
  if (origin === "null" || (origin && origin !== url.origin && !allowed.includes(origin))) {
    return Response.json(
      { code: "ORIGIN_DENIED", message: "This origin is not configured." },
      { status: 403, headers: { Vary: "Origin" } },
    );
  }
  const res = request.method === "OPTIONS" ? new Response(null, { status: 204 }) : await run();
  const headers = new Headers(res.headers);
  headers.set("Vary", "Origin");
  if (origin) headers.set("Access-Control-Allow-Origin", origin);
  headers.set("Access-Control-Allow-Methods", "GET, POST, PATCH, OPTIONS");
  headers.set("Access-Control-Allow-Headers", "Content-Type, Authorization");
  headers.set("Access-Control-Expose-Headers", "Retry-After");
  headers.set("Access-Control-Max-Age", "600");
  return new Response(res.body, { status: res.status, headers });
}
