import { STEP } from "./checkpoint.js";
import { createLastLook } from "./last-look.js";

// One possession, in memory. Preserve full-precision world inputs so a new
// match also reconstructs the private clock, pass, screen and random state.
export function createLookReplay(config) {
  const fixture = structuredClone(config);
  const controls = [];
  const dribble = [0];
  let match, cursor = 0, finished = false;
  const seek = tick => Number.isFinite(tick)
    ? Math.max(0, Math.min(controls.length, Math.floor(tick))) : 0;

  return {
    get length() { return controls.length; },
    record(control, state) {
      if (finished) return;
      const input = structuredClone(control ?? {});
      controls.push(input);
      // A catch can coincide with an ignored hold. Never hand the new
      // player a held key or a gesture still owned by the previous catch.
      const safe = state.phase === "live" && state.possession === 0 &&
        state.ball.holder === state.controlled && state.shotPower == null &&
        state.releaseCue == null && !input.pullShot && !input.shoot;
      dribble.push(safe ? controls.length : dribble.at(-1));
      finished = state.phase === "lastLookResult";
    },
    frame(tick) {
      const end = seek(tick);
      if (!match || end < cursor) {
        match = createLastLook(fixture);
        cursor = 0;
      }
      while (cursor < end) match.update(STEP, controls[cursor++]);
      return structuredClone(match.state);
    },
    dribbleTick(tick) { return dribble[seek(tick)]; },
    takeover(tick) {
      const end = dribble[seek(tick)];
      return { tick: end, controls: structuredClone(controls.slice(0, end)) };
    },
  };
}
