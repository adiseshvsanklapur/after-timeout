// Versions 0.1–0.3 seeded their schedules and saved their rosters using these
// identifiers. Keep translation at the storage and seeded-fixture boundaries.
const clubs = new Map([
  ["davis", "backspin"],
  ["oakland", "crosscut"],
  ["fresno", "ripline"],
  ["monterey", "slipstream"],
  ["sacramento", "highrail"],
  ["longbeach", "upshift"],
]);
const seedKeys = new Map([...clubs].map(([key, id]) => [id, key]));

export const canonicalClubId = (id) => clubs.get(id) ?? id;
export const clubSeedKey = (id) => seedKeys.get(id) ?? id;

function translateFixture(id, translate) {
  if (typeof id !== "string") return id;
  const parts = id.split("-");
  if (parts.length !== 7) return id;
  const [club, seed, season, stage, round, first, second] = parts;
  return [
    translate(club),
    seed,
    season,
    stage,
    round,
    ...[translate(first), translate(second)].sort(),
  ].join("-");
}

export const canonicalFixtureId = (id) => translateFixture(id, canonicalClubId);
export const fixtureSeedKey = (id) => translateFixture(id, clubSeedKey);

export function migrateFranchiseV1(saved) {
  if (saved?.version !== 1) return saved;
  // Player IDs always used the stable jersey number as their suffix. Fixture
  // IDs also embed the career club and both competing clubs in sorted order.
  const playerId = (id) => id.replace(/^[^-]+/, canonicalClubId);
  return {
    ...saved,
    version: 2,
    teamId: canonicalClubId(saved.teamId),
    rotation: saved.rotation.map(playerId),
    upgrades: Object.fromEntries(
      Object.entries(saved.upgrades).map(([id, stats]) => [playerId(id), stats]),
    ),
    games: saved.games.map((game) => ({
      ...game,
      id: canonicalFixtureId(game.id),
      homeId: canonicalClubId(game.homeId),
      awayId: canonicalClubId(game.awayId),
    })),
    playoffSeeds: saved.playoffSeeds.map(canonicalClubId),
    finalists: saved.finalists.map(canonicalClubId),
    history: saved.history.map((entry) => ({
      ...entry,
      id: canonicalFixtureId(entry.id),
      opponentId: canonicalClubId(entry.opponentId),
    })),
    honors: saved.honors.map((entry) => ({
      ...entry,
      championId: canonicalClubId(entry.championId),
    })),
  };
}
