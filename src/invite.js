import { challengeUrl } from "./challenge.js";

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

export function readChallengeTarget(locationHref, dateKey) {
  if (typeof dateKey !== "string") return null;
  try {
    const url = new URL(locationHref);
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

export function inviteUrl(dateKey, locationHref, score) {
  let origin = new URL(locationHref);
  if (origin.protocol === "file:")
    origin = new URL("https://adiseshvsanklapur.github.io/after-timeout/");
  origin.search = "";
  const url = new URL(challengeUrl(dateKey, origin.href));
  if (score != null) {
    if (!isFinal(score)) throw new RangeError("A challenge target needs a complete daily final.");
    url.searchParams.set("beat", score.join("-"));
  }
  return url.href;
}

// Invoke inside a button's click handler. The native sheet requires the
// original gesture and cancellation should leave the clipboard alone.
export async function shareChallenge(
  { dateKey, score, locationHref = globalThis.location.href },
  nav = globalThis.navigator,
) {
  const url = inviteUrl(dateKey, locationHref, score);
  const payload = {
    title: "Rimwake · Daily comeback",
    text: score
      ? `I finished ${score[0]}–${score[1]} in Rimwake. Can you beat my margin from the same opening possession?`
      : "Down three. Forty-five seconds left. Play the same fourth quarter in Rimwake.",
    url,
  };
  try {
    if (typeof nav?.share === "function" && (!nav.canShare || nav.canShare(payload))) {
      await nav.share(payload);
      return { status: "shared", url };
    }
  } catch (error) {
    if (error?.name === "AbortError") return { status: "cancelled", url };
  }
  try {
    await nav.clipboard.writeText(url);
    return { status: "copied", url };
  } catch {
    return { status: "manual", url };
  }
}
