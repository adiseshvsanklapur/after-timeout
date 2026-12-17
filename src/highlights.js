// Fold extra presentation into the existing shot and score events. The actor's
// choices unlock each move. None of these rules roll the match's random stream.
export const HIGHLIGHTS = Object.freeze({
  eastbay: {
    name: "Eastbay",
    call: "EASTBAY!",
    hint: "Sprint into the lane, then dunk with a full diagonal swipe. In the dunk drill, go full length at 45°.",
  },
  spinEastbay: {
    name: "360 Eastbay",
    call: "360 EASTBAY!",
    hint: "Catch near the rim, take a sprint step and finish with a full diagonal dunk swipe.",
  },
  spin360: {
    name: "Full circle",
    call: "360!",
    hint: "Pass to a teammate at the rim. On the catch, take a full straight swipe up within 1.2 seconds.",
  },
  lookAway: {
    name: "Look-away",
    call: "LOOK AWAY!",
    hint: "Make a centered catch-and-shoot three within 1.2 seconds of a pass.",
  },
  nightNight: {
    name: "Night night",
    call: "NIGHT NIGHT!",
    hint: "Tie the game or take the lead with a three in the last eight seconds of the final quarter or overtime.",
  },
  stomp: {
    name: "Power stomp",
    call: "POWER STOMP!",
    hint: "Finish a dunk with a defender less than a metre away at takeoff.",
  },
});

export function signatureDunk(style, power, aim, driving, onCatch, drill) {
  if (power < 0.9) return null;
  if (style === "reverse" && onCatch && driving) return "spinEastbay";
  if (style === "reverse" && (driving || (drill && Math.abs(aim) >= 0.95))) return "eastbay";
  if (style === "tomahawk" && onCatch) return "spin360";
  return null;
}

export function madeCelebration({ points, dunk, inTraffic, closing, priorMargin }) {
  if (points === 3 && closing && priorMargin <= 0 && priorMargin + points >= 0) return "nightNight";
  if (dunk && inTraffic) return "stomp";
  return null;
}

const clamp01 = (value) => Math.max(0, Math.min(1, value));
const smooth = (value) => {
  const u = clamp01(value);
  return u * u * (3 - 2 * u);
};

export function signatureTurn(t, hand, style) {
  if (style === "spin360" || style === "spinEastbay") return Math.PI * 2 * hand * smooth(t);
  if (style === "eastbay") return hand * 0.76 * Math.sin(Math.PI * clamp01(t));
  return 0;
}

// During a signature the ball stays in hand until the last part of the dunk.
// Position is presentation-only. Collision and shot resolution use the same
// release, arrival time and rim crossing as an ordinary dunk.
export function signatureBall(style, t, player, flight) {
  const hand = player.shootingSide;
  const heading = player.heading + signatureTurn(t, hand, style);
  let forward, side, height;
  if (style === "eastbay" || style === "spinEastbay") {
    // The ball crosses under the lifted thigh and comes up on the other side.
    const transfer = smooth((t - 0.12) / 0.42);
    forward = 0.2 + 0.21 * Math.sin(Math.PI * transfer);
    side = hand * (0.34 - 0.7 * transfer);
    height = 1.04 - 0.34 * Math.sin(Math.PI * transfer) + 0.36 * transfer;
  } else {
    forward = 0.25;
    side = hand * 0.43;
    height = 1.28 + 0.52 * smooth(t);
  }
  const c = Math.cos(heading),
    s = Math.sin(heading);
  const take = smooth(t / 0.12),
    finish = smooth((t - 0.54) / 0.46);
  function carry(from, body, to) {
    const inHand = from + (body - from) * take;
    return inHand + (to - inHand) * finish;
  }
  return {
    x: carry(flight.sx, player.x + c * forward - s * side, flight.ex),
    y: carry(flight.sy, player.jump + height, flight.ey),
    z: carry(flight.sz, player.z + s * forward + c * side, flight.ez),
  };
}

// A score and the final horn can arrive in the same packet. Keep the precise
// scoring event for the dead-ball pose, until the next possession begins.
export function recentScore(state, time) {
  if (state.phase === "live") {
    // Open Court plays through a make while the ball drops and returns.
    const score = state.lastEvent;
    if (!state.openCourt || state.ball?.holder || score?.type !== "score") return null;
    const age = time - score.time;
    return age >= 0 && age <= 0.91 ? score : null;
  }
  const events = state.events || [];
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i];
    const age = time - e.time;
    if (age > 0.91) break;
    if (e.type === "score" && age >= 0) return e;
  }
  return null;
}

// Choose the broadcast at release. A miss has the same opening angle as a
// make, and a new live possession always takes back the entire screen.
const dunkTitles = { reverse: "Reverse dunk", tomahawk: "Tomahawk", power: "Power dunk" };
const endOfFlight = new Set(["miss", "block", "rebound", "steal", "pass", "inbound", "tip", "turnover"]);

export function createHighlightDirector() {
  let take = null;
  function observe(event, state, fixture = {}) {
    if (event.type === "shot") {
      take = null;
      const shooter = state.players.find((p) => p.id === event.playerId);
      if (!shooter || (event.team !== 0 && event.team !== 1)) return null;
      const dir = event.team ? -1 : 1;
      const range = Number.isFinite(event.range)
        ? event.range
        : Math.hypot(dir * 12.4 - shooter.x, shooter.z);
      const dunk = !!(event.dunk || event.dunkStyle);
      const drill = !!state.practiceShooterId && !state.openCourt;
      const margin = state.score[event.team] - state.score[1 - event.team];
      const clutch = state.quarter >= state.quarters && state.seconds <= 8 && margin >= -3 && margin <= 0;
      let title;
      if (dunk) title = HIGHLIGHTS[event.highlight]?.name ?? dunkTitles[event.dunkStyle] ?? "Dunk";
      else if (event.points === 3) {
        if (event.highlight === "lookAway") title = HIGHLIGHTS.lookAway.name;
        else if (clutch && !drill) title = "Clutch three";
        else if (range >= 8.1) title = dir * shooter.x < 0 ? "Backcourt heave" : "Deep three";
        else if (drill) title = "Three-pointer";
      }
      if (!title) return null;
      take = {
        id: event.id,
        at: event.time,
        madeAt: null,
        team: event.team,
        playerId: shooter.id,
        dir,
        x: shooter.x,
        z: shooter.z,
        range,
        title,
        kind: dunk ? "dunk" : "range",
        inset: event.team === 1 || Boolean(state.lockedPlayerId && shooter.id !== state.lockedPlayerId),
        featured: Boolean(fixture.featuredAtmosphere),
      };
      return take;
    }
    if (event.type === "score") {
      if (!take || event.playerId !== take.playerId || event.team !== take.team) {
        take = null;
        return null;
      }
      take.madeAt = event.time;
      take.inset = false;
      return take;
    }
    if (endOfFlight.has(event.type)) take = null;
    return null;
  }
  function frame(state, time = state.elapsed) {
    if (!take || take.dismissed || state.ball?.holder || time < take.at) return null;
    if (take.madeAt === null) {
      if (time - take.at > 1.55 || state.possession !== take.team || state.phase !== "live") return null;
    } else if (time - take.madeAt > (take.featured ? 0.74 : 0.51)) return null;
    return take;
  }
  return {
    observe, frame,
    reset() { take = null; },
    dismiss() { if (take) take.dismissed = true; },
    speed(state) {
      const current = frame(state);
      return current && !current.inset && current.madeAt === null
        ? (current.kind === "dunk" ? 0.52 : 0.73) : 1;
    },
  };
}
