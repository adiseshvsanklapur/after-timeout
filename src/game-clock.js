// Display clocks follow the match ticks (including replays, pauses, slow motion
// and guest snapshots). Wall time is only for the postgame presentation.
const EPS = 1e-7;
const whole = (seconds) => Math.max(0, Math.ceil(seconds - EPS));

export function periodName({ quarter, quarters }) {
  return quarter > quarters ? "OT" + (quarter - quarters) : "Q" + quarter;
}

export function clockReading(state) {
  if (state.practiceShooterId) return null;
  const { phase, quarter, quarters, seconds, shotClock, possession, lastEvent } = state;
  const period = periodName(state);
  const inAir = !state.ball?.holder && ["shot", "block", "miss"].includes(lastEvent?.type);
  const expired = phase === "inbound" && lastEvent?.type === "violation" && lastEvent.playerId == null;
  const shotRunning = phase === "live" && !inAir && shotClock < seconds - EPS;
  const atHorn = seconds <= EPS || phase === "final" || phase === "period";
  const game = atHorn || whole(seconds) <= 5;
  const shot = expired || (shotRunning && whole(shotClock) <= 5);
  const clock = game ? "game" : shot ? "shot" : "";
  const secondsLeft = game ? seconds : expired ? 0 : shotClock;
  const digit = atHorn ? 0 : whole(secondsLeft);
  const label = game ? period : "Shot";
  const next = quarter >= quarters ? "Overtime" + (quarter > quarters ? " " + (quarter - quarters + 1) : "") :
    "Quarter " + (quarter + 1);
  return {
    clock, digit, label, atHorn, inAir,
    key: clock ? [quarter, clock, game ? "" : possession, digit].join("/") : "",
    remaining: Math.max(0, Math.min(1, secondsLeft / 5)),
    shotRunning,
    shotReadout: expired ? "0" : shotRunning ? String(whole(shotClock)) : "–",
    breakTitle: phase === "period" ? (quarter >= quarters ? "Tied at the horn" : "End of " + period) : "",
    next,
  };
}

// A pass, a timeout or a re-render of the same frame cannot replay a beat.
// Zero belongs to the clock, even when the final flight is still unresolved.
export function createClockSignals() {
  let prior = "", horn = null;
  return function signals(state, reading) {
    const changed = reading.key !== prior;
    prior = reading.key;
    if (reading.atHorn && horn !== state.quarter) {
      horn = state.quarter;
      return "horn";
    }
    if (changed && reading.clock && reading.digit > 0)
      return "tick";
    return "";
  };
}

export function createClockDisplay(el, audio, reducedMotion) {
  const stage = el("stage"), countdown = el("countdown"), digit = el("countDigit");
  const label = el("countLabel"), bar = el("countBar"), summary = el("periodBreak");
  const seconds = el("shotClock"), time = el("clock");
  let signal, lastKey, pulse;
  function reset() {
    signal = createClockSignals();
    lastKey = "";
    pulse?.cancel();
    countdown.hidden = summary.hidden = true;
    delete stage.dataset.clock;
    delete stage.dataset.horn;
  }
  reset();
  function update(state) {
    const read = clockReading(state);
    if (!read) return;
    const cue = signal(state, read);
    if (cue === "horn") audio.event({ type: state.phase === "final" ? "final" : "period" });
    if (cue === "tick") audio.clockTick(read.clock, read.digit);
    if (seconds.textContent !== read.shotReadout) seconds.textContent = read.shotReadout;
    seconds.classList.toggle("clockUrgent", read.shotRunning && state.shotClock <= 5 + EPS);
    time.classList.toggle("clockUrgent", state.seconds <= 10 + EPS);
    if (lastKey !== read.key) {
      lastKey = read.key;
      pulse?.cancel();
      stage.dataset.clock = read.clock;
      countdown.hidden = !read.clock;
      if (read.clock) stage.dataset.horn = String(read.digit === 0);
      else delete stage.dataset.horn;
      if (read.clock) {
        digit.textContent = read.digit;
        label.textContent = read.label;
        countdown.setAttribute("aria-label", (read.clock === "shot" ? "Shot clock" : read.label) +
          " · " + read.digit + (read.digit === 1 ? " second" : " seconds"));
        if (!reducedMotion.matches) pulse = digit.animate?.([
          { transform: "scale(1.27)", color: "#fff" },
          { transform: "scale(1)" },
        ], { duration: 245, easing: "ease-out" });
      }
    }
    if (read.clock) {
      bar.style.transform = "scaleX(" + read.remaining.toFixed(3) + ")";
    }
    if (read.breakTitle && summary.hidden) {
      el("periodTitle").textContent = read.breakTitle;
      el("periodNext").textContent = read.next + " up next";
      summary.hidden = false;
    } else if (!read.breakTitle && !summary.hidden) summary.hidden = true;
  }
  return { update, reset };
}
