import { inviteUrl, nextMarginGoal } from "./invite.js";

// Every player gets the same optional basketball problem on a given UTC day.
const objectives = [
  { label: "Get two assists", unit: "assists", target: 2, count: (stats) => stats.assists },
  { label: "Score with three players", unit: "scorers", target: 3,
    count: (_, players) => players.filter((p) => p.team === 0 && p.points > 0).length },
  { label: "Get a steal or block", unit: "steal or block", target: 1,
    count: (stats) => stats.steals + stats.blocks },
  { label: "Make three two-pointers", unit: "twos", target: 3,
    count: (stats) => stats.fgm - stats.threes },
  { label: "Make a two and a three", unit: "two + three", target: 2,
    next: (stats) => stats.threes ? "Make a two" : "Make a three",
    count: (stats) => Number(stats.fgm > stats.threes) + Number(stats.threes > 0) },
  { label: "Make two threes", unit: "threes", target: 2, count: (stats) => stats.threes },
];

export function comebackTask(day, state) {
  // Rotate each set by a slot or each of the six home clubs would always
  // get the same assignment on every visit.
  const date = Math.floor(Date.parse(day) / 86400000);
  const index = date + Math.floor(date / objectives.length);
  const task = objectives[(index % objectives.length + objectives.length) % objectives.length];
  const count = state ? task.count(state.teamStats[0], state.players) : 0;
  const progress = Math.min(count, task.target) + "/" + task.target;
  const met = count >= task.target;
  let hud = "☆ " + progress + " " + task.unit;
  if (met) hud = "☆ Goal met · Win";
  else if (task.next && count === 1) hud = "☆ " + task.next(state.teamStats[0]);
  return {
    objective: task.label,
    progress,
    met,
    hud,
  };
}

const starKey = (id) => "comeback." + id;
export function comebackWeek(attendance, id, today) {
  return attendance.week(starKey(id), today);
}

// The engine keeps a short event buffer. Capture only changes in the lead
// while we play so even several overtimes can be charted from the opening tip.
export function createComeback(game, id, startedAt = Date.now()) {
  const day = game.dateKey;
  const trace = [{ time: 0, margin: game.start.homeScore - game.start.awayScore }];
  function basket(event) {
    const change = event.team === 0 ? event.points : -event.points;
    trace.push({ time: event.time, margin: trace.at(-1).margin + change });
  }
  function finish(state, participated, attendance, now = Date.now()) {
    const task = comebackTask(day, state);
    const won = state.score[0] > state.score[1];
    const accomplished = participated && won && task.met;
    const onDate = new Date(startedAt).toISOString().slice(0, 10) === day;
    const previousStar = onDate && comebackWeek(attendance, id, day).at(-1).played;
    if (accomplished && onDate) attendance.mark(starKey(id), day, startedAt, now);
    const week = onDate ? comebackWeek(attendance, id, day) : [];
    const starred = Boolean(week.at(-1)?.played);
    return {
      task, week, starred, accomplished,
      earned: starred && !previousStar,
      trace: [...trace, { time: state.elapsed, margin: state.score[0] - state.score[1] }],
    };
  }
  return { basket, finish };
}

export function comebackSlip(game, state, result, href) {
  const [home, away] = state.score;
  const margin = home - away;
  const mode = game.difficulty[0].toUpperCase() + game.difficulty.slice(1);
  const opening = game.start.homeScore + "–" + game.start.awayScore;
  const line = opening + " → " + home + "–" + away + (margin > 0 ? " · Won by " : " · Lost by ") + Math.abs(margin);
  const star = result.accomplished && result.starred ? "★ " + result.task.objective + " ✓\n" : "";
  return {
    title: "Rimwake · Daily Comeback",
    text: "Rimwake Comeback · " + game.dateKey + " · " + mode + "\n" + line + "\n" + star +
      "Can you beat my margin in " + game.start.seconds + " seconds?",
    url: inviteUrl(game.dateKey, href, state.score, game.difficulty),
  };
}

const weekday = new Intl.DateTimeFormat("en", { weekday: "short", timeZone: "UTC" });
export function starStrip(week) {
  if (!week.length) return "";
  const total = week.filter((d) => d.played).length;
  const days = week.map(({ day, played }) =>
    '<li aria-label="' + day + (played ? ', star earned' : ', no star') + '"' +
      (played ? ' class="earned"' : '') + '><span aria-hidden="true">' + weekday.format(new Date(day)) +
      '</span><b aria-hidden="true">' + (played ? "★" : "☆") + '</b></li>',
  );
  return '<div class="comebackWeek"><span>Last 7 days <strong>' + total + '/7 stars</strong></span>' +
    '<ol aria-label="Daily stars">' + days.join("") + '</ol></div>';
}

// Horizontal segments represent time between scoring plays. Clipping at
// zero gives points ahead and points behind distinct fills and a common axis.
function drawLead(canvas, trace) {
  const context = canvas.getContext("2d");
  if (!context) return;
  const width = canvas.width, height = canvas.height;
  const end = trace.at(-1).time || 1;
  const extent = Math.max(...trace.map((point) => Math.abs(point.margin)), 3);
  const y = (margin) => height / 2 - (height / 2 - 12) * margin / extent;
  const x = (time) => 12 + (width - 24) * time / end;
  const path = new Path2D();
  let previous = trace[0].margin;
  path.moveTo(x(0), y(previous));
  for (const point of trace.slice(1)) {
    path.lineTo(x(point.time), y(previous));
    path.lineTo(x(point.time), y(point.margin));
    previous = point.margin;
  }
  const fill = new Path2D(path);
  fill.lineTo(x(end), y(0));
  fill.lineTo(x(0), y(0));
  fill.closePath();
  context.fillStyle = "#ffffff45";
  context.fillRect(0, y(0) - 1, width, 2);
  for (const [top, color] of [[0, "#94aaff"], [height / 2, "#ff8c57"]]) {
    context.save();
    context.beginPath();
    context.rect(0, top, width, height / 2);
    context.clip();
    context.fillStyle = color + "33";
    context.fill(fill);
    context.lineWidth = 6;
    context.lineJoin = "round";
    context.strokeStyle = color;
    context.stroke(path);
    context.restore();
  }
  context.fillStyle = "#f4f6ff";
  for (const point of [trace[0], trace.at(-1)]) {
    context.beginPath();
    context.arc(x(point.time), y(point.margin), 9, 0, Math.PI * 2);
    context.fill();
  }
}

export function mountComebackRecap(root, result, best, decisive) {
  const { task, week, trace, earned, starred, accomplished } = result;
  const margin = trace.at(-1).margin;
  const label = earned ? "Daily star earned" : starred ? "Star kept · This game"
    : !week.length ? (accomplished ? "Practice goal met" : "Practice goal") : "Bonus star with a win";
  const next = best ? '<span class="comebackNext">Next target · ' + nextMarginGoal(best) + '</span>' : "";
  root.innerHTML =
    '<figure class="comebackLead"><canvas width="1120" height="144" role="img"></canvas>' +
    '<figcaption><span>Started down ' + Math.abs(trace[0].margin) + '</span><span class="leadCall"></span>' +
    '<strong>' + (margin > 0 ? "Won by " : "Lost by ") + Math.abs(margin) + '</strong></figcaption></figure>' +
    '<div class="comebackChase"><span class="goalStar" aria-hidden="true">' +
    (starred ? "★" : accomplished ? "✓" : "☆") + '</span><div><small>' + label + ' · ' + task.progress + '</small>' +
    '<strong>' + task.objective + '</strong></div>' + next + '</div>' + starStrip(week);
  root.querySelector(".leadCall").textContent = decisive;
  const canvas = root.querySelector("canvas");
  canvas.setAttribute("aria-label", "Your lead after each basket, from tipoff to the final. " +
    trace.slice(0, -1).map((point) => point.margin > 0 ? "+" + point.margin : point.margin).join(", "));
  drawLead(canvas, trace);
}
