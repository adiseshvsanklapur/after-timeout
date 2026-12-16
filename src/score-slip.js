import { gradeRivalsShot } from "./rivals.js";
import { deliverShare } from "./invite.js";

const dayLength = 86400000;
function validDay(day) {
  if (typeof day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const ms = Date.parse(day);
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === day;
}
export function dailyTarget(best) {
  if (!best || best.makes === 0) return "Make your first shot";
  if (best.makes < 5) return "Make " + (best.makes + 1) + " of five";
  if (best.precision >= 500) return "Perfect course · 500/500";
  return (
    "Go five for five with " +
    Math.min(500, Math.floor(best.precision / 25) * 25 + 25) +
    " precision"
  );
}

export function dailySlip(day, shots, href) {
  if (!validDay(day) || !Array.isArray(shots) || shots.length !== 5)
    throw new RangeError("Finish all five shots first.");
  const grades = shots.map((s, i) => gradeRivalsShot(day, i, s));
  if (grades.some((grade) => !grade)) throw new RangeError("Choose a completed course.");
  const makes = grades.filter((g) => g.made).length;
  const precision = grades.reduce((n, g) => n + g.precision, 0);
  let url = new URL(href);
  if (!["https:", "http:"].includes(url.protocol))
    url = new URL("https://rimwake.adivsanklapur.workers.dev/");
  url.hash = url.search = "";
  url.searchParams.set("mode", "rivals");
  url.searchParams.set("day", day);
  url.searchParams.set("score", makes + "-" + precision);
  const text =
    "Rimwake Daily Five · " +
    day +
    "\n" +
    grades.map((g) => (g.made ? "●" : "○")).join(" ") +
    "\n" +
    makes +
    "/5 · " +
    precision +
    " precision. Take the same five shots.";
  return { title: "Rimwake · Daily Five", text, url: url.href };
}
export function readSlipTarget(params, day) {
  const values = params.getAll("score");
  if (
    !validDay(day) ||
    params.getAll("day").length !== 1 ||
    params.get("day") !== day ||
    values.length !== 1 ||
    !/^[0-5]-(0|[1-9]\d{0,2})$/.test(values[0])
  )
    return null;
  const [makes, precision] = values[0].split("-").map(Number);
  return precision <= makes * 100 ? { day, makes, precision } : null;
}
export function shareSlip(slip, nav = globalThis.navigator) {
  return deliverShare(slip, slip.text + "\n" + slip.url, nav);
}

// Seven bounded slots distinguish an on-date finish from a later archive replay.
// A daily session begun before midnight may legitimately finish shortly afterward.
export function createAttendance(storage) {
  const memory = new Map();
  const key = (id, ms) => "rimwake.attendance.v1." + id + "." + new Date(ms).getUTCDay();
  function get(k) {
    try {
      return [storage?.getItem(k), memory.get(k)].filter(validDay).sort().at(-1);
    } catch {
      return memory.get(k);
    }
  }
  function mark(id, day, startedAt, finishedAt) {
    if (!validDay(day) || !Number.isFinite(startedAt) || !Number.isFinite(finishedAt)) return;
    const start = new Date(startedAt),
      end = new Date(finishedAt);
    if (
      !Number.isFinite(start.valueOf()) ||
      !Number.isFinite(end.valueOf()) ||
      finishedAt < startedAt ||
      start.toISOString().slice(0, 10) !== day ||
      (end.toISOString().slice(0, 10) !== day && finishedAt - startedAt >= 3600000)
    )
      return;
    const k = key(id, startedAt);
    if (get(k) >= day) return;
    memory.set(k, day);
    try {
      storage.setItem(k, day);
    } catch {
      /* Session progress remains visible. */
    }
  }
  function week(id, today) {
    if (!validDay(today)) return [];
    return Array.from({ length: 7 }, (_, i) => {
      const ms = Date.parse(today) - (6 - i) * dayLength;
      const day = new Date(ms).toISOString().slice(0, 10);
      return { day, played: get(key(id, ms)) === day };
    });
  }
  return { mark, week };
}
