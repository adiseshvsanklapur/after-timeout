import { rankedFixture } from "./ranked.js";
import { MATCH_RULES } from "./checkpoint.js";

const modes = { daily: "comeback", playerGame: "career", career: "franchise" };

// Start a ticket alongside the game. A slow or unavailable service must never hold tipoff.
export function trackRankedMatch(world, fixture, tape, today) {
  const kind = modes[fixture.type];
  if (!kind) return null;
  let note;
  if (world.rankedPlayUrl?.(kind)) note = "Local result saved. Open the leaderboard to play ranked online.";
  if (kind === "comeback" && fixture.dateKey !== today) note = "Practice game · archived challenge.";
  if (tape.v !== MATCH_RULES || tape.heaveFrom !== 0) note = "This saved game uses an earlier ruleset.";
  const ticket = note ? null : (async () => {
    try {
      await world.ready();
      if (world.configured) {
        const result = await world.startMatch(kind, rankedFixture(fixture));
        if (result.rules === MATCH_RULES) return result;
      }
    } catch {
      // The local game can still award XP and advance the season.
    }
    return null;
  })();
  return { kind, ticket, note, tape };
}

export async function postRankedMatch(world, match, status) {
  if (match.note) return status(match.note);
  status("Checking your result…");
  const ticket = await match.ticket;
  if (!ticket) return status("Unranked · Couldn’t connect to standings at tipoff.");
  // A leaderboard visit can settle the queued ticket while the initial
  // response is still pending. Display a confirmed receipt only once.
  let settled = false;
  function showReceipt(result, error) {
    if (settled) return;
    if (!result?.self) {
      status(error?.message || "This result could not be ranked.");
      settled = true;
      return;
    }
    const { self, gained } = result;
    const place = "Ranked #" + self.rank;
    if (match.kind === "career") {
      status(place + " worldwide · " + self.xp + " verified career XP");
    } else {
      const unit = match.kind === "comeback" ? "Comeback XP" : gained === 1 ? "league point" : "league points";
      status("+" + gained + " " + unit + " · " + place + " · " + self.xp + " total");
    }
    settled = true;
  }
  try {
    const { tick, changes } = match.tape;
    showReceipt(await world.finishMatch(ticket.id, { tick, changes }, showReceipt));
  } catch (error) {
    if (settled) return;
    if (!error.status || error.status >= 500 || error.status === 429 || error.code === "TOO_EARLY")
      status("Saved for submission. Open the leaderboard when connected.");
    else status(error.message || "This result could not be ranked.");
  }
}
