// A circuit keeps the basketball stakes bounded even after the first championship.
import { TEAMS } from "./franchise.js";

const clubs = new Map(TEAMS.map((team) => [team.id, team]));
const stops = [
  {
    venue: "Gate Court",
    club: "crosscut",
    seconds: 36,
    deficit: 0,
    goal: "assist",
    tip: "Find Reed on the wing. A pass before the basket can earn an assist.",
  },
  {
    venue: "Switchyard",
    club: "upshift",
    seconds: 40,
    deficit: 1,
    goal: "scorers",
    tip: "Upshift runs the floor. Move the ball and put two names on the score sheet.",
  },
  {
    venue: "The Viaduct",
    club: "highrail",
    seconds: 42,
    deficit: 2,
    goal: "three",
    tip: "Highrail protects the paint. Find daylight outside the arc.",
  },
  {
    venue: "Slipway",
    club: "slipstream",
    seconds: 38,
    deficit: 1,
    goal: "stop",
    tip: "Stay with the shooters. Time a steal or meet the ball at release.",
  },
  {
    venue: "Foundry Park",
    club: "ripline",
    seconds: 48,
    deficit: 3,
    goal: "inside",
    tip: "Attack the paint. Two makes inside the arc earn the extra mark.",
  },
  {
    venue: "Crown Court",
    club: "all-court",
    seconds: 52,
    deficit: 4,
    goal: "assists",
    tip: "The rivals send their best five. Create two assisted baskets to leave your mark.",
  },
];

const goals = {
  assist: ["Record an assist", (s) => s.teamStats[0].assists >= 1],
  scorers: [
    "Score with two players",
    (s) => s.players.filter((p) => p.team === 0 && p.points > 0).length >= 2,
  ],
  three: ["Hit a three", (s) => s.teamStats[0].threes >= 1],
  stop: ["Steal or block a shot", (s) => s.teamStats[0].steals + s.teamStats[0].blocks >= 1],
  inside: ["Make two two-pointers", (s) => s.teamStats[0].fgm - s.teamStats[0].threes >= 2],
  assists: ["Record two assists", (s) => s.teamStats[0].assists >= 2],
};

const finalsTeam = {
  id: "all-court",
  name: "All-Court Five",
  fullName: "Rimwake All-Court Five",
  short: "AC5",
  players: ["upshift", "slipstream", "ripline", "crosscut", "highrail"].map(
    (id, i) => clubs.get(id).players[i],
  ),
};
export const RUN_PREFIX = "rimwake.run.v1.";
export const RUN_RESET_KEY = RUN_PREFIX + "generation";
export const CIRCUIT_SIZE = stops.length;

export function runSelection(params, key, frontier) {
  const values = params.getAll(key);
  if (values.length !== 1 || !/^[1-9]\d{0,15}$/.test(values[0])) return frontier;
  const requested = Number(values[0]);
  return Number.isSafeInteger(requested) && requested <= frontier ? requested : frontier;
}

export function runFixture(stage) {
  if (!Number.isSafeInteger(stage) || stage < 1) throw new RangeError("Choose a playable court.");
  const index = (stage - 1) % CIRCUIT_SIZE;
  const circuit = Math.floor((stage - 1) / CIRCUIT_SIZE) + 1;
  const court = stops[index];
  // Later visits rotate tactical assignments through the first five courts.
  const task = index === 5 ? court : stops[(index + ((circuit - 1) % 5)) % 5];
  const deficit = court.deficit + Math.min(2, circuit - 1);
  const homeScore = 58 + index * 3 + ((circuit - 1) % 7);
  const difficulty =
    circuit === 1
      ? ["easy", "medium", "medium", "medium", "hard", "hard"][index]
      : index >= 3 || circuit >= 3
        ? "hard"
        : "medium";
  return {
    type: "run",
    stage,
    circuit,
    court: index + 1,
    venue: court.venue,
    home: clubs.get("backspin"),
    away: clubs.get(court.club) ?? finalsTeam,
    difficulty,
    goalId: task.goal,
    objective: goals[task.goal][0],
    tip: task === court ? court.tip : goals[task.goal][0] + " for this court’s tactical mark.",
    winMargin: Math.min(5, 2 + Math.floor(index / 2) + (circuit > 1 ? 1 : 0)),
    quarterSeconds: Math.max(45, court.seconds),
    seed: Math.imul(stage, 2654435761) >>> 0,
    label: "The Run · " + court.venue,
    start: { quarter: 4, seconds: court.seconds, homeScore, awayScore: homeScore + deficit },
  };
}

export function runSituation(fixture) {
  const gap = fixture.start.awayScore - fixture.start.homeScore;
  const standing = gap === 0 ? "Tie game" : gap > 0 ? "Down " + gap : "Up " + -gap;
  return standing + " · " + fixture.start.seconds + "s left";
}

export function runMarks(fixture, state) {
  const margin = state.score[0] - state.score[1];
  return [
    { label: "Win the court", earned: margin > 0 },
    { label: fixture.objective, earned: goals[fixture.goalId][1](state) },
    { label: "Win by " + fixture.winMargin + "+", earned: margin >= fixture.winMargin },
  ];
}

export function createRunStore(storage) {
  const memory = new Set();
  let sessionOnly = !storage;
  let lastGeneration = "";
  let sawSavedProgress = false;
  function generation() {
    try {
      if (storage) lastGeneration = storage.getItem(RUN_RESET_KEY) || "";
    } catch { sessionOnly = true; }
    return lastGeneration;
  }
  const prefixFor = (id) => RUN_PREFIX + (id ? id + "." : "");
  function has(suffix) {
    const key = prefixFor(generation()) + suffix;
    try {
      if (storage?.getItem(key) === "1") {
        sawSavedProgress = true;
        return true;
      }
    } catch {
      sessionOnly = true;
    }
    return memory.has(key);
  }
  function stamp(suffix, id = generation()) {
    const key = prefixFor(id) + suffix;
    memory.add(key);
    if (!storage) return;
    try {
      storage.setItem(key, "1");
      sawSavedProgress = true;
    } catch {
      sessionOnly = true;
    }
  }
  function next() {
    // Cleared stages are contiguous. Find the frontier without listing a device's other saves.
    let low = 0,
      high = 1;
    while (has(high + ".0")) {
      low = high;
      high *= 2;
    }
    while (high - low > 1) {
      const middle = low + Math.floor((high - low) / 2);
      if (has(middle + ".0")) low = middle;
      else high = middle;
    }
    return high;
  }
  function finish(fixture, state, participated, startedGeneration = generation()) {
    const marks = runMarks(fixture, state);
    if (startedGeneration === generation() && participated && marks[0].earned && fixture.stage <= next()) {
      // A reset in another tab can interleave with these separate writes.
      // All marks from this game belong to the generation in which it started.
      for (const i of [1, 2, 0]) if (marks[i].earned) stamp(fixture.stage + "." + i, startedGeneration);
    }
    return { marks, sessionOnly };
  }
  function reset() {
    const id = globalThis.crypto?.randomUUID?.() ?? Date.now() + "-" + Math.random().toString(36).slice(2);
    const toRemove = [];
    try {
      for (let i = 0; i < (storage?.length ?? 0); i++) {
        const key = storage.key(i);
        if (key?.startsWith(RUN_PREFIX) && key !== RUN_RESET_KEY) toRemove.push(key);
      }
      // New courts use a fresh namespace, including when an old tab is still playing.
      storage?.setItem(RUN_RESET_KEY, id);
    } catch {
      if (sawSavedProgress || toRemove.length) return false;
      // This campaign only had in-memory progress. Keep its new generation
      // in this tab so a readable but unwritable old slot cannot revive it.
      sessionOnly = true;
      storage = null;
    }
    memory.clear();
    lastGeneration = id;
    sawSavedProgress = false;
    for (const key of toRemove) {
      try { storage.removeItem(key); } catch { /* The new generation already hides this mark. */ }
    }
    return true;
  }
  return {
    next,
    finish,
    generation,
    reset,
    needsBriefing: () => !has("briefed") && !has("1.0"),
    rememberBriefing: () => stamp("briefed"),
    marks: (stage) => [0, 1, 2].map((i) => has(stage + "." + i)),
    get sessionOnly() {
      return sessionOnly;
    },
  };
}
