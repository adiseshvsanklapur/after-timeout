import { courtsideLens, fixtureAtmosphere } from "./broadcast.js";

const clamp = x => Math.max(0, Math.min(1, x));
function ease(t, start, end) {
  const x = clamp((t - start) / (end - start));
  return x * x * (3 - 2 * x);
}
const pulse = (t, start, peak, end) => ease(t, start, peak) - ease(t, peak, end);

// Keep this cast independent of the actual final positions. Select from the
// players who finished the match, including a custom athlete in career games.
export function createPostgame(state, fixture) {
  const margin = state.score[0] - state.score[1];
  const winner = margin > 0 ? 0 : 1;
  const heated = !!fixtureAtmosphere(fixture).rivalry && Math.abs(margin) <= 3;
  const cast = [winner, 1 - winner].map(team => {
    const scorer = state.events.findLast(e => e.type === "score" && e.team === team)?.playerId;
    const priority = p => p.id === state.lockedPlayerId ? 3 : p.id === scorer ? 2 : 1;
    return state.players.filter(p => p.team === team)
      .sort((a, b) => priority(b) - priority(a) || b.points - a.points || a.slot - b.slot);
  });
  return { kind: "postgame", age: 0, length: 4.4, heated, winner, cast };
}

// From the sideline, close in on the meeting hands, then open up to include
// the team. In a close derby the lens pulls out as teammates get between them.
export function postgameCamera(w, h, scene) {
  const t = scene.age;
  const close = ease(t, 0, 1.3) - ease(t, scene.heated ? 1.55 : 2.1, 3.6);
  const angle = -.22 + .43 * ease(t, -.2, scene.length);
  const distance = 4.5 - .55 * close;
  // Leave the top fifth clear for the final score, including the jump.
  const raise = scene.heated ? 0 : .15 * pulse(t, 2.62, 3.25, 3.93);
  const focal = Math.min(h * (1.21 + .45 * close), w * (1.22 + .72 * close));
  return courtsideLens(w, h, Math.sin(angle) * distance, 1.56 - close * .46,
    Math.cos(angle) * distance, 0, 1.27 + .21 * close + raise, .1, focal, 1);
}

function pose(p, x, z, heading, movement, phase, outro = {}) {
  return { ...p, x, z, heading, moving: movement, phase,
    anim: "walkOn", jump: 0, actionTimer: 0, outro };
}

// Both players use a common target in court space regardless of body heights.
// They slap palms, pull the clasp down, step in shoulder to shoulder, break
// apart, then turn to the seats. The second player follows the first by a beat.
function dap(p, sign, t) {
  const approach = ease(t, -.12, 1.14);
  const reach = ease(t, .63, 1.24) - ease(t, 1.63, 2);
  const bump = pulse(t, 1.48, 2, 2.56);
  const turn = ease(t, 2.12, 3.35);
  const cheer = ease(t, 2.61 + .13 * sign, 3.17 + .13 * sign);
  const distance = 1.28 - .65 * approach - .26 * bump + .13 * turn;
  const heading = .33 + .1 * bump + turn * 1.14;
  const facing = sign < 0 ? heading : Math.PI - heading;
  const step = 2.55 * (1 - ease(t, .65, 1.18)) + 2.3 * bump + 2.2 * pulse(t, 2.18, 2.73, 3.43);
  const actor = pose(p, sign * distance, -.21 + .37 * approach + .42 * turn,
    facing, step, 5 * approach + 3.1 * ease(t, 1.55, 2.2) + 4 * turn,
    {
      lean: .053 * approach + .054 * bump - .075 * turn,
      bend: .083 * pulse(t, 1.47, 1.91, 2.38) + .092 * pulse(t, 2.6, 2.87, 3.24),
      tilt: -.09 * reach + .2 * bump - .11 * cheer,
      smile: true,
      near: -sign,
      clasp: reach,
      // Hit palm height, lower the joined hands, and release before the bump.
      palm: [sign * .018, 1.59 - .43 * ease(t, 1.29, 1.62), .54 + .1 * bump],
      raise: cheer,
      pump: pulse(t, 3.15 + .23 * sign, 3.58 + .23 * sign, 4.11 + .23 * sign),
    });
  actor.jump = sign < 0 ? .18 * pulse(t, 2.92, 3.24, 3.56) : 0;
  return actor;
}

function faceoff(p, sign, t) {
  const close = ease(t, -.16, 1.08);
  const retreat = ease(t, 1.89, 3.59);
  const lean = pulse(t, .67, 1.16, 1.88) + .7 * pulse(t, 1.81, 2.05, 2.44);
  const angle = .22 + .15 * retreat + .46 * ease(t, 3.47, 4.5);
  const x = sign * (1.28 - .96 * close + .78 * retreat);
  const pace = 2.7 * (1 - ease(t, .72, 1.1)) + 2.5 * pulse(t, 1.79, 2.7, 3.9);
  return pose(p, x, .1 + sign * .045, sign < 0 ? angle : Math.PI - angle, pace,
    5.9 * close - 5.42 * retreat, {
      near: -sign,
      tilt: .13 * lean - .18 * pulse(t, 2.12, 2.47, 2.87),
      lean: .075 * lean - .04 * retreat,
      argue: ease(t, .45, 1.18) - ease(t, 3.6, 4.28),
      gesture: .5 + .5 * Math.sin(8 * t + sign),
    });
}

// Two teammates enter from the flanks. A third steps into the gap with open
// hands, still facing the camera, once the pair has started to back away.
function breakUp(p, sign, t) {
  const step = ease(t, .86, 2.12);
  const easeOff = ease(t, 1.94, 3.68);
  const reach = ease(t, 1.38, 2.1) - ease(t, 3.43, 4.32);
  const x = sign * (2.23 - 1.37 * step + .88 * easeOff);
  const z = -1.85 + 1.61 * step + .09 * easeOff;
  const pace = 3.4 * pulse(t, .7, 1.56, 2.48) + 1.6 * pulse(t, 2.38, 3.28, 4.05);
  return pose(p, x, z, sign < 0 ? .75 : Math.PI - .75, pace, 10.3 * step - 4.6 * easeOff, {
    near: -sign,
    lean: .05,
    clasp: reach,
    palm: [sign * (.54 + .73 * ease(t, 1.91, 3.61)), 1.34, .23],
  });
}
function mediator(p, t) {
  const arrive = ease(t, 1.46, 2.86);
  return pose(p, -.24 * (1 - arrive), -2.85 + arrive * 2.88, Math.PI * .5,
    3.25 * pulse(t, 1.31, 2.2, 2.93), 14.1 * arrive,
    { separate: ease(t, 1.96, 2.62) - ease(t, 3.67, 4.44), tilt: .08 * Math.sin(t * 5) });
}

function sideline(p, slot, t, won) {
  const sign = slot % 2 ? -1 : 1;
  if (won) {
    const advance = ease(t, .36 + slot * .14, 3.86);
    const cheer = ease(t, .37 + slot * .28, 1.4 + slot * .28);
    // Leave the space between the two players clear as their palms meet.
    const x = slot === 4 ? -2.2 * (1 - ease(t, 2.38, 3.84)) : sign * (3.33 - 1.96 * advance);
    return pose(p, x, -3.3 + advance * (slot === 4 ? 2.08 : 3.12), Math.PI / 2 + sign * .52,
      3 * pulse(t, .36 + slot * .14, 1.78, 3.92), 15 * advance + slot, {
        raise: cheer, smile: true, near: -sign,
        pump: .5 + .5 * Math.sin(6 * t + slot * 2),
      });
  }
  const drift = .2 * slot + t * .78;
  return pose(p, sign * (2.03 + .48 * slot + .68 * drift), -4.22 - .3 * slot - .57 * drift,
    sign < 0 ? -2.45 : -.69, 2.64, drift * 6 + slot, { tilt: .29, lean: .12 });
}

export function postgamePose(state, scene) {
  const t = scene.age;
  const players = [];
  scene.cast.forEach((team, index) => team.forEach((p, slot) => {
    const side = index ? 1 : -1;
    if (scene.heated) {
      if (!slot) players.push(faceoff(p, side, t));
      else if (slot === 1) players.push(breakUp(p, side, t));
      else if (slot === 2 && !index) players.push(mediator(p, t));
      else players.push(sideline(p, slot + (index ? 0 : 2), t, false));
    } else if (!index && slot < 2) players.push(dap(p, slot ? 1 : -1, t));
    else players.push(sideline(p, slot, t, !index));
  }));
  return { ...state, ball: null, controlled: null, lastEvent: null, events: [], shotPower: null, players };
}

// Only the leading arm is needed for a clasp. Other gestures are specified
// relative to the local shoulder so they follow the torso as it turns.
export function postgameArm(p, side, shoulder, elbow, hand) {
  const o = p.outro;
  const [x, y, z] = shoulder;
  const forward = [Math.cos(p.heading), Math.sin(p.heading)];
  const sx = -side * forward[1], sz = side * forward[0];
  let strength, target;
  if (side === o.near && o.clasp) {
    strength = o.clasp;
    target = o.palm;
  } else if (o.raise) {
    strength = o.raise;
    const high = side === o.near;
    const lift = high ? .54 - .14 * o.pump : .19 + .18 * o.pump;
    target = [x + sx * (high ? .24 : .4), y + lift, z + sz * .18 + .11];
  } else if (o.argue) {
    strength = o.argue;
    const spread = side === o.near ? .31 : .22;
    target = [x + spread * sx + .18 * forward[0], y - .28 + .28 * o.gesture, z + spread * sz];
  } else if (o.separate) {
    strength = o.separate;
    target = [x + .59 * sx, y - .1, z + .13];
  } else return null;
  const wrist = target.map((v, i) => hand[i] + (v - hand[i]) * strength);
  // Equal-length segments. The elbow follows the circle of possible bends,
  // biased down and out to avoid a locked shoulder on a high-five.
  const a = wrist[0] - x, b = wrist[1] - y, c = wrist[2] - z;
  const sq = a * a + b * b + c * c;
  const d = (sx * a + sz * c - b) / Math.max(.0001, sq);
  const dx = sx - a * d, dy = -1 - b * d, dz = sz - c * d;
  const radius = Math.sqrt(Math.max(0, .335 ** 2 - sq / 4));
  const k = radius / Math.max(.001, Math.hypot(dx, dy, dz));
  const joint = [x + a * .5 + dx * k, y + b * .5 + dy * k, z + c * .5 + dz * k];
  return { hand: wrist, elbow: joint.map((v, i) => elbow[i] + (v - elbow[i]) * strength) };
}
