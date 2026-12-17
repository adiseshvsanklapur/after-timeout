import { rankedFixture } from "../src/ranked.js";
import { MATCH_RULES } from "../src/checkpoint.js";
import {
  gradeMatch,
  MAX_RANKED_TICKS,
  rankedError,
  rankedGame,
  RANKED_KINDS,
} from "./match-grading.js";

const DAY = 86_400_000;
const utcDay = (value) => new Date(value).toISOString().slice(0, 10);
const columns =
  "s.player_id AS id, p.name, p.avatar, s.xp, s.wins, s.games, s.margin, s.assists, s.stops, s.turnovers";
const order =
  "s.xp DESC, s.wins DESC, s.margin DESC, s.assists DESC, s.stops DESC, -s.turnovers DESC, -s.achieved DESC, s.player_id DESC";
const scoreTuple = "(xp,wins,margin,assists,stops,-turnovers,-achieved,player_id)";
const blank = {
  xp: 0,
  wins: 0,
  games: 0,
  margin: 0,
  assists: 0,
  stops: 0,
  turnovers: 0,
  rank: null,
};
const noMatch = () => rankedError(404, "TICKET_NOT_FOUND", "This ranked match could not be found.");

export function createModeBoards(db, now, makeId) {
  db.exec(`CREATE TABLE IF NOT EXISTS mode_scores (
    kind TEXT NOT NULL, day TEXT NOT NULL, player_id TEXT NOT NULL, xp INTEGER NOT NULL,
    wins INTEGER NOT NULL, games INTEGER NOT NULL, margin INTEGER NOT NULL, assists INTEGER NOT NULL,
    stops INTEGER NOT NULL, turnovers INTEGER NOT NULL, achieved INTEGER NOT NULL,
    PRIMARY KEY(kind,day,player_id))`);
  db.exec(
    "CREATE INDEX IF NOT EXISTS mode_ladder ON mode_scores(kind,day,xp DESC,wins DESC,margin DESC,assists DESC,stops DESC,-turnovers DESC,-achieved DESC,player_id DESC)",
  );
  db.exec(`CREATE TABLE IF NOT EXISTS match_tickets (
    id TEXT PRIMARY KEY, player_id TEXT NOT NULL, kind TEXT NOT NULL, day TEXT NOT NULL, fixture_id TEXT NOT NULL,
    spec TEXT, started INTEGER NOT NULL, completed INTEGER, gained INTEGER, attempts INTEGER NOT NULL DEFAULT 0,
    UNIQUE(player_id,kind,fixture_id))`);
  db.exec("CREATE INDEX IF NOT EXISTS match_finishes ON match_tickets(player_id,completed)");
  db.exec("CREATE INDEX IF NOT EXISTS match_issued ON match_tickets(player_id,started)");
  db.exec(
    "CREATE INDEX IF NOT EXISTS stale_matches ON match_tickets(started) WHERE completed IS NULL OR kind='comeback'",
  );

  function calendar(kind, day) {
    if (!RANKED_KINDS.has(kind)) throw rankedError(404, "NOT_FOUND", "Unknown leaderboard.");
    if (kind !== "comeback") return "";
    if (day == null) return utcDay(now());
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
      !Number.isFinite(Date.parse(day)) ||
      utcDay(Date.parse(day)) !== day ||
      day > utcDay(now())
    )
      throw rankedError(400, "COURSE_DATE", "Choose today or a past UTC date.");
    return day;
  }
  function self(p, kind, day) {
    if (!p) return null;
    const score = db.exec(
      `SELECT ${columns},s.achieved FROM mode_scores s JOIN players p ON p.id=s.player_id
      WHERE s.kind=? AND s.day=? AND s.player_id=?`,
      kind,
      day,
      p.id,
    )[0];
    if (!score) return { id: p.id, name: p.name, avatar: p.avatar, ...blank };
    const { achieved, ...row } = score;
    const rank = db.exec(
      `SELECT count(*)+1 AS rank FROM mode_scores WHERE kind=? AND day=?
      AND ${scoreTuple} > (?,?,?,?,?,?,?,?)`,
      kind,
      day,
      row.xp,
      row.wins,
      row.margin,
      row.assists,
      row.stops,
      -row.turnovers,
      -achieved,
      row.id,
    )[0].rank;
    return { ...row, rank };
  }
  function board(p, kind, requestedDay) {
    const day = calendar(kind, requestedDay);
    const rows = db
      .exec(
        `SELECT ${columns} FROM mode_scores s JOIN players p ON p.id=s.player_id
      WHERE s.kind=? AND s.day=? ORDER BY ${order} LIMIT 50`,
        kind,
        day,
      )
      .map((row, i) => ({ ...row, rank: i + 1 }));
    const own = p ? (rows.find((row) => row.id === p.id) ?? self(p, kind, day)) : null;
    const result = { kind, day: day || null, rows, self: own };
    if (own?.rank > rows.length + 1) {
      // Seek from the player's indexed score tuple and walk one place upward.
      const [rival] = db.exec(
        `SELECT p.id, p.name, s.xp FROM mode_scores s JOIN players p ON p.id=s.player_id
         WHERE s.kind=? AND s.day=? AND (s.xp,s.wins,s.margin,s.assists,s.stops,-s.turnovers,-s.achieved,s.player_id) >
           (SELECT xp,wins,margin,assists,stops,-turnovers,-achieved,player_id FROM mode_scores
            WHERE kind=? AND day=? AND player_id=?) ORDER BY ${order.replaceAll(" DESC", " ASC")} LIMIT 1`,
        kind, day, kind, day, p.id,
      );
      if (rival) result.ahead = { ...rival, rank: own.rank - 1 };
    }
    return result;
  }
  function start(p, kind, spec) {
    const game = rankedGame(kind, spec);
    const time = now();
    const day = kind === "comeback" ? utcDay(time) : "";
    if (day && spec.day !== day)
      throw rankedError(400, "COURSE_DATE", "Only today’s UTC comeback can start ranked.");
    const existing = db.exec(
      "SELECT * FROM match_tickets WHERE player_id=? AND kind=? AND fixture_id=?",
      p.id,
      kind,
      spec.id,
    )[0];
    const rules = spec.rules ?? 9;
    const serial = JSON.stringify(rankedFixture(game, rules));
    if (
      existing &&
      (existing.completed !== null || (existing.spec === serial && existing.started > time - DAY))
    ) {
      return { id: existing.id, kind, expiresAt: existing.started + DAY, rules };
    }
    if (rules !== MATCH_RULES)
      throw rankedError(409, "UPDATE_REQUIRED", "Reopen the game to play a new ranked match.");
    // A fixture can only award once. Keep its older ticket available to
    // the tab still playing, or to its pending submission.
    if (existing?.spec && existing.started > time - DAY && JSON.parse(existing.spec).rules !== MATCH_RULES)
      throw rankedError(409, "MATCH_IN_PROGRESS", "This fixture has an earlier ranked game in progress.");
    // Bound abandoned tickets and rapid retries per identity. A normal comeback
    // takes at least 45 seconds and a new game can still replace a quit attempt.
    const recent = db.exec(
      "SELECT count(*) AS n FROM match_tickets WHERE player_id=? AND started>=?",
      p.id,
      time - 60_000,
    )[0].n;
    if (recent >= 10)
      throw rankedError(
        429,
        "MATCH_LIMIT",
        "Several games just opened. Try again in a minute.",
        60,
      );
    db.exec(
      "DELETE FROM match_tickets WHERE started < ? AND (completed IS NULL OR kind='comeback')",
      time - 2 * DAY,
    );
    const id = makeId();
    if (existing)
      db.exec("DELETE FROM match_tickets WHERE id=? AND completed IS NULL", existing.id);
    db.exec(
      "INSERT INTO match_tickets (id,player_id,kind,day,fixture_id,spec,started) VALUES(?,?,?,?,?,?,?)",
      id,
      p.id,
      kind,
      day,
      spec.id,
      serial,
      time,
    );
    return { id, kind, expiresAt: time + DAY, rules };
  }
  function checkSubmission(p, id, body) {
    const t = db.exec("SELECT * FROM match_tickets WHERE id=? AND player_id=?", id, p.id)[0];
    if (!t) throw noMatch();
    if (t.completed !== null)
      return { self: self(p, t.kind, t.day), gained: t.gained, replayed: true };
    const elapsed = now() - t.started;
    if (elapsed >= DAY) throw rankedError(410, "TICKET_EXPIRED", "This match ticket expired.");
    if (
      !Number.isInteger(body.tick) ||
      body.tick < 1 ||
      body.tick > MAX_RANKED_TICKS ||
      !Array.isArray(body.changes)
    )
      throw rankedError(400, "INVALID_MATCH", "The input recording is incomplete.");
    // Never use the client's clock to authorize a finish. Allow a small start
    // request delay, and preserve the ticket for legitimate queued submissions.
    const minimum = Math.max(1_000, ((body.tick * 1000) / 60) * 0.75 - 2_000);
    if (elapsed < minimum)
      throw rankedError(
        429,
        "TOO_EARLY",
        "This match is still in progress.",
        Math.ceil((minimum - elapsed) / 1000),
      );
    if (t.attempts >= 6)
      throw rankedError(400, "INVALID_MATCH", "The match recording could not be verified.");
    // A profile can finish only one simultaneous game. Otherwise a group of
    // parallel tabs could farm duplicate daily performances faster than game time.
    const previous = db.exec(
      "SELECT max(completed) AS latest FROM match_tickets WHERE player_id=? AND completed>=?",
      p.id,
      now() - minimum,
    )[0].latest;
    const spacing = now() - previous;
    if (previous !== null && spacing < minimum)
      throw rankedError(
        429,
        "TOO_EARLY",
        "Another finish just posted. This result can retry shortly.",
        Math.ceil((minimum - spacing) / 1000),
      );
    db.exec("UPDATE match_tickets SET attempts=attempts+1 WHERE id=?", id);
    const award = gradeMatch(t.kind, JSON.parse(t.spec), body);
    // JS is synchronous here. Both database changes still need to commit together.
    return db.transaction(() => {
      const done = now();
      db.exec(
        `INSERT INTO mode_scores (kind,day,player_id,xp,wins,games,margin,assists,stops,turnovers,achieved)
        VALUES(?,?,?,?,?,1,?,?,?,?,?)
        ON CONFLICT(kind,day,player_id) DO UPDATE SET
        xp=xp+excluded.xp, wins=wins+excluded.wins, games=games+1, margin=margin+excluded.margin,
        assists=assists+excluded.assists, stops=stops+excluded.stops, turnovers=turnovers+excluded.turnovers,
        achieved=excluded.achieved`,
        t.kind,
        t.day,
        p.id,
        award.gained,
        award.won,
        award.margin,
        award.assists,
        award.stops,
        award.turnovers,
        done,
      );
      db.exec(
        "UPDATE match_tickets SET completed=?, gained=?, spec=NULL WHERE id=?",
        done,
        award.gained,
        id,
      );
      return {
        self: self(p, t.kind, t.day),
        gained: award.gained,
        replayed: false,
      };
    });
  }
  return { board, start, finish: checkSubmission };
}
