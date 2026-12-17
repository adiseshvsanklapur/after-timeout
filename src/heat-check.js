import { TEAMS } from "./franchise.js";

// A challenge shares a fixed shooter, level and route. Change this version if
// the route or the release rules change. A slip never submits a ranked score.
const VERSION = "1";
const LIVES = 3;
const home = TEAMS.find(team => team.id === "backspin");
const away = TEAMS.find(team => team.id === home.rivalId);
const spots = [
  ["Elbow", 8.3, -2.45],
  ["Right wing", 6, 3.8],
  ["Deep three", 3.3, -1],
  ["Logo", 1.75, 0],
  ["Midcourt", 0, 0],
  ["Far baseline", -13.05, -2.45],
];
export const HEAT_COURSE = Object.freeze(spots.map(([label, x, z], index) =>
  Object.freeze({
    type: "heat", home, away, venue: "Rooftop", difficulty: "medium", seed: 0x48454154,
    label, ordinal: index + 1, total: spots.length,
    feet: Math.round(Math.hypot(12.4 - x, z) * 3.28084),
    practiceSpot: Object.freeze({ x, z }),
  }),
));
const total = HEAT_COURSE.length;
export const HEAT_PREFIX = "rimwake.heat.v" + VERSION + ".";

// The longest possible run ends on attempt eight, inside the 12-shot chart.
// A held, canceled or airborne attempt never enters the settled list.
export function heatRun(log) {
  return readRun(log.recent.map(shot => shot.made ? "o" : "x").join(""));
}
function readRun(trace) {
  if (typeof trace !== "string" || trace.length > total + LIVES - 1 || /[^ox]/.test(trace)) return null;
  let makes = 0, misses = 0;
  for (const mark of trace) {
    if (makes === total || misses === LIVES) return null;
    if (mark === "o") makes++;
    else misses++;
  }
  const won = makes === total;
  return Object.freeze({ trace, makes, misses, lives: LIVES - misses, won, done: won || misses === LIVES });
}
function finished(trace) {
  const run = readRun(trace);
  return run?.done ? run : null;
}
export function compareHeat(run, other) {
  return Math.sign(run.makes - other.makes || other.misses - run.misses);
}
function duelTitle(rank) {
  return rank === 1 ? "You win" : rank === -1 ? "Friend wins" : "Tie game";
}
// The runners can reach different spots on the same attempt. Compare the
// same number of settled shots, never a live score against a future shot.
export function heatPace(run, target) {
  const count = run.trace.length;
  if (!target || !count) return "";
  if (run.done) return duelTitle(compareHeat(run, target));
  const shots = target.trace.slice(0, count);
  const gap = run.makes - readRun(shots).makes;
  const pace = gap > 0 ? "Up " + gap : gap < 0 ? "Down " + -gap : "Even";
  if (shots.length < count) return "Friend finished · " + pace;
  return (shots.endsWith("o") ? "Friend hit" : "Friend missed") + " · " + pace;
}
export function heatTimeline(run) {
  let step = 0;
  return [...run.trace].map(mark => {
    const { feet } = HEAT_COURSE[step];
    const made = mark === "o";
    if (made) step++;
    return { made, feet };
  });
}
export function heatScore(run) {
  if (run.won && !run.misses) return "Perfect 6/6";
  return run.makes + "/" + total + (run.won ? " · " + missLabel(run.misses) : "");
}
function missLabel(misses) {
  return misses + (misses === 1 ? " miss" : " misses");
}
export function heatLives(run) {
  return run.lives === 1 ? "Last life" : run.lives + " lives";
}
export function heatHint(spot, touch) {
  switch (spot.ordinal) {
    case 1: return "Make all six. Third miss ends it. " +
      (touch ? "Drag Shoot down. Lift inside the box." : "Hold K. Release inside the box.");
    case 2: return touch ? "Pull straight down. Lift in the box." : "Hold a little longer from the wing.";
    case 3: return "Faster meter. Release as it crosses the box.";
    case 4: return "From the logo, release earlier.";
    case 5: return "A quick release gets you to the final shot.";
    case 6: return touch ? "Final shot. Pull and lift in one quick flick." : "Final shot. A quick tap on K.";
  }
}

export function createHeatStore(storage) {
  const memory = new Map();
  function best(owner) {
    const saved = memory.get(owner);
    try {
      const disk = finished(storage?.getItem(HEAT_PREFIX + owner));
      if (disk && (!saved || compareHeat(disk, saved) > 0)) return disk;
    } catch {
      // A private window may still keep the best of this session.
    }
    return saved ?? null;
  }
  function record(owner, log) {
    const run = heatRun(log);
    if (!run?.done) return null;
    const previous = best(owner);
    const improved = !previous || compareHeat(run, previous) > 0;
    let persisted = true;
    if (improved) {
      memory.set(owner, run);
      try {
        storage.setItem(HEAT_PREFIX + owner, run.trace);
      } catch {
        persisted = false;
      }
    }
    return { run, improved, best: improved ? run : previous, persisted };
  }
  return { best, record };
}

export function readHeatTarget(params) {
  if (params.get("mode") !== "heat" || params.getAll("mode").length !== 1 ||
      params.getAll("beat").length !== 1) return null;
  const beat = params.get("beat");
  return beat.startsWith(VERSION + "-") ? finished(beat.slice(VERSION.length + 1)) : null;
}
export function heatSlip(run, href) {
  const result = finished(run?.trace);
  if (!result) throw new RangeError("Finish Heat Check first.");
  let url = new URL(href);
  if (!["https:", "http:"].includes(url.protocol) || ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))
    url = new URL("https://rimwake.adivsanklapur.workers.dev/");
  url.hash = url.search = "";
  url.searchParams.set("mode", "heat");
  url.searchParams.set("beat", VERSION + "-" + result.trace);
  const marks = [...result.trace].map(mark => mark === "o" ? "●" : "×").join(" ");
  const ask = result.won && !result.misses ? "Can you match a perfect six?" : "Can you beat my run?";
  const text = "Rimwake · Heat Check\n" + marks + "\n" + heatScore(result) +
    " · Self-reported\n" + ask + " Same six spots, three lives.";
  return { title: "Rimwake · Heat Check", text, url: url.href };
}

function timeline(run) {
  const marks = heatTimeline(run).map(({ made, feet }) =>
    '<li class="' + (made ? "heatMake" : "heatMiss") + '" aria-label="' +
    (made ? "Made" : "Missed") + " from " + feet + ' feet"><b aria-hidden="true">' +
    (made ? "●" : "×") + '</b><small>' + feet + '′</small></li>',
  );
  return '<ol class="heatTrace" aria-label="Shots in order, distance in feet">' + marks.join("") + '</ol>';
}
function duel(run, target, rank) {
  const yours = heatTimeline(run);
  const theirs = heatTimeline(target);
  const cell = shot => shot
    ? '<td class="' + (shot.made ? 'heatMake' : 'heatMiss') + '"><b role="img" aria-label="' +
      (shot.made ? 'Made' : 'Missed') + '">' + (shot.made ? '●' : '×') + '</b> ' + shot.feet + ' ft</td>'
    : '<td aria-label="No shot">—</td>';
  const rows = Array.from({ length: Math.max(yours.length, theirs.length) }, (_, i) =>
    '<tr><th scope="row">' + (i + 1) + '</th>' + cell(yours[i]) + cell(theirs[i]) + '</tr>',
  );
  const player = (label, score, won) =>
    '<th scope="col"' + (won ? ' class="heatWinner"' : '') + '>' + label +
    ' <span>' + score.makes + '/' + total + '</span></th>';
  return '<table class="heatDuel" aria-label="Shot comparison. Friend’s result is self-reported.">' +
    '<thead><tr><th scope="col">Shot</th>' + player('You', run, rank === 1) +
    player('Friend', target, rank === -1) + '</tr></thead><tbody>' + rows.join("") + '</tbody></table>';
}
// Only fixed course labels and validated numeric summaries enter this markup.
export function heatRecap({ run, improved, best, persisted }, target) {
  const rank = target ? compareHeat(run, target) : null;
  const title = target ? duelTitle(rank)
    : run.won ? (run.misses ? "Ladder cleared" : "Perfect run") : "Out of lives";
  const last = HEAT_COURSE[run.makes - 1];
  const next = HEAT_COURSE[run.makes];
  const line = target?.won && run.won
    ? "You · " + missLabel(run.misses) + "   /   Friend · " + missLabel(target.misses)
    : run.won
      ? (run.misses ? missLabel(run.misses) : "Six straight makes") + " · " + last.feet + " ft final shot."
      : (last ? "Longest make · " + last.feet + " ft. " : "") + "Next up · " + next.label + ", " + next.feet + " ft.";
  const badge = !persisted ? "Session best" : improved && run.makes ? "New best" : "Personal best";
  const finish = run.won ? (run.misses ? "clear" : "perfect") : "short";
  return '<div class="heatResult" data-finish="' + finish + '"><nav class="resultNav"><button class="resultHome" data-act="hub">‹ Home</button>' +
    '<b>Heat Check</b></nav><header><h1>' + title + '</h1><div class="heatTotal"><strong>' +
    run.makes + '</strong><span>/ ' + total + '</span><b>spots cleared</b></div>' +
    '<p>' + line + '</p></header>' + (target ? duel(run, target, rank) : timeline(run)) +
    '<div class="heatSummary"><p>' + badge + '<b>' + heatScore(best) + '</b></p>' +
    '</div><div class="heatButtons"><button class="primary" data-act="heatRetry">Try again</button>' +
    '<button class="actionButton" data-act="heatShare">Challenge a friend ↗</button></div>' +
    '<details class="heatReview"><summary>Shot chart &amp; player stats</summary><div id="heatPlayers"></div></details></div>';
}
