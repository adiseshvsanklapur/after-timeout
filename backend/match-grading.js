import { createMatch } from "../src/engine.js";
import { CHECKPOINT_KEY, MATCH_RULES, newTape, readTape, restoreMatch } from "../src/checkpoint.js";
import { dailyFixture } from "../src/challenge.js";
import { CITY_TEAMS, TEAMS, franchiseFixtureSeed, seasonSchedule } from "../src/franchise.js";
import {
  BUILDS,
  PROSPECT_ID,
  appearanceReward,
  draftPick,
  nextAppearance,
  playerDevelopment,
} from "../src/player-career.js";
import { comebackAward } from "../src/ranked.js";

export const RANKED_KINDS = new Set(["comeback", "career", "franchise"]);
export const MAX_RANKED_TICKS = 60 * 60 * 8;
const stats = ["shoot", "finish", "speed", "defense"];
const cityTeams = new Map(CITY_TEAMS.map((team) => [team.id, team]));
const modes = new Set(["easy", "medium", "hard"]);
const uint = (n, max) => Number.isSafeInteger(n) && n >= 0 && n <= max;

export function rankedError(status, code, message, retryAfter = 0) {
  return Object.assign(new Error(message), { status, code, retryAfter });
}
const invalidFixture = () =>
  rankedError(400, "INVALID_FIXTURE", "This fixture does not match the ranked game.");
const invalidMatch = () =>
  rankedError(400, "INVALID_MATCH", "A ranked match needs a complete, played input recording.");

function rebuildPlayer(spec) {
  const parts = /^(0|[1-9]\d{0,9})\/game\/(0|[1-9]\d{0,10})$/.exec(spec.id);
  if (!parts) throw invalidFixture();
  const seed = Number(parts[1]),
    games = Number(parts[2]);
  if (
    !uint(seed, 0xffffffff) ||
    !Array.isArray(spec.ratings) ||
    spec.ratings.length !== 4 ||
    typeof spec.gameWinner !== "boolean" ||
    typeof spec.catchAndShoot !== "boolean"
  )
    throw invalidFixture();
  // Recover an actual draft slot and opponent from the save's seed, independent
  // of the local guard's name, awards and edit history.
  const club = TEAMS.find((team) => team.id === spec.home);
  if (!club) throw invalidFixture();
  const shots = Array.from({ length: 10 }, (_, makes) =>
    Array.from({ length: 9 }, (_, i) => i < makes),
  ).find((shots) => draftPick({ seed, shots })?.club.id === club.id);
  if (!shots) throw invalidFixture();
  // One appearance can earn at most 22 XP. Reuse the career's development curve
  // to bound a legacy guard's ratings even before their first online appearance.
  const maxXp = games * 22;
  const build = Object.keys(BUILDS).find((build) => {
    const ceiling = playerDevelopment({ build, xp: maxXp }).current;
    return stats.every((stat, i) => {
      const temporary = ["shoot", "defense"].includes(stat) ? 4 : 2;
      const rating = spec.ratings[i];
      return (
        Number.isInteger(rating) &&
        rating >= BUILDS[build][stat] &&
        rating <= Math.min(99, ceiling[stat] + temporary)
      );
    });
  });
  if (!build) throw invalidFixture();
  const fixture = nextAppearance({
    drafted: true,
    seed,
    games,
    build,
    xp: 0,
    name: "Guard",
    shots,
    gameMode: spec.difficulty,
  });
  if (!fixture || fixture.home.id !== club.id || fixture.id !== spec.id) throw invalidFixture();
  stats.forEach((stat, i) => (fixture.home.players[0][stat] = spec.ratings[i]));
  return {
    ...fixture,
    type: "playerGame",
    careerPerks: {
      gameWinner: spec.gameWinner,
      catchAndShoot: spec.catchAndShoot,
    },
  };
}

function rebuildFranchise(spec) {
  const parts =
    /^([a-z]+)-(0|[1-9]\d{0,9})-([1-9]\d{0,9})-(regular|quarterfinal|semifinal|final)-(0|[1-9]\d?)-([a-z]+)-([a-z]+)$/.exec(
      spec.id,
    );
  if (!parts) throw invalidFixture();
  const [, teamId, seedText, seasonText, stage, roundText, first, second] = parts;
  const seed = Number(seedText),
    season = Number(seasonText),
    round = Number(roundText);
  const home = cityTeams.get(teamId),
    away = cityTeams.get(teamId === first ? second : first);
  if (
    !home ||
    !away ||
    ![first, second].includes(teamId) ||
    first >= second ||
    !uint(seed, 0xffffffff) ||
    !Array.isArray(spec.starters) ||
    spec.starters.length !== 5
  )
    throw invalidFixture();
  // A pre-city save used a five-round schedule. The calendar fixes the
  // regular-season opponent; each playoff entrant must be a distinct league club.
  const supported = ["cities", undefined].some((league) => {
    const length = league ? 10 : 5;
    if (!league && ![home, away].every((team) => TEAMS.some((old) => old.id === team.id)))
      return false;
    if (stage !== "regular")
      return round === length && (stage !== "quarterfinal" || league === "cities");
    if (round >= length) return false;
    const schedule = seasonSchedule({
      teamId,
      seed,
      season,
      games: [],
      league,
    });
    return schedule[round].opponentId === away.id;
  });
  if (!supported) throw invalidFixture();
  const used = new Set();
  let growth = 0;
  const players = spec.starters.map((row) => {
    if (!Array.isArray(row) || row.length !== 5 || used.has(row[0])) throw invalidFixture();
    const base = home.players.find((p) => p.id === row[0]);
    if (!base) throw invalidFixture();
    used.add(base.id);
    const p = { ...base };
    stats.forEach((stat, i) => {
      const value = row[i + 1];
      if (
        !uint(value, 99) ||
        value < base[stat] ||
        (value !== 99 && (value - base[stat]) % 3 !== 0)
      )
        throw invalidFixture();
      growth += Math.ceil((value - base[stat]) / 3);
      p[stat] = value;
    });
    return p;
  });
  const priorGames =
    (season - 1) * 13 + round + ({ quarterfinal: 0, semifinal: 1, final: 2 }[stage] ?? 0);
  if (growth * 3 > 3 + priorGames * 2 + (season - 1) * 3) throw invalidFixture();
  return {
    home: { ...home, players },
    away,
    id: spec.id,
    seed: franchiseFixtureSeed(spec.id),
    difficulty: spec.difficulty,
    type: "career",
    quarterSeconds: 45,
  };
}

export function rankedGame(kind, spec) {
  if (
    !RANKED_KINDS.has(kind) ||
    !spec ||
    (spec.rules !== undefined && spec.rules !== MATCH_RULES) ||
    typeof spec.id !== "string" ||
    !modes.has(spec.difficulty)
  )
    throw invalidFixture();
  if (kind === "career") return rebuildPlayer(spec);
  if (kind === "franchise") return rebuildFranchise(spec);
  if (
    !/^[a-f0-9]{24}$/.test(spec.id) ||
    typeof spec.day !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(spec.day)
  )
    throw invalidFixture();
  let fixture;
  try {
    fixture = dailyFixture(spec.day, TEAMS);
  } catch {
    throw invalidFixture();
  }
  return {
    ...fixture,
    id: spec.id,
    receiptId: spec.id,
    type: "daily",
    difficulty: spec.difficulty,
    quarterSeconds: 45,
  };
}

export function gradeMatch(kind, spec, submitted) {
  const game = rankedGame(kind, spec);
  const { tick, changes } = submitted;
  if (!uint(tick, MAX_RANKED_TICKS) || !tick || !Array.isArray(changes) || changes.length > tick)
    throw invalidMatch();
  // Generate the replay version and physics boundaries ourselves. Only the two
  // input fields from the request can affect simulation, never scores or clocks.
  const tape = { ...newTape(game, { revision: 0 }), tick, changes };
  // Only the descriptor saved at issuance chooses the version. A delayed
  // result from a game already in progress still sees the geometry it used.
  if (spec.rules === undefined) {
    tape.v = 9;
    delete tape.rangeFrom;
  }
  const raw = JSON.stringify(tape);
  const valid = readTape({ getItem: (key) => (key === CHECKPOINT_KEY ? raw : null) }, game, {
    revision: 0,
  });
  if (!valid) throw invalidMatch();
  const match = createMatch(game);
  let finalTick,
    steps = 0,
    activeTicks = 0,
    involved = false;
  restoreMatch(
    {
      state: match.state,
      update(dt, input) {
        if (finalTick !== undefined) throw invalidMatch();
        if (!involved && match.state.phase === "live") {
          const action =
            input.pass ||
            input.shoot ||
            input.action ||
            input.screen ||
            input.switch ||
            input.contest ||
            input.steal ||
            input.pullShot;
          if (Math.abs(input.x) > 0.1 || Math.abs(input.z) > 0.1) activeTicks++;
          involved = !!action || activeTicks >= 3;
        }
        match.update(dt, input);
        if (match.state.phase === "final") finalTick = steps;
        steps++;
      },
    },
    valid,
  );
  if (!involved || finalTick !== tick - 1 || match.state.score[0] === match.state.score[1])
    throw invalidMatch();
  const s = match.state;
  const margin = s.score[0] - s.score[1];
  const won = margin > 0;
  const line = kind === "career" ? s.players.find((p) => p.id === PROSPECT_ID) : s.teamStats[0];
  const gained =
    kind === "comeback"
      ? comebackAward(s, game.difficulty).xp
      : kind === "career"
        ? appearanceReward(Number(game.id.split("/").at(-1)), line, won).xp
        : won
          ? 3
          : 1;
  return {
    gained,
    won: Number(won),
    margin,
    assists: line.assists,
    stops: line.blocks + line.steals,
    turnovers: line.turnovers,
  };
}
