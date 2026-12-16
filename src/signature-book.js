import { HIGHLIGHTS } from "./highlights.js";

// Each signature has its own key so separate games can discover different
// moves concurrently. The in-memory set also works in a private file session.
export function createSignatureBook(storage) {
  const seen = new Set();
  const has = (id) => {
    if (!Object.hasOwn(HIGHLIGHTS, id)) return false;
    if (!seen.has(id)) {
      try {
        if (storage?.getItem("rimwake.signature." + id) === "1") seen.add(id);
      } catch {
        /* Private browsing can disable persistence. */
      }
    }
    return seen.has(id);
  };
  function record(score, lockedPlayerId) {
    if (
      score.type !== "score" ||
      score.team !== 0 ||
      (lockedPlayerId && score.playerId !== lockedPlayerId)
    )
      return [];
    const earned = [];
    for (const id of [score.highlight, score.celebration]) {
      if (typeof id !== "string" || !Object.hasOwn(HIGHLIGHTS, id) || has(id)) continue;
      seen.add(id);
      earned.push(id);
      try {
        storage?.setItem("rimwake.signature." + id, "1");
      } catch {
        /* Keep the session unlock. */
      }
    }
    return earned;
  }
  return { has, record };
}
