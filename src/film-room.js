// Use simulation time so scrubbing shows the actual play at either broadcast speed.
const WINDOW = 4;
const SAMPLE = 1 / 12;
const clipEvents = new Set(["score", "block", "steal"]);
const actionEvents = new Set([...clipEvents, "pass", "shot", "miss", "rebound", "roll", "screen"]);

export function createGameFilm(initial) {
  const roster = initial.players.map(({ id, name, number, team }) => ({ id, name, number, team }));
  const teams = initial.teams.map((t) => t.name);
  const frames = [];
  const clips = [];
  let lastEvent = initial.lastEvent?.id ?? 0;

  function capture(state) {
    const time = state.elapsed;
    const hasEvent = (state.lastEvent?.id ?? 0) > lastEvent;
    const recent = hasEvent
      ? state.events.filter((e) => e.id > lastEvent && actionEvents.has(e.type))
      : [];
    if (hasEvent) lastEvent = state.lastEvent.id;
    if (!recent.length && frames.length && time - frames.at(-1).time < SAMPLE - 0.00001) return;
    const frame = {
      time,
      quarter: state.quarter,
      seconds: state.seconds,
      players: state.players.map((p) => [p.x, p.z]),
      ball: [state.ball.x, state.ball.z, state.ball.y],
      holder: state.ball.holder,
      call: recent.at(-1)?.text ?? "",
      passBy: recent.findLast((e) => e.type === "pass")?.playerId,
    };
    frames.push(frame);
    while (frames.length > 1 && frames[0].time < time - WINDOW) frames.shift();
    const play = recent.findLast((e) => clipEvents.has(e.type));
    if (play && frames.length > 1) {
      const clip = {
        title: play.text,
        player: play.playerId,
        quarter: frame.quarter,
        seconds: frame.seconds,
        frames: frames.slice(),
      };
      if (play.interception && play.passerId && play.receiverId) {
        const release = frames.findLast((f) => f.passBy === play.passerId);
        const passer = roster.findIndex((p) => p.id === play.passerId);
        const target = roster.findIndex((p) => p.id === play.receiverId);
        if (release && passer >= 0 && target >= 0)
          clip.lane = { from: release.players[passer], time: release.time, target };
      }
      clips.unshift(clip);
      if (clips.length > 3) clips.pop();
    }
  }
  capture(initial);
  return {
    capture,
    roster,
    teams,
    quarters: initial.quarters ?? 4,
    get available() {
      return frames.length > 1;
    },
    moments(includeCurrent) {
      const list = clips.slice();
      const last = frames.at(-1);
      if (
        (includeCurrent || !list.length) &&
        frames.length > 1 &&
        (!list.length || last.time - list[0].frames.at(-1).time > 0.4)
      ) {
        list.push({
          title: "Last seconds of play",
          player: last.holder,
          quarter: last.quarter,
          seconds: last.seconds,
          frames: frames.slice(),
        });
      }
      return list;
    },
  };
}

const clock = (value) => {
  const seconds = Math.ceil(Math.max(0, value - 1e-7));
  return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
};
// Keep a settled possession large enough to read each jersey on a phone.
// Pick one lens for the entire clip so scrubbing never pans under the viewer.
function lensFor(frames) {
  let left = 14,
    right = -14;
  for (const frame of frames) {
    for (const [x] of [...frame.players, frame.ball]) {
      left = Math.min(left, x);
      right = Math.max(right, x);
    }
  }
  if (left >= -1) return { center: 6.25, span: 16.5, aspect: 1.32 };
  if (right <= 1) return { center: -6.25, span: 16.5, aspect: 1.32 };
  return { center: 0, span: 28, aspect: 25 / 14 };
}

// The scouting chart and the replay share a metre-accurate court projection.
export function drawCourtDiagram(ctx, width, height, lens = { span: 28, center: 0 }) {
  const scale = Math.min((width - 16) / lens.span, (height - 12) / 15);
  const x = (v) => width / 2 + (v - lens.center) * scale;
  const z = (v) => height / 2 + v * scale;
  function line(x1, y1, x2, y2) {
    ctx.beginPath();
    ctx.moveTo(x(x1), z(y1));
    ctx.lineTo(x(x2), z(y2));
    ctx.stroke();
  }
  function circle(cx, cy, radius, start = 0, end = 2 * Math.PI) {
    ctx.beginPath();
    ctx.arc(x(cx), z(cy), radius * scale, start, end);
    ctx.stroke();
  }
  ctx.lineWidth = 1;
  ctx.strokeStyle = "#586689";
  ctx.strokeRect(x(-14), z(-7.5), 28 * scale, 15 * scale);
  line(0, -7.5, 0, 7.5);
  circle(0, 0, 1.8);
  const cornerAngle = Math.acos(6.6 / 6.75);
  const cornerX = 12.4 - 6.75 * Math.sin(cornerAngle);
  for (const side of [-1, 1]) {
    const start = side === 1 ? Math.PI / 2 : -Math.PI / 2;
    const keyStart = x(side === 1 ? 8.2 : -14);
    ctx.fillStyle = "#92a4ff1c";
    ctx.fillRect(keyStart, z(-2.45), 5.8 * scale, 4.9 * scale);
    ctx.strokeRect(keyStart, z(-2.45), 5.8 * scale, 4.9 * scale);
    circle(side * 8.2, 0, 1.8, start, start + Math.PI);
    circle(side * 12.4, 0, 6.75, start + cornerAngle, start + Math.PI - cornerAngle);
    for (const corner of [-6.6, 6.6]) line(side * 14, corner, side * cornerX, corner);
    ctx.strokeStyle = "#dce3ff";
    line(side * 12.9, -0.9, side * 12.9, 0.9);
    circle(side * 12.4, 0, 0.29);
    ctx.strokeStyle = "#586689";
  }
  return { scale, x, z, line, circle };
}

function drawCourt(canvas, film, clip, index, lens) {
  const ctx = canvas.getContext("2d");
  const width = canvas.clientWidth || 450;
  const height = width / lens.aspect;
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  const pixels = Math.round(width * dpr);
  if (canvas.width !== pixels || canvas.height !== Math.round(height * dpr)) {
    canvas.width = pixels;
    canvas.height = Math.round(height * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);
  const { scale, x, z, line, circle } = drawCourtDiagram(ctx, width, height, lens);
  const frame = clip.frames[index];
  if (clip.lane && frame.time >= clip.lane.time) {
    ctx.strokeStyle = "#f3c3a4";
    ctx.lineWidth = 1.6;
    ctx.setLineDash([4, 4]);
    line(...clip.lane.from, ...frame.players[clip.lane.target]);
    ctx.setLineDash([]);
  }
  const history = clip.frames.slice(0, index + 1).filter((f) => frame.time - f.time <= 1);
  ctx.beginPath();
  history.forEach((f, i) => {
    const [bx, bz] = f.ball;
    if (!i || Math.hypot(bx - history[i - 1].ball[0], bz - history[i - 1].ball[1]) > 4)
      ctx.moveTo(x(bx), z(bz));
    else ctx.lineTo(x(bx), z(bz));
  });
  ctx.strokeStyle = "#a9ddf7";
  ctx.lineWidth = 2;
  ctx.stroke();
  const radius = Math.max(6.3, Math.min(11, width / 47));
  ctx.font = "bold " + Math.round(radius * 1.28) + "px system-ui";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  film.roster.forEach((p, i) => {
    const [px, pz] = frame.players[i];
    ctx.beginPath();
    ctx.arc(x(px), z(pz), radius, 0, 2 * Math.PI);
    ctx.fillStyle = p.team ? "#f3f5f7" : "#334955";
    ctx.fill();
    ctx.strokeStyle = p.team ? "#778993" : "#94d7fa";
    ctx.lineWidth = 1.3;
    ctx.stroke();
    ctx.fillStyle = p.team ? "#182026" : "#fff";
    ctx.fillText(String(p.number), x(px), z(pz) + 0.5);
    if (clip.lane && clip.player === p.id && index === clip.frames.length - 1) {
      ctx.strokeStyle = "#f3c3a4";
      circle(px, pz, (radius + 3) / scale);
    }
  });
  const [bx, bz, by] = frame.ball;
  const dot = Math.max(2.8, radius * 0.46);
  ctx.beginPath();
  ctx.arc(x(bx), z(bz), dot, 0, 2 * Math.PI);
  ctx.fillStyle = "#f6a872";
  ctx.fill();
  ctx.strokeStyle = "#111b24";
  ctx.stroke();
  if (by > 2) {
    ctx.strokeStyle = "#beddf0";
    circle(bx, bz, (dot + Math.min(by, 6)) / scale);
  }
}

export function mountFilmRoom(root, film, includeCurrent) {
  const moments = film.moments(includeCurrent);
  if (!moments.length) return;
  const doc = root.ownerDocument;
  const item = (tag, content) => {
    const el = doc.createElement(tag);
    if (content !== undefined) el.textContent = content;
    return el;
  };
  const selector = item("select");
  selector.setAttribute("aria-label", "Recorded play");
  moments.forEach((play, i) => {
    const period =
      play.quarter <= film.quarters ? "Q" + play.quarter : "OT" + (play.quarter - film.quarters);
    selector.add(new Option(period + " " + clock(play.seconds) + " · " + play.title, String(i)));
  });
  const canvas = item("canvas");
  canvas.setAttribute("role", "img");
  const legend = item("div");
  legend.className = "filmLegend";
  film.teams.forEach((team) => legend.append(item("span", team)));
  legend.append(item("span", "Ball"));
  const caption = item("p");
  caption.className = "filmCaption";
  const controls = item("div");
  controls.className = "filmTransport";
  const play = item("button", "Play clip");
  play.type = "button";
  const range = item("input");
  range.type = "range";
  range.min = "0";
  range.step = "1";
  range.setAttribute("aria-label", "Replay position");
  const elapsed = item("output");
  controls.append(play, range, elapsed);
  root.replaceChildren(selector, canvas, legend, caption, controls);
  let clip,
    lens,
    index,
    animation = 0;
  function paint(i) {
    index = i;
    const frame = clip.frames[i];
    range.value = String(i);
    const seconds = (frame.time - clip.frames[0].time).toFixed(1) + "s";
    elapsed.textContent = seconds;
    range.setAttribute("aria-valuetext", seconds + " into the play");
    const holder = film.roster.find((p) => p.id === frame.holder);
    const cue = clip.frames.slice(0, i + 1).findLast((f) => f.call)?.call;
    const lane =
      clip.lane && frame.time >= clip.lane.time
        ? " · Intended receiver #" + film.roster[clip.lane.target].number
        : "";
    const description = (cue || (holder ? holder.name + " has the ball" : "Ball in flight")) + lane;
    caption.textContent = description;
    canvas.setAttribute("aria-label", "Overhead replay. " + description);
    drawCourt(canvas, film, clip, i, lens);
  }
  function stop() {
    cancelAnimationFrame(animation);
    animation = 0;
    play.textContent = "Play clip";
  }
  function choose() {
    stop();
    clip = moments[Number(selector.value)];
    lens = lensFor(clip.frames);
    canvas.style.aspectRatio = String(lens.aspect);
    range.max = String(clip.frames.length - 1);
    paint(clip.frames.length - 1);
  }
  selector.onchange = choose;
  range.oninput = () => {
    stop();
    paint(Number(range.value));
  };
  play.onclick = () => {
    if (animation) {
      stop();
      return;
    }
    if (index === clip.frames.length - 1) paint(0);
    const start = performance.now();
    const offset = clip.frames[index].time;
    play.textContent = "Pause clip";
    const tick = (now) => {
      if (!root.isConnected || !root.closest("dialog[open]")) {
        stop();
        return;
      }
      let next = index;
      while (
        next + 1 < clip.frames.length &&
        clip.frames[next + 1].time <= offset + (now - start) / 1000
      )
        next++;
      if (next !== index) paint(next);
      if (index === clip.frames.length - 1) stop();
      else animation = requestAnimationFrame(tick);
    };
    animation = requestAnimationFrame(tick);
  };
  choose();
}
