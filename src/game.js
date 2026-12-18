import {
  createMatch,
  aimShotGuide,
  DIFFICULTIES,
  normalizeDifficulty,
  skillReleaseCue,
  shotCenter,
  shotMode,
  shotTiming,
  viewForSide,
} from "./engine.js";
import { createFriendLobby } from "./friend-lobby.js";
import { readFriendOffer } from "./friend-link.js";
import {
  createRemoteControls,
  createGuestSender,
  courtPacket,
  applyCourt,
} from "./friend-match.js";
import { createBroadcast, fixtureAtmosphere } from "./broadcast.js";
import { createArena } from "./arena.js";
import { createClockDisplay, periodName } from "./game-clock.js";
import { createPostgame, isCloseFinish, SCUFFLE } from "./postgame.js";
import { recordDailyDouble, dailyDoubleMarkup } from "./daily-double.js";
import { createGameFilm, mountFilmRoom } from "./film-room.js";
import { createShotLog, createStatSheet, recordShot, shotAdvice, statComparison } from "./stat-sheet.js";
import {
  HEAT_COURSE, HEAT_PREFIX, createHeatStore, heatHint, heatLives, heatPace, heatRecap,
  heatRun, heatScore, heatSlip, readHeatTarget,
} from "./heat-check.js";
import {
  TEAMS,
  createCityFranchise,
  loadFranchise,
  saveFranchise,
  replaceFranchise,
  deleteFranchise,
  franchiseWasDeleted,
  nextFixture,
  recordResult,
  getTeam,
  getStandings,
  trainPlayer,
  rotatePlayer,
  startNextSeason,
  FRANCHISE_SAVE_KEYS,
} from "./franchise.js";
import { createHighlightDirector, HIGHLIGHTS } from "./highlights.js";
import { createSignatureBook } from "./signature-book.js";
import { createProfileStore, PROFILE_PREFIX } from "./profile.js";
import { createWorldConnection } from "./world-client.js";
import { mountProfileMenu, renderHomeProfile } from "./profile-menu.js";
import { comebackAward } from "./ranked.js";
import { trackRankedMatch, postRankedMatch } from "./ranked-play.js";
import {
  courseAwardDay,
  createRivalsStore,
  gradeRivalsShot,
  readRivalsLink,
  rivalsCourse,
} from "./rivals.js";
import { mountRivalsMenu } from "./rivals-menu.js";
import { CIRCUIT_SIZE, createRunStore, runFixture, runMarks, runSelection, runSituation, RUN_PREFIX, RUN_RESET_KEY } from "./run.js";
import { mountRunMap, mountRunResult } from "./run-menu.js";
import { createAttendance, dailySlip, readSlipTarget, shareSlip } from "./score-slip.js";
import { createPlayerCareer } from "./combine.js";
import { mountClubSelect, mountOffice } from "./office.js";
import { PLAYER_CAREER_KEY } from "./player-career.js";
import { createInputs, screenToCourt } from "./inputs.js";
import { createAudio } from "./audio.js";
import { canonicalClubId } from "./league-ids.js";
import { dailyFixture, decidingBasket, downloadScorecard } from "./challenge.js";
import {
  comebackSlip,
  comebackTask,
  comebackWeek,
  createComeback,
  mountComebackRecap,
  starStrip,
} from "./comeback.js";
import {
  readChallengeTarget,
  readChallengeDifficulty,
  dailyBest,
  recordDailyFinish,
  nextMarginGoal,
  compareFinish,
  shareChallenge,
} from "./invite.js";
import { registerGameWorker } from "./install.js";
import {
  newTape,
  recordStep,
  readTape,
  saveTape,
  restoreMatch,
  clearTape,
  clearFranchiseTapes,
  canExtend,
  CHECKPOINT_KEY,
  RANGE_CHECKPOINT_KEY,
  LANE_CHECKPOINT_KEY,
  SKILL_CHECKPOINT_KEY,
  AIM_CHECKPOINT_KEY,
  DIFFICULTY_CHECKPOINT_KEY,
  SHOOTING_CHECKPOINT_KEY,
  PRESSURE_CHECKPOINT_KEY,
  CHEMISTRY_CHECKPOINT_KEY,
  LEGACY_CHECKPOINT_KEY,
  STEP,
} from "./checkpoint.js";
import { createLookReplay } from "./look-replay.js";
import { mountRewind } from "./rewind.js";
import { lastLookFixture, createLastLook } from "./last-look.js";
import { createLookTrace, createLookBook, mountLookTicket, lookSlip } from "./look-ticket.js";
import { edition, stakes, lookInvitation, lookPrompt, lookRecap, playbookRows } from "./playbook.js";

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
const byId = (id) => TEAMS.find((team) => team.id === canonicalClubId(id));
const randomSeed = () => crypto.getRandomValues(new Uint32Array(1))[0];
const practiceSpots = {
  open: { x: 4.9, z: 0, openCourt: true },
  rim: { x: 10.25, z: 0.65 },
  elbow: { x: 8.0, z: -2.45 },
  wing: { x: 5.7, z: 4.3 },
  heave: { x: -11.35, z: 1.3 },
  dunk: { x: 11.05, z: 0.25 },
};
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
  audio = createAudio();
// Allocate the hardwood texture once, only when someone takes the court.
let arena;
let sound = readSetting("after-timeout.sound", true),
  camera = readSetting("rimwake.camera", "follow") === "high" ? "high" : "follow",
  leftHanded = readSetting("rimwake.left-handed", false) === true;
let broadcastOn = readSetting("rimwake.broadcast", true) !== false;
const broadcast = createBroadcast();
let highlightCamera = readSetting("rimwake.highlight-camera", true) !== false;
const highlights = createHighlightDirector();
let displayedCut = null;
let difficulty = normalizeDifficulty(readSetting("rimwake.difficulty", "medium"));
const difficultyName = (value) => value[0].toUpperCase() + value.slice(1);
const releaseWindow = {
  easy: "Wide release window",
  medium: "Standard release window",
  hard: "Tight release window",
};
const difficultyOptions = () =>
  Object.keys(DIFFICULTIES)
    .map(
      (value) =>
        '<option value="' +
        value +
        '"' +
        (value === difficulty ? " selected" : "") +
        ">" +
        difficultyName(value) +
        " · " +
        releaseWindow[value] +
        "</option>",
    )
    .join("");
function setDifficulty(value) {
  difficulty = normalizeDifficulty(value);
  saveSetting("rimwake.difficulty", difficulty);
  if (screen === "hub") updateHubCareers();
  document.dispatchEvent(
    new CustomEvent("rimwake:settingschange", {
      detail: { difficultyLabel: difficultyName(difficulty) },
    }),
  );
}
let career = loadFranchise(storage),
  sessionOnlySeed = null,
  saveMessage = "",
  match = null,
  config = null,
  rankedMatch = null,
  tape = null;
const desktopSheet = matchMedia("(min-width: 960px) and (pointer: fine) and (hover: hover)");
let liveSheetState = null;
let liveStats = null;
let shotLog = null;
let gameFilm = null;
let comeback = null;
let look = null;
const lookBook = createLookBook(storage);
let screen = "hub",
  accumulator = 0,
  lastFrame = 0,
  lastDraw = 0,
  drawRequested = true,
  framePending = false,
  lastEvent = 0;
let toastTimer = 0,
  feedbackUntil = 0,
  feedbackText = "",
  finalState = null,
  matchNumber = 0,
  practice = null;
let friend = null;
let lastCall = null;
let closing = null;
let postgameOn = readSetting("rimwake.postgame", true) !== false;
let dailyAttempt = null;
let cancelRestoredGather = false;
const dunkCalls = new Map([
  ["power", "TWO HANDS!"],
  ["tomahawk", "HAMMER!"],
  ["reverse", "REVERSE!"],
]);
const book = createSignatureBook(storage);
const profile = createProfileStore(storage);
const endpointKey = "rimwake.world.endpoint." + new URL(".", location.href).href;
const world = createWorldConnection({
  pageUrl: location.href,
  cachedEndpoint: readSetting(endpointKey, null),
  saveEndpoint: (value) => saveSetting(endpointKey, value),
  storage,
  profile,
});
let worldLoaded = world.configured;
const worldReady = world.reconnect().then(() => { worldLoaded = true; });
const rivals = createRivalsStore(storage);
const heatStore = createHeatStore(storage);
const runStore = createRunStore(storage);
let mapCircuit = 1;
const attendance = createAttendance(storage);
let slipTarget = null;
const utcToday = () => new Date().toISOString().slice(0, 10);
let rivalsDay = utcToday();
let rivalsFollowToday = true;
let rivalsRound = null;
let rivalsResult = null;
let rivalsNotice = "";
let startingRound = null;
let profileMenu = null;
let participated = false;
let homeEntry = null;
const playerCareer = createPlayerCareer({
  storage,
  getDifficulty: () => difficulty,
  onDrill: beginCombine,
  onGame: (fixture) => startGame({ ...fixture, type: "playerGame" }),
  onReturn: openPlayerCareer,
  onHome: hub,
  onBook: openBook,
  onSettings: gameSettings,
  onLeaderboard: () => openBoard("career", openPlayerCareer, "Player career"),
  getProfileName: () => profile.publicProfile().name,
});
const friendLobby = createFriendLobby({
  dialog,
  openChild: childDialog,
  goBack: backDialog,
  teams: TEAMS,
  pickGame: () => ({ ...preferredMatchup(), difficulty, seed: randomSeed() }),
  onStart(room, fixture) {
    friend = room;
    room.remoteControls = createRemoteControls();
    room.lastSnapshot = -1;
    room.lastSentEvent = 0;
    if (room.side === 1) room.guestSender = createGuestSender((packet) => room.link.send(packet));
    startGame({ ...fixture, type: "friend", label: "Head-to-head", multiplayer: true });
    if (document.hidden) pause();
  },
  onMessage: receiveFriend,
  onDrop(room, reason) {
    if (friend !== room) return;
    stopFriend();
    if (screen !== "game") return;
    if (match?.state.phase === "final") {
      requestDraw();
      return;
    }
    hub();
    dialog(
      '<h2>Game ended</h2><p id="friendDisconnect"></p><div class="buttons"><button class="primary" data-act="friend">Play a friend</button><button class="secondary" data-act="resume">Game menu</button></div>',
    );
    text(el("friendDisconnect"), reason);
  },
});
const motion = matchMedia("(prefers-reduced-motion:reduce)"),
  coarse = matchMedia("(pointer: coarse), (hover: none)");
const clocks = createClockDisplay(el, audio, motion);
const inputs = createInputs({
  stick: el("stick"),
  knob: el("stickKnob"),
  touchRoot: el("touchControls"),
  shotSurface: el("arena"),
  getShooterId: shooterKey,
  getDefender: () => {
    const s = match?.state;
    return s?.phase === "live" && s.possession === 1
      ? s.players.find(p => p.id === s.controlled) : null;
  },
  canCallPass: () =>
    config?.type === "playerGame" &&
    match?.state.phase === "live" &&
    match.state.possession === 0 &&
    !!match.state.ball.holder &&
    match.state.ball.holder !== match.state.controlled,
  getShotCenter: (mode) => {
    const s = match?.state;
    const p = s?.players.find((player) => player.id === s.controlled);
    return p ? shotCenter(p, mode) : 0;
  },
  getShotMode: () => {
    const s = match?.state;
    const player = s?.players.find((p) => p.id === s.controlled);
    return player ? shotMode(player) : "jump";
  },
  getShotTiming: (mode) => {
    const s = match?.state;
    return shotTiming(s?.players.find(p => p.id === s.controlled), mode);
  },
  isActive: () => screen === "game" && !closing && !look?.settled && match?.state.phase !== "final" && !modal.open && !document.hidden && !friend?.remotePaused,
  onPause: () => pause(),
  getPossession: () => match?.state.possession ?? 0,
});
coarse.addEventListener("change", () => inputs.clear());
function shooterKey() {
  const s = match?.state;
  if (
    screen !== "game" ||
    s?.phase !== "live" ||
    s.possession !== 0 ||
    !s.ball.holder ||
    s.ball.holder !== s.controlled
  )
    return null;
  return [matchNumber, s.quarter, s.catchId, s.ball.holder].join("/");
}
function notify(message) {
  text(el("toast"), message);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => text(el("toast"), ""), 3200);
}
function stopFriend() {
  if (friend) clearTimeout(friend.pauseRetry);
  friend = null;
  friendLobby.stop();
}
function setLocalTimeout(value) {
  const room = friend;
  if (!room || !!room.localPaused === value) return;
  room.localPaused = value;
  room.remoteControls.clear();
  if (value) room.cancelRemote = true;
  room.guestSender?.clear();
  clearTimeout(room.pauseRetry);
  function send() {
    if (friend !== room || match?.state.phase === "final") return;
    if (!room.link.send({ t: "pause", value: room.localPaused }))
      room.pauseRetry = setTimeout(send, 100);
  }
  send();
}
function receiveFriend(room, message) {
  if (room !== friend || screen !== "game" || match?.state.phase === "final") return;
  if (message.t === "pause" && typeof message.value === "boolean") {
    room.remotePaused = message.value;
    if (message.value) interruptHighlight();
    audio.resetDribble();
    room.remoteControls.clear();
    if (message.value) room.cancelRemote = true;
    room.guestSender?.clear();
    inputs.clear();
    el("friendWait").hidden = !message.value;
    lastFrame = 0;
    accumulator = 0;
    requestDraw();
  } else if (room.side === 0 && message.t === "input" && !room.remotePaused && !room.localPaused) {
    room.remoteControls.push(message, performance.now());
  } else if (room.side === 1 && message.t === "court" && applyCourt(match.state, message)) {
    gameFilm?.capture(match.state);
    if (match.state.phase === "final" && modal.open) close();
    requestDraw();
  }
}
function sendCourt(now) {
  const room = friend,
    s = match.state;
  const sent = room.link.send(courtPacket(viewForSide(s, 1), room.lastSentEvent));
  if (sent) {
    room.lastSnapshot = now;
    room.lastSentEvent = s.lastEvent?.id ?? 0;
  }
  return sent;
}
function setSound() {
  audio.setEnabled(sound);
  const toggle = document.querySelector(".homeSound");
  toggle.setAttribute("aria-pressed", String(sound));
  toggle.title = sound ? "Mute sound" : "Enable sound";
}
function unlock() {
  audio.unlock();
}
const dialogTrail = [];
let dialogOpener = null;
function childDialog(open) {
  if (modal.open) {
    const contents = document.createDocumentFragment();
    const trigger = document.activeElement;
    const scroll = modal.scrollTop;
    contents.append(...el("modalBody").childNodes);
    dialogTrail.push({ contents, trigger, scroll, address: new URL(location.href) });
  }
  open();
}
function dialog(html, after) {
  endBroadcast();
  if (screen === "game") interruptHighlight();
  audio.resetDribble();
  if (screen === "game" && friend) setLocalTimeout(true);
  inputs.clear();
  el("touchTrace").hidden = true;
  if (!modal.open) dialogOpener = document.activeElement;
  const body = el("modalBody");
  body.innerHTML = html;
  const title = body.querySelector("h2");
  if (title) {
    title.id = "sheetTitle";
    title.tabIndex = -1;
  }
  el("modalBack").hidden = !dialogTrail.length;
  if (!modal.open) modal.showModal();
  modal.scrollTop = 0;
  title?.focus({ preventScroll: true });
  after?.();
}
function backDialog() {
  const previous = dialogTrail.pop();
  if (!previous) return dismissDialog();
  friendLobby.dismiss();
  replaceAddress(previous.address);
  el("modalBody").replaceChildren(previous.contents);
  el("modalBack").hidden = !dialogTrail.length;
  modal.scrollTop = previous.scroll;
  refreshPreferences();
  if (previous.trigger?.isConnected) previous.trigger.focus({ preventScroll: true });
  else el("sheetTitle")?.focus({ preventScroll: true });
}
function close() {
  if (modal.open) {
    modal.close();
    if (dialogOpener?.isConnected) dialogOpener.focus({ preventScroll: true });
    dialogOpener = null;
    el("modalBody").replaceChildren();
  }
  dialogTrail.length = 0;
  friendLobby.dismiss();
  if (screen === "game" && friend) setLocalTimeout(false);
  inputs.clear();
  accumulator = 0;
  lastFrame = 0;
  requestDraw();
}
function replaceAddress(url) {
  if (url.href === location.href) return;
  try {
    history.replaceState(null, "", url);
  } catch {
    /* Some downloaded file viewers keep a fixed address. */
  }
}
function menuAddress(mode) {
  const url = new URL(location.href);
  url.search = url.hash = "";
  if (mode) url.searchParams.set("mode", mode);
  return url;
}
function dismissDialog() {
  close();
  if (screen === "hub") replaceAddress(menuAddress());
  refreshDatedMenus();
}
modal.addEventListener("cancel", (event) => {
  event.preventDefault();
  backDialog();
});
modal.addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || event.isComposing || event.defaultPrevented) return;
  event.preventDefault();
  event.stopPropagation();
  if (!event.repeat) backDialog();
});
el("modalBack").addEventListener("click", backDialog);
el("modalClose").addEventListener("click", dismissDialog);
function updatePracticeControls() {
  const onCourt = screen === "game" && !!practice;
  const openCourt = onCourt && practice.spot === "open";
  document.body.classList.toggle("inPractice", onCourt);
  document.body.classList.toggle("inOpenCourt", openCourt);
  el("playKeys").hidden = onCourt && !openCourt;
}
function showScreen(next) {
  if (closing) clearClosing();
  if (next !== "game") clocks.reset();
  endBroadcast();
  highlights.reset();
  if (next !== "results") audio.stopCrowd();
  showHighlight(null);
  const previous = screen;
  screen = next;
  const route = {
    runMap: "courts",
    office: "franchise",
    clubSelect: "franchise",
    player: "player",
    profile: "leaderboard",
  }[next];
  if (route) replaceAddress(menuAddress(route));
  profileMenu?.destroy();
  profileMenu = null;
  if (next !== "rivals") startingRound = null;
  lastCall = null;
  el("courtCall").hidden = true;
  document.body.classList.toggle("inGame", next === "game");
  document.body.classList.toggle("inLook", next === "game" && !!look);
  el("readPlay").hidden = next !== "game" || !look?.ready;
  document.querySelector(".mast").hidden = next !== "hub";
  updatePracticeControls();
  el("arenaView").hidden = !["hub", "game"].includes(next);
  el("franchiseView").hidden = next !== "office" && next !== "clubSelect";
  el("playerView").hidden = next !== "player";
  el("rivalsView").hidden = next !== "rivals";
  el("profileView").hidden = next !== "profile";
  el("resultsView").hidden = next !== "results";
  el("runMapView").hidden = next !== "runMap";
  el("stage").classList.toggle("playing", next === "game");
  el("cover").hidden = next !== "hub";
  el("hubModes").hidden = next !== "hub";
  for (const id of ["liveHud", "touchControls", "liveStatSheet"]) el(id).hidden = next !== "game";
  if (next !== "game" && liveStats) {
    el("liveStatSheet").replaceChildren();
    liveSheetState = liveStats = null;
  }
  el("touchTrace").hidden = true;
  el("friendWait").hidden = true;
  if (previous !== next && next !== "game") {
    // Mode screens mount their heading synchronously after this change.
    queueMicrotask(() => {
      if (screen !== next || modal.open) return;
      const homeFocus = homeEntry?.getClientRects().length
        ? homeEntry
        : document.querySelector("#hubModes .featuredMode");
      const heading =
        next === "hub" ? homeFocus : document.querySelector("main > section:not([hidden]) h1");
      if (heading) {
        if (heading.tagName === "H1") heading.tabIndex = -1;
        heading.focus({ preventScroll: true });
      }
    });
  }
  drawRequested = true;
  lastFrame = 0;
  accumulator = 0;
  inputs.clear();
  window.scrollTo(0, 0);
  requestDraw();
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
        escapeHtml(t.fullName) +
        "</option>",
    )
    .join("");
}
function hub(clearAddress = true) {
  if (clearAddress) replaceAddress(menuAddress());
  stopFriend();
  close();
  tape = null;
  rankedMatch = null;
  practice = null;
  look = null;
  // Home is an illustrated scene. Retire the previous simulation and its film.
  config = dailyFixture(undefined, TEAMS);
  match = gameFilm = finalState = null;
  updateHubCareers();
  showScreen("hub");
}
function updateHubCareers() {
  const fixture = lastLookFixture(utcToday());
  const progress = lookBook.read(profile.publicProfile().id, fixture.dateKey);
  const daysWon = progress.days.filter(day => day.wins).length;
  text(el("currentEdition"), "Daily play " + edition(fixture));
  text(el("playName"), fixture.title);
  text(el("lookStart"), (progress.wins ? "Replay" : progress.attempts ? "Retry" : "Play") + " Last Look");
  text(el("dailySituation"), lookPrompt(fixture, progress));
  text(el("lookSeconds"), "0:0" + fixture.start.seconds);
  el("lookSeconds").setAttribute("aria-label", fixture.start.seconds + " seconds left");
  text(el("lookProgress"), daysWon ? daysWon + "/7" : "");
  renderHomeProfile(el("homeIdentity"), profile.identity());
  syncFranchise();
  const player = playerCareer.readSummary();
  const menu = el("hubModes");
  const choice = (mode) => menu.querySelector('[data-act="' + mode + '"]');
  const today = comebackHome();
  text(el("rankHint"), today.best ? "Best " + today.best.home + "–" + today.best.away : "Ranked · 45s");
  choice("franchise").hidden = !career;
  choice("player").hidden = !player;
  text(el("playerCardTitle"), player ? "Continue player career" : "Player career");
  text(el("prospectCardText"), player || "Enter the combine and draft");
  const clubRecord = career && getStandings(career).find((row) => row.teamId === career.teamId);
  text(el("careerCardTitle"), career ? "Continue Franchise" : "Franchise");
  text(
    el("careerCardText"),
    career
      ? getTeam(career).name + " · " + clubRecord.wins + "–" + clubRecord.losses
      : "Manage a club through the season",
  );
}
function openRunMap(page = runFixture(runStore.next()).circuit) {
  close();
  practice = null;
  const latestCircuit = runFixture(runStore.next()).circuit;
  mapCircuit = Math.max(1, Math.min(page, latestCircuit));
  showScreen("runMap");
  const address = menuAddress("courts");
  address.searchParams.set("circuit", mapCircuit);
  replaceAddress(address);
  mountRunMap(el("runMapView"), runStore, mapCircuit, beginRun, openRunMap, hub, confirmRunReset);
}
function confirmRunReset() {
  childDialog(() => dialog(
    '<h2>Restart The Run?</h2><p>Erase every cleared court, mark and pennant in this campaign? You’ll return Home and start at Gate Court next time.</p>' +
    '<div class="decisionActions"><button type="button" class="actionButton actionKeep" id="keepRun" data-act="back">Cancel</button><button type="button" class="actionButton actionDanger" id="resetRun">Restart The Run</button></div><p id="resetStatus" role="status"></p>',
    () => {
      el("keepRun").focus({ preventScroll: true });
      el("resetRun").onclick = () => {
        if (!runStore.reset()) {
          text(el("resetStatus"), "Couldn't reset the saved campaign. Try again.");
          return;
        }
        finalState = null;
        hub();
        notify("Campaign reset. Gate Court is ready.");
      };
    },
  ));
}
function beginRun(stage = runStore.next()) {
  const fixture = runFixture(Math.min(stage, runStore.next()));
  if (runStore.needsBriefing()) {
    dialog(
      '<h2>The Run</h2><p>You play as Backspin in the final seconds. Beat Crosscut to unlock Court 2. Win all six courts to take the championship.</p>' +
      '<section class="runBriefScore" aria-label="Opening situation"><small>Court ' +
      fixture.court + ' of ' + CIRCUIT_SIZE + ' · ' + escapeHtml(fixture.venue) + '</small>' +
      '<div><span>' + escapeHtml(fixture.home.name) + '</span><b>' + fixture.start.homeScore +
      '–' + fixture.start.awayScore + '</b><span>' + escapeHtml(fixture.away.name) + '</span></div>' +
      '<p>' + runSituation(fixture) + ' · Your ball</p></section>' +
      '<p class="runBriefBonus"><b>Optional bonus</b> ' + escapeHtml(fixture.objective) + '</p>' +
      '<button type="button" id="runTipoff" class="primary">Tip off</button>',
      () => {
        el("runTipoff").onclick = () => {
          runStore.rememberBriefing();
          startRun(fixture);
        };
      },
    );
    return;
  }
  startRun(fixture);
}
function startRun(fixture) {
  const address = menuAddress("run");
  address.searchParams.set("stage", fixture.stage);
  replaceAddress(address);
  startGame({ ...fixture, runGeneration: runStore.generation() });
}
const runId = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(12)), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
function startGame(game, target = null, prefix = []) {
  arena ??= createArena(el("arena"));
  if (game.type !== "friend") stopFriend();
  unlock();
  close();
  const saved = game.type === "career" ? readTape(storage, game, career) : null;
  config = {
    quarterSeconds: 45,
    ...game,
    ...fixtureAtmosphere(game),
    difficulty: normalizeDifficulty(saved ? saved.difficulty : (game.difficulty ?? difficulty)),
  };
  if (!["practice", "rivals", "combine", "run", "heat", "lastLook"].includes(game.type))
    config.receiptId = (["career", "playerGame"].includes(game.type) ? game.id : null) ?? runId();
  if (game.type === "playerGame") {
    const xp = profile.read().xp;
    config.careerPerks = { gameWinner: xp >= 50, catchAndShoot: xp >= 150 };
    config.celebrationXP = xp;
  }
  look = game.type === "lastLook" ? {
    owner: profile.publicProfile().id, trace: createLookTrace(), ready: true, target, settled: null,
    replay: createLookReplay(config), resumed: prefix.length > 0,
  } : null;
  match = look ? createLastLook(config) : createMatch(config);
  look?.trace.capture(match.state);
  if (game.type === "friend" && friend.side === 1) {
    match = { state: viewForSide(match.state, 1) };
    config = { ...config, home: game.away, away: game.home };
  }
  matchNumber++;
  clocks.reset();
  participated = false;
  if (!["practice", "combine", "rivals", "heat"].includes(game.type)) practice = null;
  tape = null;
  finalState = null;
  cancelRestoredGather = false;
  if (game.type === "career") {
    tape = saved ?? newTape(config, career);
    if (saved) {
      participated = saved.changes?.some((row) => row.slice(1).some(Boolean)) ?? false;
      restoreMatch(match, saved);
      // The original finger or key no longer owns this resumed possession.
      // Record its cancellation in the first new tick so future resumes replay it.
      cancelRestoredGather = match.state.shotPower != null;
    }
  } else if (game.type === "daily" || game.type === "playerGame") {
    tape = newTape(config, { revision: 0 });
  }
  rankedMatch = tape ? trackRankedMatch(world, config, tape, utcToday()) : null;
  dailyAttempt = game.type === "daily" ? { id: profile.publicProfile().id, startedAt: Date.now() } : null;
  comeback = dailyAttempt ? createComeback(config, dailyAttempt.id, dailyAttempt.startedAt) : null;
  lastEvent = match.state.lastEvent?.id ?? 0;
  shotLog = createShotLog(match.state.events);
  gameFilm = practice ? null : createGameFilm(match.state);
  if (look && prefix.length) {
    // A takeover inherits the real defense, clock and pass credit. Restore
    // silently so only the new decision produces audio and live feedback.
    for (const control of prefix) {
      match.update(STEP, control);
      captureLook(control);
      gameFilm.capture(match.state);
    }
    lastEvent = match.state.lastEvent?.id ?? 0;
  }
  audio.resetDribble();
  feedbackText = look ? "" : practice
    ? practiceTip()
    : game.type === "playerGame"
      ? "Use Call pass when a teammate has the ball."
      : !saved && ["quick", "daily", "career"].includes(game.type)
        ? coarse.matches ? "Push the stick up to get closer first." : "Move toward the rim with W or ↑ first."
        : coarse.matches ? "Drag Shoot down. Lift when the ball enters the box." : "Hold K. Release when the ball enters the box.";
  feedbackUntil = match.state.elapsed + (practice ? 7 : 4);
  showScreen("game");
  broadcast.begin(config, {motion: broadcastOn && !motion.matches, resumed: !!saved});
  syncBroadcast();
  drawRequested = true;
  text(el("modeLabel"), look
    ? "Last Look " + edition(config) + " · " + stakes(config)
    : config.label + " · " + difficultyName(config.difficulty));
  if (look) showPlayCue();
  const courtGoal = el("runLiveGoal");
  courtGoal.hidden = game.type !== "run" && !comeback;
  if (comeback) text(courtGoal, comebackTask(config.dateKey).hud);
  else if (game.type === "run") text(courtGoal, "Bonus · " + config.objective);
  el("practiceHud").hidden = !practice;
  el("practiceSpot").hidden = game.type !== "practice";
  el("heatChances").hidden = game.type !== "heat";
  text(
    el("practiceTitle"),
    game.type === "rivals"
      ? "Daily Five"
      : game.type === "combine"
        ? "Draft combine"
        : "Shootaround",
  );
  if (game.type === "heat") drawHeatStation();
  el("matchScore").hidden = !!practice;
  (practice ? el("practiceHud") : el("matchScore")).append(el("feedback"));
  for (const [i, t] of [config.home, config.away].entries()) {
    const tag = el(i ? "awayTag" : "homeTag");
    text(tag, t.short);
    const side = i ? "Opponent" : "Your team";
    tag.title = side + " · " + t.fullName;
    el(i ? "awayChem" : "homeChem").setAttribute(
      "aria-label",
      side + ", " + t.fullName + ", chemistry",
    );
  }
  drawHud();
  el("arena").focus({ preventScroll: true });
}
function practiceTip() {
  if (config.type === "heat") return heatHint(config, coarse.matches);
  if (config.type === "practice" && practice.spot === "heave")
    return coarse.matches ? "Pull Shoot down. The ball rises fast from here. Lift as it crosses the box."
      : "Hold Shoot or K briefly. Release as the ball crosses the box.";
  if (!coarse.matches) {
    return practice.spot === "dunk"
      ? "Hold K for a layup or Shift + K for a dunk. Release inside the box."
      : "Hold K or drag down on the court. Release when the ball enters the box.";
  }
  if (config.type === "rivals")
    return shotMode(match.state.players.find((p) => p.id === match.state.controlled)) === "dunk"
      ? "Center a layup or extend a dunk for top precision."
      : "Lift with the ball in the center of the box for top precision.";
  if (practice.spot === "open")
    return "Pull down to shoot. At the rim, swipe up to dunk.";
  if (practice.spot === "dunk")
    return "Swipe down for a layup or up for a dunk. Lift inside the box.";
  return "Pull down. Lift when the ball enters the box.";
}
const pendingRivalsPrefix = "rimwake.rivals.pending.v1.";
const pendingRounds = new Map();
function readRivalsRound(day) {
  const id = profile.publicProfile().id;
  const cached = pendingRounds.get(day);
  if (cached?.id === id) return cached;
  try {
    const run = JSON.parse(sessionStorage.getItem(pendingRivalsPrefix + day));
    if (
      run?.day === day &&
      run.id === id &&
      Array.isArray(run.shots) &&
      run.shots.length <= 5 &&
      run.shots.every((shot, i) => gradeRivalsShot(day, i, shot))
    ) {
      pendingRounds.set(day, run);
      return run;
    }
  } catch {
    // A tab with storage disabled can continue its in-memory rounds.
  }
  return null;
}
function pendingRivalsDays() {
  const days = new Set(pendingRounds.keys());
  try {
    for (let i = 0; i < sessionStorage.length; i++) {
      const key = sessionStorage.key(i);
      if (key?.startsWith(pendingRivalsPrefix)) days.add(key.slice(pendingRivalsPrefix.length));
    }
  } catch {
    /* In-memory rounds remain discoverable. */
  }
  return [...days].filter(
    (day) =>
      /^\d{4}-\d{2}-\d{2}$/.test(day) && day <= utcToday() && readRivalsRound(day)?.shots.length,
  );
}
function persistRivalsRound(run) {
  rivalsRound = run;
  pendingRounds.set(run.day, run);
  try {
    sessionStorage.setItem(pendingRivalsPrefix + run.day, JSON.stringify(run));
  } catch {
    /* Retain the round in memory. */
  }
}
function postRivalsRound(run) {
  if (!worldLoaded && run.ticket) {
    worldReady.then(() => {
      if (readRivalsRound(run.day)?.key === run.key) {
        postRivalsRound(run);
        if (screen === "rivals" && rivalsDay === run.day) renderRivals();
      }
    });
    return;
  }
  const posted = rivals.post(run.day, profile.publicProfile(), run.shots);
  if (posted?.row) {
    attendance.mark(run.id, run.day, run.startedAt, run.finishedAt);
    const reward = profile.award("dailyFive", {
      id: run.key ?? "v12-" + run.day,
      day: run.awardDay ?? run.day,
      makes: posted.row.makes,
    });
    rivalsResult = {
      ...posted.row,
      shots: run.shots,
      day: run.day,
      improved: posted.improved,
      gained: reward.gained,
      unlocked: reward.unlocked,
      rankedStatus: run.ticket ? "Posting global XP…" : (run.worldNote ?? (
        world.rankedPlayUrl("dailyFive") ? "Local result saved. Open the leaderboard to play ranked online." : ""
      )),
    };
    if (run.ticket) {
      const shown = rivalsResult;
      const update = (message) => {
        shown.rankedStatus = message;
        if (shown === rivalsResult && screen === "rivals" && rivalsDay === run.day) renderRivals();
      };
      if (world.configured) {
        world.finish(run.ticket, run.shots).then(
          ({ self, replayed }) =>
            update(
              (replayed ? "Round already counted" : "Ranked round counted") +
                " · #" +
                self.rank +
                " worldwide · " +
                self.xp.toLocaleString() +
                " global XP",
            ),
          (err) =>
            update(
              ["TICKET_EXPIRED", "TICKET_NOT_FOUND", "SESSION_INVALID", "INVALID_ROUND"].includes(
                err.code,
              )
                ? "This round could not be ranked. Your local result is saved."
                : "Score saved. Open Leaderboard when connected to sync global XP.",
            ),
        );
      } else update("Global rankings unavailable. Your local result is saved.");
    }
  }
  pendingRounds.delete(run.day);
  try {
    sessionStorage.removeItem(pendingRivalsPrefix + run.day);
  } catch {
    /* Session only. */
  }
  rivalsRound = null;
}
function openRivals(day = utcToday()) {
  startingRound = null;
  stopFriend();
  close();
  practice = null;
  tape = null;
  rivalsDay = day;
  const run = readRivalsRound(day);
  if (run?.shots.length === 5) postRivalsRound(run);
  showScreen("rivals");
  renderRivals();
}
function setRivalsAddress(day, followToday) {
  const url = new URL(location.href);
  url.search = "";
  url.searchParams.set("mode", "rivals");
  url.hash = "";
  if (!followToday) {
    url.searchParams.set("day", day);
    if (slipTarget?.day === day) url.searchParams.set("score", slipTarget.makes + "-" + slipTarget.precision);
  }
  replaceAddress(url);
}
function selectRivalsDay(day = utcToday(), followToday = day === utcToday()) {
  rivalsNotice = "";
  if (slipTarget?.day !== day) slipTarget = null;
  rivalsFollowToday = followToday;
  setRivalsAddress(day, followToday);
  openRivals(day);
}
function renderRivals() {
  const day = rivalsDay;
  el("rivalsView").dataset.renderDay = utcToday();
  const owner = profile.publicProfile();
  mountRivalsMenu(el("rivalsView"), {
    date: day,
    today: utcToday(),
    rows: rivals.rows(day, owner),
    week: attendance.week(owner.id, utcToday()),
    target: slipTarget?.day === day ? slipTarget : null,
    onShare: row => sendScoreSlip(day, row),
    profile: owner,
    days: [...rivals.days(), ...pendingRivalsDays()],
    progress: readRivalsRound(day)?.shots.length ?? 0,
    results: rivalsResult?.day === day ? rivalsResult : null,
    localPlay: Boolean(world.rankedPlayUrl("dailyFive")),
    notice: rivalsNotice,
    rankedStatus: startingRound
      ? "Opening the court…"
      : rivalsResult?.day === day
        ? rivalsResult.rankedStatus
        : "",
    onPlay: beginRivals,
    onHome: hub,
    onLeaderboard: () => {
      const board = new URL(location.href);
      openBoard("dailyFive", () => {
        replaceAddress(board);
        openRivals(day);
      }, "Daily Five");
    },
    onToday: () => selectRivalsDay(),
    onDate: (next) => selectRivalsDay(next),
  });
}
async function sendScoreSlip(day, row) {
  const slip = dailySlip(day, row.shots, location.href);
  const result = await shareSlip(slip);
  if (screen !== "rivals" || rivalsDay !== day) return;
  if (result.status === "copied") notify("Score and course link copied.");
  if (result.status === "manual") {
    dialog('<h2>Share your five</h2><p>Copy this score slip to challenge someone to the same course.</p><textarea id="dailySlip" aria-label="Score and course link" rows="5" readonly></textarea>', () => {
      const field = el("dailySlip");
      field.value = slip.text + "\n" + slip.url;
      field.focus();
      field.select();
    });
  }
}
function setBoardAddress(view, board) {
  const address = menuAddress(view === "profile" ? "profile" : "leaderboard");
  if (board !== "comeback") address.searchParams.set("board", board);
  replaceAddress(address);
}
function openBoard(board = "comeback", onBack = hub, backLabel = "Home", view = "rankings") {
  stopFriend();
  close();
  practice = null;
  tape = null;
  showScreen("profile");
  setBoardAddress(view, board);
  const root = el("profileView");
  profileMenu = mountProfileMenu(root, {
    store: profile,
    world,
    onBack,
    backLabel,
    board,
    view,
    onChange: updateHubCareers,
    onViewChange: setBoardAddress,
    onPlay: { comeback: () => clutch(), dailyFive: () => selectRivalsDay(), career: openPlayerCareer, franchise: office }[board],
  });
}
async function beginRivals() {
  if (startingRound) return;
  const launch = Symbol();
  startingRound = launch;
  if (rivalsFollowToday && !readRivalsRound(rivalsDay)?.shots.length) rivalsDay = utcToday();
  rivalsFollowToday = false;
  if (!location.hash.startsWith("#rivals=")) setRivalsAddress(rivalsDay, false);
  const day = rivalsDay;
  renderRivals();
  await world.ready();
  if (startingRound !== launch || screen !== "rivals" || day !== rivalsDay) return;
  const saved = readRivalsRound(day);
  if (saved?.shots.length === 5) postRivalsRound(saved);
  const pending = readRivalsRound(day);
  const run = pending ?? {
    id: profile.publicProfile().id,
    day,
    key: runId(),
    shots: [],
  };
  run.key ??= runId();
  if (!run.startedAt && day === utcToday()) run.startedAt = Date.now();
  if (!run.ticket && !run.shots.length && day === utcToday() && world.configured) {
    try {
      const ticket = await world.start(day);
      run.ticket = ticket.id;
    } catch {
      run.worldNote = "Played offline or unranked. Your local XP is saved.";
    }
  }
  if (startingRound !== launch || screen !== "rivals" || day !== rivalsDay) return;
  startingRound = null;
  persistRivalsRound(run);
  rivalsResult = null;
  rivalsNotice = "";
  nextRivalsShot(!pending);
}
function nextRivalsShot(freshRound = false) {
  const run = rivalsRound;
  if (!run) {
    openRivals(rivalsDay);
    return;
  }
  const index = run.shots.length;
  const station = rivalsCourse(run.day)[index];
  practice = { spot: "rivals", attempts: 0, makes: 0, resetAt: null, feedback: "" };
  startGame({
    ...station,
    label: station.label,
    ordinal: index + 1,
    freshRound,
    recordSkillInput: true,
    type: "rivals",
  });
}
function importRivals() {
  const snapshot = readRivalsLink(location.href);
  if (!snapshot) {
    rivalsNotice = "This course link could not be read. You can play today’s five.";
  } else {
    rivalsNotice = "";
  }
  if (screen === "game") {
    notify(
      snapshot ? "Finish this game before opening the course." : "Could not read this course link.",
    );
    return;
  }
  rivalsFollowToday = !snapshot;
  openRivals(snapshot?.day ?? utcToday());
}
function openPlayerCareer() {
  stopFriend();
  close();
  practice = null;
  tape = null;
  showScreen("player");
  playerCareer.show(el("playerView"));
}
function beginCombine(run) {
  practice = { spot: run.spot, makes: 0, attempts: 0, resetAt: null, feedback: "" };
  startGame({ ...run, type: "combine" });
}
function openBook() {
  const moves = Object.entries(HIGHLIGHTS);
  const total = moves.filter(([id]) => book.has(id)).length;
  const guides = moves.map(([id, move]) => {
    const state = book.has(id) ? "✓ Discovered" : "Undiscovered";
    return (
      "<li><details><summary><b>" + escapeHtml(move.name) +
      '</b><span class="signatureState">' + state + "</span></summary><p>" +
      escapeHtml(move.hint) + "</p></details></li>"
    );
  });
  dialog(
    '<h2>Signature book</h2><p class="bookProgress">' +
      total + " of " + moves.length + " discovered</p><p>Choose a play for its move guide.</p>" +
      '<ul class="signatureList">' + guides.join("") + "</ul>",
  );
}
function openPlaybook() {
  if (screen === "hub") replaceAddress(menuAddress("playbook"));
  const today = utcToday();
  const week = lookBook.read(profile.publicProfile().id, today);
  const wins = week.days.filter(d => d.wins).length;
  dialog(
    '<h2>This week’s plays</h2><p class="weekGuide">Last Look · ' + wins +
    ' of 7 won. A new play at midnight UTC.</p><nav class="weekRows" id="lookWeek" data-week-ending="' + today + '" aria-label="Play a date">' +
    playbookRows(week) + '</nav>', () => {
      for (const link of el("lookWeek").querySelectorAll("a[data-day]")) {
        link.onclick = event => {
          if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button) return;
          event.preventDefault();
          beginLook(link.dataset.day);
        };
      }
    },
  );
}

function beginLook(day = utcToday(), target = null, prefix = []) {
  const address = menuAddress("last-look");
  address.searchParams.set("day", day);
  if (target?.dateKey === day) {
    const play = new URL(location.href).searchParams.get("play");
    if (play) address.searchParams.set("play", play);
  }
  replaceAddress(address);
  startGame(lastLookFixture(day), target, prefix);
}

function captureLook(control) {
  look.trace.capture(match.state);
  look.replay.record(control, match.state);
}

function rewindLook() {
  const { replay, target } = look;
  const day = config.dateKey;
  dialog('<h2>Rewind</h2><div id="rewind"></div>', () => {
    mountRewind(el("rewind"), {
      replay, config, motion,
      onResume: controls => beginLook(day, target, controls),
    });
  });
}

function showPlayCue() {
  const s = match.state;
  const rim = shotMode(s.players.find(p => p.id === s.controlled)) === "dunk";
  const tight = !look.resumed && config.start.formation.press;
  const passOut = !look.resumed && config.title === "Kick Out";
  const stepBack = !look.resumed && config.title === "Step Back";
  let control;
  if (tight) control = coarse.matches ? "Tap Screen or pass to the wing." : "Q sets a screen. J passes to a teammate.";
  else if (stepBack) control = coarse.matches ? "Step back or flick Pass to the wing." : "Back up with S or aim a pass with WASD + J.";
  else if (passOut) control = coarse.matches ? "Pass out for three. Pull Shoot down." : "Pass with J. Hold K and release in the box.";
  else if (rim) control = coarse.matches ? "Swipe up to dunk or down for a layup." : "Hold K to lay it up or Shift + K to dunk.";
  else control = coarse.matches ? "Pull Shoot down. Lift inside the box." : "Hold K. Release when the ball enters the box.";
  const goal = lookBook.read(look.owner, config.dateKey);
  if (!look.resumed && !look.target && !tight && goal.wins && !goal.styles.includes("Playmaker"))
    control = coarse.matches ? "Flick Pass toward an open shooter." : "Aim with WASD and press J to pass.";
  const title = look.resumed ? "Take over · " + stakes(config)
    : tight ? "Guard up. Create some space."
    : goal.wins && !look.target && !goal.styles.includes("Playmaker") ? "Can you win off a pass?"
    : config.hint;
  text(el("readTitle"), title);
  text(el("readControl"), control);
  text(el("readClock"), (look.target ? "Friend play · " : "") + "Clock waits for your first move");
}

function holdLastLook(now) {
  const { state, result } = match;
  if (!look.settled) {
    inputs.clear();
    accumulator = 0;
    audio.resetDribble();
    look.settled = { at: now, history: lookBook.record({ owner: look.owner, fixture: config, result }) };
    drawHud();
    el("touchControls").inert = el("liveHud").inert = true;
    showHighlight(null);
  }
  const age = (now - look.settled.at) / 1000;
  if (age >= (motion.matches ? 0.17 : result.won ? 1.12 : 0.74)) return finishLook();
  arena.render(state, {
    home: config.home, away: config.away, venue: config.venue, camera,
    time: state.elapsed + age, reducedMotion: motion.matches,
    lastLook: { ready: false, need: config.need, won: result.won },
  });
  requestDraw();
}

function finishedPlay() {
  return { fixture: config, state: match.state, result: match.result,
    trace: look.trace, history: look.settled.history, target: look.target };
}

function finishLook() {
  const play = finishedPlay();
  const { result, history } = play;
  const [headline, advice] = lookRecap(result, shotLog.recent.at(-1), history);
  const score = match.state.score;
  const share = '<button data-act="lookShare" class="' + (result.won ? 'primary' : 'secondary') + '">Challenge a friend</button>';
  const retry = '<button data-act="lookRetry" class="' + (result.won ? 'secondary' : 'primary') + '">Try again</button>';
  el("touchControls").inert = el("liveHud").inert = false;
  showScreen("results");
  const view = el("resultsView");
  view.dataset.mode = "lastLook";
  view.innerHTML = `<nav class="lookNav">
      <button data-act="hub"><span aria-hidden="true">‹</span> Home</button>
      <b>Last Look ${edition(config)}</b>
      <button data-act="playbook" aria-haspopup="dialog">This week <span aria-hidden="true">›</span></button>
    </nav>
    <div class="lookFinish" data-win="${result.won}">
      <section class="lookVerdict">
        <div class="lookKicker"><b>${escapeHtml(config.title)}</b> · Try ${history.attempts}</div>
        <h1>${escapeHtml(headline)}</h1>
        <div class="lookScore" aria-label="Your score ${score[0]}, opponent ${score[1]}">
          <span>${escapeHtml(config.home.short)}</span> <b>${score[0]}</b><i>–</i><b>${score[1]}</b> <span>${escapeHtml(config.away.short)}</span>
        </div>
        <p>${escapeHtml(advice)}</p>
      </section>
      <div class="lookButtons">${result.won ? share + retry : retry + share}</div>
      <div id="lookDiagram"></div>
      <div class="lookMore">
        <button data-act="rewind" aria-haspopup="dialog"><svg viewBox="0 0 24 18" width="19" height="16" aria-hidden="true"><path fill="currentColor" d="M1 9 12 1v16zm11 0L23 1v16z"/></svg>Rewind &amp; play</button>
        ${result.won ? '<button data-act="startToday">Ranked Comeback ›</button>' : '<button data-act="practice">Shootaround ›</button>'}
      </div>
    </div>`;
  const days = config.dateKey === utcToday() ? history.days : lookBook.read(look.owner, utcToday()).days;
  mountLookTicket(el("lookDiagram"), { ...play, history: { ...history, days } });
}

async function shareLook() {
  const challenge = look;
  const slip = lookSlip({ ...finishedPlay(), url: location.href });
  const result = await shareSlip(slip);
  if (screen !== "results" || look !== challenge) return;
  if (result.status === "copied") notify("Challenge copied. Your route appears after they play.");
  if (result.status === "manual") {
    dialog('<h2>Challenge a friend</h2><p>They’ll see your route after their attempt.</p>' +
      '<textarea id="lookLink" aria-label="Result and link" rows="6" readonly></textarea>', () => {
      const field = el("lookLink");
      field.value = slip.text + "\n" + slip.url;
      field.focus();
      field.select();
    });
  }
}


function beginHeat(target = null) {
  if (!target) replaceAddress(menuAddress("heat"));
  practice = {
    spot: "heat", makes: 0, attempts: 0, resetAt: null, feedback: "",
    owner: profile.publicProfile().id, startedAt: Date.now(), target, result: null,
  };
  startGame(HEAT_COURSE[0]);
}
function drawHeatStation() {
  const run = heatRun(shotLog);
  text(el("practiceTitle"), "Heat Check · " + config.ordinal + "/" + config.total);
  text(el("practiceLine"), config.label + " · " + config.feet + " ft");
  // Resetting the court must not restart the same comparison or announcement.
  if (practice.lastTrace === run.trace) return;
  practice.lastTrace = run.trace;
  const status = el("heatChances");
  status.setAttribute("role", "status");
  status.dataset.lives = String(run.lives);
  const target = practice.target;
  const pace = heatPace(run, target);
  status.innerHTML = '<b>' + heatLives(run) + '</b><i aria-hidden="true"></i>' +
    (target ? '<small><span>Target · ' + heatScore(target) + '</span>' +
      (pace ? '<span class="heatPace">' + pace + '</span>' : '') + '</small>' : '');
}
function finishHeat() {
  showScreen("results");
  el("resultsView").dataset.mode = "heat";
  el("resultsView").innerHTML = heatRecap(practice.result, practice.target);
  el("resultsView").querySelector(".heatButtons").insertAdjacentHTML("afterend", dailyDoubleMarkup(practice.double));
  createStatSheet(el("heatPlayers"), match.state, config, { id: "heat-sheet", final: true, shotLog });
}
async function shareHeat() {
  const round = practice;
  const slip = heatSlip(round.result.run, location.href);
  const result = await shareSlip(slip);
  if (screen !== "results" || practice !== round) return;
  if (result.status === "copied") notify("Score and Heat Check link copied.");
  if (result.status === "manual") {
    dialog('<h2>Challenge a friend</h2><p>Copy the result and link to play the same six spots.</p>' +
      '<textarea id="heatSlip" aria-label="Heat Check result and link" rows="6" readonly></textarea>', () => {
      const field = el("heatSlip");
      field.value = slip.text + "\n" + slip.url;
      field.focus();
      field.select();
    });
  }
}
function practiceAddress(spot, mode) {
  const url = menuAddress("shootaround");
  url.searchParams.set("spot", spot);
  if (mode !== difficulty) url.searchParams.set("difficulty", mode);
  replaceAddress(url);
}
function beginPractice(spot = "open", mode = difficulty) {
  practice = {
    spot: Object.hasOwn(practiceSpots, spot) ? spot : "open",
    makes: 0,
    attempts: 0,
    resetAt: null,
    feedback: "",
  };
  el("practiceSpot").value = practice.spot;
  practiceAddress(practice.spot, mode);
  startGame({
    type: "practice",
    label: "Shootaround",
    ...shootaroundMatchup(practice.spot),
    difficulty: mode,
    practiceSpot: practiceSpots[practice.spot],
    seed: randomSeed(),
  });
}
function shootaroundMatchup(spot) {
  const { home, away } = dailyFixture(undefined, TEAMS);
  return { home, away: spot === "dunk" ? byId(home.rivalId) : away, venue: spot === "open" ? "Rooftop" : undefined };
}
function respot(spot) {
  const heat = config.type === "heat";
  if (!practice || (!heat && !Object.hasOwn(practiceSpots, spot))) return;
  const repeat = spot === practice.spot && practice.attempts > 0;
  practice.resetAt = null;
  practice.spot = spot;
  if (heat) {
    config = { ...config, ...HEAT_COURSE[shotLog.fgm] };
    drawHeatStation();
  } else {
    const teams = shootaroundMatchup(spot);
    config = { ...config, ...teams, ...fixtureAtmosphere({ ...teams, type: "practice" }),
      practiceSpot: practiceSpots[spot], seed: randomSeed() };
  }
  highlights.reset();
  showHighlight(null);
  updatePracticeControls();
  inputs.clear();
  match = createMatch(config);
  matchNumber++;
  lastEvent = match.state.lastEvent?.id ?? 0;
  audio.resetDribble();
  lastCall = null;
  el("courtCall").hidden = true;
  feedbackText = heat ? practice.feedback || practiceTip() : repeat ? practice.feedback : practiceTip();
  feedbackUntil = match.state.elapsed + (heat ? 5 : repeat ? 2.5 : 4);
  drawRequested = true;
  drawHud();
}
function preferredMatchup() {
  const pref = readSetting("rimwake.exhibition", {});
  const home = byId(pref?.home);
  const away = byId(pref?.away);
  if (home && away && home !== away && [45, 60, 90].includes(pref.length)) {
    return { home, away, quarterSeconds: pref.length };
  }
  const index = randomSeed() % TEAMS.length;
  const opponent = (index + 1 + (randomSeed() % (TEAMS.length - 1))) % TEAMS.length;
  return { home: TEAMS[index], away: TEAMS[opponent], quarterSeconds: 45 };
}
let quickSelection;
function quick(home, away, quarterSeconds) {
  if (!home) ({ home, away, quarterSeconds } = preferredMatchup());
  startGame({ type: "quick", label: "Exhibition", seed: randomSeed(), home, away, quarterSeconds });
}
const modeSymbols = {
  lastLook: "M2 12h4m12 0h4M12 2v4m0 12v4M4 12a8 8 0 1 0 16 0a8 8 0 1 0-16 0M10 12h4M12 10v4",
  playbook: "M3 4h18v17H3ZM3 9h18M8 2v4m8-4v4M7 13h2m3 0h2m-7 4h2m3 0h2",
  practice: "M9 4h6M12 4v3M4 14a8 8 0 1 0 16 0a8 8 0 1 0-16 0M12 14l4-4M18 8l2-2",
  heat: "M8 21C1 18 4 11 7 8q-1 4 2 5c3-2 5-7 3-11 6 3 10 10 7 16a8 8 0 0 1-5 4c2-3 0-5-1-6 0 3-4 3-2 6Z",
  quick: "M2.5 12a9.5 9.5 0 1 0 19 0a9.5 9.5 0 1 0-19 0M5.3 5.3l13.4 13.4m-13.4 0L18.7 5.3M3 12a9 9 0 0 1 9 9M12 3a9 9 0 0 0 9 9",
  run: "M4 22V3m0 1q4-3 8-1t8 0v10q-4 2-8 0t-8 1",
  player: "M4 3l4-1q4 7 8 0l4 1q-2 5 1 8v10H3V11q3-3 1-8Zm6 9 2-1v6m-2 0h4",
  franchise: "M6 3h12v4c0 5-2.5 9-6 9s-6-4-6-9ZM6 5H2c0 5 2 7 5.5 7M18 5h4c0 5-2 7-5.5 7M12 16v4m-4 1h8",
  playToday: "M12 2l3 6 7 1-5 5 1.2 7L12 18l-6.2 3L7 14 2 9l7-1Z",
  rivals: "M3 12h5m8 0h5M12 3v5m0 8v5M4 12a8 8 0 1 0 16 0a8 8 0 1 0-16 0M12 12h.01",
};
function modeChoice(action, mode, label, detail) {
  return '<a data-act="' + action + '" href="?mode=' + mode +
    '"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + modeSymbols[action] +
    '"/></svg><b>' + escapeHtml(label) + '</b><small>' + escapeHtml(detail) + '</small></a>';
}
function modesMenu() {
  const best = dailyBest(dailyRecords(), utcToday(), difficulty);
  const next = runFixture(runStore.next());
  const campaign = next.stage === 1 ? "Win six fourth quarters" :
    "Circuit " + next.circuit + " · Court " + next.court + " of " + CIRCUIT_SIZE;
  const heatBest = heatStore.best(profile.publicProfile().id);
  replaceAddress(menuAddress("modes"));
  dialog(
    '<h2>All modes</h2><div class="modeChoices modeLibrary">' +
      '<h3>Daily games</h3>' +
      modeChoice("lastLook", "last-look", "Last Look", "One possession to win") +
      modeChoice("playbook", "playbook", "This week’s plays", "Replay the last seven days") +
      modeChoice("playToday", "comeback", "Daily Comeback", best ? nextMarginGoal(best) : "Down 3 with 45 seconds left") +
      modeChoice("rivals", "rivals", "Daily Five", "Five shots for precision") +
      '<h3>On the court</h3>' +
      modeChoice("quick", "quick", "Quick Game", "Solo or against a friend") +
      modeChoice("run", "run", "The Run", campaign) +
      modeChoice("practice", "shootaround&amp;spot=open", "Shootaround", "Free play and shot drills") +
      modeChoice("heat", "heat", "Heat Check", heatBest ? "Best " + heatScore(heatBest) : "Six spots · Three lives") +
      '<h3>Build a career</h3>' +
      modeChoice("player", "player", "Player Career", el("prospectCardText").textContent) +
      modeChoice("franchise", "franchise", "Franchise", career ? el("careerCardText").textContent : "Coach a city to the playoffs") +
      '</div><div class="sheetUtilities"><button data-act="runMap">Campaign map</button><button data-act="book">Signature book</button></div>',
  );
}
function quickMenu() {
  replaceAddress(menuAddress("quick"));
  quickSelection = preferredMatchup();
  dialog(
    "<h2>Quick game</h2>" +
      '<div class="modeChoices"><button data-act="solo"><b>Play solo</b><small id="soloFixture"></small></button>' +
      '<button data-act="friend"><b>Play a friend</b><small>Live head-to-head</small></button></div>' +
      '<button class="smallLink setupLink" data-act="matchup">Matchup settings</button>',
    showSoloFixture,
  );
}
function showSoloFixture() {
  const { home, away } = quickSelection;
  text(el("soloFixture"), home.name + " vs " + away.name + " · " + difficultyName(difficulty) + " CPU");
}
function matchup() {
  const saved = quickSelection;
  dialog(
    '<h2>Matchup settings</h2><label for="teamHome">Your club · Indigo</label><select id="teamHome">' +
      optionList(saved.home.id) +
      '</select><label for="teamAway">Opponent · White</label><select id="teamAway">' +
      optionList(saved.away.id, saved.home.id) +
      '</select><label for="length">Quarter length</label><select id="length"><option value="45">45 seconds</option><option value="60">1 minute</option><option value="90">90 seconds</option></select>' +
      '<label for="quickDifficulty">Difficulty</label><select id="quickDifficulty">' +
      difficultyOptions() +
      '</select><div class="buttons"><button class="primary" id="tip">Save matchup</button></div>',
    () => {
      el("length").value = String(saved.quarterSeconds);
      el("teamHome").onchange = () => {
        const away = el("teamAway").value;
        el("teamAway").innerHTML = optionList(away, el("teamHome").value);
      };
      el("tip").onclick = () => {
        const home = el("teamHome").value;
        const away = el("teamAway").value;
        const length = Number(el("length").value);
        quickSelection = { home: byId(home), away: byId(away), quarterSeconds: length };
        saveSetting("rimwake.exhibition", { home, away, length });
        setDifficulty(el("quickDifficulty").value);
        backDialog();
        showSoloFixture();
      };
    },
  );
}
const dailyLogKey = "after-timeout.closing-time.v1";
function dailyRecords() {
  const records = readSetting(dailyLogKey, {});
  return records && typeof records === "object" && !Array.isArray(records) ? records : {};
}
function comebackHome() {
  const day = utcToday();
  const week = comebackWeek(attendance, profile.publicProfile().id, day);
  return {
    day,
    objective: comebackTask(day).objective,
    week,
    best: dailyBest(dailyRecords(), day, difficulty),
    starred: week.at(-1).played,
  };
}
function startToday() {
  replaceAddress(menuAddress("comeback"));
  beginDaily({ ...dailyFixture(undefined, TEAMS), difficulty });
}
function clutch(day, fromInvite = false) {
  let fixture;
  try {
    fixture = dailyFixture(day, TEAMS);
  } catch {
    notify("That challenge date is invalid. Showing today’s game.");
    fixture = dailyFixture(undefined, TEAMS);
  }
  fixture.difficulty =
    fromInvite && (day || new URL(location.href).searchParams.has("difficulty"))
      ? readChallengeDifficulty(location.href)
      : difficulty;
  const target = fromInvite ? readChallengeTarget(location.href, fixture.dateKey) : null;
  const prior = dailyBest(dailyRecords(), fixture.dateKey, fixture.difficulty);
  const isToday = fixture.dateKey === utcToday();
  const week = isToday ? comebackWeek(attendance, profile.publicProfile().id, fixture.dateKey) : [];
  const task = comebackTask(fixture.dateKey);
  const chase = target ? { home: target[0], away: target[1] } : prior;
  const goalLabel = target ? "Friend’s finish" : "Personal best";
  let rankHint = "Every ranked finish adds to today’s Comeback XP.";
  if (!isToday) rankHint = "Practice this dated matchup. Ranked play uses today’s fixture.";
  else if (world.rankedPlayUrl("comeback")) rankHint = "This game saves locally. Open today’s leaderboard to play ranked online.";
  const date = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(fixture.dateKey + "T00:00:00Z"));
  dialog(
    '<section class="dailyBrief"><p class="sheetKicker">' + (isToday ? "Today" : "Practice") + ' · ' + escapeHtml(date) + ' UTC</p>' +
      '<h2>' + (target ? 'Beat this finish' : 'Daily Comeback') + '</h2>' +
      '<dl class="fixtureBoard" aria-label="Opening score"><div><dt>' + escapeHtml(fixture.home.name) +
      ' <small>You</small></dt><dd>' + fixture.start.homeScore + '</dd></div><div><dt>' + escapeHtml(fixture.away.name) +
      '</dt><dd>' + fixture.start.awayScore + '</dd></div></dl>' +
      '<p class="fixtureClock">Q4 · ' + gameClock(fixture.start.seconds) + ' left · Your ball · ' + difficultyName(fixture.difficulty) + '</p>' +
      '<div class="nextPossession"><strong>Come back and win.</strong>' +
      (chase ? '<small>' + goalLabel + ' · ' + chase.home + '–' + chase.away + ' · ' + nextMarginGoal(chase) + '</small>' : '') +
      '</div><div class="comebackChase"><span class="goalStar" aria-hidden="true">' + (week.at(-1)?.played ? '★' : '☆') +
      '</span><div><small>' + (week.at(-1)?.played ? 'Star collected' : isToday ? 'Bonus star with a win' : 'Practice goal') +
      '</small><strong>' + task.objective + '</strong></div></div>' + starStrip(week) +
      '<button class="primary playCommand" id="playDaily">Play comeback <span aria-hidden="true">▶</span></button>' +
      '<p class="rankHint">' + rankHint + '</p>' +
      '<div class="sheetUtilities"><button id="dailyBoard">Today’s leaderboard</button><button id="copyDaily">Share matchup</button></div></section>',
    () => {
      el("playDaily").onclick = () => {
        if (!day && !fromInvite && fixture.dateKey !== utcToday()) {
          clutch();
          notify("A new daily matchup is ready.");
        } else beginDaily(fixture, target);
      };
      el("copyDaily").onclick = () => invite(fixture.dateKey, undefined, fixture.difficulty);
      el("dailyBoard").onclick = () => {
        if (screen === "profile") { close(); return; }
        const from = new URL(location.href);
        openBoard("comeback", () => { hub(); replaceAddress(from); clutch(day, fromInvite); }, "Comeback");
      };
    },
  );
}
function beginDaily(fixture, target = null) {
  startGame({ ...fixture, target, type: "daily", label: "Daily comeback" });
}
async function shareComeback() {
  const final = finalState;
  if (!final?.comeback) return;
  const slip = comebackSlip(final.game, final.state, final.comeback, location.href);
  const result = await shareSlip(slip);
  if (screen !== "results" || finalState !== final) return;
  if (result.status === "copied") notify("Final score and challenge link copied.");
  if (result.status === "manual") {
    dialog('<h2>Share your comeback</h2><textarea id="comebackSlip" aria-label="Score and challenge link" rows="6" readonly></textarea>', () => {
      const field = el("comebackSlip");
      field.value = slip.text + "\n" + slip.url;
      field.focus();
      field.select();
    });
  }
}
async function invite(dateKey, score, mode) {
  const result = await shareChallenge({
    dateKey,
    score,
    difficulty: mode,
    locationHref: location.href,
  });
  if (result.status === "copied") notify("Challenge link copied.");
  if (result.status === "manual") {
    childDialog(() =>
      dialog(
        '<h2>Send this challenge</h2><p>Copy the link to invite a friend.</p><input id="inviteLink" aria-label="Challenge link" readonly>',
      ),
    );
    const field = el("inviteLink");
    field.value = result.url;
    field.focus();
    field.select();
  }
}
function newerCareer() {
  const disk = loadFranchise(storage);
  if (!disk) {
    if (career && career.seed !== sessionOnlySeed && franchiseWasDeleted(storage)) return null;
    return undefined;
  }
  if (!career || disk.seed !== career.seed || disk.teamId !== career.teamId ||
      disk.revision > career.revision ||
      (disk.revision === career.revision && JSON.stringify(disk) !== JSON.stringify(career))) {
    return disk;
  }
  return undefined;
}
function syncFranchise() {
  const latest = newerCareer();
  if (latest === undefined) return false;
  career = latest;
  sessionOnlySeed = null;
  return true;
}
function checkpoint() {
  if (screen !== "game" || config?.type !== "career" || !tape?.tick) return true;
  return newerCareer() === undefined && saveTape(storage, tape);
}
function persist(next) {
  if (saveFranchise(storage, next, { sessionOnly: sessionOnlySeed === next.seed })) {
    career = next;
    sessionOnlySeed = null;
    saveMessage = "Season saved on this device.";
    return true;
  }
  if (syncFranchise()) {
    saveMessage = career ? "A newer save from another tab is active." : "Franchise deleted.";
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
  stopFriend();
  syncFranchise();
  if (career) openOffice();
  else chooseClub(null);
}
function chooseClub(previous) {
  close();
  showScreen("clubSelect");
  mountClubSelect(el("franchiseView"), {
    onLeaderboard: () => openBoard("franchise", office, "Franchise"),
    onSettings: gameSettings,
    selectedId: previous?.teamId ?? dailyFixture(undefined, TEAMS).home.id,
    previous,
    onCancel: previous ? openOffice : hub,
    onSign(teamId) {
      let seed = randomSeed();
      if (seed === previous?.seed) seed = (seed + 1) >>> 0;
      const next = createCityFranchise(teamId, seed);
      const expected = previous && previous.seed === sessionOnlySeed ? null : previous;
      const status = replaceFranchise(storage, expected, next);
      if (status === "stale") {
        syncFranchise();
        saveMessage = "Your franchise changed in another tab.";
        if (career) openOffice();
        else hub();
        notify(saveMessage);
        return;
      }
      if (status === "unavailable" && loadFranchise(storage)) {
        notify("Could not save the new club. Your current franchise is safe.");
        return;
      }
      const oldGame = previous && nextFixture(previous);
      if (oldGame && status === "saved") clearTape(storage, oldGame.id, previous.revision);
      career = next;
      sessionOnlySeed = status === "unavailable" ? next.seed : null;
      saveMessage =
        status === "saved"
          ? "Season saved on this device."
          : "Storage unavailable. Progress is held for this session.";
      officeView = {};
      openOffice();
    },
  });
}
let officeView = {};
function openOffice() {
  tape = null;
  syncFranchise();
  if (!career) return hub();
  if (
    screen !== "office" ||
    officeView.seed !== career.seed ||
    officeView.teamId !== career.teamId
  ) {
    close();
    officeView = { seed: career.seed, teamId: career.teamId };
    showScreen("office");
  }
  const fixture = nextFixture(career),
    saved = readTape(storage, fixture, career);
  function changeRoster(update) {
    if (newerCareer() !== undefined || readTape(storage, fixture, career)) {
      saveMessage = "The franchise was updated in another tab.";
      openOffice();
      return;
    }
    const next = update();
    if (next !== career) {
      persist(next);
      openOffice();
    }
  }
  mountOffice(el("franchiseView"), {
    onLeaderboard: () => openBoard("franchise", office, "Franchise"),
    onSettings: gameSettings,
    getDifficultyLabel: () => difficultyName(difficulty),
    career,
    view: officeView,
    hasCheckpoint: !!saved,
    difficultyLabel: difficultyName(saved ? normalizeDifficulty(saved.difficulty) : difficulty),
    saveMessage,
    onPlay: () => {
      if (newerCareer() !== undefined) {
        saveMessage = "The franchise was updated in another tab.";
        openOffice();
        return;
      }
      const f = nextFixture(career);
      if (f)
        startGame({
          ...f,
          type: "career",
          label: "Season " + career.season + " · " + f.roundLabel,
        });
    },
    onRestart: () => chooseClub(career),
    onTrain: (id, stat) => changeRoster(() => trainPlayer(career, id, stat)),
    onRotate: (a, b) => changeRoster(() => rotatePlayer(career, a, b)),
    onNextSeason: () => {
      persist(startNextSeason(career));
      openOffice();
    },
    onHome: hub,
  });
}

function confirmFranchiseDeletion(selected) {
  const name = escapeHtml(getTeam(selected).name);
  childDialog(() => dialog(
    "<h2>Delete " + name + " franchise?</h2><p>This permanently deletes the season, roster changes and saved game on this device.</p>" +
    '<div class="decisionActions"><button type="button" class="actionButton actionKeep" data-act="back" id="keepFranchise">Cancel</button>' +
    '<button type="button" class="actionButton actionDanger" id="confirmDeleteFranchise">Delete franchise</button></div>' +
    '<p role="status" id="deleteNotice"></p>',
    () => {
      el("keepFranchise").focus({ preventScroll: true });
      el("confirmDeleteFranchise").onclick = () => {
        const status = selected.seed === sessionOnlySeed ? "deleted" : deleteFranchise(storage, selected);
        if (status === "unavailable") {
          text(el("deleteNotice"), "Couldn't delete the save. Try again.");
          return;
        }
        if (status === "stale") {
          close();
          openOffice();
          notify("Your franchise changed. Review the current save first.");
          return;
        }
        clearFranchiseTapes(storage, selected);
        career = null;
        sessionOnlySeed = null;
        saveMessage = "";
        officeView = {};
        hub();
        notify("Franchise deleted.");
      };
    },
  ));
}
function gameSettings(onRestart, trigger) {
  if (closing || (screen === "game" && look?.settled)) return;
  const selected = screen === "office" && onRestart ? career : null;
  const onCourt = screen === "game";
  if (onCourt) checkpoint();
  const inPractice = onCourt && config.type === "practice";
  const level = inPractice ? config.difficulty : difficulty;
  const row = (act, title, id) =>
    '<button type="button" class="settingRow" data-act="' +
    act +
    '"><span>' +
    title +
    '</span><strong id="' +
    id +
    '"></strong></button>';
  dialog(
    '<h2>Settings</h2><div class="sheetSettings"><fieldset><legend>Gameplay</legend>' +
      (!onCourt || inPractice
        ? '<label class="settingRow" for="hubDifficulty"><span>' +
          (inPractice ? "Practice difficulty" : "Default difficulty") +
          '<small id="hubOdds"></small></span><select id="hubDifficulty" aria-describedby="hubOdds">' +
          Object.keys(DIFFICULTIES)
            .map((key) => '<option value="' + key + '">' + difficultyName(key) + "</option>")
            .join("") +
          "</select></label>"
        : "") +
      row("thumbs", "Shooting hand", "thumbSetting") +
      '<button class="settingRow" data-act="controls">How to play <span aria-hidden="true">›</span></button></fieldset>' +
      '<fieldset><legend>Presentation</legend>' +
      row("camera", "Camera", "cameraSetting") +
      row("highlightCamera", "Highlight camera", "highlightSetting") +
      row("sound", "Sound", "soundSetting") +
      row("broadcast", "Player entrances", "broadcastSetting") +
      row("postgame", "Postgame scenes", "postgameSetting") +
      (document.fullscreenEnabled
        ? row("fullscreen", "Fullscreen", "fullscreenSetting")
        : "") +
      '</fieldset>' + (onRestart
        ? '<fieldset><legend>Saved game</legend><div class="saveActions"><button type="button" class="actionButton" id="restartSave">Restart ' +
          (screen === "office" ? "franchise" : "player career") +
          "</button>"
        : "") +
      (selected ? '<button type="button" class="actionButton actionDanger" aria-haspopup="dialog" id="deleteFranchise">Delete franchise</button>' : "") +
      (onRestart ? '</div></fieldset>' : '') +
      "</div>" +
      (onCourt && !dialogTrail.length
        ? '<button class="primary settingsResume" data-act="back">Resume game</button>' : ""),
    () => {
      const select = el("hubDifficulty");
      if (select) {
        select.value = level;
        text(el("hubOdds"), releaseWindow[level]);
        select.onchange = () => {
          setDifficulty(select.value);
          text(el("hubOdds"), releaseWindow[difficulty]);
          if (inPractice) {
            config.difficulty = match.state.difficulty = difficulty;
            practiceAddress(practice.spot, difficulty);
            text(el("modeLabel"), config.label + " · " + difficultyName(difficulty));
          }
        };
      }
      if (onRestart)
        el("restartSave").onclick = () => {
          close();
          onRestart();
        };
      if (selected) el("deleteFranchise").onclick = () => confirmFranchiseDeletion(selected);
    },
  );
  if (trigger) dialogOpener = trigger;
  refreshPreferences();
}
function controls() {
  checkpoint();
  dialog(
    '<h2>How to play</h2><div id="controlGuide"></div>' +
      '<div class="buttons"><button class="primary" data-act="back">Got it</button></div>',
    refreshControlGuide,
  );
}
function refreshControlGuide() {
  const guide = el("controlGuide");
  if (!guide) return;
  const onCourt = screen === "game";
  const fixedStation = onCourt && !!practice && !match.state.openCourt;
  const fullGame = !onCourt || !practice;
  const locked = onCourt && config.type === "playerGame";
  const touch = coarse.matches;
  const basics = [];
  const advanced = [];
  if (!fixedStation)
    basics.push(["Move", touch ? "Drag the stick. Push to its edge to sprint." : "Use WASD or the arrows. Hold Shift to sprint."]);
  basics.push(["Shoot", touch
    ? "Drag Shoot down to aim. Lift when the ball reaches the box above the rim."
    : "Hold K or Space. Release when the ball reaches the box above the rim."]);
  const rim = ["At the rim", touch
    ? "Swipe up for a dunk or down for a layup."
    : "Hold Shift as you start a shot to dunk. Without Shift, gather for a layup."];
  if (fullGame) {
    basics.push(["Pass", (touch ? "Tap Pass or flick it toward a teammate." : "Press J to pass.") +
      (locked ? " Call for the ball when a teammate has it." : "")]);
    advanced.push(rim);
  } else basics.push(rim);
  advanced.push(["Deep shots", "The ball rises faster beyond the arc. From the backcourt, start the draw and lift as it crosses the box. Holding longer overshoots."]);
  if (touch) {
    advanced.push(["Aim & cancel", "Steer sideways as you draw. Return to the starting point and lift to cancel."],
      ["Dunk styles", "A full straight swipe can trigger a tomahawk. A diagonal swipe can trigger a reverse."]);
  } else {
    advanced.push(["Aim", "Steer left or right during the gather. Holding past full extension costs lift."],
      ["Mouse", "Hold Shoot or drag down on the court. Steer sideways, then release inside the box. At the rim, drag up to dunk or down for a layup."]);
  }
  if (fullGame) {
    if (!locked) advanced.push(["Switch", touch ? "Tap Switch to change defenders." : "Press J on defense to switch."]);
    advanced.push(["Steal", (touch ? "Tap Steal" : "Press L") + " or step into a passing lane."],
      ["Contest", (touch ? "Tap Contest" : "Press K on defense") + " at release to challenge the shot."],
      ["Screen", (touch ? "Tap Screen" : "Press Q") + " for a pick-and-roll, once per quarter."]);
  }
  if (!touch) advanced.push(["Pause", "Press P or Escape. Escape also goes back through menus."]);
  const rows = list => list.map(([label, help]) => "<div><dt>" + label + "</dt><dd>" + help + "</dd></div>").join("");
  const expanded = guide.querySelector("details")?.open;
  guide.innerHTML = '<dl class="guideRows">' + rows(basics) + '</dl><details' + (expanded ? " open" : "") +
    '><summary>' + (fullGame ? "Finishing, defense & more" : "More shot controls") +
    '</summary><dl class="guideRows">' + rows(advanced) + '</dl></details>';
}
const leaveActions = {
  lastLook: "Return home",
  heat: "Leave Heat Check",
  career: "Save & return to franchise",
  playerGame: "Leave appearance",
  combine: "Return to combine",
  rivals: "Return to Daily Five",
  practice: "Finish shootaround",
  daily: "Leave comeback",
  run: "Return to court map",
  quick: "Leave game",
  friend: "Leave game",
};

function gameClock(seconds) {
  const whole = Math.max(0, Math.ceil(seconds - 1e-7));
  return Math.floor(whole / 60) + ":" + String(whole % 60).padStart(2, "0");
}
function liveClock(seconds) {
  if (seconds > 10) return gameClock(seconds);
  return (Math.ceil(seconds * 10 - 1e-7) / 10).toFixed(1);
}

function pause() {
  if (screen !== "game" || modal.open || look?.settled || match?.state.phase === "final") return;
  checkpoint();
  const s = match.state;
  const { type } = config;
  const bonus = type === "daily" ? comebackTask(config.dateKey, s) : null;
  const mode =
    {
      quick: "Quick game",
      heat: "Heat Check",
      rivals: "Daily Five",
      combine: "Draft combine",
    }[type] ?? config.label;
  const header =
    '<header class="pauseHead"><p>' +
    escapeHtml(mode) +
    ' · <span id="pauseDifficulty">' +
    difficultyName(config.difficulty) +
    "</span></p><h2>" +
    (practice ? "Paused" : "Timeout") +
    "</h2></header>";
  let summary;
  if (type === "heat") {
    const run = heatRun(shotLog);
    summary = '<p class="pauseRecap">' + run.makes + '/' + config.total + ' spots cleared · ' +
      heatLives(run) + '</p><p class="heatPause">Make a shot to move back. The third miss ends your run.</p>';
  } else if (practice) {
    const position =
      type === "practice" ? el("practiceSpot").selectedOptions[0].textContent : config.label;
    const progress =
      type === "practice"
        ? practice.makes + " of " + practice.attempts + " made"
        : "Shot " + config.ordinal + " of " + (config.total ?? 5);
    summary = '<p class="pauseRecap">' + escapeHtml(position) + " · " + progress + "</p>";
  } else {
    summary =
      '<div class="pauseScore" role="group" aria-label="Scoreboard">' +
      [config.home, config.away]
        .map(
          (team, i) =>
            "<div><span>" +
            escapeHtml(team.name) +
            (i === 0 ? ' <small class="pauseYou">You</small>' : "") +
            "</span><strong>" +
            s.score[i] +
            "</strong></div>",
        )
        .join("") +
      "<small>" +
      periodName(s) +
      " · " +
      liveClock(s.seconds) +
      "</small></div>";
  }
  const link = (act, name) =>
    '<button class="pauseLink" data-act="' +
    act +
    '" aria-haspopup="dialog">' +
    name +
    '<span aria-hidden="true">›</span></button>';
  dialog(
    '<div class="pauseSheet">' +
      header +
      summary +
      '<button class="primary pauseResume" data-act="resume">' +
      (practice?.result ? "See result" : practice ? "Resume session" : "Return to court") +
      "</button>" +
      (look ? '<p class="runTimeoutGoal">' + escapeHtml(stakes(config)) + '. Everyone plays on Medium.</p>' : "") +
      (type === "run" ? '<p class="runTimeoutGoal"><b>Win to advance.</b> Bonus marks · ' + escapeHtml(config.objective) + ' · Win by ' + config.winMargin + '+.</p>' : "") +
      (bonus ? '<p class="runTimeoutGoal"><b>Come back and win.</b> Bonus star · ' +
        bonus.objective + ' · ' + bonus.progress + '</p>' : "") +
      link("matchStats", "Player stats & shot chart") +
      (gameFilm?.available ? link("film", "Film Room") : "") +
      link("settings", "Settings") +
      (look && !look.ready ? '<button class="pauseLeave" data-act="lookRetry">Restart possession</button>' : '') +
      (type === "heat" && !practice.result && practice.attempts
        ? '<button class="pauseLeave" data-act="heatRetry">Start over</button>' : '') +
      '<button class="pauseLeave" data-act="quit">' +
      escapeHtml(leaveActions[type]) +
      "</button>" +
      (type === "run" ? '<button type="button" class="actionButton actionDanger" data-act="restartRun" aria-haspopup="dialog">Restart The Run</button>' : "") +
      "</div>",
  );
}

function openFilmRoom() {
  if (!gameFilm?.available) return;
  dialog('<h2>Film Room</h2><div class="filmRoom" id="filmRoom"></div>', () => {
    mountFilmRoom(el("filmRoom"), gameFilm, screen === "game");
  });
}

function matchStats() {
  const s = match.state;
  const sheet = '<h2>Player stats</h2><div id="timeoutPlayers"></div>';
  const mount = () => createStatSheet(el("timeoutPlayers"), s, config, { id: "timeout-sheet", shotLog });
  if (practice) return dialog(sheet, mount);
  const teams = [config.home, config.away];
  const comparison = statComparison(s);
  const prospect =
    config.type === "playerGame" && s.players.find((player) => player.id === config.lockedPlayerId);
  const line = prospect
    ? '<section class="pauseProspect"><h3>' +
      escapeHtml(prospect.name) +
      "</h3><p>" +
      prospect.points +
      " PTS · " +
      prospect.assists +
      " AST · " +
      prospect.rebounds +
      " REB · " + prospect.steals + " STL · " + prospect.blocks + " BLK</p><p>" +
      escapeHtml(config.goal) +
      " for +3 career XP.</p></section>"
    : "";
  const chemistry = (s.chemistry ?? [])
    .map(({ value, lastChange }, side) => {
      const change = lastChange
        ? "<small>" +
          escapeHtml(lastChange.reason) +
          " (" +
          (lastChange.delta > 0 ? "+" : "−") +
          Math.abs(lastChange.delta) +
          ")</small>"
        : "";
      const team = escapeHtml(teams[side].name);
      return (
        '<div class="statsChemRow"><span>' +
        team +
        "</span><b>" +
        value +
        '<small> / 100</small></b><meter aria-label="' +
        team +
        ' chemistry" min="0" max="100" value="' +
        value +
        '"></meter>' +
        change +
        "</div>"
      );
    })
    .join("");
  dialog(
    sheet + line +
      '<details class="teamNumbers"><summary>Team stats &amp; chemistry</summary>' +
      '<table class="pauseStats" aria-label="Team comparison"><thead><tr><th scope="col">Stat</th>' +
      teams.map((team) => '<th scope="col">' + escapeHtml(team.name) + "</th>").join("") +
      "</tr></thead><tbody>" +
      comparison
        .map(
          ([name, home, away]) =>
            '<tr><th scope="row">' + name + "</th><td>" + home + "</td><td>" + away + "</td></tr>",
        )
        .join("") +
      '</tbody></table><section class="statsChem"><h3>Team chemistry</h3>' +
      chemistry +
      "<details><summary>How chemistry works</summary><p>Find a new receiver for +8, up to three per possession. Assists add 4. Losing the ball to a steal or a shot-clock violation costs 8. Both teams start at zero.</p><p>At 100, passes travel 12% faster. Open jumpers within two seconds of a catch get a larger release target.</p></details></section></details>",
    mount,
  );
}
function refreshPreferences() {
  refreshControlGuide();
  if (el("pauseDifficulty")) text(el("pauseDifficulty"), difficultyName(config.difficulty));
  el("touchControls").classList.toggle("leftHanded", leftHanded);
  el("liveHud").classList.toggle("leftHanded", leftHanded);
  if (el("cameraSetting")) text(el("cameraSetting"), camera === "high" ? "High" : "Follow");
  for (const [id, enabled] of [["broadcastSetting", broadcastOn], ["postgameSetting", postgameOn], ["highlightSetting", highlightCamera]]) {
    const value = el(id);
    if (!value) continue;
    text(value, motion.matches ? "Reduced motion" : enabled ? "On" : "Off");
    const button = value.closest("button");
    button.disabled = motion.matches;
    button.setAttribute("aria-pressed", String(enabled && !motion.matches));
  }
  const thumb = el("thumbSetting");
  if (thumb) {
    const row = thumb.closest("button");
    if (!coarse.matches && document.activeElement === row)
      el("cameraSetting").closest("button").focus({ preventScroll: true });
    row.hidden = !coarse.matches;
    text(thumb, leftHanded ? "Left thumb" : "Right thumb");
  }
  if (el("fullscreenSetting")) {
    text(el("fullscreenSetting"), document.fullscreenElement ? "On" : "Off");
    el("fullscreenSetting")
      .closest("button")
      .setAttribute("aria-pressed", String(!!document.fullscreenElement));
  }
  if (el("soundSetting")) {
    text(el("soundSetting"), sound ? "On" : "Off");
    el("soundSetting").closest("button").setAttribute("aria-pressed", String(!!sound));
  }
}
function leaveCourt(target) {
  const type = config.type;
  stopFriend();
  if (type === "playerGame" || type === "combine") openPlayerCareer();
  else if (type === "rivals") openRivals(rivalsDay);
  else if (type === "run") openRunMap(config.circuit);
  else if (type === "career" || target === "office") {
    if (career) openOffice();
    else chooseClub(null);
  } else hub();
}

function leaveDialog(target = "hub") {
  if (closing) return;
  const { type } = config;
  const lostCombineShot = type === "combine" && !!shotLog.pending;
  if (type === "career" && checkpoint()) {
    saveMessage = tape?.tick ? "Game saved on this device." : "";
    leaveCourt(target);
    return;
  }
  if (type === "lastLook" || type === "practice" || type === "rivals" || (type === "combine" && !lostCombineShot) ||
      (type === "heat" && (!practice.attempts || practice.result))) {
    leaveCourt(target);
    return;
  }
  const [title, message, leave] = {
    career: [
      "Leave without saving?",
      "This possession could not be saved. Your franchise will open its latest available game.",
      "Leave without saving",
    ],
    playerGame: [
      "Leave appearance?",
      "This appearance will restart when you return. Stats and XP are awarded at the final horn.",
      "Leave appearance",
    ],
    combine: [
      "Leave this shot?",
      "Your shot is still in flight. Leave now to take this attempt again when you return.",
      "Leave combine",
    ],
    friend: ["Leave this game?", "Leaving ends the match for both players.", "Leave game"],
    heat: ["Leave Heat Check?", "This run will end. Your personal best will stay saved.", "Leave run"],
    daily: [
      "Leave comeback?",
      "Your current run will end without a result or XP.",
      "Leave comeback",
    ],
    run: ["Return to the court map?", "This fourth quarter will start over. Your cleared courts and marks are saved.", "Return to map"],
    quick: ["Leave this game?", "This matchup will end without a result or XP.", "Leave game"],
  }[type];
  childDialog(() =>
    dialog(
      "<h2>" +
        title +
        "</h2><p>" +
        message +
        '</p><div class="decisionActions"><button type="button" class="actionButton actionKeep" id="keepPlaying" data-act="resume">Keep playing</button>' +
        '<button type="button" class="actionButton actionDanger" id="confirmLeave">' +
        leave +
        "</button></div>",
      () => {
        el("keepPlaying").focus({ preventScroll: true });
        el("confirmLeave").onclick = () => leaveCourt(target);
      },
    ),
  );
}
function paintPassTrace(pass) {
  const trace = el("touchTrace");
  if (!pass?.armed) {
    trace.hidden = true;
    return;
  }
  const dx = pass.x - pass.originX,
    dy = pass.y - pass.originY;
  trace.hidden = false;
  trace.dataset.kind = "pass";
  trace.style.transform = "translate(" + pass.originX + "px," + pass.originY + "px)";
  trace.style.setProperty("--drag-x", dx + "px");
  trace.style.setProperty("--drag-y", dy + "px");
  trace.style.setProperty("--line-length", Math.hypot(dx, dy) + "px");
  trace.style.setProperty("--line-rotation", -Math.atan2(dx, dy) + "rad");
}
const chemMeters = ["home", "away"].map((side) => ({
  meter: el(side + "Chem"),
  value: el(side + "ChemValue"),
  delta: el(side + "ChemDelta"),
}));
function drawChemistry(state) {
  el("chemHud").hidden = !state.chemistry;
  if (!state.chemistry) return;
  for (const [i, team] of state.chemistry.entries()) {
    const nodes = chemMeters[i];
    const value = String(team.value);
    if (nodes.meter.getAttribute("aria-valuenow") !== value) {
      nodes.meter.setAttribute("aria-valuenow", value);
      nodes.meter.style.setProperty("--chem-fill", value + "%");
      text(nodes.value, value);
    }
    const change = team.lastChange;
    const recent = change && state.elapsed - change.time < 2.2;
    text(nodes.delta, recent ? (change.delta > 0 ? "+" : "−") + Math.abs(change.delta) : "");
  }
}
function releaseInstruction(cue, guide, pull) {
  const { timed, expired } = pull;
  if (expired) return "Late";
  if (cue.blocked) return "Blocked";
  if (cue.ready) return "Release";
  if (cue.phase === "rising") return timed ? "Hold" : cue.mode === "dunk" ? "Swipe up" : "Pull down";
  if (cue.phase === "late") return timed ? "Long" : "Ease back";
  return guide.aimError > 0 ? "Move left" : "Move right";
}

function drawLiveStats(s) {
  if (desktopSheet.matches) {
    if (liveSheetState !== s) {
      liveStats = createStatSheet(el("liveStatSheet"), s, config, { id: "live-sheet", title: "Player stats", shotLog });
      liveSheetState = s;
    } else {
      liveStats.update();
    }
  }
}
function drawHud() {
  const s = match.state,
    p = s.players.find((p) => p.id === s.controlled);
  drawLiveStats(s);
  text(el("homePts"), s.score[0]);
  text(el("awayPts"), s.score[1]);
  text(el("clock"), liveClock(s.seconds));
  text(el("period"), periodName(s));
  if (!practice && !look?.ready) clocks.update(s);
  const score = el("matchScore");
  if (score.dataset.possession !== String(s.possession)) {
    score.dataset.possession = String(s.possession);
    text(el("possessionStatus"), s.possession === 0 ? "Your possession" : "Opponent possession");
  }
  drawChemistry(s);
  text(el("athleteName"), p ? "#" + p.number + " " + p.name : "—");
  const offense = s.possession === 0;
  const nearRim = offense && !!p && shotMode(p) === "dunk";
  const pull = inputs.getPullGesture();
  const gathering = offense && p && pull && pull.kind !== "finish";
  const guide = gathering && pull.kind !== "dunk" ? aimShotGuide(p, pull, pull.kind) : null;
  const cue = gathering ? skillReleaseCue(s, p, pull.kind, pull.power, guide) : null;
  const instruction = cue ? releaseInstruction(cue, guide, pull) : "";
  const mode = cue?.mode ?? (nearRim ? "finish" : "jump");
  const playerLocked = config.type === "playerGame";
  const offBall = playerLocked && offense && s.ball.holder !== s.controlled;
  const passLabel = offBall ? "Call pass" : offense ? "Pass" : "Switch";
  text(el("passLabel"), passLabel);
  el("passControl").hidden = !!practice || (playerLocked && !offense);
  const passTitle = offBall
    ? "Call for the ball"
    : offense
      ? "Tap to pass or flick toward a teammate"
      : "Switch defender";
  if (el("passControl").title !== passTitle) el("passControl").title = passTitle;
  const pressured = offense && s.shotPressure?.warning === true;
  text(
    el("gripLabel"),
    offBall
      ? "Off ball"
      : !offense
        ? "Contest"
        : coarse.matches
          ? { finish: "↑ Dunk\n↓ Layup", dunk: "Dunk ↑", layup: "Layup ↓", jump: "Shoot ↓" }[mode]
          : { finish: "Layup · ⇧ Dunk", dunk: "Dunk", layup: "Layup", jump: "Shoot" }[mode],
  );
  const grip = el("shotGrip");
  const returning =
    s.openCourt && !s.ball.holder && ["score", "miss", "block"].includes(s.lastEvent?.type);
  const gripLabel = returning
    ? "Ball returning"
    : offBall
      ? "Shoot when you have the ball"
      : inputs.isActivationHeld()
        ? "Activate again to release the shot"
        : offense && !coarse.matches
          ? nearRim
            ? "Hold for a layup or hold with Shift for a dunk. Release when the ball enters the box. Two activations also gather and release."
            : "Hold to shoot. Release when the ball enters the box. Two activations also gather and release."
        : nearRim
          ? "Swipe down for a layup or up for a dunk. Or activate twice to gather and release a layup."
          : offense
            ? "Drag straight down to raise the ball. Steer sideways and lift inside the box to shoot. Or activate twice to gather and release."
            : "Contest shot";
  if (grip.getAttribute("aria-label") !== gripLabel) grip.setAttribute("aria-label", gripLabel);
  if (grip.title !== gripLabel) grip.title = gripLabel;
  const deadBall = s.phase !== "live";
  grip.disabled = deadBall || (offense && !shooterKey());
  const steal = el("stealControl");
  steal.hidden = offense || !!practice;
  steal.disabled = deadBall || offense;
  el("passControl").disabled = deadBall;
  const dock = el("touchControls");
  const recovery = !offense && p?.cooldown > 0 ? Math.ceil(p.cooldown * 10) : 0;
  if (dock.dataset.recovery !== String(recovery)) {
    dock.dataset.recovery = String(recovery);
    dock.style.setProperty("--defense-recovery", Math.min(100, recovery * 10) + "%");
  }
  dock.dataset.defense = String(!offense);
  const release = cue ? (cue.blocked ? "blocked" : cue.ready ? "ready" : cue.phase) : "";
  if (release !== dock.dataset.release) dock.dataset.release = release;
  el("touchControls").dataset.finish = mode;
  el("touchControls").dataset.drawing = String(!!pull);
  paintPassTrace(inputs.getPassGesture());
  if (practice && config.type !== "heat") {
    text(
      el("practiceLine"),
      config.type === "rivals"
        ? config.ordinal + "/5 · " + config.label
        : config.type === "combine"
          ? config.label + " · " + config.ordinal + "/" + config.total
          : practice.attempts ? practice.makes + " / " + practice.attempts + " made"
            : shotLog.pending ? "In flight" : "No shots yet",
    );
    const inFlight = !s.ball.holder && s.phase !== "practiceResult";
    el("practiceSpot").disabled = inFlight;
  }
  const call = el("screenCall"),
    stage = s.playCall?.stage ?? "ready";
  call.hidden = !!practice || !offense || offBall;
  call.disabled = !s.playCall?.available;
  call.dataset.phase = stage;
  text(
    el("screenLabel"),
    { setting: "Setting", screen: "Set", roll: "Rolling", used: "Used" }[stage] ?? "Screen",
  );
  const meter = el("releaseStatus");
  meter.hidden = !cue;
  if (cue) {
    const name = { jump: "Jumper", layup: "Layup", dunk: "Dunk" }[cue.mode];
    meter.setAttribute("aria-valuenow", String(Math.round(cue.progress * 100)));
    meter.setAttribute("aria-valuetext", [name, instruction, cue.perk].filter(Boolean).join(" · "));
  }
  el("courtCall").hidden = !lastCall || s.elapsed - lastCall.time >= 1.0;
  const latest = shotLog.recent.at(-1);
  const coach = latest && !latest.made && !shotLog.pending && (!practice || practice.resetAt != null || returning) &&
    s.elapsed - latest.settledAt < 1.6 && (!playerLocked || latest.playerId === config.lockedPlayerId)
    ? shotAdvice(latest) : "";
  const feedback = s.shotFeedback?.text ?? (s.elapsed < feedbackUntil ? feedbackText : "");
  const celebrating = !el("courtCall").hidden && config.type !== "rivals";
  el("feedback").classList.toggle("underPressure", pressured);
  el("feedback").classList.toggle("coachCue", !!coach && !pressured);
  text(
    el("feedback"),
    cue || celebrating
      ? ""
      : pressured
        ? "Defense closing"
        : coach || (practice?.resetAt != null || returning
          ? practice.feedback
          : feedback),
  );
  return cue ? { cue, guide, instruction } : null;
}
function scoringCall(event, bigPlay) {
  const team = event.team === 1 ? config.away : config.home;
  const signature = [event.celebration, event.highlight].find(
    (id) => typeof id === "string" && Object.hasOwn(HIGHLIGHTS, id),
  );
  const earned = book.record(event, config.lockedPlayerId);
  const phrase = signature
    ? HIGHLIGHTS[signature].call
    : event.dunk
      ? (dunkCalls.get(event.dunkStyle) ?? "SLAM!")
      : event.points === 3
        ? "BANG!"
        : "CASH!";
  lastCall = { phrase, team: event.team, time: event.time };
  text(el("callPhrase"), phrase);
  const s = match.state;
  const margin = s.score[event.team] - s.score[1 - event.team];
  let credit = team.name;
  if (earned.length) credit = "Added to signature book";
  else if (!practice && s.quarter >= s.quarters && margin === 0) credit = "Tie game";
  else if (!practice && s.quarter >= s.quarters && margin > 0 && margin <= event.points)
    credit = team.name + " takes the lead";
  else if (practice && shotLog.streak >= 2) credit = shotLog.streak + " straight";
  if (bigPlay?.kind === "range") credit += " · " + Math.round(bigPlay.range * 3.28084) + " ft";
  text(el("callCredit"), credit + " · +" + event.points);
  if (!practice && !motion.matches) {
    el(event.team === 0 ? "homePts" : "awayPts").animate?.(
      [{ backgroundColor: "#f4f6ff", color: "#0b1020" }, {}],
      { duration: 480, easing: "ease-out" },
    );
  }
  el("courtCall").dataset.team = event.team === 1 ? "away" : "home";
  const personalMake = config.type === "playerGame" && event.playerId === config.lockedPlayerId;
  const tier = Math.floor((config.celebrationXP ?? 0) / 1000);
  el("courtCall").dataset.effect =
    personalMake && event.dunk && config.celebrationXP >= 500
      ? "echo"
      : personalMake && event.points === 3 && tier
        ? "afterglow"
        : "";
  el("courtCall").style.setProperty("--glow-hue", String((195 + (tier - 1) * 43) % 360));
}
function consumeEvents() {
  const s = match.state;
  if (s.lastEvent && s.lastEvent.id > lastEvent) {
    for (const event of s.events) {
      if (event.id <= lastEvent) continue;
      recordShot(shotLog, event);
      const bigPlay = highlights.observe(event, s, config);
      // The horn belongs to the clock at zero. A legal shot can land later.
      if (event.type !== "period" && event.type !== "final")
        audio.event(event, { highlight: !!bigPlay, rivalry: config.featuredAtmosphere });
      if (comeback && config.type === "daily") {
        if (event.type === "score") comeback.basket(event);
        if (event.team === 0 && ["score", "steal", "block"].includes(event.type))
          text(el("runLiveGoal"), comebackTask(config.dateKey, s).hud);
      }
      if (config.type === "run" && event.team === 0 && ["score", "steal", "block"].includes(event.type) &&
          runMarks(config, s)[1].earned) text(el("runLiveGoal"), "✓ " + config.objective);
      if (event.type === "score") scoringCall(event, bigPlay);
      if (practice) {
        if (event.type === "shot") {
          practice.feedback = event.release ?? "";
          if (config.type === "rivals" && rivalsRound?.shots.length === config.ordinal - 1) {
            const shot = event.skillInput;
            const grade = gradeRivalsShot(rivalsDay, config.ordinal - 1, shot);
            if (grade) {
              persistRivalsRound({
                ...rivalsRound,
                shots: [...rivalsRound.shots, shot],
                ...(config.ordinal === 5
                  ? { awardDay: courseAwardDay(rivalsDay, rivalsRound.startedAt, Date.now()), finishedAt: Date.now() }
                  : {}),
              });
              if (grade.made) practice.feedback = grade.precision + " precision";
              // A fixed solo station has no post-release defender. Credit the
              // accepted final stroke on its UTC day while its animation plays.
              if (rivalsRound.shots.length === 5) postRivalsRound(rivalsRound);
            }
          }
        }
        if (event.type === "score" || event.type === "miss" || event.type === "block") {
          practice.attempts = shotLog.fga;
          practice.makes = shotLog.fgm;
          if (config.type === "heat") {
            practice.result = heatStore.record(practice.owner, shotLog);
            if (practice.result) practice.double = recordDailyDouble({
              attendance, id: practice.owner, startedAt: practice.startedAt, heat: practice.result,
            });
            drawHeatStation();
          }
          if (config.type === "combine")
            playerCareer.recordDrill(config.id, event.type === "score");
          if (event.type !== "score") practice.feedback = shotAdvice(shotLog.recent.at(-1)) || event.text;
          else if (config.type !== "rivals") practice.feedback = "";
          if (practice.spot !== "open") practice.resetAt = s.elapsed + 1.05;
        }
      }
      if (
        [
          "score",
          "miss",
          "steal",
          "block",
          "violation",
          "rebound",
          "playcall",
          "screen",
          "roll",
        ].includes(event.type)
      ) {
        // Scoring already has a visible, live-announced call above the hoop.
        feedbackText = practice ? practice.feedback : event.type === "score" ? "" : event.text;
        feedbackUntil = s.elapsed + 1.7;
      }
    }
    lastEvent = s.lastEvent.id;
  }
}
function finish() {
  const s = match.state;
  finalState = { state: s, game: config };
  const won = s.score[0] > s.score[1];
  if (config.type === "run" && config.runGeneration !== runStore.generation()) {
    hub();
    notify("Campaign restarted in another tab.");
    return;
  }
  const runResult = config.type === "run" ? runStore.finish(config, s, participated, config.runGeneration) : null;
  const appearance = config.type === "playerGame" ? playerCareer.recordGame(config.id, s) : null;
  let eligible = participated;
  if (config.type === "career") {
    const newer = newerCareer();
    if (newer === null) {
      career = null;
      hub();
      notify("Franchise deleted in another tab.");
      return;
    }
    const otherProgress = readTape(storage, config, career);
    if (newer || !canExtend(otherProgress, tape)) {
      eligible = false;
      career = newer ?? career;
      saveMessage = "Another tab has this franchise. Its saved game takes precedence.";
      notify(saveMessage);
    } else {
      const next = recordResult(career, config.id, {
        homeScore: s.score[0],
        awayScore: s.score[1],
      });
      if (next !== career) {
        const saved = persist(next);
        if (!saved && career !== next) eligible = false;
      }
      else eligible = false;
      clearTape(storage, config.id, tape.revision);
    }
    tape = null;
  } else if (config.type === "daily" && participated) {
    saveSetting(
      dailyLogKey,
      recordDailyFinish(dailyRecords(), config.dateKey, config.difficulty, s.score),
    );
  }
  const reward =
    eligible && !runResult && (config.type !== "playerGame" || appearance)
      ? profile.award(config.type, { id: config.receiptId })
      : null;
  const ranked = rankedMatch;
  const canRank = ranked && eligible && (config.type !== "playerGame" || !!appearance);
  const daily = config.type === "daily";
  if (daily) {
    finalState.comeback = comeback.finish(s, participated, attendance);
    finalState.double = recordDailyDouble({ ...dailyAttempt, attendance, fixture: config, state: s, participated });
  }
  const savedBest = daily && dailyBest(dailyRecords(), config.dateKey, config.difficulty);
  const closingCall =
    lastCall?.team === (won ? 0 : 1) && s.elapsed - lastCall.time < 0.85 ? lastCall.phrase : "";
  if (runResult) {
    const address = menuAddress("courts");
    address.searchParams.set("circuit", config.circuit);
    replaceAddress(address);
  }
  const decisive = decidingBasket(s);
  const comparison = compareFinish(s.score, config.target);
  const margin = comparison ? Math.abs(comparison.difference) : 0;
  const comparisonText = comparison
    ? comparison.outcome === "tied"
      ? "You tied your friend’s margin."
      : comparison.outcome === "beat"
        ? "You beat your friend’s margin by " + margin + "."
        : "Your friend’s margin was " + margin + " better."
    : "";
  const primary =
    {
      run: won && participated
        ? '<button class="primary" data-act="run">Play ' + escapeHtml(runFixture(runStore.next()).venue) + ' →</button>'
        : '<button class="primary" data-act="retryCourt">Retry this court</button>',
      playerGame: '<button class="primary" data-act="player">Return to locker room</button>',
      career: '<button class="primary" data-act="franchise">Continue season</button>',
      friend: '<button class="primary" data-act="newFriend">Play a friend</button>',
      daily: '<button class="primary" data-act="rematch">Replay comeback</button>' +
        '<button class="secondary" data-act="shareDaily">Share result ↗</button>',
    }[config.type] ?? '<button class="primary" data-act="rematch">Play again</button>';
  const scoreRows = [config.home, config.away].map((team, i) => {
    const ownTeam = i === 0 ? " <small>Your team</small>" : "";
    return '<div class="resultTeam"><dt>' + escapeHtml(team.name) + ownTeam +
      "</dt><dd>" + s.score[i] + "</dd></div>";
  });
  el("resultsView").dataset.mode = config.type;
  el("resultsView").innerHTML =
    '<nav class="resultNav" aria-label="Results menu"><button class="resultHome" data-act="hub">← Home</button>' +
      (ranked ? '<button class="resultHome" data-act="resultLeaderboard">' + (daily ? 'Today’s leaderboard' : 'Leaderboard') + '</button>' : '') + '</nav>' +
    '<header class="resultHeader"><p class="eyebrow">' +
    escapeHtml(config.label) +
    " · " +
    difficultyName(config.difficulty) +
    " · Final</p><h1>" +
    (daily ? (won ? "Comeback win" : "Fell short") : escapeHtml(won ? config.home.name : config.away.name) + " wins") +
    "</h1>" +
    (closingCall ? '<span class="finalCall">' + escapeHtml(closingCall) + "</span>" : "") +
    '<dl class="resultScore" aria-label="Final score">' + scoreRows.join("") + "</dl>" +
    (comparisonText
      ? '<p class="challengeTarget">' +
        comparisonText +
        " Their finish was " +
        config.target[0] +
        "–" +
        config.target[1] +
        ".</p>"
      : "") +
    (appearance
      ? '<p class="playerLine">' +
        appearance.points +
        " PTS · " +
        appearance.assists +
        " AST · " +
        appearance.rebounds +
        " REB · " + appearance.steals + " STL · " + appearance.blocks + " BLK</p><p>" +
        (appearance.promoted ? "Promoted to " : "") +
        escapeHtml(appearance.rank) +
        " · +" +
        appearance.xp +
        " career XP" +
        "</p>"
      : config.type === "playerGame"
        ? "<p>Open Player career for the latest recorded appearance.</p>"
        : "") +
    (daily ? '<div id="comebackRecap"></div>' : '') +
    '<div class="buttons">' +
    primary +
    '</div>' + (daily ? dailyDoubleMarkup(finalState.double) : "") + '</header>' +
    (runResult ? '<section id="runReceipt" class="runBuzzer" aria-label="Court marks"></section>' : '') +
    '<div class="resultExtras">' +
    (runResult ? '<button data-act="runMap">Court map</button>' : '') +
    (isCloseFinish(s) ? '<button data-act="replayScuffle">Watch scuffle</button>' : '') +
    (gameFilm?.available ? '<button data-act="film">Film Room</button>' : '') +
    '</div><details class="boxDisclosure"><summary>Scorebook &amp; box score</summary><div id="resultNotes">' +
    (decisive && !daily ? '<p class="gameDecider"><b>Go-ahead basket</b> ' + escapeHtml(decisive) + '</p>' : '') +
    '</div><div id="finalPlayers"></div><button class="smallLink" data-act="card">Download scorecard</button></details>';
  if (runResult) mountRunResult(el("runReceipt"), config, runResult, runStore, won && participated);
  if (daily) mountComebackRecap(el("comebackRecap"), finalState.comeback, savedBest, decisive);
  createStatSheet(el("finalPlayers"), s, config, { id: "final-sheet", final: true, shotLog });
  if (ranked) {
    const section = document.createElement("section");
    section.className = "rankedReceipt";
    if (ranked.kind === "comeback" && eligible) {
      const receipt = comebackAward(s, config.difficulty);
      const detail = document.createElement("p");
      detail.textContent = (won ? "Won by " : "Lost by ") + Math.abs(receipt.margin) +
        " · " + receipt.assists + " AST · " + receipt.stops + " stops · " + receipt.turnovers +
        " TO · " + difficultyName(config.difficulty) + " ×" + receipt.multiplier;
      el("resultNotes").append(detail);
    }
    const status = document.createElement("p");
    status.setAttribute("role", "status");
    section.append(status);
    el("resultsView").querySelector(".buttons").before(section);
    if (canRank) postRankedMatch(world, ranked, (message) => { status.textContent = message; });
    else status.textContent = "Unranked result.";
  }
  if (reward?.gained) {
    const line = document.createElement("div");
    line.className = "matchProfileReward";
    line.textContent =
      "+" +
      reward.gained +
      " personal XP" +
      (reward.unlocked.length ? " · Unlocked " + reward.unlocked.join(", ") : "");
    if (reward.unlocked.length) el("resultsView").querySelector(".buttons").after(line);
    else el("resultNotes").append(line);
  }
}
// The last legal shot has resolved. Commit once, before showing any scene.
// Presentation time must never advance a replay, XP or another possession.
function beginClosing(now) {
  const s = match.state;
  if (friend?.side === 0 && !sendCourt(now)) {
    // Brief backpressure is recoverable. A broken peer cannot hold the host
    // at zero forever, even when the transport never reports a disconnect.
    if (friend.retryUntil == null) {
      friend.retryUntil = now + 1500;
      drawHud();
    }
    if (now < friend.retryUntil) return requestDraw();
    stopFriend();
    notify("Connection lost. Your friend may not have received the final score.");
  }
  endBroadcast();
  inputs.clear();
  el("friendWait").hidden = true;
  drawHud();
  finish();
  if (screen !== "game" || finalState?.state !== s) return;
  const recent = s.events.findLast(e => e.type === "score" && s.elapsed - e.time < .18);
  const hold = !motion.matches && (recent || visibleHighlight(s, s.elapsed)) ? .95 : .55;
  playClosing(now, hold, false);
}

// A replay goes straight to the cutscene, bypassing simulation, the final
// network snapshot, the clock horn and all result/XP writes.
function replayScuffle() {
  if (screen !== "results" || !match || match.state !== finalState?.state || !isCloseFinish(match.state)) return;
  showScreen("game");
  drawLiveStats(match.state);
  playClosing(performance.now(), 0, true);
}
function playClosing(now, hold, replay) {
  closing = { start: now, hold, replay, scene: null };
  el("stage").classList.add("closing");
  for (const id of ["liveHud", "touchControls", "liveStatSheet", "arena"]) el(id).inert = true;
  drawClosing(now);
}
function clearClosing() {
  closing = null;
  audio.syncPostgame(null);
  el("stage").classList.remove("closing", "postgame");
  el("postgame").hidden = true;
  for (const id of ["liveHud", "touchControls", "liveStatSheet", "arena"]) el(id).inert = false;
}
function revealResults() {
  if (closing) showScreen("results");
}
function showClosingScore(s, scene) {
  showHighlight(null);
  const winner = scene.winner ? config.away : config.home;
  const margin = Math.abs(s.score[0] - s.score[1]);
  text(el("finalHome"), config.home.short);
  text(el("finalAway"), config.away.short);
  text(el("finalHomeScore"), s.score[0]);
  text(el("finalAwayScore"), s.score[1]);
  text(el("finalPeriod"), s.quarter > s.quarters ? "Final · " + periodName(s) : "Final");
  text(el("closingLabel"), scene.heated ? margin + "-point game" :
    "Won by " + margin + (margin === 1 ? " point" : " points"));
  text(el("closingTitle"), winner.name + " wins");
  el("postgame").dataset.heated = String(scene.heated);
  el("stage").classList.add("postgame");
  el("postgame").hidden = false;
  el("skipPostgame").focus({ preventScroll: true });
}
function drawClosing(now) {
  const s = match.state;
  const age = (now - closing.start) / 1000;
  const time = s.elapsed + age;
  try {
    let highlight = null;
    if (age < closing.hold) {
      highlight = visibleHighlight(s, time);
      showHighlight(highlight);
    } else {
      if (!closing.replay && (!postgameOn || motion.matches)) return revealResults();
      if (!closing.scene) {
        closing.scene = createPostgame(s);
        showClosingScore(s, closing.scene);
      }
      const scene = closing.scene;
      scene.age = age - closing.hold;
      if (scene.age >= scene.length) return revealResults();
      if (scene.heated && scene.age >= SCUFFLE.shove) {
        const loser = scene.loser ? config.away : config.home;
        text(el("closingLabel"), loser.name + " shoves first");
      }
      audio.syncPostgame(scene);
      el("closingProgress").style.transform = "scaleX(" + (1 - scene.age / scene.length) + ")";
    }
    arena.render(s, {
      home: config.home, away: config.away, venue: config.venue, camera,
      scene: closing.scene, highlight, time, reducedMotion: motion.matches,
    });
    requestDraw();
  } catch (error) {
    console.warn("Postgame scene unavailable", error);
    revealResults();
  }
}
function requestDraw() {
  if (framePending || document.hidden || modal.open || screen !== "game") return;
  framePending = true;
  requestAnimationFrame(frame);
}
function syncBroadcast() {
  const scene = broadcast.scene;
  audio.syncWalkout(scene);
  if (displayedCut === scene) return;
  displayedCut = scene;
  const skipFocused = document.activeElement === el("skipBroadcast");
  el("broadcastOverlay").hidden = !scene;
  if (!scene && skipFocused) el("arena").focus({preventScroll: true});
  el("stage").classList.toggle("broadcasting", !!scene);
  if (scene) {
    text(el("broadcastTitle"), scene.title);
    text(el("broadcastSub"), scene.subtitle);
  }
}
function endBroadcast() {
  if (!broadcast.scene && !displayedCut) return;
  broadcast.cancel();
  syncBroadcast();
  drawRequested = true;
}
function visibleHighlight(state, time) {
  return highlightCamera && !motion.matches ? highlights.frame(state, time) : null;
}
function showHighlight(play) {
  const label = el("highlightCaption");
  const show = !!play && !play.inset;
  label.hidden = !show;
  if (!show) return;
  text(el("highlightLens"), play.kind === "dunk" ? "Rim cam" : "Sideline cam");
  text(el("highlightPlay"), play.kind === "range" ? play.title + " · " + Math.round(play.range * 3.28084) + " ft" : play.title);
}
function interruptHighlight() {
  highlights.dismiss();
  showHighlight(null);
  audio.stopCrowd();
}
// A game action keeps its normal meaning and cuts immediately back to play.
window.addEventListener("pointerdown", (event) => {
  if (broadcast.scene && !event.target.closest?.("#skipBroadcast")) endBroadcast();
  if (screen === "game" && !modal.open && event.target.closest?.("#arena, #touchControls")) highlights.dismiss();
}, {capture: true, passive: true});
el("skipPostgame").addEventListener("click", revealResults);
window.addEventListener("keydown", (event) => {
  if (closing && ["Escape", "Enter", " "].includes(event.key)) {
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!event.repeat) revealResults();
    return;
  }
  if (screen === "game" && !modal.open && !event.repeat &&
      /^(?:Arrow(?:Up|Down|Left|Right)|Key[WASDJKLQ]|Space)$/.test(event.code)) highlights.dismiss();
  if (!broadcast.scene || event.repeat || ["Tab","Shift","Control","Alt","Meta"].includes(event.key)) return;
  const skipButtonKey = event.target === el("skipBroadcast") && ["Enter"," "].includes(event.key);
  if (event.key === "Escape" || skipButtonKey) {
    event.preventDefault();
    event.stopImmediatePropagation();
  }
  endBroadcast();
}, true);
el("skipBroadcast").addEventListener("click", () => {
  endBroadcast();
  el("arena").focus({preventScroll:true});
});
function frame(now) {
  framePending = false;
  const dt = lastFrame ? Math.max(0, Math.min(0.15, (now - lastFrame) / 1000)) : STEP;
  lastFrame = now;
  if (!match || document.hidden || modal.open || screen !== "game") return;
  if (closing) return drawClosing(now);
  if (look?.settled) return holdLastLook(now);
  if (match.state.phase === "final") {
    consumeEvents();
    return beginClosing(now);
  }
  if (friend?.remotePaused) return;
  const pace = !friend && highlightCamera && !motion.matches ? highlights.speed(match.state) : 1;
  accumulator += broadcast.playTime(dt) * pace;
  if (accumulator >= STEP) {
    const owner = shooterKey();
    let input = inputs.poll();
    if (
      (input.pullShot ||
        input.x ||
        input.z ||
        input.shoot ||
        input.pass ||
        input.action ||
        input.switch ||
        input.screen ||
        input.steal ||
        input.contest)
    )
      participated = true;
    if (look?.ready) {
      if (participated) {
        look.ready = false;
        el("readPlay").hidden = true;
        // No time debt for studying the floor or the first cold render.
        accumulator = STEP;
      } else {
        paintPassTrace(inputs.getPassGesture());
        accumulator = 0;
      }
    }
    if (friend?.side === 1) {
      friend.guestSender.update(input, match.state, now);
      accumulator = 0;
    }
    while (accumulator + 1e-9 >= STEP) {
      if (input.pullShot && owner !== shooterKey()) input = { ...input, pullShot: undefined };
      if (cancelRestoredGather) {
        input = { ...input, cancelShot: true, shoot: false, pullShot: undefined };
        cancelRestoredGather = false;
      }
      const worldInput = screenToCourt(input, match.state.possession);
      const control = tape ? recordStep(tape, worldInput) : worldInput;
      const remote = friend?.remoteControls.read(match.state, now);
      if (friend?.cancelRemote) {
        remote.cancelShot = true;
        friend.cancelRemote = false;
      }
      match.update(STEP, control, remote);
      gameFilm?.capture(match.state);
      if (look) captureLook(control);
      accumulator -= STEP;
      if (tape && tape.tick % 360 === 0) checkpoint();
      if (match.state.phase === "final" || (look && match.result)) break;
      if (
        input.pass ||
        input.action ||
        input.switch ||
        input.screen ||
        input.steal ||
        input.contest ||
        input.cancelShot ||
        input.pullShot?.phase === "release"
      ) {
        input = {
          ...input,
          pass: false,
          passAim: undefined,
          action: false,
          switch: false,
          screen: false,
          steal: false,
          contest: false,
          cancelShot: false,
          pullShot: input.pullShot?.phase === "aim" ? input.pullShot : undefined,
        };
      }
    }
  }
  consumeEvents();
  if (look && match.result) return holdLastLook(now);
  syncBroadcast();
  if (practice?.resetAt != null && match.state.elapsed >= practice.resetAt) {
    if (config.type === "heat" && practice.result) {
      finishHeat();
      return;
    }
    if (config.type === "rivals") {
      nextRivalsShot();
      return;
    }
    if (config.type === "combine") {
      practice.resetAt = null;
      playerCareer.continueDrill();
      return;
    }
    respot(practice.spot);
  }
  if (match.state.phase === "final") return beginClosing(now);
  if (friend?.side === 0 && now - friend.lastSnapshot >= 32) sendCourt(now);
  if (drawRequested || (!look?.ready && (match.state.shotPower != null || now - lastDraw >= 14))) {
    const releaseTarget = drawHud();
    const highlight = visibleHighlight(match.state, match.state.elapsed);
    showHighlight(highlight);
    arena.render(match.state, {
      scene: broadcast.scene,
      highlight,
      releaseTarget,
      home: config.home,
      away: config.away,
      venue: config.venue,
      lastLook: look ? { ready: look.ready, need: config.need, won: null } : null,
      clearedShots: config.type === "heat" ? shotLog.recent : null,
      time: match.state.elapsed,
      floorContact: !look?.ready && audio.syncDribble(match.state),
      camera,
      reducedMotion: motion.matches,
    });
    lastDraw = now;
    drawRequested = false;
  }
  requestDraw();
}
const actions = {
  lastLook: () => beginLook(),
  playbook: () => childDialog(openPlaybook),
  lookRetry: () => beginLook(config.dateKey, look.target),
  lookShare: shareLook,
  rewind: rewindLook,
  heat: () => beginHeat(),
  heatRetry: () => beginHeat(practice.target),
  heatShare: shareHeat,
  startToday,
  run: () => childDialog(() => { replaceAddress(menuAddress("run")); beginRun(); }),
  restartRun: confirmRunReset,
  runMap: () => openRunMap(screen === "results" && finalState?.game.type === "run" ? finalState.game.circuit : undefined),
  retryCourt: () => beginRun(finalState.game.stage),
  hub: () => (screen === "game" ? leaveDialog() : hub()),
  franchise: office,
  rivals: () => selectRivalsDay(),
  profile: () => openBoard(),
  identity: () => openBoard("comeback", hub, "Home", "profile"),
  resultLeaderboard: () => {
    if (!rankedMatch || !finalState) return;
    const from = new URL(location.href);
    openBoard(rankedMatch.kind, () => { showScreen("results"); replaceAddress(from); }, "Results");
  },
  player: openPlayerCareer,
  modes: modesMenu,
  settings: () => childDialog(() => gameSettings()),
  matchStats: () => childDialog(matchStats),
  film: () => childDialog(openFilmRoom),
  replayScuffle,
  book: () => childDialog(openBook),
  practice: beginPractice,
  quick: () => childDialog(quickMenu),
  solo: () => quick(quickSelection.home, quickSelection.away, quickSelection.quarterSeconds),
  friend: () => {
    unlock();
    childDialog(friendLobby.home);
  },
  newFriend: () => {
    hub();
    friendLobby.home();
  },
  matchup: () => childDialog(matchup),
  daily: () => clutch(),
  playToday: () => childDialog(() => { replaceAddress(menuAddress("comeback")); clutch(); }),
  controls: () => childDialog(controls),
  pause,
  resume: close,
  back: backDialog,
  camera: () => {
    camera = camera === "follow" ? "high" : "follow";
    saveSetting("rimwake.camera", camera);
    refreshPreferences();
    drawRequested = true;
  },
  highlightCamera: () => {
    highlightCamera = !highlightCamera;
    saveSetting("rimwake.highlight-camera", highlightCamera);
    if (!highlightCamera) highlights.dismiss();
    refreshPreferences();
    drawRequested = true;
  },
  broadcast: () => {
    broadcastOn = !broadcastOn;
    saveSetting("rimwake.broadcast", broadcastOn);
    if (!broadcastOn || motion.matches) endBroadcast();
    syncBroadcast();
    refreshPreferences();
  },
  postgame: () => {
    postgameOn = !postgameOn;
    saveSetting("rimwake.postgame", postgameOn);
    refreshPreferences();
  },
  thumbs: () => {
    leftHanded = !leftHanded;
    saveSetting("rimwake.left-handed", leftHanded);
    refreshPreferences();
  },
  sound: () => {
    sound = !sound;
    saveSetting("after-timeout.sound", sound);
    setSound();
    if (sound) unlock();
    refreshPreferences();
  },
  fullscreen: async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (document.documentElement.requestFullscreen)
        await document.documentElement.requestFullscreen();
      else notify("Fullscreen is unavailable in this view.");
    } catch {
      notify("Fullscreen is unavailable in this view.");
    }
  },
  quit: () => leaveDialog(),
  rematch: () => {
    if (!finalState) return;
    const g = finalState.game;
    if (g.type === "daily") startGame(g);
    else quick(g.home, g.away, g.quarterSeconds);
  },
  shareDaily: shareComeback,
  card: () => {
    if (finalState) {
      const { state: s, game: g } = finalState;
      const top = [...s.players].sort((a, b) => b.points - a.points)[0];
      downloadScorecard({
        home: g.home,
        away: g.away,
        score: s.score,
        chemistry: s.chemistry?.map((team) => team.value),
        modeTitle: g.type === "run"
          ? (g.court === 6 && s.score[0] > s.score[1] && participated ? "Circuit " + g.circuit + " champion" : g.venue + " / Circuit " + g.circuit)
          : g.label,
        dateKey: g.dateKey,
        detail: decidingBasket(s) || difficultyName(g.difficulty) + " · " + top.name + " · " + top.points + " PTS",
      });
    }
  },
};
el("practiceSpot").addEventListener("change", () => {
  if (config?.type === "practice") {
    practice.feedback = "";
    respot(el("practiceSpot").value);
    practiceAddress(practice.spot, config.difficulty);
    el("arena").focus({ preventScroll: true });
  }
});
for (const type of ["pointerup", "keydown"])
  document.addEventListener(
    type,
    () => {
      if (screen === "game" && sound) unlock();
    },
    { capture: true, passive: true },
  );
document.addEventListener("click", (event) => {
  if (closing) return;
  const b = event.target.closest("[data-act]");
  if (b?.matches("a[href]")) {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0)
      return;
    event.preventDefault();
  }
  if (b) {
    if (screen === "hub" && !modal.open && b.closest(".cover, .mast")) homeEntry = b;
    if (screen === "hub" && sound && b.dataset.act !== "sound") {
      unlock();
      audio.menu(b.dataset.act === "lastLook" || b.dataset.act === "startToday" || b.dataset.act === "heat");
    }
    actions[b.dataset.act]?.();
  }
});
document.addEventListener("keydown", (event) => {
  if (screen === "hub" && !modal.open && !event.altKey && !event.metaKey && !event.ctrlKey &&
      (event.key === "ArrowUp" || event.key === "ArrowDown")) {
    const options = [...el("hubModes").querySelectorAll("a:not([hidden])")];
    const current = options.indexOf(document.activeElement);
    const step = event.key === "ArrowDown" ? 1 : -1;
    const next = current < 0 ? (step === 1 ? 0 : options.length - 1) : (current + step + options.length) % options.length;
    event.preventDefault();
    options[next].focus();
    if (sound) { unlock(); audio.menu(false); }
    return;
  }
  if (
    event.key !== "Escape" ||
    event.defaultPrevented ||
    event.repeat ||
    event.isComposing ||
    ["hub", "game"].includes(screen) ||
    document.querySelector("dialog[open]") ||
    event.target.closest?.("input, select, textarea")
  )
    return;
  const room = document.querySelector("main > section:not([hidden])");
  const back = room?.querySelector("nav button, .rwProfileBack, [data-act=hub]");
  if (back) {
    event.preventDefault();
    back.click();
  }
});
function refreshDatedMenus() {
  if (screen === "hub" && config?.dateKey !== utcToday()) {
    config = dailyFixture(undefined, TEAMS);
    updateHubCareers();
  }
  if (modal.open) {
    if (el("lookWeek") && el("lookWeek").dataset.weekEnding !== utcToday()) openPlaybook();
    return;
  }
  if (screen === "rivals" && el("rivalsView").dataset.renderDay !== utcToday()) {
    if (rivalsFollowToday && !readRivalsRound(rivalsDay)?.shots.length) selectRivalsDay();
    else renderRivals();
  }
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden && screen === "game" && look?.settled) finishLook();
  else if (document.hidden && closing) revealResults();
  else if (document.hidden && screen === "game") pause();
  else {
    refreshDatedMenus();
    lastFrame = 0;
    requestDraw();
  }
});
// A static title needs a wake-up at UTC midnight, even in a visible tab.
// A dated invitation keeps its original fixture until explicitly dismissed.
let rollover;
function scheduleRollover() {
  clearTimeout(rollover);
  refreshDatedMenus();
  const midnight = new Date();
  midnight.setUTCHours(24, 0, 0, 0);
  rollover = setTimeout(scheduleRollover, Math.max(1, midnight.getTime() - Date.now()));
}
window.addEventListener("pageshow", scheduleRollover);
window.addEventListener("pagehide", () => {
  clearTimeout(rollover);
  checkpoint();
});
window.addEventListener("online", () => {
  world.reconnectProfile();
  profileMenu?.loadBoard();
});
window.addEventListener("offline", () => profileMenu?.loadBoard());
coarse.addEventListener("change", () => {
  if (screen === "game" && look?.ready) showPlayCue();
  refreshPreferences();
});
document.addEventListener("fullscreenchange", refreshPreferences);
window.addEventListener("resize", () => {
  drawRequested = true;
  requestDraw();
});
motion.addEventListener("change", () => {
  if (!broadcastOn || motion.matches) endBroadcast();
  if (motion.matches) {
    if (closing) revealResults();
    highlights.dismiss();
    showHighlight(null);
  }
  syncBroadcast();
  refreshPreferences();
  drawRequested = true;
  requestDraw();
});
window.addEventListener("storage", (event) => {
  if (el("lookWeek") && (!event.key || event.key.startsWith("rimwake.last-look.v1."))) {
    const selectedDay = document.activeElement?.dataset?.day;
    openPlaybook();
    if (selectedDay) el("lookWeek").querySelector('[data-day="' + selectedDay + '"]')?.focus();
  }
  const franchiseChange = !event.key || FRANCHISE_SAVE_KEYS.includes(event.key);
  if (franchiseChange && career && career.seed !== sessionOnlySeed && franchiseWasDeleted(storage)) {
    career = null;
    officeView = {};
    saveMessage = "";
    if (["office", "clubSelect"].includes(screen) ||
        (config?.type === "career" && ["game", "results"].includes(screen))) {
      hub();
      notify("Franchise deleted in another tab.");
      return;
    }
  }
  if (
    !event.key ||
    event.key.startsWith(PROFILE_PREFIX) ||
    event.key.startsWith("rimwake.rivals.")
  ) {
    if (screen === "rivals") renderRivals();
    if (screen === "profile") profileMenu?.refresh();
  }
  if (!event.key || event.key.startsWith(RUN_PREFIX)) {
    if (event.key === RUN_RESET_KEY && config?.type === "run" && ["game", "results"].includes(screen)
        && config.runGeneration !== runStore.generation()) {
      finalState = null;
      hub();
      notify("Campaign restarted in another tab.");
      return;
    }
    if (screen === "hub") updateHubCareers();
    if (screen === "runMap") openRunMap(mapCircuit);
  }
  if (event.key === PLAYER_CAREER_KEY && screen === "player") playerCareer.refresh();
  if (screen === "hub" && (event.key === PLAYER_CAREER_KEY || event.key === dailyLogKey ||
      event.key?.startsWith("rimwake.attendance.v1.comeback.") ||
      event.key?.startsWith("rimwake.last-look.v1.") || event.key?.startsWith(HEAT_PREFIX) || event.key?.startsWith(PROFILE_PREFIX) || franchiseChange)) {
    updateHubCareers();
  }
  if (
    [
      ...FRANCHISE_SAVE_KEYS,
      CHECKPOINT_KEY,
      RANGE_CHECKPOINT_KEY,
      LANE_CHECKPOINT_KEY,
      SKILL_CHECKPOINT_KEY,
      AIM_CHECKPOINT_KEY,
      DIFFICULTY_CHECKPOINT_KEY,
      SHOOTING_CHECKPOINT_KEY,
      PRESSURE_CHECKPOINT_KEY,
      CHEMISTRY_CHECKPOINT_KEY,
      LEGACY_CHECKPOINT_KEY,
    ].includes(event.key) &&
    screen === "office"
  ) {
    openOffice();
  }
});
setSound();
refreshPreferences();
hub(false);
registerGameWorker();
const route = new URL(location.href).searchParams;
const linkedDate = route.get("clutch");
window.addEventListener("hashchange", () => {
  if (location.hash.startsWith("#rivals=")) importRivals();
});
if (location.hash.startsWith("#rivals=")) importRivals();
else if (location.hash.startsWith("#friend=")) {
  const offer = readFriendOffer(location.href);
  friendLobby.join(offer ?? "");
  if (!offer)
    text(el("friendStatus"), "This invite is incomplete. Paste the full link from the host.");
} else if (linkedDate) clutch(linkedDate === "today" ? undefined : linkedDate, true);
else if (route.get("mode") === "playbook") openPlaybook();
else if (route.get("mode") === "last-look") {
  const { day, target, warning } = lookInvitation(route, utcToday());
  beginLook(day, target);
  if (warning) notify(warning);
} else if (route.get("mode") === "heat") {
  const target = readHeatTarget(route);
  beginHeat(target);
  if (route.has("beat") && !target) notify("Couldn’t read that score. Starting a fresh Heat Check.");
} else if (route.get("mode") === "run") beginRun(runSelection(route, "stage", runStore.next()));
else if (route.get("mode") === "courts") openRunMap(runSelection(route, "circuit", runFixture(runStore.next()).circuit));
else if (route.get("mode") === "quick") quickMenu();
else if (route.get("mode") === "modes") modesMenu();
else if (route.get("mode") === "settings") gameSettings();
else if (["player", "combine"].includes(route.get("mode"))) openPlayerCareer();
else if (route.get("mode") === "franchise") office();
else if (route.get("mode") === "rivals") {
  const day = route.get("day");
  const parsed = day && Date.parse(day + "T00:00:00Z");
  const pinned =
    day &&
    day <= utcToday() &&
    Number.isFinite(parsed) &&
    new Date(parsed).toISOString().slice(0, 10) === day;
  slipTarget = pinned ? readSlipTarget(route, day) : null;
  rivalsFollowToday = !pinned;
  openRivals(pinned ? day : utcToday());
} else if (["profile", "leaderboard"].includes(route.get("mode"))) {
  const board = { player: "career", career: "career", franchise: "franchise", dailyFive: "dailyFive" }[route.get("board")];
  openBoard(typeof board === "string" ? board : "comeback", hub, "Home", route.get("mode") === "profile" ? "profile" : "rankings");
} else if (route.get("mode") === "comeback") actions.playToday();
else if (route.get("mode") === "shootaround")
  beginPractice(
    route.get("spot") ?? "open",
    route.has("difficulty") ? readChallengeDifficulty(location.href) : difficulty,
  );
