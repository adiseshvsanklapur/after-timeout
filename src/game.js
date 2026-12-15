import { createMatch } from "./engine.js";
import { createArena } from "./arena.js";
import {
  TEAMS,
  createFranchise,
  loadFranchise,
  saveFranchise,
  nextFixture,
  recordResult,
  getTeam,
  trainPlayer,
  rotatePlayer,
  startNextSeason,
  FRANCHISE_SAVE_KEY,
} from "./franchise.js";
import { mountOffice } from "./office.js";
import { createInputs } from "./inputs.js";
import { createAudio } from "./audio.js";
import { dailyFixture, challengeUrl, downloadScorecard } from "./challenge.js";
import {
  newTape,
  recordStep,
  readTape,
  saveTape,
  restoreMatch,
  clearTape,
  canExtend,
  CHECKPOINT_KEY,
  STEP,
} from "./checkpoint.js";

const el = (id) => document.getElementById(id);
const escapeHtml = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );
const text = (node, value) => {
  const s = String(value);
  if (node.textContent !== s) node.textContent = s;
};
const fullname = (t) => t.city + " " + t.name;
const byId = (id) => TEAMS.find((t) => t.id === id);
const randomSeed = () => crypto.getRandomValues(new Uint32Array(1))[0];
let storage;
try {
  storage = window.localStorage;
} catch {
  storage = null;
}
function readSetting(key, fallback) {
  try {
    return JSON.parse(storage?.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}
function saveSetting(key, value) {
  try {
    storage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
const modal = el("modal"),
  audio = createAudio(),
  arena = createArena(el("arena"));
let sound = readSetting("after-timeout.sound", true),
  camera = readSetting("after-timeout.camera", "broadcast");
let career = loadFranchise(storage),
  saveMessage = "",
  match = null,
  config = null,
  tape = null;
let screen = "hub",
  accumulator = 0,
  lastFrame = 0,
  lastDraw = 0,
  drawRequested = true,
  lastEvent = 0,
  lastBounce = 0;
let toastTimer = 0,
  feedbackUntil = 0,
  feedbackText = "",
  finalState = null,
  screenRequested = false;
const motion = matchMedia("(prefers-reduced-motion:reduce)"),
  coarse = matchMedia("(pointer:coarse)");
const inputs = createInputs({
  stick: el("stick"),
  knob: el("stickKnob"),
  touchRoot: el("touchControls"),
  isActive: () => screen === "game" && !modal.open && !document.hidden,
  onPause: () => pause(),
  getPossession: () => match?.state.possession ?? 0,
});
function notify(message) {
  text(el("toast"), message);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => text(el("toast"), ""), 3200);
}
function setSound() {
  audio.setEnabled(sound);
  text(el("sound"), sound ? "Sound on" : "Sound off");
  el("sound").setAttribute("aria-pressed", String(!!sound));
}
function unlock() {
  audio.unlock();
}
function dialog(html, after) {
  inputs.clear();
  el("modalBody").innerHTML = html;
  if (!modal.open) modal.showModal();
  after?.();
}
function close() {
  if (modal.open) modal.close();
  inputs.clear();
  accumulator = 0;
  lastFrame = 0;
}
modal.addEventListener("close", () => {
  inputs.clear();
  lastFrame = 0;
  accumulator = 0;
});
el("modalClose").addEventListener("click", close);
function showScreen(next) {
  screen = next;
  document.body.classList.toggle("inGame", next === "game");
  el("arenaView").hidden = !["hub", "game"].includes(next);
  el("franchiseView").hidden = next !== "office";
  el("resultsView").hidden = next !== "results";
  el("stage").classList.toggle("playing", next === "game");
  el("cover").hidden = next !== "hub";
  el("hubModes").hidden = next !== "hub";
  for (const id of ["liveHud", "benchStrip", "touchControls"]) el(id).hidden = next !== "game";
  document
    .querySelectorAll(".navLink")
    .forEach((b) =>
      b.classList.toggle("active", b.dataset.act === (next === "office" ? "franchise" : "hub")),
    );
  drawRequested = true;
  lastFrame = 0;
  accumulator = 0;
  screenRequested = false;
  inputs.clear();
  window.scrollTo(0, 0);
}
function optionList(selected, excluded = "") {
  return TEAMS.filter((t) => t.id !== excluded)
    .map(
      (t) =>
        '<option value="' +
        escapeHtml(t.id) +
        '" ' +
        (t.id === selected ? "selected" : "") +
        ">" +
        escapeHtml(fullname(t)) +
        "</option>",
    )
    .join("");
}
function hub() {
  close();
  tape = null;
  config = { type: "attract", home: TEAMS[0], away: TEAMS[1], seed: 9021 };
  match = createMatch({ ...config, quarterSeconds: 45 });
  // Open on a developed possession with both sets of players in the frame.
  for (let i = 0; i < 330; i++) match.update(STEP, { auto: true });
  text(el("careerCardTitle"), career ? "Continue " + getTeam(career).name : "Build a contender");
  text(
    el("careerCardText"),
    career
      ? "Season " + career.season + " · " + (nextFixture(career)?.roundLabel ?? "Offseason")
      : "Set the five, train your roster and chase the league title.",
  );
  showScreen("hub");
}
function startGame(game) {
  unlock();
  close();
  config = { quarterSeconds: 45, ...game };
  match = createMatch(config);
  tape = null;
  finalState = null;
  if (game.type === "career") {
    const saved = readTape(storage, game, career);
    tape = saved ?? newTape(game, career);
    if (saved) restoreMatch(match, saved);
  }
  lastEvent = match.state.lastEvent?.id ?? 0;
  lastBounce = match.state.elapsed;
  feedbackText = coarse.matches
    ? "Attack right · Hold Shoot, release in green"
    : "Attack right · Hold K, release in green";
  feedbackUntil = match.state.elapsed + 4;
  showScreen("game");
  drawRequested = true;
  text(el("modeLabel"), config.label);
  for (const [i, t] of [config.home, config.away].entries()) {
    const tag = el(i ? "awayTag" : "homeTag");
    text(tag, t.short);
    tag.style.background = t.color;
    tag.style.color = contrast(t.color);
  }
  drawHud();
  el("arena").focus({ preventScroll: true });
}
function contrast(color) {
  const rgb = color
    .replace("#", "")
    .match(/../g)
    .map((s) => parseInt(s, 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2] > 0.32 ? "#101418" : "#fff";
}
function quick(home = TEAMS[0], away = TEAMS[1], quarterSeconds = 45) {
  startGame({ type: "quick", label: "Exhibition", seed: randomSeed(), home, away, quarterSeconds });
}
function matchup() {
  dialog(
    '<h2>Set matchup</h2><label for="teamHome">Your club</label><select id="teamHome">' +
      optionList(TEAMS[0].id) +
      '</select><label for="teamAway">Opponent</label><select id="teamAway">' +
      optionList(TEAMS[1].id, TEAMS[0].id) +
      '</select><label for="length">Quarter length</label><select id="length"><option value="45">45 seconds</option><option value="60">1 minute</option><option value="90">90 seconds</option></select><div class="buttons"><button class="primary" id="tip">Take the floor ▶</button></div>',
    () => {
      el("teamHome").onchange = () => {
        const away = el("teamAway").value;
        el("teamAway").innerHTML = optionList(away, el("teamHome").value);
      };
      el("tip").onclick = () =>
        quick(byId(el("teamHome").value), byId(el("teamAway").value), Number(el("length").value));
    },
  );
}
const dailyLogKey = "after-timeout.closing-time.v1";
function dailyRecords() {
  const records = readSetting(dailyLogKey, {});
  return records && typeof records === "object" && !Array.isArray(records) ? records : {};
}
function clutch(day) {
  let fixture;
  try {
    fixture = dailyFixture(day, TEAMS);
  } catch {
    notify("That challenge date is invalid. Showing today’s game.");
    fixture = dailyFixture(undefined, TEAMS);
  }
  const prior = dailyRecords()[fixture.dateKey];
  dialog(
    '<p class="smallCaps">' +
      escapeHtml(fixture.dateKey) +
      " · Daily challenge</p><h2>Closing Time</h2><p>You control " +
      escapeHtml(fullname(fixture.home)) +
      ". " +
      escapeHtml(fullname(fixture.away)) +
      " leads 77–74. You have the opening possession and 45 seconds to change the result.</p>" +
      (prior
        ? '<p class="scoreline">Your best finish: ' +
          escapeHtml(prior.home) +
          "–" +
          escapeHtml(prior.away) +
          "</p>"
        : "") +
      '<div class="buttons"><button class="primary" id="playDaily">Play the fourth ▶</button><button class="secondary" id="copyDaily">Copy challenge</button></div>',
    () => {
      el("playDaily").onclick = () =>
        startGame({ ...fixture, type: "daily", label: "Closing Time · " + fixture.dateKey });
      el("copyDaily").onclick = () => copy(challengeUrl(fixture.dateKey, location.href));
    },
  );
}
async function copy(value) {
  try {
    await navigator.clipboard.writeText(value);
    notify("Challenge link copied.");
  } catch {
    dialog(
      '<h2>Challenge link</h2><p><a href="' +
        escapeHtml(value) +
        '">' +
        escapeHtml(value) +
        "</a></p>",
    );
  }
}
function newerCareer() {
  const disk = loadFranchise(storage);
  return disk &&
    (disk.seed !== career.seed || disk.teamId !== career.teamId || disk.revision > career.revision)
    ? disk
    : null;
}
function checkpoint() {
  if (screen !== "game" || config?.type !== "career" || !tape?.tick) return true;
  return !newerCareer() && saveTape(storage, tape);
}
function persist(next) {
  const previous = career;
  if (saveFranchise(storage, next)) {
    career = next;
    saveMessage = "Season saved on this device.";
    return true;
  }
  const disk = loadFranchise(storage);
  if (
    disk &&
    previous &&
    disk.teamId === previous.teamId &&
    disk.seed === previous.seed &&
    disk.revision > previous.revision
  ) {
    career = disk;
    saveMessage = "A newer save from another tab is active.";
    return false;
  }
  career = next;
  saveMessage = "Storage unavailable. Progress is held for this session.";
  return false;
}
function office() {
  if (screen === "game") {
    leaveDialog("office");
    return;
  }
  if (!career) {
    dialog(
      '<p class="smallCaps">Franchise · Season 1</p><h2>Choose your club</h2><p>Play a five-game regular season. The top four advance to the playoffs. Your training and championship history carry into the next season.</p><label for="club">Club</label><select id="club">' +
        optionList("davis") +
        '</select><div class="buttons"><button class="primary" id="sign">Start franchise</button></div>',
      () => {
        el("sign").onclick = () => {
          persist(createFranchise(el("club").value, randomSeed()));
          openOffice();
        };
      },
    );
    return;
  }
  openOffice();
}
function openOffice() {
  close();
  tape = null;
  career = newerCareer() ?? career;
  showScreen("office");
  const fixture = nextFixture(career),
    saved = readTape(storage, fixture, career);
  mountOffice(el("franchiseView"), {
    career,
    teamList: TEAMS,
    hasCheckpoint: !!saved,
    saveMessage,
    onPlay: () => {
      const f = nextFixture(career);
      if (f)
        startGame({
          ...f,
          type: "career",
          label: "Season " + career.season + " · " + f.roundLabel,
        });
    },
    onTrain: (id, stat) => {
      if (saved) return;
      const next = trainPlayer(career, id, stat);
      if (next !== career) {
        persist(next);
        openOffice();
      }
    },
    onRotate: (a, b) => {
      if (saved) return;
      const next = rotatePlayer(career, a, b);
      if (next !== career) {
        persist(next);
        openOffice();
      }
    },
    onNextSeason: () => {
      persist(startNextSeason(career));
      openOffice();
    },
    onHome: hub,
  });
}
function controls() {
  checkpoint();
  dialog(
    '<h2>On the sticks</h2><p>You control the green-ringed player. Your team attacks the basket on the right.</p><dl class="controls"><dt><kbd>WASD</kbd> / arrows</dt><dd>Move. Aim a pass with your movement direction.</dd><dt><kbd>J</kbd></dt><dd>Pass on offense. Switch defenders on defense.</dd><dt><kbd>K</kbd> / Space</dt><dd>Hold and release in the green zone to shoot. On defense, contest.</dd><dt><kbd>L</kbd></dt><dd>Drive with the ball or challenge the ball handler.</dd><dt><kbd>Q</kbd></dt><dd>Call a high pick-and-roll once per quarter. Drive around the screen, or release the stick and pass to the rolling big.</dd><dt><kbd>Shift</kbd></dt><dd>Sprint.</dd><dt><kbd>P</kbd> / Esc</dt><dd>Pause.</dd></dl><p>On touch, use the left stick and the three action buttons. Tap Pick &amp; roll above the court to call the play. Drag to the edge of the stick to sprint. Landscape gives you more court.</p><div class="buttons"><button class="primary" data-act="resume">Got it</button></div>',
  );
}
function pause() {
  if (screen !== "game" || modal.open) return;
  checkpoint();
  dialog(
    '<p class="smallCaps">' +
      escapeHtml(config.label) +
      "</p><h2>Timeout</h2><p>" +
      escapeHtml(fullname(config.home)) +
      " " +
      match.state.score[0] +
      " – " +
      match.state.score[1] +
      " " +
      escapeHtml(fullname(config.away)) +
      '</p><div class="buttons"><button class="primary" data-act="resume">Resume ▶</button><button class="secondary" data-act="camera">Camera · ' +
      escapeHtml(camera) +
      '</button><button class="secondary" data-act="controls">Controls</button><button class="secondary" data-act="quit">' +
      (config.type === "career" ? "Save &amp; leave" : "Leave game") +
      "</button></div>",
  );
}
function leaveDialog(target = "hub") {
  const careerMode = config.type === "career";
  const saved = checkpoint();
  dialog(
    "<h2>Leave the floor?</h2><p>" +
      (careerMode
        ? saved
          ? "Your franchise game is saved at the current possession."
          : "This possession could not be saved. The office will show your latest available game."
        : "This exhibition or challenge will end without a recorded result.") +
      '</p><div class="buttons"><button class="primary" data-act="resume">Keep playing</button><button class="secondary" id="confirmLeave">' +
      (careerMode ? "Return to office" : "Leave game") +
      "</button></div>",
    () => {
      el("confirmLeave").onclick = () => {
        showScreen("hub");
        if (careerMode || target === "office") office();
        else hub();
      };
    },
  );
}
function drawHud() {
  const s = match.state,
    p = s.players.find((p) => p.id === s.controlled);
  const sec = Math.max(0, Math.ceil(s.seconds - 1e-7));
  text(el("homePts"), s.score[0]);
  text(el("awayPts"), s.score[1]);
  text(el("clock"), Math.floor(sec / 60) + ":" + String(sec % 60).padStart(2, "0"));
  text(el("period"), s.quarter > 4 ? "OT" + (s.quarter - 4) : "Q" + s.quarter);
  text(el("shotClock"), Math.ceil(Math.max(0, s.shotClock) - 1e-7));
  text(el("athleteName"), p ? "#" + p.number + " " + p.name : "—");
  const offense = s.possession === 0;
  text(el("passHint"), offense ? "Pass" : "Switch");
  text(el("shootHint"), offense ? "Hold / release" : "Contest");
  text(el("driveHint"), offense ? "Drive" : "Challenge");
  const tb = el("touchControls").querySelectorAll("button");
  text(tb[0], offense ? "Pass" : "Switch");
  text(tb[1], offense ? "Drive" : "Steal");
  text(tb[2], offense ? "Shoot" : "Contest");
  const call = el("screenCall"),
    stage = s.playCall?.stage ?? "ready";
  call.disabled = !s.playCall?.available;
  call.dataset.phase = stage;
  text(
    call.firstChild,
    { setting: "Screen coming ", screen: "Screen set ", roll: "Rolling ", used: "Play used " }[
      stage
    ] ?? "Pick & roll ",
  );
  el("meter").hidden = s.shotPower === null;
  if (s.shotPower !== null)
    el("meter").querySelector(".rail b").style.left = s.shotPower * 100 + "%";
  text(el("feedback"), s.shotFeedback?.text ?? (s.elapsed < feedbackUntil ? feedbackText : ""));
}
function consumeEvents() {
  const s = match.state;
  if (s.lastEvent && s.lastEvent.id > lastEvent) {
    for (const event of s.events) {
      if (event.id <= lastEvent) continue;
      audio.event(event);
      if (
        [
          "score",
          "miss",
          "steal",
          "block",
          "violation",
          "period",
          "rebound",
          "playcall",
          "screen",
          "roll",
        ].includes(event.type)
      ) {
        feedbackText = event.text;
        feedbackUntil = s.elapsed + 1.7;
      }
    }
    lastEvent = s.lastEvent.id;
  }
  if (s.ball.holder && s.phase === "live" && s.elapsed - lastBounce > 0.56) {
    audio.dribble();
    lastBounce = s.elapsed;
  }
}
function finish() {
  const s = match.state;
  finalState = { state: s, game: config };
  const won = s.score[0] > s.score[1];
  if (config.type === "career") {
    const newer = newerCareer();
    const otherProgress = readTape(storage, config, career);
    if (newer || !canExtend(otherProgress, tape)) {
      career = newer ?? career;
      saveMessage = "Another tab has this franchise. Its saved game takes precedence.";
      notify(saveMessage);
    } else {
      const next = recordResult(career, config.id, {
        homeScore: s.score[0],
        awayScore: s.score[1],
      });
      if (next !== career) persist(next);
      clearTape(storage, config.id, tape.revision);
    }
    tape = null;
  } else if (config.type === "daily") {
    const records = dailyRecords(),
      old = records[config.dateKey];
    if (!old || s.score[0] - s.score[1] > old.home - old.away)
      records[config.dateKey] = { home: s.score[0], away: s.score[1] };
    const keys = Object.keys(records).sort().slice(-40);
    saveSetting(dailyLogKey, Object.fromEntries(keys.map((k) => [k, records[k]])));
  }
  showScreen("results");
  function teamTable(team, i) {
    const rows = s.players
      .filter((p) => p.team === i)
      .sort((a, b) => b.points - a.points || b.rebounds - a.rebounds);
    return (
      '<section class="panel"><h2>' +
      escapeHtml(fullname(team)) +
      "</h2><table><thead><tr><th>Player</th><th>PTS</th><th>REB</th><th>AST</th><th>STL</th></tr></thead><tbody>" +
      rows
        .map(
          (p) =>
            "<tr><td>" +
            escapeHtml(p.name) +
            "</td><td>" +
            p.points +
            "</td><td>" +
            p.rebounds +
            "</td><td>" +
            p.assists +
            "</td><td>" +
            p.steals +
            "</td></tr>",
        )
        .join("") +
      "</tbody></table></section>"
    );
  }
  el("resultsView").innerHTML =
    '<div class="screenHead"><div><p class="eyebrow">' +
    escapeHtml(config.label) +
    " · Final</p><h1>" +
    escapeHtml(won ? config.home.name : config.away.name) +
    ' win</h1><div class="resultScore">' +
    s.score[0] +
    " – " +
    s.score[1] +
    '</div><p class="muted">' +
    escapeHtml(fullname(config.home)) +
    " vs " +
    escapeHtml(fullname(config.away)) +
    (config.type === "daily" ? " · Player stats cover the challenge only." : "") +
    '</p><div class="buttons"><button class="primary" data-act="' +
    (config.type === "career" ? "franchise" : "rematch") +
    '">' +
    (config.type === "career" ? "Front office" : "Play again") +
    '</button><button class="secondary" data-act="card">Save scorecard</button>' +
    (config.type === "daily"
      ? '<button class="secondary" data-act="shareDaily">Copy challenge</button>'
      : "") +
    '<button class="secondary" data-act="hub">Game menu</button></div></div></div><div class="officeGrid">' +
    teamTable(config.home, 0) +
    teamTable(config.away, 1) +
    "</div>";
}
function frame(now) {
  requestAnimationFrame(frame);
  const dt = lastFrame ? Math.max(0, Math.min(0.15, (now - lastFrame) / 1000)) : STEP;
  lastFrame = now;
  if (!match || document.hidden || modal.open || !["hub", "game"].includes(screen)) return;
  const playing = screen === "game";
  if (!playing && motion.matches && !drawRequested) return;
  accumulator += dt;
  if (accumulator >= STEP) {
    let input = playing ? inputs.poll() : { auto: true };
    if (playing && screenRequested) {
      input.screen = true;
      screenRequested = false;
    }
    while (accumulator + 1e-9 >= STEP) {
      const control = playing && tape ? recordStep(tape, input) : input;
      match.update(STEP, control);
      accumulator -= STEP;
      if (playing && tape && tape.tick % 360 === 0) checkpoint();
      if (match.state.phase === "final") break;
      if (input.pass || input.action || input.switch || input.screen)
        input = { ...input, pass: false, action: false, switch: false, screen: false };
    }
  }
  if (playing) {
    consumeEvents();
    drawHud();
  }
  if (match.state.phase === "final") {
    if (playing) finish();
    else hub();
    return;
  }
  if (drawRequested || now - lastDraw >= (coarse.matches || !playing ? 32 : 14)) {
    arena.render(match.state, {
      home: config.home,
      away: config.away,
      time: match.state.elapsed,
      attract: !playing,
      camera: playing ? camera : "wide",
      quality: coarse.matches ? "low" : "high",
    });
    lastDraw = now;
    drawRequested = false;
  }
}
const actions = {
  hub: () => (screen === "game" ? leaveDialog() : hub()),
  franchise: office,
  quick: () => quick(),
  matchup,
  daily: () => clutch(),
  controls,
  pause,
  resume: close,
  camera: () => {
    camera = camera === "wide" ? "broadcast" : "wide";
    saveSetting("after-timeout.camera", camera);
    close();
    drawRequested = true;
  },
  sound: () => {
    unlock();
    sound = !sound;
    saveSetting("after-timeout.sound", sound);
    setSound();
  },
  fullscreen: async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (document.documentElement.requestFullscreen)
        await document.documentElement.requestFullscreen();
      else notify("Rotate your phone for a wider court.");
    } catch {
      notify("Fullscreen is unavailable in this view.");
    }
  },
  quit: () => leaveDialog(config.type === "career" ? "office" : "hub"),
  rematch: () => {
    if (!finalState) return;
    const g = finalState.game;
    if (g.type === "daily") startGame(g);
    else quick(g.home, g.away, g.quarterSeconds);
  },
  shareDaily: () => copy(challengeUrl(config.dateKey, location.href)),
  card: () => {
    if (finalState) {
      const { state: s, game: g } = finalState;
      const top = [...s.players].sort((a, b) => b.points - a.points)[0];
      downloadScorecard({
        home: g.home,
        away: g.away,
        score: s.score,
        modeTitle: g.label,
        dateKey: g.dateKey,
        detail: top.name + " · " + top.points + " PTS",
      });
    }
  },
};
el("screenCall").addEventListener("click", () => {
  if (screen === "game" && !modal.open) {
    screenRequested = true;
    el("arena").focus({ preventScroll: true });
  }
});
document.addEventListener("click", (event) => {
  const b = event.target.closest("[data-act]");
  if (b) actions[b.dataset.act]?.();
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden && screen === "game") pause();
  else lastFrame = 0;
});
window.addEventListener("pagehide", checkpoint);
window.addEventListener("resize", () => {
  drawRequested = true;
});
window.addEventListener("storage", (event) => {
  if ([FRANCHISE_SAVE_KEY, CHECKPOINT_KEY].includes(event.key) && screen === "office") {
    const fresh = loadFranchise(storage);
    if (fresh) {
      career = fresh;
      openOffice();
    }
  }
});
setSound();
hub();
requestAnimationFrame(frame);
const linkedDate = new URL(location.href).searchParams.get("clutch");
if (linkedDate) clutch(linkedDate === "today" ? undefined : linkedDate);
