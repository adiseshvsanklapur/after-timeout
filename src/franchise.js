// A saved franchise keeps its original format until the next offseason.
import { cityLeague } from "./cities.js";
import { clubSeedKey, fixtureSeedKey, migrateFranchiseV1 } from "./league-ids.js";
const POSITIONS = ["PG", "SG", "SF", "PF", "C", "G", "F"];
const ATTRIBUTES = ["shoot", "defense", "speed", "finish"];
const MAX_RATING = 99;
export const TRAINING_COST = 3;
export const FRANCHISE_SAVE_KEY = "rimwake.franchise.v4";
const CITY_FRANCHISE_SAVE_KEY = "rimwake.franchise.v3";
export const PREVIOUS_FRANCHISE_SAVE_KEY = "rimwake.franchise.v2";
export const LEGACY_FRANCHISE_SAVE_KEY = "after-timeout.franchise.v1";
const olderSlots = [CITY_FRANCHISE_SAVE_KEY, PREVIOUS_FRANCHISE_SAVE_KEY, LEGACY_FRANCHISE_SAVE_KEY];
export const FRANCHISE_SAVE_KEYS = [FRANCHISE_SAVE_KEY, ...olderSlots];
// An explicitly empty slot outranks any further writes from an older release.
const EMPTY_SLOT = "null";

function club(id, name, short, rivalId, roster) {
  const players = roster.map(([playerName, number, shoot, defense, speed, finish], index) =>
    Object.freeze({
      id: id + "-" + number,
      name: playerName,
      number,
      position: POSITIONS[index],
      shoot,
      defense,
      speed,
      finish,
    }),
  );
  return Object.freeze({
    id,
    name,
    fullName: "Rimwake " + name,
    short,
    rivalId,
    rivalry: "Rivalry night",
    players: Object.freeze(players),
  });
}

export const TEAMS = Object.freeze([
  club("backspin", "Backspin", "BSP", "crosscut", [
    ["Nico Lin", 3, 78, 72, 90, 77],
    ["Micah Reed", 7, 89, 71, 78, 69],
    ["Ellis Moss", 11, 69, 80, 83, 90],
    ["Dean Vega", 22, 65, 85, 67, 83],
    ["Malik Ash", 34, 51, 88, 58, 89],
    ["Jae Ibarra", 6, 81, 74, 86, 72],
    ["Tavi Rivers", 15, 73, 82, 75, 79],
  ]),
  club("crosscut", "Crosscut", "CUT", "backspin", [
    ["Remy Bell", 2, 77, 80, 88, 74],
    ["Drew Pace", 9, 85, 75, 81, 77],
    ["Omar Lane", 14, 77, 82, 79, 80],
    ["Keon Banks", 24, 66, 90, 69, 85],
    ["Luca Hart", 41, 55, 88, 62, 89],
    ["Ari Penn", 1, 84, 67, 84, 72],
    ["Sid Greene", 17, 70, 87, 71, 78],
  ]),
  club("ripline", "Ripline", "RIP", "slipstream", [
    ["Tino Crane", 4, 80, 71, 88, 81],
    ["Jules Nash", 8, 86, 73, 84, 75],
    ["Kenji Sun", 13, 75, 75, 82, 87],
    ["Roman Vale", 26, 69, 83, 71, 87],
    ["Zion Cole", 38, 57, 86, 64, 90],
    ["Eli Frost", 0, 75, 77, 90, 76],
    ["Gabe Rami", 18, 76, 81, 76, 78],
  ]),
  club("slipstream", "Slipstream", "SLP", "ripline", [
    ["Cruz Ito", 5, 82, 73, 85, 79],
    ["Aven Young", 10, 91, 68, 78, 71],
    ["Kai Sato", 16, 86, 76, 78, 74],
    ["Theo King", 25, 73, 79, 71, 83],
    ["Emil Rojas", 44, 57, 86, 62, 84],
    ["Rafi Dunn", 12, 73, 83, 83, 74],
    ["Sol Park", 19, 78, 74, 75, 83],
  ]),
  club("highrail", "Highrail", "HRL", "upshift", [
    ["Ames Ward", 1, 74, 81, 86, 78],
    ["Pax Flores", 8, 82, 83, 78, 75],
    ["Dev Patel", 20, 75, 86, 78, 81],
    ["Ivo Garner", 27, 65, 90, 68, 86],
    ["Cal Knox", 35, 50, 92, 60, 88],
    ["Andre Marr", 6, 81, 73, 83, 73],
    ["Leon West", 23, 73, 88, 72, 76],
  ]),
  club("upshift", "Upshift", "UPS", "highrail", [
    ["Antoine Cho", 2, 78, 74, 93, 80],
    ["Mars Avery", 9, 85, 71, 87, 77],
    ["Finn Soto", 17, 76, 77, 86, 86],
    ["Noor Black", 28, 69, 81, 75, 86],
    ["Quin Decker", 42, 53, 85, 65, 88],
    ["Rio True", 4, 74, 76, 91, 75],
    ["Dante Cruz", 21, 78, 80, 74, 78],
  ]),
]);

export const CITY_TEAMS = cityLeague(TEAMS);
const CLUBS = new Map(CITY_TEAMS.map((team) => [team.id, team]));
const originalMarkets = TEAMS.map((team) => CLUBS.get(team.id));
export const franchiseTeams = (career) =>
  career.league === "cities" ? CITY_TEAMS : originalMarkets;
const seasonLength = (career) => (career.league === "cities" ? 10 : 5);
const stages = new Set(["regular", "quarterfinal", "semifinal", "final", "offseason"]);
const outcomeNames = new Set([
  "champion",
  "runner-up",
  "semifinalist",
  "quarterfinalist",
  "missed playoffs",
]);
const unsigned = (value) => Number.isInteger(value) && value >= 0 && value <= 0xffffffff;

// Stable across page loads. A fixture always consumes the same random sequence.
function hash(...parts) {
  let value = 2166136261;
  for (const letter of parts.join(":")) value = Math.imul(value ^ letter.charCodeAt(0), 16777619);
  return value >>> 0;
}

function randomStream(seed) {
  let cursor = seed;
  return () => {
    cursor = (cursor + 0x6d2b79f5) >>> 0;
    let t = Math.imul(cursor ^ (cursor >>> 15), cursor | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function scheduleFor(career) {
  const random = randomStream(hash(career.seed, career.season, "fixture-order"));
  function shuffle(items) {
    for (let i = items.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [items[i], items[j]] = [items[j], items[i]];
    }
    return items;
  }
  let ring;
  if (career.league === "cities") {
    const pairs = shuffle(
      CITY_TEAMS.filter((team) => team.id < team.rivalId).map((team) =>
        random() < 0.5 ? [team.id, team.rivalId] : [team.rivalId, team.id],
      ),
    );
    ring = [...pairs.map(([left]) => left), ...pairs.map(([, right]) => right).reverse()];
  } else {
    ring = shuffle(TEAMS.map((team) => team.id));
  }
  const schedule = [];
  for (let round = 0; round < seasonLength(career); round++) {
    const games = [];
    for (let i = 0; i < ring.length / 2; i++) games.push([ring[i], ring[ring.length - 1 - i]]);
    schedule.push(games);
    ring.splice(1, 0, ring.pop());
  }
  return schedule;
}

export function seasonSchedule(career) {
  return scheduleFor(career).map((round, index) => {
    const pair = round.find((game) => game.includes(career.teamId));
    const opponentId = pair.find((id) => id !== career.teamId);
    const game = career.games.find(
      (g) =>
        g.stage === "regular" &&
        g.round === index &&
        pair.includes(g.homeId) &&
        pair.includes(g.awayId),
    );
    return {
      opponentId,
      score: game
        ? game.homeId === career.teamId
          ? [game.homeScore, game.awayScore]
          : [game.awayScore, game.homeScore]
        : null,
      upNext: career.stage === "regular" && index === career.round,
    };
  });
}

export function createCityFranchise(teamId = CITY_TEAMS[0].id, seed) {
  return createFranchise(teamId, seed, "cities");
}

export function createFranchise(teamId = TEAMS[0].id, seed, league) {
  const team = CLUBS.get(teamId);
  if (!team) throw new RangeError("Unknown franchise team.");
  const careerSeed = unsigned(seed) ? seed : Math.floor(Math.random() * 4294967296);
  return {
    version: 2,
    ...(league === "cities" || !originalMarkets.includes(team)
      ? { league: "cities", semifinalists: [] }
      : {}),
    revision: 0,
    teamId,
    seed: careerSeed,
    season: 1,
    stage: "regular",
    round: 0,
    funds: TRAINING_COST,
    rotation: team.players.map((player) => player.id),
    upgrades: {},
    games: [],
    playoffSeeds: [],
    finalists: [],
    history: [],
    honors: [],
  };
}

export function getTeam(career, teamId = career.teamId) {
  const base = CLUBS.get(teamId);
  if (!base || teamId !== career.teamId) return base;
  const players = career.rotation.map((id) => {
    const player = { ...base.players.find((p) => p.id === id) };
    const upgrades = career.upgrades[id] || {};
    for (const stat of ATTRIBUTES)
      player[stat] = Math.min(MAX_RATING, player[stat] + (upgrades[stat] || 0));
    return player;
  });
  return { ...base, players };
}

export function rotatePlayer(career, starterId, benchId) {
  const active = career.rotation.indexOf(starterId);
  const reserve = career.rotation.indexOf(benchId);
  if (active < 0 || active >= 5 || reserve < 5) return career;
  const rotation = career.rotation.slice();
  [rotation[active], rotation[reserve]] = [rotation[reserve], rotation[active]];
  return { ...career, revision: career.revision + 1, rotation };
}

export function trainPlayer(career, playerId, stat) {
  if (career.funds < TRAINING_COST || !ATTRIBUTES.includes(stat)) return career;
  const player = getTeam(career).players.find((p) => p.id === playerId);
  if (!player || player[stat] >= MAX_RATING) return career;
  const existing = career.upgrades[playerId] || {};
  const growth = Math.min(3, MAX_RATING - player[stat]);
  const next = { ...existing, [stat]: (existing[stat] || 0) + growth };
  return {
    ...career,
    revision: career.revision + 1,
    funds: career.funds - TRAINING_COST,
    upgrades: { ...career.upgrades, [playerId]: next },
  };
}

export function getStandings(career) {
  const table = new Map(
    franchiseTeams(career).map((team) => [
      team.id,
      {
        rank: 0,
        teamId: team.id,
        wins: 0,
        losses: 0,
        pointsFor: 0,
        pointsAgainst: 0,
        differential: 0,
      },
    ]),
  );
  for (const game of career.games) {
    if (game.stage !== "regular") continue;
    const home = table.get(game.homeId),
      away = table.get(game.awayId);
    home.pointsFor += game.homeScore;
    home.pointsAgainst += game.awayScore;
    away.pointsFor += game.awayScore;
    away.pointsAgainst += game.homeScore;
    if (game.homeScore > game.awayScore) {
      home.wins++;
      away.losses++;
    } else {
      home.losses++;
      away.wins++;
    }
  }
  const rows = Array.from(table.values());
  for (const row of rows) row.differential = row.pointsFor - row.pointsAgainst;
  rows.sort(
    (a, b) =>
      b.wins - a.wins ||
      b.differential - a.differential ||
      b.pointsFor - a.pointsFor ||
      clubSeedKey(a.teamId).localeCompare(clubSeedKey(b.teamId)),
  );
  return rows.map((row, i) => ({ ...row, rank: i + 1 }));
}

export function playoffPairings(career, stage) {
  const seeds = career.playoffSeeds;
  if (stage === "quarterfinal" && seeds.length === 8) {
    return [
      [seeds[0], seeds[7]],
      [seeds[3], seeds[4]],
      [seeds[1], seeds[6]],
      [seeds[2], seeds[5]],
    ];
  }
  if (stage === "semifinal" && seeds.length === 4)
    return [
      [seeds[0], seeds[3]],
      [seeds[1], seeds[2]],
    ];
  if (stage === "semifinal" && career.semifinalists?.length === 4) {
    const [a, b, c, d] = career.semifinalists;
    return [
      [a, b],
      [c, d],
    ];
  }
  if (stage === "final" && career.finalists.length === 2) return [career.finalists];
  return [];
}

function fixtureId(career, stage, round, homeId, awayId) {
  return [career.teamId, career.seed, career.season, stage, round, ...[homeId, awayId].sort()].join(
    "-",
  );
}

export function rivalryRecord(career, opponentId) {
  if (CLUBS.get(career.teamId)?.rivalId !== opponentId) return null;
  const meetings = career.history.filter((entry) => entry.opponentId === opponentId);
  const wins = meetings.filter((game) => game.won).length;
  return {
    wins,
    losses: meetings.length - wins,
    last: meetings.at(-1) ?? null,
  };
}

export const franchiseFixtureSeed = (id) => hash(fixtureSeedKey(id), "tip");

export function nextFixture(career) {
  if (career.stage === "offseason") return null;
  let pairs, roundLabel;
  if (career.stage === "regular") {
    pairs = scheduleFor(career)[career.round];
    roundLabel = "Game " + (career.round + 1) + " of " + seasonLength(career);
  } else {
    pairs = playoffPairings(career, career.stage);
    roundLabel = "League " + career.stage;
  }
  const opponent = pairs
    .find((pair) => pair.includes(career.teamId))
    ?.find((id) => id !== career.teamId);
  if (!opponent) return null;
  const id = fixtureId(career, career.stage, career.round, career.teamId, opponent);
  return {
    id,
    seed: franchiseFixtureSeed(id),
    stage: career.stage,
    roundLabel,
    rivalry:
      CLUBS.get(career.teamId).rivalId === opponent ? CLUBS.get(career.teamId).rivalry : null,
    home: getTeam(career),
    away: getTeam(career, opponent),
  };
}

function simulate(career, stage, round, homeId, awayId) {
  const id = fixtureId(career, stage, round, homeId, awayId);
  const random = randomStream(hash(fixtureSeedKey(id), "cpu"));
  const strength = (team) =>
    team.players
      .slice(0, 5)
      .reduce(
        (total, p) => total + p.shoot * 0.3 + p.finish * 0.3 + p.defense * 0.3 + p.speed * 0.1,
        0,
      ) / 5;
  const edge = (strength(getTeam(career, homeId)) - strength(getTeam(career, awayId))) / 220;
  const possessions = 17 + Math.floor(random() * 8);
  let homeScore = 0,
    awayScore = 0;
  for (let i = 0; i < possessions; i++) {
    if (random() < 0.54 + edge) homeScore += random() < 0.29 ? 3 : 2;
    if (random() < 0.54 - edge) awayScore += random() < 0.29 ? 3 : 2;
  }
  if (homeScore === awayScore) {
    if (random() < 0.5 + edge) homeScore += 2;
    else awayScore += 2;
  }
  return { id, stage, round, homeId, awayId, homeScore, awayScore };
}

const winnerOf = (game) => (game.homeScore > game.awayScore ? game.homeId : game.awayId);

function closeSeason(career, result, championId) {
  const user = getStandings(career).find((row) => row.teamId === career.teamId);
  const honor = {
    season: career.season,
    result,
    championId,
    wins: user.wins,
    losses: user.losses,
    rank: user.rank,
  };
  return {
    ...career,
    stage: "offseason",
    funds: career.funds + (result === "champion" ? 3 : 0),
    honors: [...career.honors, honor],
  };
}

function advanceBracket(career, userGame = null) {
  const games = playoffPairings(career, career.stage).map(([home, away]) =>
    userGame && (home === career.teamId || away === career.teamId)
      ? userGame
      : simulate(career, career.stage, career.round, home, away),
  );
  const winners = games.map(winnerOf);
  // The original four-seed format placed the player's semifinal first.
  if (career.league !== "cities" && userGame && games[1] === userGame) winners.reverse();
  const next = {
    ...career,
    games: [...career.games, ...games.filter((game) => game !== userGame)],
  };
  if (career.stage === "quarterfinal")
    return { ...next, stage: "semifinal", semifinalists: winners };
  if (career.stage === "semifinal") return { ...next, stage: "final", finalists: winners };
  return next;
}

function simulateFinish(career, finish) {
  let next = career;
  while (next.stage !== "final") next = advanceBracket(next);
  next = advanceBracket(next);
  return closeSeason(next, finish, winnerOf(next.games.at(-1)));
}

function enterPlayoffs(career) {
  const city = career.league === "cities";
  const playoffSeeds = getStandings(career)
    .slice(0, city ? 8 : 4)
    .map((row) => row.teamId);
  const next = {
    ...career,
    playoffSeeds,
    stage: city ? "quarterfinal" : "semifinal",
  };
  return playoffSeeds.includes(career.teamId) ? next : simulateFinish(next, "missed playoffs");
}

function validScores(home, away) {
  return (
    Number.isSafeInteger(home) &&
    Number.isSafeInteger(away) &&
    home >= 0 &&
    away >= 0 &&
    home <= 9999 &&
    away <= 9999 &&
    home !== away
  );
}

export function recordResult(career, id, result) {
  if (!result || !validScores(result.homeScore, result.awayScore)) return career;
  const fixture = nextFixture(career);
  if (!fixture || fixture.id !== id) return career;
  const { homeScore, awayScore } = result;
  const { stage, round, season, teamId } = career;
  const game = {
    id,
    stage,
    round,
    homeId: teamId,
    awayId: fixture.away.id,
    homeScore,
    awayScore,
  };
  const won = homeScore > awayScore;
  const entry = {
    id,
    stage,
    season,
    opponentId: fixture.away.id,
    homeScore,
    awayScore,
    won,
  };
  let next = {
    ...career,
    revision: career.revision + 1,
    games: [...career.games, game],
    history: [...career.history, entry],
    funds: career.funds + 1 + Number(won),
  };
  if (stage === "regular") {
    const otherGames = scheduleFor(career)
      [round].filter((pair) => !pair.includes(teamId))
      .map(([home, away]) => simulate(career, stage, round, home, away));
    next = { ...next, games: [...next.games, ...otherGames], round: round + 1 };
    return next.round === seasonLength(career) ? enterPlayoffs(next) : next;
  }
  if (stage !== "final") {
    next = advanceBracket(next, game);
    return won
      ? next
      : simulateFinish(next, stage === "quarterfinal" ? "quarterfinalist" : "semifinalist");
  }
  return closeSeason(next, won ? "champion" : "runner-up", winnerOf(game));
}

export function startNextSeason(career) {
  if (career.stage !== "offseason") return career;
  return {
    ...career,
    revision: career.revision + 1,
    season: career.season + 1,
    league: "cities",
    semifinalists: [],
    stage: "regular",
    round: 0,
    playoffSeeds: [],
    finalists: [],
    games: [],
  };
}

const object = (data) => data !== null && typeof data === "object" && !Array.isArray(data);
const safeCount = (value) => Number.isSafeInteger(value) && value >= 0;

function validSave(career) {
  if (
    !object(career) ||
    career.version !== 2 ||
    (career.league !== undefined && career.league !== "cities") ||
    !franchiseTeams(career).some((team) => team.id === career.teamId) ||
    !stages.has(career.stage) ||
    !safeCount(career.revision) ||
    !unsigned(career.seed) ||
    !safeCount(career.funds) ||
    !safeCount(career.season) ||
    career.season < 1 ||
    !safeCount(career.round) ||
    career.round > seasonLength(career) ||
    (career.stage === "regular") !== career.round < seasonLength(career)
  )
    return false;
  const eligible = new Set(franchiseTeams(career).map((team) => team.id));
  const ids = CLUBS.get(career.teamId).players.map((p) => p.id);
  if (
    !Array.isArray(career.rotation) ||
    career.rotation.length !== ids.length ||
    new Set(career.rotation).size !== ids.length ||
    !career.rotation.every((id) => ids.includes(id)) ||
    !object(career.upgrades)
  )
    return false;
  for (const [id, values] of Object.entries(career.upgrades)) {
    if (
      !ids.includes(id) ||
      !object(values) ||
      !Object.entries(values).every(
        ([key, value]) => ATTRIBUTES.includes(key) && safeCount(value) && value <= MAX_RATING,
      )
    )
      return false;
  }
  if (
    !Array.isArray(career.games) ||
    !career.games.every(
      (g) =>
        object(g) &&
        stages.has(g.stage) &&
        g.stage !== "offseason" &&
        (g.stage !== "quarterfinal" || career.league === "cities") &&
        typeof g.id === "string" &&
        eligible.has(g.homeId) &&
        eligible.has(g.awayId) &&
        g.homeId !== g.awayId &&
        safeCount(g.round) &&
        g.round <= seasonLength(career) &&
        validScores(g.homeScore, g.awayScore),
    )
  )
    return false;
  if (
    new Set(career.games.map((game) => game.id)).size !== career.games.length ||
    career.games.filter((g) => g.stage === "regular").length !== (career.round * eligible.size) / 2
  )
    return false;
  const teamList = (list, length) =>
    Array.isArray(list) &&
    list.length === length &&
    new Set(list).size === length &&
    list.every((id) => eligible.has(id));
  if (
    !teamList(
      career.playoffSeeds,
      career.round < seasonLength(career) ? 0 : career.league === "cities" ? 8 : 4,
    ) ||
    !teamList(career.finalists, ["final", "offseason"].includes(career.stage) ? 2 : 0)
  )
    return false;
  if (
    career.league === "cities" &&
    !teamList(
      career.semifinalists,
      ["semifinal", "final", "offseason"].includes(career.stage) ? 4 : 0,
    )
  )
    return false;
  if (
    career.stage === "quarterfinal" &&
    (career.league !== "cities" || !career.playoffSeeds.includes(career.teamId))
  )
    return false;
  if (
    career.stage === "semifinal" &&
    !(career.semifinalists ?? career.playoffSeeds).includes(career.teamId)
  )
    return false;
  if (career.stage === "final" && !career.finalists.includes(career.teamId)) return false;
  if (
    !Array.isArray(career.history) ||
    !career.history.every(
      (entry) =>
        object(entry) &&
        typeof entry.id === "string" &&
        safeCount(entry.season) &&
        entry.season >= 1 &&
        entry.season <= career.season &&
        CLUBS.has(entry.opponentId) &&
        stages.has(entry.stage) &&
        entry.stage !== "offseason" &&
        validScores(entry.homeScore, entry.awayScore) &&
        entry.won === entry.homeScore > entry.awayScore,
    )
  )
    return false;
  return (
    Array.isArray(career.honors) &&
    career.honors.length === career.season - (career.stage === "offseason" ? 0 : 1) &&
    career.honors.every(
      (honor, i) =>
        object(honor) &&
        honor.season === i + 1 &&
        outcomeNames.has(honor.result) &&
        CLUBS.has(honor.championId) &&
        safeCount(honor.rank) &&
        honor.rank >= 1 &&
        honor.rank <= (honor.wins + honor.losses === 5 ? TEAMS.length : CITY_TEAMS.length) &&
        safeCount(honor.wins) &&
        safeCount(honor.losses) &&
        [5, seasonLength(career)].includes(honor.wins + honor.losses),
    )
  );
}

function readSlot(storage, raw = storage.getItem(FRANCHISE_SAVE_KEY)) {
  if (raw === EMPTY_SLOT) return null;
  let career = safelyRead(raw);
  for (const key of olderSlots) {
    if (career) break;
    career = safelyRead(storage.getItem(key));
  }
  return career;
}

export function franchiseWasDeleted(storage) {
  try {
    return storage.getItem(FRANCHISE_SAVE_KEY) === EMPTY_SLOT;
  } catch {
    return false;
  }
}

export function loadFranchise(storage) {
  try {
    // Older open tabs can keep writing their slot without overwriting this
    // release's progress. Until the first modern write, see their latest save.
    return readSlot(storage);
  } catch {
    return null;
  }
}

export function saveFranchise(storage, career, { sessionOnly = false } = {}) {
  try {
    if (!validSave(career)) return false;
    const raw = storage.getItem(FRANCHISE_SAVE_KEY);
    if (raw === EMPTY_SLOT && !sessionOnly) return false;
    const serialized = JSON.stringify(career);
    if (raw === serialized) return true;
    const earlier = readSlot(storage, raw);
    // The single slot belongs to the first club created on this device.
    // Reject another tab's new career or conflicting write to the same revision.
    if (
      earlier &&
      (earlier.teamId !== career.teamId ||
        earlier.seed !== career.seed ||
        (earlier.revision >= career.revision && JSON.stringify(earlier) !== serialized))
    )
      return false;
    storage.setItem(FRANCHISE_SAVE_KEY, serialized);
    return true;
  } catch {
    return false;
  }
}

// Keep the prior club playable until its replacement has actually been saved.
// Old tabs keep a different club/seed, which saveFranchise refuses to overwrite.
export function replaceFranchise(storage, previous, next) {
  if (!validSave(next) || next.revision !== 0 || next.seed === previous?.seed) return "stale";
  try {
    const latest = readSlot(storage);
    if (JSON.stringify(latest) !== JSON.stringify(previous ?? null)) return "stale";
    storage.setItem(FRANCHISE_SAVE_KEY, JSON.stringify(next));
    return "saved";
  } catch {
    return "unavailable";
  }
}

export function deleteFranchise(storage, selected) {
  if (!selected) return "stale";
  try {
    const raw = storage.getItem(FRANCHISE_SAVE_KEY);
    if (raw === EMPTY_SLOT) return "deleted";
    const latest = readSlot(storage, raw);
    if (!latest || latest.teamId !== selected.teamId || latest.seed !== selected.seed ||
        latest.revision > selected.revision ||
        (latest.revision === selected.revision && JSON.stringify(latest) !== JSON.stringify(selected)))
      return "stale";
    storage.setItem(FRANCHISE_SAVE_KEY, EMPTY_SLOT);
  } catch {
    return "unavailable";
  }
  for (const key of olderSlots) {
    try {
      storage.removeItem(key);
    } catch {
      // The authoritative empty slot already prevents fallback to this copy.
    }
  }
  return "deleted";
}

function safelyRead(raw) {
  if (!raw) return null;
  try {
    const value = migrateFranchiseV1(JSON.parse(raw));
    return validSave(value) ? value : null;
  } catch {
    return null;
  }
}
