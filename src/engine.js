import { madeCelebration, signatureBall, signatureDunk } from "./highlights.js";
// The simulation advances in 60 Hz ticks independently of the rendering rate.
// Court positions are in metres. The home rim on offense is at x = +12.4.
const TICK = 1 / 60;
const JUMP_HEIGHTS = {
  dunk: 0.88,
  dunkPower: 0.86,
  dunkReverse: 0.92,
  dunkTomahawk: 0.99,
  layup: 0.61,
  shoot: 0.47,
  block: 0.83,
  rebound: 0.54,
};
const RIM_X = 12.4;
const RIM_HEIGHT = 3.05;
export const BALL_RADIUS = 0.132;
const RETURN_DROP_TIME = 0.63;
const SHOT_CLOCK = 24;
// A new side checks at the arc in The Run. Offensive boards stay live.
const CHECK_OFFENSE = [[5.2, 0], [6.9, -5.8], [7.8, 5.8], [10.25, -2.45], [10.65, 2.65]];
const CHECK_DEFENSE = [[6.72, 0], [7.8, -4.45], [8.65, 4.45], [11.2, -1.95], [11.5, 2.1]];
const CONTEST_REACH = 1.26;
const CONTROL_EDGES = ["pass", "action", "switch", "screen", "contest", "steal", "cancelShot"];
const IDEAL_RELEASE = 0.74;
const THREE_ARC = 6.75;
const THREE_CORNER = 6.6;
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const direction = (team) => (team === 0 ? 1 : -1);
const rim = (team) => ({ x: direction(team) * RIM_X, z: 0 });
const shotValue = (shooter) =>
  distance(shooter, rim(shooter.team)) >= THREE_ARC || Math.abs(shooter.z) >= THREE_CORNER ? 3 : 2;

export const DIFFICULTIES = Object.freeze({ easy: 0.9, medium: 0.75, hard: 0.5 });
export function normalizeDifficulty(value) {
  return typeof value === "string" && Object.hasOwn(DIFFICULTIES, value) ? value : "medium";
}

export function shotMode(player) {
  return distance(player, rim(player.team)) <= 2.15 ? "dunk" : "jump";
}

export function releaseCueFor(_player, mode, elapsedSeconds) {
  // A flick can begin and end between two simulation ticks. The gather is
  // immediately playable and only goes stale after a sustained hold.
  const progress = clamp(elapsedSeconds / 1.45, 0, 1);
  const end = 1.1 / 1.45;
  return { mode, progress, start: 0, end, phase: progress <= end ? "set" : "late" };
}

function timedReleaseCue(player, mode, elapsedSeconds) {
  const range = distance(player, rim(player.team));
  const apex = mode === "dunk" ? 0.45 : 0.5 + 0.09 * clamp(range / 8, 0, 1);
  const width = mode === "dunk" ? 0.105 : 0.11 - 0.03 * clamp(range / 8, 0, 1);
  const duration = apex + 0.31;
  const progress = clamp(elapsedSeconds / duration, 0, 1);
  const start = (apex - width) / duration,
    end = (apex + width) / duration;
  return {
    mode,
    progress,
    start,
    end,
    phase: progress < start ? "rising" : progress <= end ? "set" : "late",
  };
}

function timingQuality(cue) {
  // All of the marked band earns full credit. The shoulders remain playable.
  const outside = Math.max(cue.start - cue.progress, cue.progress - cue.end, 0);
  return 1 - clamp(outside / 0.37, 0, 1);
}

function releaseTimingLabel(cue) {
  return cue.phase === "rising"
    ? "Early release"
    : cue.phase === "late"
      ? "Late release"
      : "Clean release";
}

// Distance comes from the shooter's position. This much travel sets a clean
// stroke for every range; a longer straight pull stays on target.
const SWIPE_GUIDE = Object.freeze({ target: 0.28, tolerance: 0.28, aimTolerance: 0.45 });
export function pullShotGuide() {
  return SWIPE_GUIDE;
}

function distancePullGuide(player) {
  const range = distance(player, rim(player.team));
  return {
    target: clamp(0.24 + range * 0.055, 0.27, 0.89),
    tolerance: clamp(0.135 - range * 0.007, 0.055, 0.125),
    aimTolerance: clamp(0.4 - range * 0.017, 0.16, 0.38),
  };
}

function projectPull(player, pull, dunk, assisted) {
  const hoop = rim(player.team),
    range = distance(player, hoop);
  const forwardX = range > 0.01 ? (hoop.x - player.x) / range : direction(player.team);
  const forwardZ = range > 0.01 ? -player.z / range : 0;
  // Handedness stays with the athlete when the visitor's view rotates the
  // court and swaps team indices. Its local preview starts at the same hand.
  const side = 0.15 * (player.shootingSide ?? direction(player.team));
  const reach = range < 3.7 ? 0.37 : 0.2;
  const { target, tolerance, aimTolerance } = assisted ? SWIPE_GUIDE : distancePullGuide(player);
  const power = clamp(pull.power, 0, 1),
    aim = clamp(pull.aim, -1, 1);
  const depthError = assisted ? Math.min(0, power - target) : power - target;
  const depthOffset = clamp(depthError * (1.7 + range * 0.58), -5.5, 2.8);
  const lateralError = assisted ? Math.sign(aim) * Math.max(0, Math.abs(aim) - aimTolerance) : aim;
  const sideOffset = lateralError * (0.68 + 0.23 * Math.min(range, 11));
  return {
    power,
    aim,
    target,
    tolerance,
    aimTolerance,
    aligned:
      (assisted ? power >= target : Math.abs(depthError) <= tolerance) &&
      Math.abs(aim) <= aimTolerance,
    releaseX: player.x + reach * forwardX - side * forwardZ,
    releaseZ: player.z + reach * forwardZ + side * forwardX,
    releaseY: dunk ? 2.52 : range < 3.7 ? 2.28 : 2.15,
    targetX: hoop.x + depthOffset * forwardX,
    targetY: RIM_HEIGHT,
    targetZ: hoop.z + depthOffset * forwardZ + direction(player.team) * sideOffset,
    arcHeight: dunk ? 0.47 : (1.15 + range * 0.14) * clamp(1 + depthError * 0.55, 0.65, 1.2),
  };
}

// Saved shots and network receipts express aim in court coordinates. The live
// controls start each player facing the basket, including from either wing.
const INNER_LINE = 0.13;
const OUTER_LINE = 0.57;
export function shotCenter(player, mode = "jump") {
  if (mode === "layup" || mode === "dunk") return 0;
  return (-0.54 * direction(player.team) * player.z) / Math.max(1, distance(player, rim(player.team)));
}

export function aimShotGuide(player, pull, mode = "jump") {
  const power = mode === "legacy" ? pull.power : Math.max(SWIPE_GUIDE.target, pull.power);
  const guide = projectPull(player, { power, aim: 0 }, false, true);
  const aim = clamp(pull.aim, -1, 1);
  const hoop = rim(player.team);
  const range = distance(player, hoop);
  const facing = direction(player.team);
  const layup = mode === "layup";
  const idealAim = shotCenter(player, mode);
  const lateralTravel = layup ? 0.47 : 0.93 + 0.055 * Math.min(range, 12);
  const aimError = (aim - idealAim) * lateralTravel;
  // A very shallow preview can also fall short. Once the stroke arms,
  // the input supplies the minimum power needed to reach hoop height.
  const targetZ = guide.targetZ + facing * aimError;
  const missDistance = Math.hypot(guide.targetX - hoop.x, targetZ);
  const aimGrade =
    missDistance <= INNER_LINE ? "center" : missDistance < OUTER_LINE ? "edge" : "wide";
  return {
    ...guide,
    power: pull.power,
    aim,
    idealAim,
    aimError,
    targetZ,
    aimGrade,
    aimTolerance: INNER_LINE / lateralTravel,
    aligned: aimGrade === "center",
  };
}

const normalRise = Object.freeze({ duration: 0.78, timedWeight: 0, backcourt: 0 });
export function shotTiming(player, mode = "jump", heaveRules = true) {
  if (!player || mode !== "jump") return normalRise;
  const range = distance(player, rim(player.team));
  if (!heaveRules) {
    // Version 10 tapes include direct keyboard holds as well as sampled swipes.
    if (range <= 8.25) return normalRise;
    const timedWeight = clamp((range - 8.25) / (RIM_X - 8.25), 0, 1);
    const backcourt = clamp((range - RIM_X) / RIM_X, 0, 1);
    return { duration: 0.78 - 0.40 * timedWeight - 0.08 * backcourt, timedWeight, backcourt };
  }
  if (range <= 8) return normalRise;
  // All normal wings use the original stroke. The next metre blends into a
  // timed shot, then the sweep keeps accelerating all the way into the far corners.
  const timedWeight = clamp(range - 8, 0, 1);
  const toMidcourt = clamp((range - 9) / (RIM_X - 9), 0, 1);
  const backcourt = clamp((range - RIM_X) / (27 - RIM_X), 0, 1);
  const duration = normalRise.duration - 0.30 * timedWeight - 0.22 * toMidcourt - 0.12 * backcourt;
  return { duration, timedWeight, backcourt };
}

export function timedShotPower(elapsed, timing = normalRise) {
  // For a heave full extension is visibly long. Regular button finishes
  // with an open-ended band instead drop after a brief full-extension hold.
  if (!timing.timedWeight && elapsed > timing.duration + 0.08) return 0;
  return clamp(elapsed / timing.duration, 0, 1);
}

// Older direct hold controls used 0.92s. Recorded normal jumpers and finishes
// keep that response; backcourt holds follow the same sweep as the live dock.
export function keyboardShotPower(elapsed, timing = normalRise) {
  const duration = timing.duration + 0.14 * (1 - timing.timedWeight);
  return clamp(elapsed / duration, 0, 1);
}

// Thumb travel and keyboard charge share one scale. The authoritative shot
// and the backboard target use the same depth and lateral limits.
export function skillReleaseCue(state, p, mode, power, guide = null, deepRules = true, heaveRules = true) {
  const range = distance(p, rim(p.team));
  const level = normalizeDifficulty(state.difficulty);
  const margin = { easy: 0.23, medium: 0.16, hard: 0.095 }[level];
  const rating = ((mode === "jump" ? p.shoot : p.finish) - 76) * 0.0014;
  let gap = Infinity;
  let blocker = null;
  let blockGap = CONTEST_REACH;
  for (const defender of state.players) {
    if (defender.team === p.team) continue;
    const separation = distance(defender, p);
    gap = Math.min(gap, separation);
    const jumping = defender.anim === "block" && defender.actionTimer > 0.14;
    const handUp = mode === "jump" && defender.tightOn === p.id;
    if (separation < blockGap && (jumping || handUp)) {
      blocker = defender.id;
      blockGap = separation;
    }
  }
  const pressure = clamp((2.0 - gap) / 2, 0, 1);
  const finish = mode !== "jump";
  const freshCatch =
    mode === "jump" &&
    gap >= 1.5 &&
    state.assistCatchAt != null &&
    state.elapsed - state.assistCatchAt <= 2;
  let start, end, perkScale = 1;
  if (finish) {
    // Even a short natural downward stroke finishes an open layup. A dunk
    // needs more extension. Reaching all the way always remains a valid takeoff.
    start = (mode === "layup" ? 0.3 : 0.64) - margin * 0.7 - rating + pressure * 0.24;
    end = 1;
  } else {
    let target = clamp(0.38 + range * 0.037, 0.46, 0.93);
    const chemistry = freshCatch ? (state.chemistry?.[p.team]?.value ?? 0) * 0.00035 : 0;
    let width = clamp(
      margin + rating + chemistry - pressure * 0.075 - Math.max(0, range - 7) * 0.009,
      0.04,
      0.28,
    );
    const timing = deepRules ? shotTiming(p, mode, heaveRules) : normalRise;
    if (timing.timedWeight > 0) {
      let heaveTarget, heaveWidth;
      if (heaveRules) {
        heaveTarget = 0.80 - 0.15 * timing.backcourt;
        // Width is a fraction of the sweep on either side. Keep even a
        // contested Hard attempt readable for at least one 60 Hz frame.
        const minimumSeconds = { easy: 0.026, medium: 0.021, hard: 0.018 }[level];
        const minimumWidth = minimumSeconds / (2 * timing.duration);
        heaveWidth = Math.max(minimumWidth, 0.074 + (margin - 0.16) * 0.30 + rating * 0.25 - pressure * 0.016);
        perkScale -= 0.9 * timing.timedWeight;
      } else {
        heaveTarget = 0.82;
        heaveWidth = clamp(0.064 + margin * 0.22 + rating * 0.3 - pressure * 0.02 - timing.backcourt * 0.025, 0.06, 0.13);
      }
      target += (heaveTarget - target) * timing.timedWeight;
      width += (heaveWidth - width) * timing.timedWeight;
    }
    start = target - width;
    end = Math.min(1, target + width);
  }
  let perk;
  if (
    state.careerPerks &&
    state.lockedPlayerId === p.id &&
    state.ball.holder === p.id &&
    state.phase === "live" &&
    (mode === "jump" || mode === "layup")
  ) {
    const deficit = state.score[1] - state.score[0];
    const goAhead =
      state.quarter >= state.quarters &&
      state.seconds > 0 &&
      state.seconds <= 10 &&
      deficit >= 0 &&
      deficit < shotValue(p);
    if (state.careerPerks.gameWinner && goAhead) perk = "Game Winner";
    else if (state.careerPerks.catchAndShoot && freshCatch) perk = "Catch & Shoot";
    if (perk) {
      const extra = (perk === "Game Winner" ? 0.035 : 0.02) * perkScale;
      start = Math.max(0, start - extra);
      end = Math.min(1, end + extra);
    }
  }
  const progress = clamp(power, 0, 1);
  const phase = progress < start ? "rising" : progress > end ? "late" : "set";
  const aligned = mode === "dunk" || (guide?.aligned ?? false);
  const blocked = blocker !== null;
  const ready = phase === "set" && aligned && !blocked;
  let reason;
  if (blocked) reason = "Blocked";
  else if (phase === "rising") reason = "Short";
  else if (phase === "late") reason = "Long";
  else if (!aligned) reason = guide?.aimError < 0 ? "Left of rim" : "Right of rim";
  else reason = mode === "dunk" ? "Strong takeoff" : mode === "layup" ? "Clean layup" : "On target";
  return {
    mode,
    progress,
    start,
    end,
    phase,
    aligned,
    blocked,
    blocker,
    ready,
    reason,
    ...(perk ? { perk } : {}),
  };
}

function pullQuality(guide, assisted) {
  if (assisted) {
    const short = Math.max(0, guide.target - guide.power) / guide.target;
    const wide = Math.max(0, Math.abs(guide.aim) - guide.aimTolerance) / (1 - guide.aimTolerance);
    return {
      error: Math.min(1, Math.hypot(short, wide)),
      label: short >= wide ? "Short pull" : guide.aim < 0 ? "Left of line" : "Right of line",
    };
  }
  const depth = (guide.power - guide.target) / guide.tolerance;
  const side = guide.aim / guide.aimTolerance;
  const error = Math.hypot(depth, side);
  let label = "On line";
  if (!guide.aligned) {
    if (Math.abs(depth) >= Math.abs(side)) label = depth < 0 ? "Short pull" : "Long pull";
    else label = side < 0 ? "Left of line" : "Right of line";
  }
  return { error, label };
}

function randomGenerator(seed) {
  let word = Number(seed) >>> 0 || 0x9e3779b9;
  return () => {
    word = (word + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(word ^ (word >>> 15), 1 | word);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

function makePlayer(data, team, slot) {
  const rating = (key) => clamp(Number(data[key]) || 72, 25, 99);
  return {
    id: team + ":" + String(data.id ?? slot),
    rosterId: data.id ?? slot,
    ...(data.appearance ? { appearance: data.appearance } : {}),
    team,
    shootingSide: team === 0 ? 1 : -1,
    slot,
    name: data.name || "Player " + (slot + 1),
    number: data.number ?? slot + 1,
    shoot: rating("shoot"),
    finish: rating("finish"),
    speed: rating("speed"),
    defense: rating("defense"),
    x: 0,
    z: 0,
    vx: 0,
    vz: 0,
    heading: team ? Math.PI : 0,
    moving: 0,
    phase: slot * 1.2,
    jump: 0,
    anim: "idle",
    actionTimer: 0,
    actionDuration: 0,
    cooldown: 0,
    burst: 0,
    stamina: 1,
    points: 0,
    rebounds: 0,
    assists: 0,
    steals: 0,
    blocks: 0,
    turnovers: 0,
    fga: 0,
    fgm: 0,
    threes: 0,
  };
}

const lanes = [
  { x: 4.4, z: 0 },
  { x: 10.6, z: -6.8 },
  { x: 10.4, z: 6.8 },
  { x: 6.0, z: -3.8 },
  { x: 9.7, z: 3.4 },
];
const surn = (p) => p.name.split(" ").at(-1);
const makeStats = () => ({
  points: 0,
  rebounds: 0,
  assists: 0,
  steals: 0,
  blocks: 0,
  turnovers: 0,
  fga: 0,
  fgm: 0,
  threes: 0,
});

export function createMatch({
  home,
  away,
  seed = 1,
  quarterSeconds = 60,
  quarters = 4,
  start = {},
  practiceSpot,
  recordSkillInput = false,
  multiplayer = false,
  lockedPlayerId = null,
  type,
  careerPerks,
  difficulty = "medium",
} = {}) {
  const random = randomGenerator(seed);
  const periodLength = Math.max(1, Number(quarterSeconds) || 60);
  const periodCount = Math.max(1, Math.floor(Number(quarters) || 4));
  const teams = [home, away];
  const sides = teams.map((team, index) =>
    Array.from({ length: 5 }, (_, slot) => makePlayer(team?.players?.[slot] || {}, index, slot)),
  );
  const players = sides.flat();
  const practice =
    !!practiceSpot && Number.isFinite(practiceSpot.x) && Number.isFinite(practiceSpot.z);
  const openCourt = practice && practiceSpot.openCourt === true;
  const byId = new Map(players.map((p) => [p.id, p]));
  const halfCourtRun = type === "run" && !multiplayer && !practice;
  const lastLook = type === "lastLook" && !multiplayer && !practice;
  const lookPress = lastLook && start.formation?.press === true;
  const preparedDefense = halfCourtRun || lookPress;
  const unassistedThrees = new Map();
  const prospect = !multiplayer && !practice && sides[0].find((p) => p.id === lockedPlayerId);
  const score = [
    Math.max(0, Math.floor(start.homeScore || 0)),
    Math.max(0, Math.floor(start.awayScore || 0)),
  ];
  const state = {
    seed,
    difficulty: normalizeDifficulty(difficulty),
    players,
    teams,
    score,
    quarter: clamp(Math.floor(start.quarter || 1), 1, periodCount),
    quarters: periodCount,
    seconds: clamp(start.seconds ?? periodLength, 0, periodLength),
    shotClock: SHOT_CLOCK,
    phase: "live",
    possession: 0,
    controlled: sides[0][0].id,
    ...(prospect ? { lockedPlayerId: prospect.id } : {}),
    awayControlled: sides[1][0].id,
    ball: { x: 0, y: 1.05, z: 0, holder: null },
    bounceAt: null,
    catchId: 0,
    assistCatchAt: null,
    shotPower: null,
    shotPressure: null,
    releaseCue: null,
    shotGuide: null,
    practiceShooterId: practice ? sides[0][0].id : null,
    ...(openCourt ? { openCourt: true } : {}),
    shotFeedback: null,
    awayShotFeedback: null,
    elapsed: 0,
    playCall: { available: true, stage: "ready", screenerId: null, defenderId: null },
    awayPlayCall: { available: false, stage: "ready", screenerId: null, defenderId: null },
    teamStats: [makeStats(), makeStats()],
    chemistry: practice ? null : teams.map(() => ({ value: 0, lastChange: null })),
    feed: [],
    events: [],
    lastEvent: null,
  };
  // These belong only to the human's drafted guard. Copy unlocked flags at tipoff.
  if (prospect?.rosterId === "rw-prospect" && (type == null || type === "playerGame")) {
    const gameWinner = careerPerks?.gameWinner === true;
    const catchAndShoot = careerPerks?.catchAndShoot === true;
    if (gameWinner || catchAndShoot) {
      state.careerPerks = {
        ...(gameWinner && { gameWinner }),
        ...(catchAndShoot && { catchAndShoot }),
      };
    }
  }
  let flight = null;
  let phaseTime = 0;
  let netDrop = 0;
  let gameClockRunning = true;
  let eventId = 0;
  let possessionAge = 0;
  let ballAge = 0;
  let dribblePhase = 0.5;
  let dribbleUpdatedAt = 0;
  let aiTimer = 0.5;
  let chargeTime = 0;
  let heldCharge = null;
  let pointerCharge = false;
  let keyboardAim = 0;
  let gatherMode = null;
  let pendingFinishChoice = false;
  let modernShooting = true;
  let assistedShooting = true;
  let directionalShooting = true;
  let skillShooting = true;
  let laneRules = true;
  let deepRules = true;
  let heaveRules = true;
  const recentSprint = new Map();
  // Only one player can gather the ball, but each controller owns its own edges.
  const humanTeams = multiplayer ? [0, 1] : [0];
  const inputs = humanTeams.map(() => ({
    pending: {
      pass: false,
      action: false,
      switch: false,
      screen: false,
      contest: false,
      steal: false,
      cancelShot: false,
    },
    pullOwner: null,
    pullCatch: null,
    queuedPull: null,
    previousRelease: false,
    previousShoot: false,
    previousAuto: false,
  }));
  let pressureEnabled = !practice;
  let gathered = 0;
  let gatherLimit = null;
  let lastPass = null;
  let chemistryEnabled = !practice;
  const possessionReceivers = new Set();
  let nextPossession = 0;
  let endPending = false;
  let accumulator = 0;
  const calledQuarter = [0, 0];
  let pick = null;

  const selection = (team) => (team === 0 ? state.controlled : state.awayControlled);
  function select(team, id) {
    if (team === 0) state.controlled = prospect ? prospect.id : id;
    else state.awayControlled = id;
  }
  const playFor = (team) => (team === 0 ? state.playCall : state.awayPlayCall);

  function endPick() {
    pick = null;
    for (const team of humanTeams) {
      const call = playFor(team);
      call.stage = calledQuarter[team] === state.quarter ? "used" : "ready";
      call.screenerId = call.defenderId = null;
    }
  }

  function requestPick(team) {
    const handler = byId.get(state.ball.holder);
    if (
      handler?.team !== team ||
      handler.id !== selection(team) ||
      calledQuarter[team] === state.quarter
    )
      return;

    const bigs = sides[team].filter((p) => p.slot >= 3 && p.id !== handler.id);
    const screener = nearest(bigs, handler);
    const defender = nearest(sides[1 - team], handler);
    const towardHandler = handler.z - defender.z;
    const side =
      Math.abs(towardHandler) > 0.15 ? Math.sign(towardHandler) : handler.z >= 0 ? 1 : -1;
    pick = {
      handler,
      screener,
      defender,
      side,
      time: 0,
      contact: false,
      spot: {
        x: clamp(defender.x - direction(handler.team) * 0.12, -12.8, 12.8),
        z: clamp(defender.z + side * 0.62, -6.5, 6.5),
      },
    };
    calledQuarter[team] = state.quarter;
    Object.assign(playFor(team), {
      available: false,
      stage: "setting",
      screenerId: screener.id,
      defenderId: defender.id,
    });
    event("playcall", surn(screener) + " coming up to screen", team, screener);
  }

  function startRoll() {
    pick.time = 0;
    playFor(pick.handler.team).stage = "roll";
    pick.spot = { x: direction(pick.handler.team) * 11.5, z: pick.side * 0.75 };
    event("roll", surn(pick.screener) + " rolls to the rim", pick.handler.team, pick.screener);
  }

  function tickPick() {
    if (!pick) return;
    if (
      flight?.kind === "shot" ||
      flight?.kind === "loose" ||
      state.possession !== pick.handler.team
    ) {
      endPick();
      return;
    }
    pick.time += TICK;
    const stage = playFor(pick.handler.team).stage;
    if (stage === "setting") {
      // Keep finding the on-ball defender until the big plants their feet.
      pick.spot.x = clamp(pick.defender.x - direction(pick.handler.team) * 0.12, -12.8, 12.8);
      pick.spot.z = clamp(pick.defender.z + pick.side * 0.62, -6.5, 6.5);
      if (distance(pick.screener, pick.spot) < 0.72) {
        playFor(pick.handler.team).stage = "screen";
        pick.time = 0;
      } else if (pick.time > 3.3) startRoll();
    } else if (stage === "screen") {
      if (!pick.contact && distance(pick.screener, pick.defender) < 1.2) {
        pick.contact = true;
        event("screen", surn(pick.screener) + " sets the pick", pick.handler.team, pick.screener);
      }
      if (pick.time > 1.3) startRoll();
    } else if (pick.time > 3.0 || state.ball.holder === pick.screener.id) {
      endPick();
    }
  }

  function screenSlows(p) {
    return (
      pick?.defender === p &&
      playFor(pick.handler.team).stage === "screen" &&
      distance(p, pick.screener) < 1.2
    );
  }

  function event(type, text, team = null, player = null, extra = {}) {
    const entry = {
      id: ++eventId,
      type,
      text,
      team,
      playerId: player?.id ?? null,
      time: state.elapsed,
      ...extra,
    };
    state.lastEvent = entry;
    state.events.push(entry);
    if (state.events.length > 80) state.events.shift();
    state.feed.unshift(text);
    if (state.feed.length > 8) state.feed.pop();
  }

  function feedback(team, text, tone = "neutral") {
    state[team === 0 ? "shotFeedback" : "awayShotFeedback"] = {
      text,
      tone,
      until: state.elapsed + 1.8,
    };
  }

  function actionAnim(p, anim, duration) {
    p.anim = anim;
    p.actionTimer = duration;
    p.actionDuration = duration;
  }

  function stat(player, key, amount = 1) {
    player[key] += amount;
    state.teamStats[player.team][key] += amount;
  }

  function changeChemistry(team, amount, reason) {
    if (!chemistryEnabled) return;
    const meter = state.chemistry[team];
    const next = clamp(meter.value + amount, 0, 100);
    if (next === meter.value) return;
    meter.lastChange = { delta: next - meter.value, reason, time: state.elapsed };
    meter.value = next;
  }

  function creditPass(from, to) {
    if (!chemistryEnabled) return;
    if (!possessionReceivers.size) possessionReceivers.add(from.id);
    // The initial passer and three distinct receivers fill this possession's budget.
    if (possessionReceivers.size >= 4 || possessionReceivers.has(to.id)) return;
    possessionReceivers.add(to.id);
    changeChemistry(to.team, 8, "Pass completed");
  }

  function nearest(list, point, exclude) {
    let best = null;
    let bestDist = Infinity;
    for (const p of list) {
      if (p.id === exclude) continue;
      const d = distance(p, point);
      if (d < bestDist) {
        best = p;
        bestDist = d;
      }
    }
    return best;
  }

  function cancelCharge() {
    pendingFinishChoice = false;
    heldCharge = null;
    chargeTime = 0;
    gatherMode = null;
    pointerCharge = false;
    keyboardAim = 0;
    state.releaseCue = null;
    state.shotPower = null;
    state.shotGuide = null;
    state.shotPressure = null;
  }

  function keyPower(p, mode) {
    return deepRules ? keyboardShotPower(chargeTime, shotTiming(p, mode, heaveRules)) : clamp(chargeTime / 0.92, 0, 1);
  }

  function setPossession(team, clock = SHOT_CLOCK) {
    if (team !== state.possession) possessionReceivers.clear();
    state.possession = team;
    endPick();
    possessionAge = 0;
    state.shotClock = clock;
    lastPass = null;
    cancelCharge();
  }

  function catchBall(p) {
    flight = null;
    state.catchId++;
    state.assistCatchAt = null;
    gathered = 0;
    gatherLimit = null;
    resetDribble();
    state.ball.holder = p.id;
    updateBall();
    netDrop = 0;
    ballAge = 0;
    aiTimer = 0.35 + random() * 0.38;
    if (inputs[p.team]) select(p.team, p.id);
    const defense = 1 - p.team;
    if (inputs[defense] && p.slot === 0 && possessionAge === 0)
      select(defense, nearest(sides[defense], p).id);
  }

  function stagePossession(team, opening = false) {
    possessionReceivers.clear();
    setPossession(team);
    const s = direction(team);
    const set = lastLook && opening && start.formation;
    const offense = set ? set.offense : halfCourtRun ? CHECK_OFFENSE : opening
      ? [
          [-1.5, 0],
          [1, -5.6],
          [0.5, 5.7],
          [3.2, -2.7],
          [4.1, 2.5],
        ]
      : [
          [-10.3, 0],
          [-6.7, -4.8],
          [-6.5, 5.3],
          [-4.9, -2.0],
          [-4.0, 2.2],
        ];
    const defense = set ? set.defense : halfCourtRun ? CHECK_DEFENSE : opening
      ? [
          [1.7, 0],
          [3.5, -4.7],
          [3.6, 4.8],
          [5.2, -2.0],
          [6.0, 2.1],
        ]
      : [
          [-1.5, 0],
          [0.5, -4.0],
          [0.5, 4.1],
          [3.2, -1.7],
          [4.0, 2.0],
        ];
    for (const p of players) {
      const pos = (p.team === team ? offense : defense)[p.slot];
      p.x = pos[0] * s;
      p.z = pos[1];
      if (halfCourtRun) {
        delete p.tightOn;
        if (team === 0 && p.team === 1 && p.slot === 0 && scouted(sides[0][0])) p.x = 6.02;
      }
      p.vx = 0;
      p.vz = 0;
      p.moving = 0;
      p.heading = p.team === team ? (s === 1 ? 0 : Math.PI) : s === 1 ? Math.PI : 0;
      if (set) {
        const [x, z] = p.team === team ? [RIM_X, 0] : offense[p.slot];
        p.heading = Math.atan2(z - p.z, x - p.x);
      }
      p.anim = "idle";
      p.jump = 0;
      p.actionTimer = 0;
      p.cooldown = 0;
      p.burst = 0;
    }
    for (const side of humanTeams) select(side, sides[side][0].id);
    catchBall(sides[team][0]);
    if (lookPress) setTightCoverage(sides[1][0], sides[0][0]);
    if (halfCourtRun && team === 0 && scouted(sides[0][0])) {
      setTightCoverage(sides[1][0], sides[0][0]);
      feedback(0, "Tight coverage on " + surn(sides[0][0]) + " · Drive or pass");
    }
    state.phase = "live";
    gameClockRunning = true;
    endPending = false;
  }

  function inbound(team) {
    if (lastLook) return finishPeriod();
    setPossession(team);
    nextPossession = team;
    lastPass = null;
    state.ball.holder = null;
    state.bounceAt = null;
    flight = null;
    state.phase = "inbound";
    phaseTime = 0.83;
  }

  function finishPeriod() {
    endPick();
    endPending = false;
    gameClockRunning = false;
    cancelCharge();
    flight = null;
    state.ball.holder = null;
    state.bounceAt = null;
    // A Last Look ends on one attempt, even on a tie. There is no inbound,
    // overtime or regular game result for the match rewards to consume.
    if (lastLook) {
      state.phase = "lastLookResult";
      return;
    }
    if (state.quarter >= periodCount && score[0] !== score[1]) {
      state.phase = "final";
      const winner = score[0] > score[1] ? 0 : 1;
      event("final", "Final · " + (teams[winner]?.name || "Team") + " win", winner);
      return;
    }
    state.phase = "period";
    phaseTime = 1.65;
    event(
      "period",
      state.quarter >= periodCount
        ? "Tied at the horn · overtime"
        : "End of quarter " + state.quarter,
    );
  }

  function offerBall(shooter, kind, endX, endZ, endY, seconds, arcHeight, extra = {}) {
    state.ball.holder = null;
    state.bounceAt = null;
    flight = {
      kind,
      sx: state.ball.x,
      sy: state.ball.y,
      sz: state.ball.z,
      ex: endX,
      ey: endY,
      ez: endZ,
      t: 0,
      duration: seconds,
      arcHeight,
      from: shooter,
      ...extra,
    };
    cancelCharge();
  }

  function pickReceiver(holder, xDir = 0, zDir = 0) {
    const offense = sides[holder.team],
      defense = sides[1 - holder.team];
    const aim = Math.hypot(xDir, zDir);
    if (pick?.handler === holder && playFor(holder.team).stage === "roll" && aim <= 0.2)
      return pick.screener;
    let best = null,
      high = -Infinity;
    for (const mate of offense) {
      if (mate === holder) continue;
      const dx = mate.x - holder.x,
        dz = mate.z - holder.z,
        len = Math.max(0.01, Math.hypot(dx, dz));
      const space = distance(nearest(defense, mate), mate);
      const forward = dx * direction(holder.team);
      let quality =
        Math.min(space, 4) * 0.7 + forward * 0.3 + (mate.shoot - 70) * 0.02 - len * 0.09;
      if (aim > 0.2) quality += (10 * (dx * xDir + dz * zDir)) / (aim * len);
      else if (laneRules) {
        // Untargeted passes favor a clear route. A directional pass still goes
        // where the player asks, including into a defender's reach.
        for (const d of defense) {
          const along = ((d.x - holder.x) * dx + (d.z - holder.z) * dz) / (len * len);
          if (along < 0.12 || along > 0.90) continue;
          const gap = Math.hypot(d.x - holder.x - along * dx, d.z - holder.z - along * dz);
          quality -= 1.6 * Math.max(0, 1 - gap);
        }
      }
      if (lastPass?.from === mate && state.elapsed - lastPass.time < 1.5) quality -= 4;
      if (quality > high) {
        best = mate;
        high = quality;
      }
    }
    return best;
  }

  function pass(holder, xDir = 0, zDir = 0, mate = pickReceiver(holder, xDir, zDir)) {
    if (!mate) return;
    if (
      pick?.handler === holder &&
      (playFor(holder.team).stage !== "roll" || mate !== pick.screener)
    )
      endPick();
    const len = distance(holder, mate);
    actionAnim(holder, "pass", 0.2);
    holder.heading = Math.atan2(mate.z - holder.z, mate.x - holder.x);
    const passSpeed = chemistryEnabled ? 1 + state.chemistry[holder.team].value * 0.0012 : 1;
    const duration = clamp(len / 19, 0.14, 0.56) / passSpeed;
    offerBall(holder, "pass", mate.x, mate.z, 1.15, duration, 0.3 + len * 0.015, {
      to: mate,
      // A pass already airborne on an older save keeps its original rules.
      ...(laneRules && !practice && { triedMask: 0 }),
    });
    if (inputs[holder.team]) select(holder.team, mate.id);
    event("pass", surn(holder) + " to " + surn(mate), holder.team, holder);
  }

  function defensiveSpace(p) {
    return distance(p, nearest(sides[1 - p.team], p));
  }

  function shoot(p, release, ai = false, pull = null, keyboardDunk = null) {
    if (pick) endPick();
    const target = rim(p.team);
    const range = distance(p, target);
    const def = nearest(sides[1 - p.team], p);
    const gap = distance(def, p);
    const tightness = clamp((2.0 - gap) / 2, 0, 1);
    const value = shotValue(p);
    const finishInput = pull?.kind === "dunk" ? pull : keyboardDunk;
    const dunk = modernShooting
      ? ai
        ? shotMode(p) === "dunk"
        : !!finishInput
      : range < 1.72 && (gap > 0.87 || p.burst > 0.1);
    const layup = range < 3.7;
    const talent = (layup ? p.finish : p.shoot) / 100;
    const releaseError = Math.abs(release - IDEAL_RELEASE);
    const assisted = assistedShooting && !ai;
    const directed = directionalShooting && !ai && !dunk;
    const humanSkill = skillShooting && !ai;
    const chosenLayup = humanSkill && !dunk && (pull?.kind === "layup" || gatherMode === "layup");
    const mode = dunk ? "dunk" : chosenLayup ? "layup" : "jump";
    const power = pull?.power ?? keyPower(p, mode);
    const guide = directed
      ? aimShotGuide(
          p,
          pull ?? { power: humanSkill ? power : SWIPE_GUIDE.target, aim: keyboardAim },
          humanSkill ? mode : "legacy",
        )
      : pull && !finishInput
        ? projectPull(p, pull, dunk, assisted)
        : null;
    const quality = guide ? pullQuality(guide, assisted) : null;
    let green = guide
      ? quality.error <= 0.68 && gap > (pressureEnabled ? 1.8 : 1.35) && range < 10.0
      : !ai && releaseError <= 0.055 && gap > (pressureEnabled ? 1.55 : 0.72) && range < 10.0;
    const form = guide
      ? 1 - clamp(quality.error / 2.2, 0, 1)
      : 1 - clamp(releaseError / 0.57, 0, 1);
    const skillCue = humanSkill ? skillReleaseCue(state, p, mode, power, guide, deepRules, heaveRules) : null;
    if (preparedDefense && skillCue?.blocked) {
      const blocker = byId.get(skillCue.blocker);
      if (blocker.tightOn === p.id) actionAnim(blocker, "block", 0.57);
    }
    const cue = assisted
      ? releaseCueFor(p, mode, chargeTime)
      : (state.releaseCue ?? timedReleaseCue(p, mode, 0));
    const timing = ai ? clamp(1 - releaseError / 0.33, 0, 1) : timingQuality(cue);
    const reachPower = clamp(finishInput?.power ?? 0.8, 0, 1);
    const canStyle = assisted || timing >= 0.86;
    const dunkStyle =
      modernShooting && dunk
        ? canStyle &&
          reachPower >= (assisted ? SWIPE_GUIDE.target : 0.65) &&
          Math.abs(finishInput?.aim ?? 0) >= 0.42
          ? "reverse"
          : canStyle && reachPower >= 0.88
            ? "tomahawk"
            : "power"
        : null;
    const highlightEligible = directionalShooting && !ai;
    const onCatch = lastPass?.to === p && state.elapsed - lastPass.time <= 1.2;
    const missDistance = directed ? Math.hypot(guide.targetX - target.x, guide.targetZ) : 0;
    let made, blocked;
    if (skillCue) {
      green = skillCue.ready;
      blocked = skillCue.blocked;
      made = skillCue.ready;
    } else {
      // Computer-controlled shooters and already-recorded possessions use
      // their original probability model and seeded sequence.
      let probability =
        (dunk ? 0.86 : layup ? 0.77 : value === 3 ? 0.55 : 0.65) + (talent - 0.73) * 0.68;
      probability += (form - 0.58) * 0.52 - tightness * (layup ? 0.25 : 0.3);
      if (pressureEnabled) probability -= 0.07 * tightness;
      if (assisted) {
        // Calibrate an open, ordinary stroke to the selected conversion rate.
        // Off-axis dunks select a finish; only jumpers use lateral accuracy.
        const strokeError = dunk
          ? Math.max(0, SWIPE_GUIDE.target - reachPower) / SWIPE_GUIDE.target
          : directed
            ? 0
            : (quality?.error ?? 0);
        probability =
          DIFFICULTIES[state.difficulty] +
          (talent - 0.76) * 0.23 -
          0.36 * strokeError -
          0.15 * (1 - timing) -
          0.29 * tightness;
        green = (directed ? guide.aligned : strokeError === 0) && cue.phase === "set";
      } else if (modernShooting) {
        const accuracy = guide ? 1 - clamp(quality.error / 1.85, 0, 1) : ai ? form : 1;
        if (dunk) {
          probability =
            0.86 +
            (talent - 0.72) * 0.67 -
            0.37 * (1 - timing) -
            0.44 * clamp((0.84 - reachPower) / 0.58, 0, 1) -
            0.29 * tightness;
          green = timing >= 0.99 && reachPower >= 0.65;
        } else {
          probability =
            (layup ? 0.79 : value === 3 ? 0.53 : 0.66) +
            (talent - 0.72) * 0.7 -
            0.26 * (1 - timing) -
            0.38 * (1 - accuracy) -
            0.3 * tightness;
          green = timing >= 0.99 && accuracy >= 0.78;
        }
      }
      if (
        chemistryEnabled &&
        lastPass?.to === p &&
        state.elapsed - lastPass.time <= 2 &&
        gap >= 1.5
      )
        probability += state.chemistry[p.team].value * 0.0008;
      // Half-court heaves remain possible, with progressively lower percentages.
      probability -= Math.max(0, range - 7.6) * 0.054;
      if (def.anim === "block" && def.actionTimer > 0.12 && gap < 1.65) probability -= 0.45;
      blocked =
        (!dunk || modernShooting) &&
        def.anim === "block" &&
        def.actionTimer > 0.14 &&
        gap < 1.26 &&
        random() < (dunk ? 0.51 : 0.67);
      const ceiling = assisted ? 0.96 : modernShooting && value === 3 ? 0.72 : 0.96;
      // Even on Easy, a trajectory outside the catchable rim area misses. At
      // the lip of the rim the chance fades smoothly to zero. Near center the
      // shooter's difficulty, spacing and confidence set the remaining odds.
      const onLine = 1 - clamp((missDistance - INNER_LINE) / (OUTER_LINE - INNER_LINE), 0, 1);
      made =
        !blocked &&
        (assisted || !guide || quality.error < 1.85) &&
        ((!modernShooting && green) || random() < clamp(probability, 0.025, ceiling) * onLine);
    }
    let targetX = target.x,
      targetZ = 0;
    if (directed && made) {
      // An edge make catches the near side of the rim and drops through the net.
      const scale = Math.min(1, 0.09 / Math.max(0.001, missDistance));
      targetX += (guide.targetX - target.x) * scale;
      targetZ = guide.targetZ * scale;
    } else if (skillCue && blocked) {
      targetX = p.x + (target.x - p.x) * 0.36;
      targetZ = p.z * 0.64;
    } else if (skillCue && !made && skillCue.phase !== "set") {
      // Distance misses follow the hand: a short stroke falls in front of
      // the hoop, too much extension carries it long, on either attacking end.
      const depth =
        skillCue.phase === "rising"
          ? -0.4 - (skillCue.start - power) * 3
          : 0.4 + (power - skillCue.end) * 3;
      const along = range > 0.01 ? (target.x - p.x) / range : direction(p.team);
      const across = range > 0.01 ? -p.z / range : 0;
      targetX += depth * along;
      targetZ = depth * across + (guide?.targetZ ?? 0);
    } else if (directed && missDistance > INNER_LINE) {
      const scale = Math.max(1, 0.255 / missDistance);
      targetX += (guide.targetX - target.x) * scale;
      targetZ = guide.targetZ * scale;
    } else if (!made) {
      if (
        !directed &&
        guide &&
        !guide.aligned &&
        (!assisted || Math.hypot(guide.targetX - target.x, guide.targetZ) > 0.3)
      ) {
        targetX = guide.targetX;
        targetZ = guide.targetZ;
      } else {
        targetX += (random() - 0.5) * 0.66;
        targetZ = (random() < 0.5 ? -1 : 1) * (0.27 + random() * 0.3);
      }
    }
    const catchAndShoot =
      highlightEligible && value === 3 && onCatch && (guide ? guide.aimGrade === "center" : green);
    const highlight = !highlightEligible
      ? null
      : dunkStyle
        ? signatureDunk(
            dunkStyle,
            reachPower,
            finishInput?.aim ?? 0,
            p.burst > 0 ||
              (laneRules && state.elapsed - chargeTime - (recentSprint.get(p.id) ?? -Infinity) <= 0.6),
            onCatch,
            practice,
          )
        : catchAndShoot
          ? "lookAway"
          : null;
    const duration = dunkStyle ? 0.34 : dunk ? 0.32 : clamp(0.45 + range * 0.056, 0.48, 1.22);
    p.heading = Math.atan2(-p.z, target.x - p.x);
    const dunkAnim = { power: "dunkPower", tomahawk: "dunkTomahawk", reverse: "dunkReverse" };
    actionAnim(
      p,
      dunkStyle ? dunkAnim[dunkStyle] : dunk ? "dunk" : layup ? "layup" : "shoot",
      dunkStyle ? 0.68 : dunk ? 0.55 : layup ? 0.5 : 0.43,
    );
    const reach = layup ? 0.37 : 0.2;
    placeBallAtHand(p, reach, 0.15);
    state.ball.y = dunkStyle ? 1.45 : dunk ? 2.52 : layup ? 2.28 : 2.15;
    offerBall(
      p,
      "shot",
      targetX,
      targetZ,
      RIM_HEIGHT,
      duration,
      guide ? guide.arcHeight : dunkStyle ? 0.32 : dunk ? 0.47 : 1.15 + range * 0.14,
      {
        made,
        ...(highlightEligible
          ? {
              highlight,
              inTraffic: gap < 1,
            }
          : {}),
        points: value,
        dunk,
        ...(dunkStyle
          ? {
              dunkStyle,
              takeoff: { x: p.x, z: p.z },
              landing: {
                x: target.x - Math.cos(p.heading) * 0.42,
                z: -Math.sin(p.heading) * 0.42,
              },
            }
          : {}),
        ...(guide ? { pull: true } : {}),
        ...(skillCue ? { skillShot: true } : {}),
        blocked,
        blocker: skillCue?.blocker ? byId.get(skillCue.blocker) : def,
        assister:
          lastPass && lastPass.to === p && state.elapsed - lastPass.time <= 4.5
            ? lastPass.from
            : null,
      },
    );
    stat(p, "fga");
    const label = skillCue
      ? skillCue.reason
      : modernShooting && !ai
        ? dunk
          ? reachPower < (assisted ? SWIPE_GUIDE.target : 0.5)
            ? "Short reach"
            : cue.phase === "set"
              ? "Strong takeoff"
              : releaseTimingLabel(cue)
          : directed
            ? guide.aimGrade === "center"
              ? cue.phase === "late"
                ? "Late release"
                : "On target"
              : guide.power < guide.target
                ? "Short pull"
                : guide.aimError < 0
                  ? "Left of rim"
                  : "Right of rim"
            : quality && !guide.aligned
              ? quality.label
              : releaseTimingLabel(cue)
        : guide
          ? green
            ? "Clean release"
            : quality.label
          : green
            ? "Perfect release"
            : releaseError < 0.135
              ? "Good release"
              : release < IDEAL_RELEASE
                ? "Early release"
                : "Late release";
    if (!ai)
      feedback(
        p.team,
        !modernShooting && dunk && !guide ? "At the rim" : label,
        green ? "good" : "neutral",
      );
    // The chart faces the attacking hoop on both devices, including a guest's
    // mirrored court. Capture the takeoff here before the shooter can move.
    const facing = direction(p.team);
    const spot = [facing * p.x, facing * p.z];
    // Only a fully timed, unsaturated stroke has a measurable error in ms.
    let releaseMs;
    if (skillCue && heaveRules && mode === "jump" && power > 0 && power < 1 && !blocked && !green) {
      const timing = shotTiming(p);
      if (timing.timedWeight === 1 && skillCue.phase !== "set") {
        const edge = skillCue.phase === "rising" ? skillCue.start : skillCue.end;
        releaseMs = Math.sign(power - edge) * Math.ceil(Math.abs(power - edge) * timing.duration * 1000);
      }
    }
    event(
      "shot",
      surn(p) + (dunk ? " attacks the rim" : value === 3 ? " from three" : " pulls up"),
      p.team,
      p,
      {
        points: value,
        release: label,
        spot,
        ...(releaseMs !== undefined ? { releaseMs } : {}),
        ...(deepRules ? { range: Math.round(range * 100) / 100 } : {}),
        ...(skillCue?.perk ? { perk: skillCue.perk } : {}),
        ...(recordSkillInput && skillCue
          ? { skillInput: { kind: mode, power, aim: dunk ? finishInput.aim : guide.aim } }
          : {}),
        ...(chosenLayup ? { layup: true } : {}),
        ...(highlight ? { highlight } : {}),
        ...(dunkStyle ? { method: "dunk", dunk: true, dunkStyle } : {}),
        ...(guide ? { method: pull ? "pull" : "key", aim: guide.aim, power: guide.power } : {}),
        ...(directed ? { aimGrade: guide.aimGrade, aimError: guide.aimError } : {}),
      },
    );
  }

  function finishPractice(f) {
    if (openCourt) {
      // Return the ball from where the attempt actually landed. The shooter
      // can already be moving to a new spot while it drops and bounces back.
      const range = distance(f.from, state.ball);
      offerBall(
        f.from,
        "return",
        f.from.x,
        f.from.z,
        1 + BALL_RADIUS,
        RETURN_DROP_TIME + clamp(range / 14, 0.3, 1.5),
        0.65,
        { to: f.from },
      );
      return;
    }
    state.phase = "practiceResult";
    flight = null;
    state.ball.holder = null;
    cancelCharge();
    if (!f.blocked) netDrop = 0.83;
  }

  function finishShot(f) {
    const p = f.from;
    if (f.made) {
      score[p.team] += f.points;
      stat(p, "points", f.points);
      stat(p, "fgm");
      if (f.points === 3) stat(p, "threes");
      if (halfCourtRun && p.team === 0 && f.skillShot && f.points === 3 && !f.assister) {
        const count = (unassistedThrees.get(p.id) ?? 0) + 1;
        unassistedThrees.set(p.id, count);
        if (count === 2) {
          const call = "Tight coverage on " + surn(p) + " · Drive or pass";
          event("coverage", call, 1, sides[1][p.slot]);
          feedback(0, call);
        }
      }
      if (f.assister) {
        stat(f.assister, "assists");
        changeChemistry(p.team, 4, "Assisted basket");
      }
      const celebration =
        f.highlight !== undefined
          ? madeCelebration({
              points: f.points,
              dunk: f.dunk,
              inTraffic: f.inTraffic,
              closing: !practice && state.quarter >= periodCount && state.seconds <= 8,
              priorMargin: score[p.team] - f.points - score[1 - p.team],
            })
          : null;
      event(
        "score",
        surn(p) +
          (f.dunk ? " throws it down" : f.points === 3 ? " knocks down a three" : " scores") +
          " · +" +
          f.points,
        p.team,
        p,
        {
          points: f.points,
          dunk: f.dunk,
          ...(f.dunkStyle ? { dunkStyle: f.dunkStyle } : {}),
          ...(f.highlight ? { highlight: f.highlight } : {}),
          ...(celebration ? { celebration } : {}),
        },
      );
      if (practice) {
        finishPractice(f);
        return;
      }
      if (endPending || state.seconds <= 0) finishPeriod();
      else {
        inbound(1 - p.team);
        netDrop = 0.83;
      }
      return;
    }
    if (f.blocked) {
      stat(f.blocker, "blocks");
      if (f.skillShot) feedback(p.team, "Blocked by " + surn(f.blocker));
      event("block", surn(f.blocker) + " gets the block", f.blocker.team, f.blocker);
    } else {
      const airball = f.pull && Math.hypot(f.ex - rim(p.team).x, f.ez) > 0.6;
      event(
        "miss",
        surn(p) + (airball ? " misses the rim" : " off the rim"),
        p.team,
        p,
        modernShooting
          ? { airball: !!airball, ...(f.dunkStyle ? { dunk: true, dunkStyle: f.dunkStyle } : {}) }
          : {},
      );
    }
    if (practice) {
      finishPractice(f);
      return;
    }
    if (lastLook || endPending || state.seconds <= 0) {
      finishPeriod();
      return;
    }
    const landingX = clamp(f.ex - direction(p.team) * (0.7 + random() * 2.5), -13.15, 13.15);
    const landingZ = clamp(f.ez + (random() - 0.5) * 3.7, -6.9, 6.9);
    offerBall(p, "loose", landingX, landingZ, 1.8, 0.45, 0.4);
  }

  function rebound(f) {
    const spot = { x: f.ex, z: f.ez };
    let winner = null,
      high = -Infinity;
    for (const p of players) {
      const boxOut = p.team !== f.from.team ? 1.5 : 0;
      const rating = -distance(p, spot) + boxOut + (p.slot >= 3 ? 0.7 : 0) + random() * 1.22;
      if (rating > high) {
        high = rating;
        winner = p;
      }
    }
    if (halfCourtRun && winner.team !== f.from.team) {
      inbound(winner.team);
    } else {
      setPossession(winner.team, winner.team === f.from.team ? 14 : SHOT_CLOCK);
      catchBall(winner);
    }
    actionAnim(winner, "rebound", 0.4);
    stat(winner, "rebounds");
    event("rebound", surn(winner) + " takes the rebound", winner.team, winner);
  }

  function steal(defender, holder, receiver = null) {
    stat(defender, "steals");
    stat(holder, "turnovers");
    changeChemistry(holder.team, -8, "Turnover");
    if (halfCourtRun || lastLook) inbound(defender.team);
    else {
      setPossession(defender.team);
      catchBall(defender);
    }
    actionAnim(defender, "steal", 0.3);
    if (receiver) {
      event("steal", surn(defender) + " intercepts " + surn(holder) + "’s pass", defender.team, defender, {
        interception: true, passerId: holder.id, receiverId: receiver.id,
      });
      feedback(holder.team, "Pass intercepted by " + surn(defender));
      feedback(defender.team, "Interception", "good");
    } else event("steal", surn(defender) + " picks the ball loose", defender.team, defender);
  }

  // Old tapes and CPU defenders use the contextual action. Fresh user input
  // chooses a reach or a vertical contest before the defender commits.
  function defenseAction(p, user = true, intent = "context") {
    if (p.cooldown > 0) return;
    p.cooldown = 0.95;
    const holder = byId.get(state.ball.holder);
    const gap = holder ? distance(p, holder) : Infinity;
    if (
      intent !== "contest" &&
      holder &&
      holder.team !== p.team &&
      gap < 1.85 &&
      random() < clamp(0.62 - gap * 0.18 + (p.defense - 72) * 0.008, 0.15, 0.78)
    ) {
      steal(p, holder);
      if (user) feedback(p.team, "Clean steal", "good");
      return;
    }
    if (intent === "steal") {
      actionAnim(p, "reach", 0.36);
      const playingLane = flight?.triedMask != null && flight.from.team !== p.team;
      feedback(p.team, playingLane ? "Playing the lane" : "Missed reach", "neutral");
      return;
    }
    // A well-timed block can also meet a shot immediately after its release.
    if (
      flight?.kind === "shot" &&
      (!flight.dunk || flight.dunkStyle) &&
      flight.from.team !== p.team &&
      flight.t < 0.19 &&
      distance(p, flight.from) < 1.55 &&
      (!flight.skillShot || !flight.blocked)
    ) {
      flight.blocked = true;
      flight.made = false;
      flight.blocker = p;
      if (flight.skillShot) flight.deflected = true;
    }
    actionAnim(p, "block", 0.57);
  }

  // Test the swept segment, at the instant it passes each defender. Checking
  // every frame inside a radius would give slower passes dozens of steal rolls.
  function interceptPass(f, previousT, t, x, z) {
    if (t < 0.12 || previousT > 0.90) return false;
    const dx = state.ball.x - x, dz = state.ball.z - z;
    const lengthSq = dx * dx + dz * dz;
    if (lengthSq < 0.00001) return false;
    for (const d of sides[1 - f.from.team]) {
      const bit = 1 << d.slot;
      if (f.triedMask & bit) continue;
      const along = ((d.x - x) * dx + (d.z - z) * dz) / lengthSq;
      if (along < 0 || along > 1) continue;
      const contact = previousT + along * (t - previousT);
      if (contact < 0.12 || contact > 0.90) continue;
      const gap = Math.hypot(d.x - x - along * dx, d.z - z - along * dz);
      const reaching = d.anim === "reach" && d.actionTimer > 0;
      const reach = reaching ? 1.12 : 0.73;
      const height = f.sy + (f.ey - f.sy) * contact + 4 * f.arcHeight * contact * (1 - contact);
      if (gap > reach || height > 2.18 + d.jump) continue;
      f.triedMask |= bit;
      const chance = 0.13 + 0.34 * (1 - gap / reach) + (d.defense - 70) * 0.0035 + (reaching ? 0.24 : 0);
      if (random() < clamp(chance, 0.08, 0.82)) {
        steal(d, f.from, f.to);
        return true;
      }
    }
    return false;
  }

  function flightTick() {
    if (!flight) return;
    const f = flight;
    if (f.deflected) {
      // A defender met the ball after release. Start the rebound at contact
      // instead of completing the planned path through the basket first.
      f.ex = state.ball.x;
      f.ez = state.ball.z;
      finishShot(f);
      return;
    }
    const previousT = f.t / f.duration;
    const previousX = state.ball.x, previousZ = state.ball.z;
    f.t += TICK;
    const t = clamp(f.t / f.duration, 0, 1);
    if (f.kind === "return") {
      const ball = state.ball;
      if (f.t < RETURN_DROP_TIME) {
        const drop = f.t / RETURN_DROP_TIME;
        ball.y = f.sy - (f.sy - BALL_RADIUS) * (0.25 * drop + 0.75 * drop * drop);
      } else {
        const bounce = clamp((f.t - RETURN_DROP_TIME) / (f.duration - RETURN_DROP_TIME), 0, 1);
        placeBallAtHand(f.to, 0.22, 0.37);
        ball.x = f.sx + (ball.x - f.sx) * bounce;
        ball.z = f.sz + (ball.z - f.sz) * bounce;
        ball.y =
          BALL_RADIUS + (f.ey - BALL_RADIUS) * bounce + 4 * f.arcHeight * bounce * (1 - bounce);
      }
      if (t === 1) catchBall(f.to);
      return;
    }
    if (f.kind === "pass") {
      f.ex = f.to.x;
      f.ez = f.to.z;
    }
    if (f.dunkStyle) {
      f.from.x = f.takeoff.x + (f.landing.x - f.takeoff.x) * t;
      f.from.z = f.takeoff.z + (f.landing.z - f.takeoff.z) * t;
      f.from.vx = f.from.vz = f.from.moving = 0;
    }
    state.ball.x = f.sx + (f.ex - f.sx) * t;
    state.ball.z = f.sz + (f.ez - f.sz) * t;
    state.ball.y = f.sy + (f.ey - f.sy) * t + 4 * f.arcHeight * t * (1 - t);
    if (f.dunkStyle) {
      const sweep = Math.sin(Math.PI * t);
      const back =
        f.dunkStyle === "tomahawk" ? -0.48 * sweep : f.dunkStyle === "reverse" ? -0.23 * sweep : 0;
      const side =
        (f.dunkStyle === "reverse" ? 0.56 : f.dunkStyle === "tomahawk" ? 0.26 : 0) *
        sweep *
        f.from.shootingSide;
      const angle = f.from.heading;
      state.ball.x += back * Math.cos(angle) - side * Math.sin(angle);
      state.ball.z += back * Math.sin(angle) + side * Math.cos(angle);
      if (f.dunkStyle === "reverse") state.ball.y -= 0.18 * sweep;
      if (f.dunkStyle === "tomahawk") state.ball.y += 0.21 * sweep;
    }
    if (f.dunkStyle && f.highlight)
      Object.assign(state.ball, signatureBall(f.highlight, t, f.from, f));
    if (f.triedMask != null && interceptPass(f, previousT, t, previousX, previousZ)) return;
    if (t < 1) return;
    if (f.kind === "shot") finishShot(f);
    else if (f.kind === "loose") rebound(f);
    else {
      catchBall(f.to);
      creditPass(f.from, f.to);
      lastPass = { from: f.from, to: f.to, time: state.elapsed };
      state.assistCatchAt = state.elapsed;
    }
  }

  function movement(p, dx, dz, speed, target = null) {
    const magnitude = Math.hypot(dx, dz);
    if (target) speed = Math.min(speed, magnitude * 3.2);
    const scale = magnitude > 0.01 ? speed / (target ? magnitude : Math.max(1, magnitude)) : 0;
    const tx = dx * scale,
      tz = dz * scale;
    const smooth = target ? 0.19 : 0.31;
    p.vx += (tx - p.vx) * smooth;
    p.vz += (tz - p.vz) * smooth;
    p.x = clamp(p.x + p.vx * TICK, -13.52, 13.52);
    p.z = clamp(p.z + p.vz * TICK, -7.03, 7.03);
    p.moving = Math.hypot(p.vx, p.vz);
    p.phase = (p.phase + p.moving * TICK * 2.5) % (Math.PI * 2);
    if (p.moving > 0.28 && p.actionTimer <= 0) p.heading = Math.atan2(p.vz, p.vx);
  }

  function moveTo(p, x, z, speed) {
    movement(p, x - p.x, z - p.z, speed, true);
  }

  function offensiveSpot(p, holder) {
    const s = direction(p.team),
      lane = lanes[p.slot];
    const advance = clamp((holder ? holder.x * s : 10) + 6.6, -4.0, 12.6);
    let x = Math.min(lane.x, advance);
    let z = lane.z;
    const beat = (possessionAge + p.slot * 1.8) % 8.5;
    const drive = holder && distance(holder, rim(p.team)) < 4.0;
    if (p.slot >= 3 && beat < 2.7 && advance > 7 && !drive) {
      x = 10.6;
      z = (p.slot === 3 ? -1 : 1) * 1.9;
    } else if (p.slot === 0 && holder && holder.slot !== 0) {
      x = clamp(advance - 4.3, -3, 4.8);
      z = holder.z > 0 ? -2 : 2;
    }
    if (flight?.kind === "shot" && (p.slot >= 3 || flight.from === p)) {
      x = 10.8;
      z = lane.z * 0.45;
    }
    return { x: x * s, z };
  }

  function scouted(player) {
    return (unassistedThrees.get(player.id) ?? 0) >= 2;
  }

  function pressMatchup(p) {
    // Last Look can start with a defender ready for the guard's jumper.
    // The Run earns this attention only after two unassisted threes.
    return lookPress ? p.slot === 0 && shotMode(p) === "jump" :
      halfCourtRun && scouted(p) && shotValue(p) === 3;
  }

  // A prepared defender can get a hand up without a running jump. This is a
  // visible physical stance on a specific matchup, released by a screen or
  // separation. The box, release and resulting block use this very same mark.
  function setTightCoverage(defender, holder) {
    const facingRim = holder && (defender.x - holder.x) * (RIM_X - holder.x) +
      (defender.z - holder.z) * -holder.z > 0;
    if (holder?.team === 0 && holder.slot === defender.slot && pressMatchup(holder) &&
      facingRim && distance(defender, holder) < CONTEST_REACH &&
      !screenSlows(defender) && defender.cooldown <= 0) {
      defender.tightOn = holder.id;
      if (defender.actionTimer <= 0) {
        defender.heading = Math.atan2(holder.z - defender.z, holder.x - defender.x);
        defender.anim = "block";
      }
    } else delete defender.tightOn;
  }

  function defenderTarget(p, holder) {
    const marked = sides[1 - p.team][p.slot];
    const hoop = rim(1 - p.team);
    if (flight?.kind === "loose") return { x: flight.ex, z: flight.ez };
    const onBall = holder === marked;
    const dx = hoop.x - marked.x,
      dz = -marked.z,
      len = Math.max(0.1, Math.hypot(dx, dz));
    const closeout = pressureEnabled
      ? 0.16 + (gathered > 0.7 && heldCharge === marked.id ? 0.42 : 0)
      : 0;
    const tight = preparedDefense && p.team === 1 && onBall && pressMatchup(marked);
    const cushion = tight ? 0.66 : onBall ? 1.28 + (94 - p.defense) * 0.014 - closeout : 1.65;
    let x = marked.x + (dx / len) * cushion,
      z = marked.z + (dz / len) * cushion;
    // A guard's burst can get a step on a defender. Help collapses from the weak side.
    if (!onBall && holder && p.slot >= 3 && distance(holder, hoop) < 3.9 && marked.slot !== 0) {
      x = 0.67 * x + 0.33 * holder.x;
      z = 0.67 * z + 0.33 * holder.z;
    }
    return { x: clamp(x, -13, 13), z: clamp(z, -6.95, 6.95) };
  }

  function cpuBall(p) {
    const s = direction(p.team);
    const target = rim(p.team),
      range = distance(p, target);
    const gap = defensiveSpace(p);
    const lane = p.slot === 1 ? -1 : p.slot === 2 ? 1 : p.z < 0 ? -1 : 1;
    const nearArc = shotValue(p) === 3 && range < 9.3;
    if (aiTimer <= 0) {
      const rushed = state.shotClock < 1.9 || state.seconds < 1.3;
      const three =
        nearArc && ballAge > 0.26 && random() < (p.shoot / 100) * (gap > 1.6 ? 0.93 : 0.56);
      const wantsShot =
        (range < 2.65 && ballAge > 0.18) ||
        three ||
        (range < 6.7 && possessionAge > 6.7 && random() < 0.53);
      if (rushed || wantsShot) {
        shoot(p, clamp(0.74 + (random() - 0.5) * 0.5, 0.12, 1.0), true);
        movement(p, 0, 0, 0);
        return;
      }
      if (ballAge > 0.65 && p.x * s > 1.0 && random() < (range > 9 ? 0.36 : 0.46)) {
        // Skip passes make the defense cover the whole width of the court.
        const swing = random() < 0.53;
        const side = random() < 0.5 ? -1 : 1;
        pass(p, 0, swing ? side : 0);
        movement(p, 0, 0, 0);
        return;
      }
      aiTimer = 0.27 + random() * 0.44;
    }
    // Keep a diagonal driving lane so a retreating defender must give up space.
    const wingCatch = (p.slot === 1 || p.slot === 2) && nearArc && ballAge < 0.9;
    const targetZ = wingCatch ? p.z : range > 7 ? lane * 2.8 : lane * 0.72;
    const run = 4.6 + (p.speed - 55) * 0.034 + (possessionAge > 6 ? 0.45 : 0);
    moveTo(p, wingCatch ? p.x : target.x - s * 0.72, targetZ, run);
  }

  function switchDefender(team) {
    const target = byId.get(state.ball.holder) || state.ball;
    const next = nearest(sides[team], target, selection(team));
    if (next) select(team, next.id);
  }

  function animate(p) {
    p.cooldown = Math.max(0, p.cooldown - TICK);
    p.burst = Math.max(0, p.burst - TICK);
    p.actionTimer = Math.max(0, p.actionTimer - TICK);
    p.jump = 0;
    if (p.actionTimer > 0) {
      const high = JUMP_HEIGHTS[p.anim] || 0;
      p.jump = high * Math.sin(Math.PI * (1 - p.actionTimer / p.actionDuration));
    } else p.anim = p.moving > 0.42 ? "run" : "idle";
  }

  function tickGather(p) {
    if (!pressureEnabled) return false;
    const defender = nearest(sides[1 - p.team], p);
    const gap = distance(p, defender);
    gatherLimit ??= 1.6 + 0.5 * clamp((gap - 1.4) / 2, 0, 1);
    gathered += TICK;
    const remaining = Math.max(0, gatherLimit - gathered);
    state.shotPressure = { remaining, limit: gatherLimit, warning: remaining <= 0.65 };
    if (remaining > 1e-8) return false;
    if (gap <= 2.05) {
      steal(defender, p);
      feedback(p.team, "Held too long · stripped");
    } else {
      stat(p, "turnovers");
      changeChemistry(p.team, -8, "Turnover");
      event("violation", surn(p) + " holds the gather too long", p.team, p);
      inbound(1 - p.team);
      feedback(p.team, "Held too long · turnover");
    }
    return true;
  }

  function humanDefense(p, controls) {
    if (controls.contest) defenseAction(p, true, "contest");
    else if (controls.steal) defenseAction(p, true, "steal");
    else if (controls.action) defenseAction(p);
  }

  function humanMover(p, controls, holder) {
    const input = inputs[p.team];
    const ownsPull =
      input.pullOwner === p.id &&
      ((!pressureEnabled && !openCourt) || input.pullCatch === state.catchId);
    const x = clamp(Number(controls.x) || 0, -1, 1),
      z = clamp(Number(controls.z) || 0, -1, 1);
    if (
      (openCourt ||
        (holder === p && state.ball.holder === p.id) ||
        (p === prospect && state.possession === 0)) &&
      controls.action &&
      p.cooldown <= 0
    ) {
      p.burst = 0.45;
      p.cooldown = 0.95;
    } else if (!modernShooting && p.team !== state.possession) humanDefense(p, controls);
    if (!practice && holder === p && state.ball.holder === p.id && controls.pass) {
      pass(p, x, z);
      return;
    }
    if (holder === p && state.ball.holder === p.id && !flight) {
      if (modernShooting && controls.cancelShot && heldCharge === p.id) cancelCharge();
      const requestedMode = controls.pullShot?.kind ?? "jump";
      const inPaint = shotMode(p) === "dunk";
      const available =
        skillShooting && inPaint
          ? requestedMode === "layup" || requestedMode === "dunk"
          : requestedMode === shotMode(p);
      const choosingDunk = skillShooting && pendingFinishChoice && requestedMode === "dunk";
      const pullMatchesMode =
        !modernShooting || choosingDunk || (gatherMode ? requestedMode === gatherMode : available);
      if (controls.pullShot?.phase === "aim" && ownsPull && pullMatchesMode) {
        if (!gatherMode)
          pendingFinishChoice =
            skillShooting && requestedMode === "layup" && controls.pullShot.power === 0;
        if (choosingDunk || controls.pullShot.power > 0) pendingFinishChoice = false;
        gatherMode = requestedMode;
        pointerCharge = true;
        heldCharge = p.id;
        state.shotPower = clamp(controls.pullShot.power, 0, 1);
        state.shotGuide =
          gatherMode === "dunk"
            ? null
            : directionalShooting
              ? aimShotGuide(p, controls.pullShot, skillShooting ? gatherMode : "legacy")
              : projectPull(
                  p,
                  controls.pullShot,
                  distance(p, rim(p.team)) < 1.72 && (defensiveSpace(p) > 0.87 || p.burst > 0.1),
                  assistedShooting,
                );
      } else if (controls.pullShot?.phase === "release" && ownsPull && pullMatchesMode) {
        shoot(p, IDEAL_RELEASE, false, controls.pullShot);
        return;
      } else if (modernShooting && controls.pullShot && !pullMatchesMode) {
        cancelCharge();
        // The first sample selects the gesture for the entire stroke. A
        // stale remote swipe cannot turn into a jumper on the next frame.
        input.pullOwner = false;
      } else if (!controls.pullShot && controls.shoot && !input.previousShoot) {
        heldCharge = p.id;
        chargeTime = 0;
        gatherMode =
          skillShooting && inPaint && !controls.sprint
            ? "layup"
            : modernShooting
              ? shotMode(p)
              : "jump";
        pointerCharge = false;
        keyboardAim = 0;
      }
      if (!controls.pullShot && heldCharge === p.id) {
        if (controls.shoot) {
          if (directionalShooting && gatherMode !== "dunk") {
            keyboardAim = clamp(keyboardAim + z * direction(p.team) * 1.6 * TICK, -1, 1);
            state.shotGuide = aimShotGuide(
              p,
              { power: SWIPE_GUIDE.target, aim: keyboardAim },
              skillShooting ? gatherMode : "legacy",
            );
          }
          if (!modernShooting) {
            chargeTime += TICK;
            state.shotPower =
              chargeTime <= 0.9
                ? Math.min(1, chargeTime / 0.9)
                : clamp(1 - (chargeTime - 0.9) * 0.85, 0.12, 1);
          }
        } else {
          if (
            skillShooting &&
            multiplayer &&
            p.team === 1 &&
            !pointerCharge &&
            Number.isFinite(controls.keyReleaseSeconds) &&
            controls.keyReleaseSeconds >= 0 &&
            controls.keyReleaseSeconds <= 2.1
          )
            chargeTime = controls.keyReleaseSeconds;
          const keyboardFinish =
            gatherMode === "dunk"
              ? {
                  power: skillShooting ? keyPower(p, gatherMode) : controls.sprint ? 1 : 0.78,
                  aim: z * direction(p.team),
                }
              : null;
          shoot(p, state.shotPower ?? 0.05, false, null, keyboardFinish);
          return;
        }
      }
      if (modernShooting && heldCharge === p.id) {
        // Plant for the finish. Residual dribble velocity must not turn a
        // correctly selected dunk into a long-distance teleport at release.
        if (skillShooting || gatherMode === "dunk" || (directionalShooting && !pointerCharge))
          p.vx = p.vz = 0;
        chargeTime += TICK;
        state.releaseCue = skillShooting
          ? skillReleaseCue(
              state,
              p,
              gatherMode,
              pointerCharge
                ? (controls.pullShot?.power ?? state.shotPower)
                : keyPower(p, gatherMode),
              state.shotGuide,
              deepRules,
              heaveRules,
            )
          : assistedShooting
            ? releaseCueFor(p, gatherMode, chargeTime)
            : timedReleaseCue(p, gatherMode, chargeTime);
        if (!pointerCharge) state.shotPower = state.releaseCue.progress;
      }
      if (heldCharge === p.id && tickGather(p)) return;
      if (!heldCharge && gathered > 0) {
        // A pump fake keeps its accumulated pressure until the handler dribbles again.
        gathered = Math.max(0, gathered - TICK * 0.75);
        if (gathered === 0) gatherLimit = null;
      }
    }
    const sprint = Boolean(controls.sprint) && p.stamina > 0.12;
    const running = sprint && Math.hypot(x, z) > 0.3;
    if (laneRules && running && heldCharge !== p.id && (!practice || openCourt))
      recentSprint.set(p.id, state.elapsed);
    p.stamina = clamp(
      p.stamina + TICK * (running ? -0.21 : 0.13),
      0.06,
      1,
    );
    let speed = 4.8 + (p.speed - 50) * 0.042 + (sprint ? 1.3 : 0) + (p.burst > 0 ? 2.0 : 0);
    if (heldCharge === p.id) speed *= 0.28;
    if (p.actionTimer > 0 && p.anim === "block") speed *= 0.45;
    if (p.actionTimer > 0 && p.anim === "reach") speed *= 0.52;
    if (holder === p && p.burst <= 0 && Math.hypot(x, z) > 0.1) {
      const d = nearest(sides[1 - p.team], p);
      const gap = distance(p, d);
      if (gap < 1.0 && (d.x - p.x) * x + (d.z - p.z) * z > 0) speed *= 0.57;
    }
    if (practice && !openCourt) {
      movement(p, 0, 0, 0);
    } else if (
      heldCharge === p.id &&
      (skillShooting || gatherMode === "dunk" || (directionalShooting && !pointerCharge))
    )
      movement(p, 0, 0, 0);
    else if (p.burst > 0 && Math.hypot(x, z) < 0.2) movement(p, direction(p.team), 0, speed);
    else movement(p, x, z, speed);
  }

  function resetDribble() {
    // A new catch or gather starts with the ball in hand at the top of the arc.
    dribblePhase = 0.5;
    dribbleUpdatedAt = state.elapsed;
    state.bounceAt = null;
  }

  function placeBallAtHand(p, forward, side, angle = p.heading) {
    const hand = side * p.shootingSide;
    state.ball.x = p.x + Math.cos(angle) * forward - Math.sin(angle) * hand;
    state.ball.z = p.z + Math.sin(angle) * forward + Math.cos(angle) * hand;
  }

  function updateBall() {
    if (flight) {
      flightTick();
      return;
    }
    const p = byId.get(state.ball.holder);
    if (!p) return;
    const gathering = heldCharge === p.id;
    const a = gathering ? Math.atan2(-p.z, rim(p.team).x - p.x) : p.heading;
    const side = gathering ? 0.15 : 0.37;
    placeBallAtHand(p, 0.22, side, a);
    if (gathering || !assistedShooting) {
      resetDribble();
      const oldPhase = state.elapsed * (p.moving > 1.5 ? 10.5 : 7.8);
      state.ball.y = gathering
        ? 1.1 + 0.81 * state.shotPower
        : 0.22 + 0.92 * Math.abs(Math.sin(oldPhase));
      return;
    }
    // Integrating the cadence keeps the ball continuous as the player starts or stops.
    const bouncesPerSecond = 1.9 + 0.65 * clamp(p.moving / 5.5, 0, 1);
    dribblePhase += (state.elapsed - dribbleUpdatedAt) * bouncesPerSecond;
    dribbleUpdatedAt = state.elapsed;
    if (dribblePhase >= 1) {
      dribblePhase -= 1;
      state.bounceAt = state.elapsed;
    }
    const height = state.bounceAt === state.elapsed ? 0 : 4 * dribblePhase * (1 - dribblePhase);
    state.ball.y = BALL_RADIUS + height;
  }

  function tick(commands) {
    const homeInput = commands[0];
    if (state.phase === "final") return;
    modernShooting =
      !homeInput.legacyShooting && !homeInput.legacyPressure && !homeInput.legacyPhysics;
    assistedShooting = modernShooting && !homeInput.legacyDifficulty;
    directionalShooting = assistedShooting && !homeInput.legacyAim;
    skillShooting = directionalShooting && !homeInput.legacySkill;
    laneRules = skillShooting && !homeInput.legacyPassing;
    deepRules = laneRules && !homeInput.legacyRange;
    heaveRules = deepRules && !homeInput.legacyHeave;
    if (!assistedShooting && state.elapsed === 0) updateBall();
    chemistryEnabled = !practice && !homeInput.legacyPhysics;
    pressureEnabled =
      !practice &&
      !homeInput.legacyPressure &&
      !homeInput.legacyPhysics &&
      commands.some((c) => !c.auto);
    state.elapsed += TICK;
    if (state.shotFeedback && state.shotFeedback.until <= state.elapsed) state.shotFeedback = null;
    if (state.awayShotFeedback?.until <= state.elapsed) state.awayShotFeedback = null;
    if (state.phase !== "live") {
      if (pressureEnabled) {
        // A draw started before the inbound cannot arm on the next possession.
        for (const team of humanTeams) {
          inputs[team].pullOwner = commands[team].pullShot ? false : null;
          inputs[team].pullCatch = null;
        }
      }
      if (netDrop > 0) {
        netDrop = Math.max(0, netDrop - TICK);
        const falling = 0.83 - netDrop;
        state.ball.y = Math.max(0.13, RIM_HEIGHT - 1.3 * falling - 4.9 * falling * falling);
      }
      phaseTime -= TICK;
      for (const p of players) {
        p.moving *= 0.82;
        animate(p);
      }
      if (phaseTime <= 0 && state.phase !== "practiceResult") {
        if (state.phase === "period") {
          state.quarter++;
          state.seconds = state.quarter > periodCount ? 15 : periodLength;
          stagePossession((state.quarter - 1) % 2, true);
          event(
            "tip",
            state.quarter > periodCount
              ? "Overtime · play"
              : "Quarter " + state.quarter + " starts",
            state.possession,
          );
        } else stagePossession(nextPossession);
      }
      return;
    }
    for (const team of humanTeams) {
      const c = commands[team],
        input = inputs[team];
      const selected = selection(team);
      if (c.auto && !input.previousAuto && state.possession === team) cancelCharge();
      // A held finger belongs to this catch even if the ball later comes back to it.
      if (c.pullShot && input.pullOwner === null) {
        input.pullOwner = state.ball.holder === selected ? selected : false;
        input.pullCatch = state.catchId;
      } else if (!c.pullShot) {
        input.pullOwner = null;
        if (pointerCharge && state.possession === team) cancelCharge();
      }
      if (prospect && team === 0 && c.pass && !c.auto && state.possession === 0) {
        const handler = byId.get(state.ball.holder);
        if (handler && handler !== prospect) pass(handler, 0, 0, prospect);
      }
      if (c.switch && state.possession !== team && !c.auto) switchDefender(team);
      if (c.screen && !c.auto && !practice) requestPick(team);
    }
    tickPick();
    possessionAge += TICK;
    ballAge += TICK;
    aiTimer -= TICK;
    for (const p of players) animate(p);
    // A contest arriving on the release tick is already up for either team.
    // Resolve it before the roster-ordered movement loop can launch the ball.
    const defenseTeam = 1 - state.possession;
    const defenseInput = commands[defenseTeam];
    if (modernShooting && defenseInput && !defenseInput.auto) {
      humanDefense(byId.get(selection(defenseTeam)), defenseInput);
    }
    const holder = byId.get(state.ball.holder);
    if (preparedDefense && holder?.team === 0) {
      // Evaluate a fast release against the position and screen at this tick,
      // before roster iteration lets the shooter move the ball into flight.
      setTightCoverage(sides[1][holder.slot], holder);
    }
    for (const p of players) {
      if (practice && p.id !== state.practiceShooterId) continue;
      if (flight?.dunkStyle && flight.from === p) continue;
      const c = commands[p.team];
      const isHuman = !!c && p.id === selection(p.team) && !c.auto;
      // Lead the roller until the catch, unless the user steers the receiver.
      const leadingRoll =
        pick?.screener === p &&
        flight?.kind === "pass" &&
        flight.to === p &&
        Math.hypot(c?.x || 0, c?.z || 0) <= 0.2;
      if (isHuman && !leadingRoll) {
        humanMover(p, c, holder);
        if (state.phase !== "live") break;
        continue;
      }
      if (p === holder && state.ball.holder === p.id) {
        cpuBall(p);
        continue;
      }
      if (flight?.kind === "loose") {
        moveTo(p, flight.ex, flight.ez, 3.5 + (p.speed - 50) * 0.035);
        continue;
      }
      if (p.team === state.possession) {
        if (pick?.screener === p) {
          const pace = playFor(p.team).stage === "screen" ? 2.7 : 5.4 + (p.speed - 60) * 0.04;
          moveTo(p, pick.spot.x, pick.spot.z, pace);
          continue;
        }
        const target = offensiveSpot(p, holder);
        moveTo(p, target.x, target.z, 4.1 + (p.speed - 50) * 0.04);
      } else {
        const target = defenderTarget(p, holder);
        const screened = screenSlows(p);
        const pace =
          4.4 + (p.defense - 55) * 0.034 + (pressureEnabled && holder?.slot === p.slot ? 0.22 : 0);
        moveTo(p, target.x, target.z, screened ? pace * 0.24 : pace);
        if (preparedDefense && p.team === 1) setTightCoverage(p, byId.get(state.ball.holder));
        if (
          !screened &&
          !p.tightOn &&
          holder &&
          holder.id === state.ball.holder &&
          p.cooldown <= 0 &&
          ballAge > 0.6 &&
          distance(p, holder) < 1.45 &&
          random() < TICK * (0.09 + p.defense * 0.001)
        ) {
          defenseAction(p, false);
        }
      }
    }
    if (practice) {
      updateBall();
      return;
    }
    // Let a shot released on the final tick resolve before the horn.
    if (gameClockRunning) {
      state.seconds = Math.max(0, state.seconds - TICK);
      if (state.seconds < 1e-7) {
        state.seconds = 0;
        endPending = true;
        gameClockRunning = false;
      }
    }
    const airborneShot = flight && (flight.kind === "shot" || flight.kind === "loose");
    if (!airborneShot) state.shotClock = Math.max(0, state.shotClock - TICK);
    if (endPending && flight?.kind !== "shot") {
      finishPeriod();
      return;
    }
    if (state.shotClock < 1e-7 && !airborneShot) {
      const team = state.possession;
      if (holder) stat(holder, "turnovers");
      else state.teamStats[team].turnovers++;
      changeChemistry(team, -8, "Turnover");
      event("violation", "Shot-clock violation", team);
      inbound(1 - team);
      return;
    }
    updateBall();
  }

  stagePossession(0, true);
  if (practice) {
    const shooter = sides[0][0];
    for (const p of players) {
      if (p !== shooter) {
        p.x = -30 - p.slot;
        p.z = p.team === 0 ? -16 : 16;
      }
    }
    shooter.x = clamp(practiceSpot.x, -13.52, 13.52);
    shooter.z = clamp(practiceSpot.z, -7.03, 7.03);
    shooter.heading = Math.atan2(-shooter.z, RIM_X - shooter.x);
    updateBall();
    state.playCall.available = false;
  }
  event("tip", "Opening possession", 0, sides[0][0]);

  function queueInput(controls, input) {
    for (const edge of CONTROL_EDGES) input.pending[edge] ||= !!controls[edge];
    const raw = controls.pullShot;
    const pull =
      raw &&
      (raw.phase === "aim" || raw.phase === "release") &&
      Number.isFinite(raw.power) &&
      Number.isFinite(raw.aim)
        ? raw
        : null;
    if (pull?.phase === "release" && !input.previousRelease) input.queuedPull = { ...pull };
    input.previousRelease = pull?.phase === "release";
    return { ...controls, pullShot: pull?.phase === "aim" ? pull : null };
  }

  function update(dt, homeControls = {}, awayControls = {}) {
    if (!Number.isFinite(dt) || dt <= 0 || state.phase === "final" || state.phase === "lastLookResult") return state;
    const controls = [homeControls, awayControls];
    const continuous = humanTeams.map((team) => queueInput(controls[team], inputs[team]));
    // Long background-tab gaps pause the match instead of skipping possessions.
    accumulator += Math.min(dt, 0.25);
    while (accumulator + 1e-10 >= TICK) {
      const commands = continuous.map((c, team) => ({
        ...c,
        ...inputs[team].pending,
        pullShot: inputs[team].queuedPull ?? c.pullShot,
      }));
      tick(commands);
      for (const team of humanTeams) {
        const input = inputs[team];
        input.queuedPull = null;
        for (const edge of CONTROL_EDGES) input.pending[edge] = false;
        input.previousShoot = !!commands[team].shoot;
        input.previousAuto = !!commands[team].auto;
      }
      accumulator -= TICK;
      if (state.phase === "lastLookResult") break;
    }
    for (const team of humanTeams) {
      playFor(team).available =
        !practice &&
        state.phase === "live" &&
        state.possession === team &&
        state.ball.holder === selection(team) &&
        calledQuarter[team] !== state.quarter;
    }
    return state;
  }
  return { state, update };
}

// Both devices play facing their attacking rim. IDs stay in host space so each
// renderer can keep its player models across catches, substitutions and snapshots.
export function viewForSide(state, side) {
  if (side !== 1) return state;
  const reverseTeams = ([home, away]) => [away, home];
  const mirrorEvent = (entry) =>
    entry && { ...entry, team: entry.team == null ? null : 1 - entry.team };
  const guide = state.shotGuide;
  return {
    ...state,
    players: state.players.map((p) => ({
      ...p,
      team: 1 - p.team,
      x: -p.x,
      z: -p.z,
      vx: -p.vx,
      vz: -p.vz,
      heading: p.heading + Math.PI,
    })),
    teams: reverseTeams(state.teams),
    score: reverseTeams(state.score),
    teamStats: reverseTeams(state.teamStats),
    chemistry: state.chemistry && reverseTeams(state.chemistry),
    possession: 1 - state.possession,
    controlled: state.awayControlled,
    awayControlled: state.controlled,
    playCall: state.awayPlayCall,
    awayPlayCall: state.playCall,
    shotFeedback: state.awayShotFeedback,
    awayShotFeedback: state.shotFeedback,
    ball: { ...state.ball, x: -state.ball.x, z: -state.ball.z },
    shotGuide: guide && {
      ...guide,
      releaseX: -guide.releaseX,
      releaseZ: -guide.releaseZ,
      targetX: -guide.targetX,
      targetZ: -guide.targetZ,
    },
    events: state.events.map(mirrorEvent),
    lastEvent: mirrorEvent(state.lastEvent),
  };
}
