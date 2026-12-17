// Only game inputs, fixture identity and on-court ratings leave the device.
// The service rebuilds the court and computes the box score itself.
import { MATCH_RULES } from "./checkpoint.js";
const ratings = (player) => [player.shoot, player.finish, player.speed, player.defense];

export function rankedFixture(game, rules = MATCH_RULES) {
  const difficulty = game.difficulty;
  // Existing v9 tickets predate the rules field. Keep their serialized
  // descriptors identical so a retry can recover the same issued ticket.
  const version = rules === 9 ? {} : { rules };
  if (game.type === "daily") {
    return { id: game.receiptId, day: game.dateKey, difficulty, ...version };
  }
  if (game.type === "playerGame") {
    return {
      id: game.id,
      difficulty,
      home: game.home.id,
      ratings: ratings(game.home.players[0]),
      gameWinner: game.careerPerks?.gameWinner === true,
      catchAndShoot: game.careerPerks?.catchAndShoot === true,
      ...version,
    };
  }
  if (game.type === "career") {
    return {
      id: game.id,
      difficulty,
      starters: game.home.players.slice(0, 5).map((player) => [player.id, ...ratings(player)]),
      ...version,
    };
  }
  return null;
}

const difficultyFactor = { easy: 1, medium: 1.25, hard: 1.5 };

export function comebackAward(state, difficulty) {
  const margin = state.score[0] - state.score[1];
  const { assists, steals, blocks, turnovers } = state.teamStats[0];
  const stops = steals + blocks;
  const base = margin > 0 ? 18 + 2 * Math.min(14, margin) : Math.max(3, 14 + margin);
  const multiplier = difficultyFactor[difficulty] ?? difficultyFactor.medium;
  const playBonus = 2 * Math.min(3, assists) + Math.min(3, stops) - Math.min(3, turnovers);
  return {
    margin,
    base,
    assists,
    stops,
    turnovers,
    multiplier,
    xp: Math.round(multiplier * Math.max(1, base + playBonus)),
  };
}
