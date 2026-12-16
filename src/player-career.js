// Player career lives separately from the GM's franchise and its replay tapes.
import { TEAMS } from "./franchise.js";
import { careerFace } from "./appearance.js";
import { appearancePreparation, offCourtRecord } from "./career-activities.js";

export const PLAYER_CAREER_KEY = "rimwake.player.v1";
export const PROSPECT_ID = "0:rw-prospect";
export const COMBINE_ATTEMPTS = 9;
export const STATIONS = [
  { spot: "elbow", title: "Elbow jumpers", x: 8, z: -2.45 },
  { spot: "wing", title: "Wing threes", x: 5.7, z: 4.3 },
  { spot: "dunk", title: "Rim finishes", x: 11.1, z: 0.35 },
];
export const BUILDS = {
  shooter: {
    name: "Shooter",
    skill: "Outside shooting",
    shoot: 88,
    finish: 72,
    speed: 77,
    defense: 71,
  },
  slasher: {
    name: "Slasher",
    skill: "Finishing & speed",
    shoot: 72,
    finish: 89,
    speed: 85,
    defense: 71,
  },
  guard: {
    name: "Two-way guard",
    skill: "Defense & speed",
    shoot: 78,
    finish: 77,
    speed: 83,
    defense: 88,
  },
};
export const RANKS = [
  { name: "Rookie", xp: 0 },
  { name: "Rotation player", xp: 12 },
  { name: "Starter", xp: 32 },
  { name: "Captain", xp: 65 },
  { name: "Club icon", xp: 110 },
];
export const ATTRIBUTES = {
  shoot: "Shooting",
  finish: "Finishing",
  speed: "Speed",
  defense: "Defense",
};
// Older installations can still read the same save slot, including its retired cosmetics.
const legacyPlates = new Set(["range", "passer", "stopper", "closer"]);
const goals = [
  { title: "Score 4 points", check: (line) => line.points >= 4 },
  { title: "Deliver an assist", check: (line) => line.assists >= 1 },
  {
    title: "Grab a rebound or make a stop",
    check: (line) => line.rebounds + line.steals + line.blocks >= 1,
  },
];
const statNames = ["points", "assists", "rebounds", "steals", "blocks"];
const blankLine = () => ({
  points: 0,
  assists: 0,
  rebounds: 0,
  steals: 0,
  blocks: 0,
});
const unsigned = (n) => Number.isSafeInteger(n) && n >= 0;
const mode = (s) => ["easy", "medium", "hard"].includes(s);
const cleanName = (s) => (typeof s === "string" ? s.trim().replace(/\s+/gu, " ").slice(0, 24) : "");
const seedFor = (seed, step) => {
  let n = (seed + Math.imul(step + 1, 0x9e3779b1)) >>> 0;
  n = Math.imul(n ^ (n >>> 16), 0x85ebca6b);
  return (n ^ (n >>> 13)) >>> 0;
};

export function newProspect({ name, build, seed, difficulty, appearance }) {
  const who = cleanName(name);
  if (
    !who ||
    !Object.hasOwn(BUILDS, build) ||
    !unsigned(seed) ||
    seed > 0xffffffff ||
    !mode(difficulty)
  )
    return null;
  return {
    v: 1,
    revision: 0,
    name: who,
    appearance: careerFace(appearance),
    build,
    seed,
    difficulty,
    shots: [],
    drafted: false,
    games: 0,
    wins: 0,
    xp: 0,
    totals: blankLine(),
    gameMode: null,
    offCourt: offCourtRecord(),
    last: null,
    plates: [],
    equipped: null,
  };
}

export function rankOf(p) {
  const index = RANKS.findLastIndex((rank) => p.xp >= rank.xp);
  return { ...RANKS[index], index, next: RANKS[index + 1] ?? null };
}

export function playerDevelopment(p) {
  const rank = rankOf(p);
  const halfway = rank.next ? Math.ceil((rank.xp + rank.next.xp) / 2) : null;
  const halfwayEarned = halfway !== null && p.xp >= halfway;
  const gain = rank.index * 2 + Number(halfwayEarned);
  const build = BUILDS[p.build];
  const current = {};
  const potential = {};
  for (const key of Object.keys(ATTRIBUTES)) {
    current[key] = Math.min(99, build[key] + gain);
    potential[key] = Math.min(99, build[key] + 2 * (RANKS.length - 1));
  }
  return { current, potential, nextXp: halfwayEarned ? rank.next.xp : halfway };
}

export function draftPick(p) {
  if (p.shots.length !== COMBINE_ATTEMPTS) return null;
  const makes = p.shots.filter(Boolean).length;
  const pick = [6, 6, 5, 5, 4, 4, 3, 2, 2, 1][makes];
  const club = TEAMS[((p.seed % TEAMS.length) + pick - 1) % TEAMS.length];
  return { pick, club, makes };
}

function homeWithProspect(p, club, bonuses) {
  let number = 24;
  while (club.players.slice(1).some((mate) => mate.number === number)) number++;
  const player = {
    id: "rw-prospect",
    name: p.name,
    appearance: careerFace(p.appearance),
    number,
    position: "PG",
    ...playerDevelopment(p).current,
  };
  if (bonuses) {
    for (const key of Object.keys(ATTRIBUTES)) player[key] = Math.min(99, player[key] + bonuses[key]);
  }
  return { ...club, players: [player, ...club.players.slice(1)] };
}

export function nextDrill(p) {
  if (!p || p.drafted || p.shots.length >= COMBINE_ATTEMPTS) return null;
  const n = p.shots.length,
    station = STATIONS[Math.floor(n / 3)];
  const clubIndex = p.seed % TEAMS.length;
  return {
    id: p.seed + "/combine/" + n,
    ordinal: n + 1,
    total: COMBINE_ATTEMPTS,
    label: station.title,
    spot: station.spot,
    practiceSpot: { x: station.x, z: (n % 2 ? -1 : 1) * station.z },
    home: homeWithProspect(p, TEAMS[clubIndex]),
    away: TEAMS[(clubIndex + 1) % TEAMS.length],
    seed: seedFor(p.seed, n),
    difficulty: p.difficulty,
  };
}
export function scoreDrill(p, id, made) {
  if (typeof made !== "boolean" || !p || nextDrill(p)?.id !== id) return null;
  return { ...p, shots: [...p.shots, made] };
}
export function enterDraft(p) {
  if (!p || p.drafted || !draftPick(p)) return null;
  return { ...p, drafted: true };
}

export function issueAppearance(p, difficulty) {
  if (!p?.drafted || p.gameMode || !mode(difficulty)) return null;
  return { ...p, gameMode: difficulty };
}

export function nextAppearance(p, preference = "medium") {
  if (!p?.drafted) return null;
  const { club } = draftPick(p);
  const rivals = TEAMS.filter((team) => team.id !== club.id);
  const away = rivals[(p.games + (p.seed % rivals.length)) % rivals.length];
  const deficit = [1, 0, 3, 2, -1][p.games % 5];
  return {
    id: p.seed + "/game/" + p.games,
    home: homeWithProspect(p, club, appearancePreparation(p).bonuses),
    away,
    label: "Player career · Game " + (p.games + 1),
    difficulty: p.gameMode ?? (mode(preference) ? preference : "medium"),
    seed: seedFor(p.seed, COMBINE_ATTEMPTS + p.games),
    quarterSeconds: 45,
    quarters: 4,
    start: { quarter: 4, seconds: 45, homeScore: 74, awayScore: 74 + deficit },
    lockedPlayerId: PROSPECT_ID,
    goal: goals[p.games % goals.length].title,
  };
}

const validLine = (line) => line && statNames.every((key) => unsigned(line[key]));
export function appearanceReward(index, avatar, won) {
  const goalMet = goals[index % goals.length].check(avatar);
  const involved = avatar.fga > 0 || statNames.some((key) => avatar[key] > 0);
  const xp = involved
    ? 2 +
      Math.min(8, avatar.points) +
      Math.min(6, 2 * avatar.assists + avatar.rebounds + avatar.steals + avatar.blocks) +
      (won ? 3 : 0) +
      (goalMet ? 3 : 0)
    : 0;
  return { xp, goalMet };
}

export function finishAppearance(p, id, state) {
  const fixture = nextAppearance(p);
  const avatar = state?.players?.find((row) => row.id === PROSPECT_ID);
  if (
    !fixture ||
    fixture.id !== id ||
    !p.gameMode ||
    state?.phase !== "final" ||
    state.seed !== fixture.seed ||
    state.difficulty !== fixture.difficulty ||
    !validLine(avatar) ||
    !Array.isArray(state.score) ||
    state.score.length !== 2 ||
    !state.score.every(unsigned) ||
    state.score[0] === state.score[1]
  )
    return null;
  const line = Object.fromEntries(statNames.map((key) => [key, avatar[key]]));
  const won = state.score[0] > state.score[1];
  const { xp, goalMet } = appearanceReward(p.games, avatar, won);
  const last = {
    ...line,
    won,
    goalMet,
    xp,
    score: [...state.score],
    opponent: fixture.away.id,
  };
  const next = {
    ...p,
    games: p.games + 1,
    wins: p.wins + Number(won),
    xp: p.xp + xp,
    gameMode: null,
    offCourt: offCourtRecord(p.offCourt, p.games + 1),
    last,
    totals: Object.fromEntries(statNames.map((key) => [key, p.totals[key] + line[key]])),
  };
  const rank = rankOf(next).name;
  return { next, result: { ...last, rank, promoted: rank !== rankOf(p).name } };
}

export function decodeProspect(raw) {
  try {
    const p = JSON.parse(raw);
    if (
      p?.v !== 1 ||
      !unsigned(p.revision) ||
      !p.name ||
      p.name !== cleanName(p.name) ||
      typeof p.build !== "string" ||
      !Object.hasOwn(BUILDS, p.build) ||
      !unsigned(p.seed) ||
      p.seed > 0xffffffff ||
      !mode(p.difficulty) ||
      !Array.isArray(p.shots) ||
      p.shots.length > COMBINE_ATTEMPTS ||
      p.shots.some((s) => typeof s !== "boolean") ||
      typeof p.drafted !== "boolean" ||
      (p.drafted && p.shots.length !== COMBINE_ATTEMPTS) ||
      !unsigned(p.games) ||
      !unsigned(p.wins) ||
      p.wins > p.games ||
      !unsigned(p.xp) ||
      !validLine(p.totals) ||
      !Array.isArray(p.plates) ||
      p.plates.some((key) => !legacyPlates.has(key)) ||
      new Set(p.plates).size !== p.plates.length ||
      (p.equipped !== null && !p.plates.includes(p.equipped)) ||
      (p.gameMode !== null && !mode(p.gameMode)) ||
      (!p.drafted && (p.games || p.gameMode || p.plates.length)) ||
      (p.games === 0 && (p.last !== null || p.xp !== 0)) ||
      (p.games > 0 &&
        (!validLine(p.last) ||
          !unsigned(p.last.xp) ||
          typeof p.last.won !== "boolean" ||
          typeof p.last.goalMet !== "boolean" ||
          !TEAMS.some((club) => club.id === p.last.opponent) ||
          !Array.isArray(p.last.score) ||
          p.last.score.length !== 2 ||
          !p.last.score.every(unsigned)))
    )
      return null;
    return { ...p, appearance: careerFace(p.appearance), offCourt: offCourtRecord(p.offCourt, p.games) };
  } catch {
    return null;
  }
}

// Refresh at each edit. A stale render cannot score the next rep or overwrite
// another tab's lineup. A denied write retains the new record in this session.
export function createProspectStore(storage) {
  let current = null;
  let sessionOnly = !storage;
  function read() {
    if (!sessionOnly) {
      try {
        current = decodeProspect(storage.getItem(PLAYER_CAREER_KEY));
      } catch {
        sessionOnly = true;
      }
    }
    return current;
  }
  function commit(previous, next) {
    if (!next) return false;
    const latest = read();
    if (
      (previous?.seed ?? null) !== (latest?.seed ?? null) ||
      (previous?.revision ?? -1) !== (latest?.revision ?? -1)
    )
      return false;
    current = { ...next, revision: (latest?.revision ?? -1) + 1 };
    if (!sessionOnly) {
      try {
        storage.setItem(PLAYER_CAREER_KEY, JSON.stringify(current));
      } catch {
        sessionOnly = true;
      }
    }
    return true;
  }
  return {
    read,
    commit,
    get sessionOnly() {
      return sessionOnly;
    },
  };
}
