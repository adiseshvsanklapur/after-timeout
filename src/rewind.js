import { createArena } from "./arena.js";
import { STEP } from "./checkpoint.js";

// This view never runs the live event consumer. Scrubbing a basket can't
// play the horn again, award a second result or move the real clock.
export function mountRewind(root, { replay, config, motion, onResume }) {
  root.innerHTML = `<div class="rewindPicture">
      <canvas aria-label="Replay of your last possession"></canvas>
      <b class="rewindClock"></b>
    </div>
    <div class="rewindBar">
      <button class="rewindToggle"></button>
      <input type="range" aria-label="Replay position" min="0" step="1" max="${replay.length}" value="0">
      <button class="rewindSpeed" aria-label="Toggle half speed" aria-pressed="true">½×</button>
    </div>
    <p>Drag to a moment. Take over at the last dribble before it.</p>
    <button class="primary rewindTake"></button>`;
  const find = selector => root.querySelector(selector);
  const canvas = find("canvas"), clock = find(".rewindClock"), take = find(".rewindTake");
  const toggle = find(".rewindToggle"), slider = find("input"), speed = find(".rewindSpeed");
  const stage = createArena(canvas);
  const dialog = root.closest("dialog");
  let player = null, rate = 0.5, position = 0, lastTime, painted = -1;
  const timeText = seconds => Math.max(0, seconds).toFixed(2) + "s";

  function paint(force = false) {
    const tick = Math.min(replay.length, Math.floor(position));
    if (tick === painted && !force) return;
    painted = tick;
    slider.value = tick;
    const state = replay.frame(tick);
    clock.textContent = timeText(state.seconds);
    slider.setAttribute("aria-valuetext", timeText(state.elapsed) + " into the play");
    const resumeTick = replay.dribbleTick(tick);
    take.textContent = "Take over · " + timeText(config.start.seconds - STEP * resumeTick) + " left";
    stage.render(state, {
      home: config.home, away: config.away, camera: "high", venue: config.venue,
      reducedMotion: motion.matches, time: state.elapsed,
      lastLook: { ready: false, need: config.need, won: null },
    });
  }
  function stop() {
    cancelAnimationFrame(player);
    player = null;
    toggle.textContent = position >= replay.length ? "Replay" : "Play";
  }
  function advance(now) {
    if (!root.isConnected || document.hidden) return stop();
    if (lastTime != null) position += Math.min(100, now - lastTime) * rate / (1000 * STEP);
    lastTime = now;
    paint();
    if (position >= replay.length) return stop();
    player = requestAnimationFrame(advance);
  }
  function play() {
    if (position >= replay.length) position = 0;
    toggle.textContent = "Pause";
    lastTime = null;
    player = requestAnimationFrame(advance);
  }
  toggle.onclick = () => player == null ? play() : stop();
  slider.onpointerdown = stop;
  slider.oninput = () => {
    position = slider.valueAsNumber;
    stop();
    paint();
  };
  speed.onclick = () => {
    rate = rate === 1 ? 0.5 : 1;
    speed.setAttribute("aria-pressed", String(rate === 0.5));
    speed.textContent = rate === 1 ? "1×" : "½×";
  };
  take.onclick = () => {
    stop();
    onResume(replay.takeover(painted).controls);
  };
  const observer = new ResizeObserver(() => { if (root.isConnected) paint(true); });
  observer.observe(canvas);
  motion.addEventListener("change", stop);
  dialog.addEventListener("close", () => {
    stop();
    observer.disconnect();
    motion.removeEventListener("change", stop);
    stage.destroy();
  }, { once: true });
  paint();
  if (motion.matches) stop();
  else play();
}
