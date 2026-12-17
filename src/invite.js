import { challengeUrl } from "./challenge.js";
import { DIFFICULTIES, normalizeDifficulty } from "./engine.js";

// The opening score is always 74–77. An invitation carries a friend's
// self-reported final, which is compared locally by the home team's margin.
function isFinal(score) {
  return (
    Array.isArray(score) &&
    score.length === 2 &&
    score.every(
      (points, index) => Number.isInteger(points) && points >= [74, 77][index] && points <= 9999,
    ) &&
    score[0] !== score[1]
  );
}

function validMode(mode) {
  return typeof mode === "string" && Object.hasOwn(DIFFICULTIES, mode);
}

export function readChallengeDifficulty(href) {
  const modes = new URL(href).searchParams.getAll("difficulty");
  return modes.length === 1 ? normalizeDifficulty(modes[0]) : "medium";
}

// Older installations stored one final per date. Retain that entry in Medium
// when the first result from another difficulty is written.
export function dailyBest(records, day, difficulty) {
  const entry = records[day];
  const mode = normalizeDifficulty(difficulty);
  const final = entry?.[mode] ?? (mode === "medium" ? entry : null);
  return isFinal([final?.home, final?.away]) ? { home: final.home, away: final.away } : null;
}

// A completed fourth quarter always has a winner, including after overtime.
export function nextMarginGoal(best) {
  if (!best) return "Win the comeback";
  const margin = best.home - best.away;
  if (margin > 0) return "Win by " + (margin + 1) + " or more";
  if (margin < -1) return "Finish within " + (-margin - 1) + " or win";
  return "Win the comeback";
}

export function recordDailyFinish(records, day, difficulty, score) {
  if (!isFinal(score)) return records;
  const mode = normalizeDifficulty(difficulty);
  const previous = dailyBest(records, day, mode);
  if (previous && score[0] - score[1] <= previous.home - previous.away) return records;
  const byMode = {};
  for (const tier of Object.keys(DIFFICULTIES)) {
    const best = dailyBest(records, day, tier);
    if (best) byMode[tier] = best;
  }
  byMode[mode] = { home: score[0], away: score[1] };
  const next = { ...records, [day]: byMode };
  return Object.fromEntries(
    Object.keys(next)
      .sort()
      .slice(-40)
      .map((date) => [date, next[date]]),
  );
}

export function readChallengeTarget(locationHref, dateKey) {
  if (typeof dateKey !== "string") return null;
  try {
    const url = new URL(locationHref);
    const modes = url.searchParams.getAll("difficulty");
    if (modes.length > 1 || (modes.length && !validMode(modes[0]))) return null;
    const dates = url.searchParams.getAll("clutch");
    const targets = url.searchParams.getAll("beat");
    if (dates.length !== 1 || dates[0] !== dateKey || targets.length !== 1) return null;
    challengeUrl(dateKey, url.href); // Validate the calendar date with the fixture's own rules.
    if (!/^[1-9]\d{1,3}-[1-9]\d{1,3}$/.test(targets[0])) return null;
    const score = targets[0].split("-").map(Number);
    return isFinal(score) ? score : null;
  } catch {
    return null;
  }
}

export function compareFinish(score, target) {
  if (!isFinal(score) || !isFinal(target)) return null;
  const difference = score[0] - score[1] - (target[0] - target[1]);
  const outcome = difference === 0 ? "tied" : difference > 0 ? "beat" : "behind";
  return { difference, outcome };
}

export function inviteUrl(dateKey, locationHref, score, difficulty) {
  let origin = new URL(locationHref);
  if (["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname))
    origin = new URL("https://rimwake.adivsanklapur.workers.dev/");
  else if (origin.protocol === "file:")
    origin = new URL("https://adiseshvsanklapur.github.io/after-timeout/");
  origin.search = "";
  const url = new URL(challengeUrl(dateKey, origin.href));
  if (score != null) {
    if (!isFinal(score)) throw new RangeError("A challenge target needs a complete daily final.");
    url.searchParams.set("beat", score.join("-"));
  }
  if (difficulty != null) {
    if (!validMode(difficulty)) throw new RangeError("Choose a valid challenge difficulty.");
    url.searchParams.set("difficulty", difficulty);
  }
  return url.href;
}

// Invoke inside a button's click handler. The native sheet requires the
// original gesture and cancellation should leave the clipboard alone.
export async function shareChallenge(
  { dateKey, score, difficulty, locationHref = globalThis.location.href },
  nav = globalThis.navigator,
) {
  const url = inviteUrl(dateKey, locationHref, score, difficulty);
  const payload = {
    title: "Rimwake · Daily comeback",
    text: score
      ? `I finished ${score[0]}–${score[1]} in Rimwake. Can you beat my margin from the same opening possession?`
      : "Down three. Forty-five seconds left. Play the same fourth quarter in Rimwake.",
    url,
  };
  return deliverShare(payload, url, nav);
}

export async function deliverShare(payload, clipboardText, nav) {
  const { url } = payload;
  try {
    if (typeof nav?.share === "function" && (!nav.canShare || nav.canShare(payload))) {
      await nav.share(payload);
      return { status: "shared", url };
    }
  } catch (error) {
    if (error?.name === "AbortError") return { status: "cancelled", url };
  }
  try {
    await nav.clipboard.writeText(clipboardText);
    return { status: "copied", url };
  } catch {
    return { status: "manual", url };
  }
}
