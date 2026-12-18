import { dailyFixture } from "./challenge.js";
import { createMatch } from "./engine.js";
import { TEAMS } from "./franchise.js";

const FIRST_DAY = Date.UTC(2026, 11, 18);
const mod = (n, width) => ((n % width) + width) % width;

// The ball starts in the point guard's hands. Keep at least one wing outside
// the arc even on a two-point day, so a pass, a drive and a pull-up all matter.
const plays = [
  {
    title: "Top of the Key", need: 3, seconds: 7,
    hint: "You’re behind the arc. Hit the three.",
    closeout: { guard: [6.15, 0], hint: "Hand up. Pass to the wing or use a screen." },
    offense: [[5.2, 0], [6.9, -5.8], [7.8, 5.8], [10.25, -2.45], [10.65, 2.65]],
    defense: [[6.72, 0], [7.8, -4.45], [8.65, 4.45], [11.2, -1.95], [11.5, 2.1]],
  },
  {
    title: "Backdoor Cut", need: 2, seconds: 5,
    hint: "You’ve slipped behind the defense. Finish at the rim.",
    offense: [[10.8, -0.7], [9, -6.5], [7.45, 5.75], [6, -3.75], [9.45, 3.4]],
    defense: [[9.25, -1.6], [9.8, -5.1], [8.6, 4.4], [7.4, -3.15], [10.8, 2.8]],
  },
  {
    title: "Kick Out", need: 3, seconds: 8,
    hint: "A two only ties. Find a shooter on the wing.",
    offense: [[8.5, 2.2], [6.9, -5.8], [7.8, 5.8], [10.25, -2.45], [5.2, 0]],
    defense: [[9.5, 1.7], [8.5, -3.8], [8.65, 4.45], [11.2, -1.95], [6.72, 0]],
  },
  {
    title: "Short Corner", need: 2, seconds: 6,
    hint: "Pull up from the baseline or take it inside.",
    closeout: { guard: [10.5, -2.52], hint: "The jumper’s covered. Screen or pass to the wing." },
    offense: [[10, -3.4], [7.3, -6.2], [7.6, 5.7], [6.2, -1.85], [10.75, 2.7]],
    defense: [[10.9, -2.3], [7.2, -3.3], [8.55, 4.25], [7.45, -1.2], [11.8, 1.65]],
  },
  {
    title: "Corner Pocket", need: 3, seconds: 5,
    hint: "Stay behind the line for the corner three.",
    closeout: { guard: [10.7, 5.85], hint: "Trapped in the corner. Pass back out for three." },
    offense: [[10.4, 6.8], [7.2, -5.6], [5.2, 0], [10.25, -2.45], [8.15, 2.8]],
    defense: [[10.7, 5.6], [8.45, -4.5], [6.72, 0], [11.2, -1.95], [9.35, 1.7]],
  },
  {
    title: "At the Elbow", need: 2, seconds: 7,
    hint: "Hand up. Call a screen or pass for an open shot.",
    press: true,
    offense: [[7.85, 2.05], [7.15, -5.75], [10.55, 6.8], [6.2, -2.5], [11, -1.4]],
    defense: [[8.7, 1.65], [8.2, -4.55], [11.2, 5.45], [7.6, -1.9], [12, -0.7]],
  },
  {
    title: "Step Back", need: 3, seconds: 6,
    hint: "Step behind the arc or aim a pass out to a wing.",
    offense: [[6.65, -2.5], [8.7, -6.8], [7.6, 5.8], [9.25, -4.1], [10.6, 2.4]],
    defense: [[7.85, -1.75], [9.9, -6.3], [8.5, 4.75], [11, -0.1], [11.5, 1.65]],
  },
];

export function lastLookFixture(day) {
  const { home, away, dateKey, seed } = dailyFixture(day, TEAMS);
  const index = (Date.parse(dateKey + "T00:00:00Z") - FIRST_DAY) / 86400000;
  // Offset each week so the same weekday doesn't always get the same read.
  const play = plays[mod(index + 2 * Math.max(0, Math.floor(index / plays.length)), plays.length)];
  const flip = !!(seed & 128);
  // Let everyone learn each base formation in the opening week. Later
  // editions can bring the guard up, with the same read for every device.
  const closeout = index >= plays.length && seed % 3 === 0 && play.closeout;
  const press = !!(play.press || closeout);
  // Swap both wings and both bigs when reflecting the set. They should
  // return to their natural lanes instead of crossing through the shooter.
  const place = (spots) => (flip ? [0, 2, 1, 4, 3] : [0, 1, 2, 3, 4]).map((slot) => {
    const [x, z] = spots[slot];
    return [x, flip ? -z : z];
  });
  const homeScore = 70 + seed % 31;
  return {
    type: "lastLook", label: "Last Look", venue: "Skyline", difficulty: "medium",
    dateKey, number: index + 1, title: play.title, need: play.need, hint: closeout?.hint ?? play.hint,
    home, away, seed,
    start: {
      quarter: 4, seconds: play.seconds, homeScore, awayScore: homeScore + play.need - 1,
      formation: {
        offense: place(play.offense),
        defense: place(closeout ? [closeout.guard, ...play.defense.slice(1)] : play.defense),
        press,
      },
    },
  };
}

function settle(state, duration) {
  const shot = state.events.find((event) => event.type === "shot");
  const event = state.lastEvent;
  const points = state.teamStats[0].points;
  const won = state.score[0] > state.score[1];
  const reason = won ? "score" : points ? "short" :
    event.type === "block" ? "block" : shot ? "miss" :
    state.teamStats[0].turnovers ? "turnover" : "clock";
  // The clock can be at zero by the time the ball arrives. Use the engine's
  // release tick, including a legal shot in the last 1/60th of a second.
  const secondsLeft = shot ? Math.max(0, duration * 60 - Math.round(shot.time * 60)) / 60 : state.seconds;
  return Object.freeze({
    won, reason, points, secondsLeft,
    release: shot?.release ?? null,
    kind: shot?.skillInput?.kind ?? null,
    range: shot?.range ?? null,
    passes: state.catchId - 1,
    assisted: state.teamStats[0].assists > 0,
  });
}

export function createLastLook(config) {
  const { state, update } = createMatch({ ...config, difficulty: "medium", recordSkillInput: true });
  const duration = state.seconds;
  let result = null;
  return {
    state,
    get result() { return result; },
    update(dt, control) {
      if (!result) {
        update(dt, control);
        if (state.phase === "lastLookResult") result = settle(state, duration);
      }
      return state;
    },
  };
}
