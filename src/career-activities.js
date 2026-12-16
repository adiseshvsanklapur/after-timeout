// The two relationships belong to the career save, separate from a team's
// passing chemistry inside a single match.
export const CHEMISTRY_THRESHOLD = 70;
export const CHEMISTRY_BASE = 55;
export const ACTIVITIES = {
  dinner: { name: "Team dinner", description: "+8 team · +8 coach" },
  film: { name: "Film session", description: "Read the play for +16 coach and a game bonus" },
  party: { name: "Team party", description: "+18 team · −10 coach" },
};

// Each freeze frame uses the same court coordinates as its animated diagram.
// The first offensive marker is the ball handler. Gray squares are defenders.
const clips = [
  {
    title: "Corner help",
    situation: "You drive from the wing. The corner defender steps into the lane.",
    question: "Who has the open shot?",
    options: ["The cutter at the rim", "Your teammate in the corner", "You over the help defender"],
    correct: 1,
    why: "The help defender leaves the corner open.",
    offense: [
      [33, 18, 49, 44],
      [84, 56, 84, 56],
      [40, 50, 50, 54],
    ],
    defense: [
      [28, 24, 43, 41],
      [76, 53, 56, 48],
      [48, 55, 51, 53],
    ],
  },
  {
    title: "Under the screen",
    situation: "You use a high screen. Your defender goes under it and the big stays near the rim.",
    question: "What does the defense give you?",
    options: ["A pull-up three", "A drive into the big", "A pass to the covered roller"],
    correct: 0,
    why: "Going under the screen gives the ball handler room to shoot.",
    offense: [
      [65, 16, 46, 18],
      [56, 23, 56, 25],
      [16, 51, 16, 51],
    ],
    defense: [
      [61, 21, 51, 32],
      [50, 53, 50, 50],
      [21, 49, 21, 49],
    ],
  },
  {
    title: "Two on one",
    situation: "Your teammate runs the opposite lane. The last defender steps toward you.",
    question: "How do you finish the break?",
    options: ["Stop for a long jumper", "Shoot through the defender", "Pass across to the runner"],
    correct: 2,
    why: "Once the defender commits, your teammate has an uncontested finish.",
    offense: [
      [35, 14, 41, 41],
      [70, 12, 61, 47],
    ],
    defense: [[51, 49, 44, 46]],
  },
  {
    title: "The high trap",
    situation:
      "Two defenders trap you above the arc. Your screener slips toward the free-throw line.",
    question: "Where is the advantage?",
    options: ["Between the two defenders", "A short pass to the screener", "A shot over both arms"],
    correct: 1,
    why: "The short roll puts the screener behind the trap with space to attack.",
    offense: [
      [61, 14, 63, 19],
      [53, 22, 48, 37],
      [18, 55, 18, 55],
    ],
    defense: [
      [60, 21, 59, 24],
      [50, 30, 67, 24],
      [26, 52, 30, 50],
    ],
  },
];

export function careerFilm(p) {
  return clips[((p.seed % clips.length) + (p.games % clips.length)) % clips.length];
}

const bounded = (value) => Math.max(0, Math.min(100, value));
export function offCourtRecord(raw, game = 0) {
  // A player can finish an appearance in an older tab that copies these
  // fields through. Apply any elapsed games once, including after a reload.
  const played = Number.isSafeInteger(raw?.game) ? Math.max(0, game - raw.game) : 0;
  const meter = (value) => {
    if (!Number.isInteger(value) || value < 0 || value > 100) return CHEMISTRY_BASE;
    const delta = CHEMISTRY_BASE - value;
    return value + Math.sign(delta) * Math.min(2 * played, Math.abs(delta));
  };
  const activity = !played && raw && Object.hasOwn(ACTIVITIES, raw.activity) ? raw.activity : null;
  return {
    game,
    team: meter(raw?.team),
    coach: meter(raw?.coach),
    activity,
    answer:
      activity === "film" && Number.isInteger(raw.answer) && raw.answer >= 0 && raw.answer < 3
        ? raw.answer
        : null,
  };
}

export function scheduleActivity(p, activity) {
  if (!p?.drafted || p.gameMode || !Object.hasOwn(ACTIVITIES, activity)) return null;
  const record = offCourtRecord(p.offCourt, p.games);
  if (record.activity) return null;
  if (activity === "dinner") {
    record.team = bounded(record.team + 8);
    record.coach = bounded(record.coach + 8);
  } else if (activity === "party") {
    record.team = bounded(record.team + 18);
    record.coach = bounded(record.coach - 10);
  }
  return { ...p, offCourt: { ...record, activity } };
}

export function answerCareerFilm(p, answer) {
  if (!p?.drafted || p.gameMode) return null;
  const record = offCourtRecord(p.offCourt, p.games);
  const clip = careerFilm(p);
  if (
    record.activity !== "film" ||
    record.answer !== null ||
    !Number.isInteger(answer) ||
    answer < 0 ||
    answer >= clip.options.length
  )
    return null;
  const coach = answer === clip.correct ? bounded(record.coach + 16) : record.coach;
  return { ...p, offCourt: { ...record, coach, answer } };
}

export function appearancePreparation(p) {
  const record = offCourtRecord(p.offCourt, p.games);
  const team = record.team >= CHEMISTRY_THRESHOLD;
  const coach = record.coach >= CHEMISTRY_THRESHOLD;
  const film = record.activity === "film" && record.answer === careerFilm(p).correct;
  const backcourt = 2 * Number(coach) + 2 * Number(film);
  return {
    team,
    coach,
    film,
    bonuses: { shoot: backcourt, defense: backcourt, speed: team ? 2 : 0, finish: team ? 2 : 0 },
  };
}
