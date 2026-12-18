import { lastLookFixture } from "./last-look.js";
import { readLookTarget } from "./look-ticket.js";
import { shotAdvice } from "./stat-sheet.js";

export function edition(fixture) {
  return fixture.number > 0 ? "#" + String(fixture.number).padStart(3, "0") : "Warmup";
}

// Preserve archived links, including the six warmup plays on launch day.
// An untrusted date or route can never override today's game parameters.
export function lookInvitation(params, today) {
  const day = params.get("day");
  const valid = day && params.getAll("day").length === 1 &&
    /^\d{4}-\d{2}-\d{2}$/.test(day) && day >= "2026-12-12" && day <= today &&
    Number.isFinite(Date.parse(day)) && new Date(day).toISOString().slice(0, 10) === day;
  const target = valid ? readLookTarget(params) : null;
  return {
    day: valid ? day : today,
    target,
    warning: params.has("day") && !valid ? "That date is unavailable. Playing today’s Last Look."
      : params.has("play") && !target ? "Couldn’t read the route. You can still play." : "",
  };
}

export function stakes(fixture) {
  return fixture.need === 3 ? "Hit a three to win" : "Any basket wins";
}

export function lookPrompt(fixture, history) {
  if (history.wins) {
    if (!history.styles.includes("Playmaker")) return "Win with an assist";
    if (!history.styles.includes("Three")) return "Win from deep";
    if (fixture.need === 2 && !history.styles.includes("Inside")) return "Win inside the arc";
    if (!history.styles.includes("Buzzer beater")) return "Win with 1s or less";
    return "All styles earned";
  }
  return "Down " + (fixture.need - 1) + ". One shot to win.";
}

export function playbookRows(history) {
  return history.days.map(({ dateKey, day, wins, attempts }, i) => {
    const fixture = lastLookFixture(dateKey);
    const label = i === 6 ? "Today" : day;
    const result = wins ? "✓ Won" : attempts ? "Retry" : "Play";
    return `<a href="?mode=last-look&amp;day=${dateKey}" data-day="${dateKey}" class="playRow" ${i === 6 ? 'aria-current="date"' : ''}>
      <span>${label}</span><b>${fixture.title}</b>
      <small>${fixture.start.seconds}s · ${fixture.need} to win</small>
      <strong class="${wins ? "won" : ""}">${result}</strong></a>`;
  }).reverse().join("");
}

export function lookRecap(result, shot, history) {
  if (result.won) {
    const who = result.assisted ? "Off the assist" : result.points === 3 ? "From three" : "Inside the arc";
    const title = result.secondsLeft <= 1 ? "At the buzzer!" : result.kind === "dunk" ? "Throwdown!" :
      result.assisted ? "Perfect find!" : result.points === 3 ? "Splash!" : "Game winner!";
    return [title, who + " · " + (history.firstWin === history.attempts ?
      (history.firstWin === 1 ? "First try" : "First win on try " + history.firstWin)
      : history.wins + " wins in " + history.attempts + " tries")];
  }
  switch (result.reason) {
    case "short": return ["Tied it.", "A two ties the game. Step behind the lit line for three."];
    case "clock": return ["Time’s up.", "Release before zero. The ball can still be in the air."];
    case "block": return ["Blocked.", "Draw the defender, then pass to the open wing."];
    case "turnover": return ["Turnover.", "Look for a clear passing lane or get your shot off earlier."];
    default: {
      let tip = shotAdvice(shot);
      if (tip.endsWith("ms early")) tip += ". Hold a little longer.";
      if (tip.endsWith("ms late")) tip += ". Release a little sooner.";
      if (tip === "Short · Add power") tip = "Short. Pull a little farther or hold a little longer.";
      if (tip === "Long · Release earlier") tip = "Long. Let go a little sooner.";
      return ["No good.", tip || "Release as the ball crosses the box above the rim."];
    }
  }
}
