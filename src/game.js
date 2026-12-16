import {
  createMatch,
  aimShotGuide,
  DIFFICULTIES,
  normalizeDifficulty,
  skillReleaseCue,
  keyboardShotPower,
  shotMode,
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
import { createArena } from "./arena.js";
import {
  TEAMS,
  createFranchise,
  loadFranchise,
  saveFranchise,
  replaceFranchise,
  nextFixture,
  recordResult,
  getTeam,
  getStandings,
  trainPlayer,
  rotatePlayer,
  startNextSeason,
  FRANCHISE_SAVE_KEY,
  LEGACY_FRANCHISE_SAVE_KEY,
} from "./franchise.js";
import { HIGHLIGHTS } from "./highlights.js";
import { createSignatureBook } from "./signature-book.js";
import { createProfileStore, PROFILE_PREFIX, sanitizeProfileName } from "./profile.js";
import { createWorldClient } from "./world-client.js";
import { mountProfileMenu, showLeaderboardLoading } from "./profile-menu.js";
import {
  courseAwardDay,
  createRivalsStore,
  gradeRivalsShot,
  readRivalsLink,
  rivalsCourse,
} from "./rivals.js";
import { mountRivalsMenu } from "./rivals-menu.js";
import { createPlayerCareer } from "./combine.js";
import { mountClubSelect, mountOffice } from "./office.js";
import { PLAYER_CAREER_KEY } from "./player-career.js";
import { createInputs, screenToCourt } from "./inputs.js";
import { createAudio } from "./audio.js";
import { canonicalClubId } from "./league-ids.js";
import { dailyFixture, downloadScorecard } from "./challenge.js";
import {
  readChallengeTarget,
  readChallengeDifficulty,
  dailyBest,
  recordDailyFinish,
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
  canExtend,
  CHECKPOINT_KEY,
  AIM_CHECKPOINT_KEY,
  DIFFICULTY_CHECKPOINT_KEY,
  SHOOTING_CHECKPOINT_KEY,
  PRESSURE_CHECKPOINT_KEY,
  CHEMISTRY_CHECKPOINT_KEY,
  LEGACY_CHECKPOINT_KEY,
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
const byId = (id) => TEAMS.find((team) => team.id === canonicalClubId(id));
const randomSeed = () => crypto.getRandomValues(new Uint32Array(1))[0];
const practiceSpots = {
  open: { x: 4.9, z: 0, openCourt: true },
  rim: { x: 10.25, z: 0.65 },
  elbow: { x: 8.0, z: -2.45 },
  wing: { x: 5.7, z: 4.3 },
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
  audio = createAudio(),
  arena = createArena(el("arena"));
let sound = readSetting("after-timeout.sound", true),
  camera = readSetting("rimwake.camera", "follow") === "high" ? "high" : "follow",
  leftHanded = readSetting("rimwake.left-handed", false) === true;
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
  tape = null;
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
  screenRequested = false,
  matchNumber = 0,
  practice = null;
let friend = null;
let lastCall = null;
let finalPoseStart = null;
let cancelRestoredGather = false;
const dunkCalls = new Map([
  ["power", "TWO HANDS!"],
  ["tomahawk", "HAMMER!"],
  ["reverse", "REVERSE!"],
]);
const book = createSignatureBook(storage);
const profile = createProfileStore(storage);
const endpointKey = "rimwake.world.endpoint." + new URL(".", location.href).href;
let world = createWorldClient({ endpoint: readSetting(endpointKey, ""), storage });
let worldLoaded = false;
async function connectWorld() {
  if (location.protocol !== "file:") {
    const controller = new AbortController();
    const deadline = setTimeout(() => controller.abort(), 2500);
    try {
      const response = await fetch("world-config.json", {
        cache: "no-store",
        signal: controller.signal,
      });
      if (response.ok) {
        const { apiBase } = await response.json();
        if (typeof apiBase === "string") {
          world = createWorldClient({ endpoint: apiBase, storage });
          saveSetting(endpointKey, apiBase);
        }
      }
    } catch {
      /* A previously configured host remains available on reconnect. */
    } finally {
      clearTimeout(deadline);
    }
  }
  worldLoaded = true;
}
const worldReady = connectWorld();
const rivals = createRivalsStore(storage);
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
    hub();
    dialog(
      '<h2>Game ended</h2><p id="friendDisconnect"></p><div class="buttons"><button class="primary" data-act="friend">Play a friend</button><button class="secondary" data-act="resume">Game menu</button></div>',
    );
    text(el("friendDisconnect"), reason);
  },
});
const motion = matchMedia("(prefers-reduced-motion:reduce)"),
  coarse = matchMedia("(pointer:coarse)");
const inputs = createInputs({
  stick: el("stick"),
  knob: el("stickKnob"),
  touchRoot: el("touchControls"),
  shotSurface: el("arena"),
  getShooterId: shooterKey,
  canCallPass: () =>
    config?.type === "playerGame" &&
    match?.state.phase === "live" &&
    match.state.possession === 0 &&
    !!match.state.ball.holder &&
    match.state.ball.holder !== match.state.controlled,
  getShotMode: () => {
    const s = match?.state;
    const player = s?.players.find((p) => p.id === s.controlled);
    return player ? shotMode(player) : "jump";
  },
  isActive: () => screen === "game" && !modal.open && !document.hidden && !friend?.remotePaused,
  onPause: () => pause(),
  getPossession: () => match?.state.possession ?? 0,
});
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
  room.guestGather = null;
  if (value) room.cancelRemote = true;
  room.guestSender?.clear();
  clearTimeout(room.pauseRetry);
  function send() {
    if (friend !== room) return;
    if (!room.link.send({ t: "pause", value: room.localPaused }))
      room.pauseRetry = setTimeout(send, 100);
  }
  send();
}
function receiveFriend(room, message) {
  if (room !== friend || screen !== "game") return;
  if (message.t === "pause" && typeof message.value === "boolean") {
    room.remotePaused = message.value;
    audio.resetDribble();
    room.remoteControls.clear();
    room.guestGather = null;
    if (message.value) room.cancelRemote = true;
    room.guestSender?.clear();
    inputs.clear();
    screenRequested = false;
    el("friendWait").hidden = !message.value;
    lastFrame = 0;
    accumulator = 0;
    requestDraw();
  } else if (room.side === 0 && message.t === "input" && !room.remotePaused && !room.localPaused) {
    room.remoteControls.push(message, performance.now());
  } else if (room.side === 1 && message.t === "court" && applyCourt(match.state, message)) {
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
function sendGuestControls(input, now) {
  const owner = shooterKey();
  if (owner && !input.cancelShot && (input.pullShot?.phase === "aim" || input.shoot)) {
    const pointer = !!input.pullShot;
    if (friend.guestGather?.owner !== owner || friend.guestGather.pointer !== pointer) {
      const player = match.state.players.find((p) => p.id === match.state.controlled);
      const close = shotMode(player) === "dunk";
      friend.guestGather = {
        owner,
        pointer,
        mode: input.pullShot
          ? (input.pullShot.kind ?? "jump")
          : close
            ? input.sprint
              ? "dunk"
              : "layup"
            : "jump",
        start: now,
      };
    }
  } else friend.guestGather = null;
  friend.guestSender.update(input, match.state, now);
}
function setSound() {
  audio.setEnabled(sound);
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
    dialogTrail.push({ contents, trigger, scroll });
  }
  open();
}
function dialog(html, after) {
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
  const previous = screen;
  screen = next;
  const route = {
    office: "franchise",
    clubSelect: "franchise",
    player: "player",
    profile: "leaderboard",
  }[next];
  if (route) replaceAddress(menuAddress(route));
  if (next !== "profile") profileMenu = null;
  if (next !== "rivals") startingRound = null;
  lastCall = null;
  el("courtCall").hidden = true;
  document.body.classList.toggle("inGame", next === "game");
  document.querySelector(".mast").hidden = next !== "hub";
  updatePracticeControls();
  el("arenaView").hidden = !["hub", "game"].includes(next);
  el("franchiseView").hidden = next !== "office" && next !== "clubSelect";
  el("playerView").hidden = next !== "player";
  el("rivalsView").hidden = next !== "rivals";
  el("profileView").hidden = next !== "profile";
  el("resultsView").hidden = next !== "results";
  el("stage").classList.toggle("playing", next === "game");
  el("cover").hidden = next !== "hub";
  el("hubModes").hidden = next !== "hub";
  for (const id of ["liveHud", "benchStrip", "touchControls"]) el(id).hidden = next !== "game";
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
  screenRequested = false;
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
  practice = null;
  config = { ...dailyFixture(undefined, TEAMS), type: "attract" };
  match = createMatch({ ...config, quarterSeconds: 45 });
  // Open on a developed possession with both sets of players in the frame.
  for (let i = 0; i < 330; i++) match.update(STEP, { auto: true });
  text(el("todayMatch"), config.home.name + " vs " + config.away.name);
  updateHubCareers();
  showScreen("hub");
}
function updateHubCareers() {
  career = newerCareer() ?? career;
  const player = playerCareer.readSummary();
  const menu = el("hubModes");
  const choice = (mode) => menu.querySelector('[data-act="' + mode + '"]');
  const primary = choice(career ? "franchise" : player ? "player" : "quick");
  choice("careers").hidden = !!(career || player);
  choice("franchise").hidden = choice("player").hidden = !(career || player);
  // Keep keyboard and screen-reader order identical to the visible order.
  const ordered = [
    primary,
    ...["quick", "franchise", "player", "careers", "challenges", "practice"]
      .map(choice)
      .filter((item) => item !== primary),
  ];
  for (const [index, item] of ordered.entries()) {
    item.classList.toggle("featuredMode", item === primary);
    if (menu.children[index] !== item) menu.insertBefore(item, menu.children[index]);
  }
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
const runId = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(12)), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
function startGame(game) {
  if (game.type !== "friend") stopFriend();
  unlock();
  close();
  const saved = game.type === "career" ? readTape(storage, game, career) : null;
  config = {
    quarterSeconds: 45,
    ...game,
    difficulty: normalizeDifficulty(saved ? saved.difficulty : (game.difficulty ?? difficulty)),
  };
  if (!["practice", "rivals", "combine"].includes(game.type))
    config.receiptId = (["career", "playerGame"].includes(game.type) ? game.id : null) ?? runId();
  if (game.type === "playerGame") {
    const xp = profile.read().xp;
    config.careerPerks = { gameWinner: xp >= 50, catchAndShoot: xp >= 150 };
    config.celebrationXP = xp;
  }
  match = createMatch(config);
  if (game.type === "friend" && friend.side === 1) {
    match = { state: viewForSide(match.state, 1) };
    config = { ...config, home: game.away, away: game.home };
  }
  matchNumber++;
  finalPoseStart = null;
  participated = false;
  if (!["practice", "combine", "rivals"].includes(game.type)) practice = null;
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
  }
  lastEvent = match.state.lastEvent?.id ?? 0;
  audio.resetDribble();
  feedbackText = practice
    ? practiceTip()
    : game.type === "playerGame"
      ? "You control your prospect. Call for the ball with Pass."
      : "Aim at the rim. Pull into the blue band and release.";
  feedbackUntil = match.state.elapsed + (practice ? 7 : 4);
  showScreen("game");
  drawRequested = true;
  text(el("modeLabel"), config.label + " · " + difficultyName(config.difficulty));
  el("practiceHud").hidden = !practice;
  el("practiceSpot").hidden = game.type === "combine" || game.type === "rivals";
  text(
    el("practiceTitle"),
    game.type === "rivals"
      ? "Daily Five"
      : game.type === "combine"
        ? "Draft combine"
        : "Shootaround",
  );
  el("matchScore").hidden = !!practice;
  el("screenCall").hidden = !!practice;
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
  if (config.type === "rivals")
    return shotMode(match.state.players.find((p) => p.id === match.state.controlled)) === "dunk"
      ? "Finish at the rim. Center a layup or fully extend a dunk for maximum precision."
      : "Center your aim and lift in the middle of the band for maximum precision.";
  if (practice.spot === "open")
    return "Pull into the blue band to shoot. At the rim, swipe down for a layup or up for a dunk.";
  if (practice.spot === "dunk")
    return "Swipe down for a layup or up for a dunk. Lift in the blue band.";
  return "Steer the crosshair over the rim. Pull into the blue band and lift.";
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
      rankedStatus: run.ticket ? "Posting global XP…" : (run.worldNote ?? ""),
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
  }
  replaceAddress(url);
}
function selectRivalsDay(day = utcToday(), followToday = day === utcToday()) {
  rivalsNotice = "";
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
    profile: owner,
    days: [...rivals.days(), ...pendingRivalsDays()],
    progress: readRivalsRound(day)?.shots.length ?? 0,
    results: rivalsResult?.day === day ? rivalsResult : null,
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
      openProfile(() => {
        replaceAddress(board);
        openRivals(day);
      }, "Daily Five");
    },
    onToday: () => selectRivalsDay(),
    onDate: (next) => selectRivalsDay(next),
  });
}
function openProfile(onBack = hub, backLabel = "Home") {
  stopFriend();
  close();
  practice = null;
  tape = null;
  showScreen("profile");
  const root = el("profileView");
  const render = () => {
    if (screen !== "profile") return;
    profileMenu = mountProfileMenu(root, {
      store: profile,
      world,
      onBack,
      backLabel,
      onPlay: () => selectRivalsDay(),
      onRename: async (value) => {
        const name = sanitizeProfileName(value);
        if (!name) return false;
        if (world.configured) await world.rename(name);
        return profile.rename(name);
      },
    });
  };
  if (worldLoaded) render();
  else {
    const pending = showLeaderboardLoading(root, onBack, backLabel);
    worldReady.then(() => {
      if (screen !== "profile" || !root.contains(pending)) return;
      const backFocused = pending.contains(document.activeElement);
      render();
      if (backFocused) root.querySelector(".rwProfileBack").focus({ preventScroll: true });
    });
  }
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
  await worldReady;
  if (startingRound !== launch || screen !== "rivals" || day !== rivalsDay) return;
  const saved = readRivalsRound(day);
  if (saved?.shots.length === 5) postRivalsRound(saved);
  const run = readRivalsRound(day) ?? {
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
  nextRivalsShot();
}
function nextRivalsShot() {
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
  dialog(
    '<p class="smallCaps">' +
      total +
      " / " +
      moves.length +
      ' discovered</p><h2>Signature book</h2><p>Land a signature play to collect it on this device.</p><ul class="signatureList">' +
      moves
        .map(([id, move]) => {
          const earned = book.has(id);
          return (
            '<li><span class="signatureMark" aria-hidden="true">' +
            (earned ? "✓" : "◇") +
            "</span><div><b>" +
            escapeHtml(earned ? move.name : "Undiscovered") +
            "</b><small>" +
            escapeHtml(move.hint) +
            "</small></div></li>"
          );
        })
        .join("") +
      '</ul><button class="primary" data-act="back">Done</button>',
  );
}
function beginPractice(spot = "open", mode = difficulty) {
  practice = {
    spot: Object.hasOwn(practiceSpots, spot) ? spot : "rim",
    makes: 0,
    attempts: 0,
    resetAt: null,
    feedback: "",
  };
  el("practiceSpot").value = practice.spot;
  const { home, away } = dailyFixture(undefined, TEAMS);
  startGame({
    type: "practice",
    label: "Shootaround",
    home,
    away,
    difficulty: mode,
    practiceSpot: practiceSpots[practice.spot],
    seed: randomSeed(),
  });
}
function respot(spot) {
  if (!practice || !Object.hasOwn(practiceSpots, spot)) return;
  practice.resetAt = null;
  practice.spot = spot;
  config = { ...config, practiceSpot: practiceSpots[spot], seed: randomSeed() };
  updatePracticeControls();
  inputs.clear();
  match = createMatch(config);
  matchNumber++;
  lastEvent = match.state.lastEvent?.id ?? 0;
  audio.resetDribble();
  lastCall = null;
  el("courtCall").hidden = true;
  feedbackText = practiceTip();
  feedbackUntil = match.state.elapsed + 4;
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
function quick(home, away, quarterSeconds) {
  if (!home) ({ home, away, quarterSeconds } = preferredMatchup());
  startGame({ type: "quick", label: "Exhibition", seed: randomSeed(), home, away, quarterSeconds });
}
function modeChoice(action, mode, label, detail) {
  return (
    '<a data-act="' +
    action +
    '" href="?mode=' +
    mode +
    '"><b>' +
    escapeHtml(label) +
    "</b><small>" +
    escapeHtml(detail) +
    "</small></a>"
  );
}
function careersMenu() {
  updateHubCareers();
  dialog(
    '<h2>Careers</h2><div class="modeChoices">' +
      modeChoice(
        "franchise",
        "franchise",
        el("careerCardTitle").textContent,
        el("careerCardText").textContent,
      ) +
      modeChoice(
        "player",
        "player",
        el("playerCardTitle").textContent,
        el("prospectCardText").textContent,
      ) +
      "</div>",
  );
}
function challengesMenu() {
  const day = utcToday();
  const player = profile.publicProfile();
  const own = rivals.rows(day, player).find((row) => row.id === player.id);
  const best = dailyBest(dailyRecords(), day, difficulty);
  dialog(
    '<h2>Challenges</h2><div class="modeChoices">' +
      modeChoice(
        "rivals",
        "rivals",
        "Daily Five",
        own
          ? "Your best · " + own.makes + "/5 · " + own.precision + " precision"
          : "Five shots · A new course every day",
      ) +
      modeChoice(
        "playToday",
        "comeback",
        best ? "Replay comeback" : "Daily comeback",
        best ? "Your best · " + best.home + "–" + best.away : "Down three with 45 seconds left",
      ) +
      "</div>",
  );
}
function quickMenu() {
  replaceAddress(menuAddress("quick"));
  dialog(
    "<h2>Quick game</h2>" +
      '<div class="modeChoices"><button data-act="solo"><b>Play solo</b><small>Against the CPU</small></button>' +
      '<button data-act="friend"><b>Play a friend</b><small>Live head-to-head</small></button></div>' +
      '<button class="smallLink setupLink" data-act="matchup">Matchup settings</button>',
  );
}
function matchup() {
  const saved = preferredMatchup();
  dialog(
    '<h2>Matchup settings</h2><label for="teamHome">Your club · Blue</label><select id="teamHome">' +
      optionList(saved.home.id) +
      '</select><label for="teamAway">Opponent · Chalk</label><select id="teamAway">' +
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
        saveSetting("rimwake.exhibition", {
          home: el("teamHome").value,
          away: el("teamAway").value,
          length: Number(el("length").value),
        });
        setDifficulty(el("quickDifficulty").value);
        backDialog();
      };
    },
  );
}
const dailyLogKey = "after-timeout.closing-time.v1";
function dailyRecords() {
  const records = readSetting(dailyLogKey, {});
  return records && typeof records === "object" && !Array.isArray(records) ? records : {};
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
  dialog(
    '<p class="smallCaps">' +
      escapeHtml(fixture.dateKey) +
      " · " +
      difficultyName(fixture.difficulty) +
      (target
        ? " · Friend challenge</p><h2>Beat this finish</h2>"
        : " · Daily challenge</p><h2>The comeback</h2>") +
      (target
        ? '<div class="challengeTarget">Their finish · ' + target[0] + "–" + target[1] + "</div>"
        : "") +
      "<p>You control " +
      escapeHtml(fixture.home.fullName) +
      ". " +
      escapeHtml(fixture.away.fullName) +
      " leads 77–74. You have the opening possession and 45 seconds." +
      (target ? " Finish with a better point margin than your friend." : "") +
      "</p>" +
      (prior
        ? '<p class="scoreline">Your best finish: ' +
          escapeHtml(prior.home) +
          "–" +
          escapeHtml(prior.away) +
          "</p>"
        : "") +
      '<div class="buttons"><button class="primary" id="playDaily">Play the fourth →</button><button class="secondary" id="copyDaily">Share matchup</button></div>',
    () => {
      el("playDaily").onclick = () => beginDaily(fixture, target);
      el("copyDaily").onclick = () => invite(fixture.dateKey, undefined, fixture.difficulty);
    },
  );
}
function beginDaily(fixture, target = null) {
  startGame({ ...fixture, target, type: "daily", label: "Daily comeback" });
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
  return disk &&
    (!career ||
      disk.seed !== career.seed ||
      disk.teamId !== career.teamId ||
      disk.revision > career.revision ||
      (disk.revision === career.revision && JSON.stringify(disk) !== JSON.stringify(career)))
    ? disk
    : null;
}
function checkpoint() {
  if (screen !== "game" || config?.type !== "career" || !tape?.tick) return true;
  return !newerCareer() && saveTape(storage, tape);
}
function persist(next) {
  if (saveFranchise(storage, next)) {
    career = next;
    sessionOnlySeed = null;
    saveMessage = "Season saved on this device.";
    return true;
  }
  const disk = newerCareer();
  if (disk) {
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
  stopFriend();
  career = newerCareer() ?? career;
  if (career) openOffice();
  else chooseClub(null);
}
function chooseClub(previous) {
  close();
  showScreen("clubSelect");
  mountClubSelect(el("franchiseView"), {
    onSettings: gameSettings,
    selectedId: previous?.teamId ?? dailyFixture(undefined, TEAMS).home.id,
    previous,
    onCancel: previous ? openOffice : hub,
    onSign(teamId) {
      let seed = randomSeed();
      if (seed === previous?.seed) seed = (seed + 1) >>> 0;
      const next = createFranchise(teamId, seed);
      const expected = previous && previous.seed === sessionOnlySeed ? null : previous;
      const status = replaceFranchise(storage, expected, next);
      if (status === "stale") {
        career = loadFranchise(storage) ?? career;
        saveMessage = "Your franchise changed in another tab. The current season is here.";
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
  career = newerCareer() ?? career;
  if (!career) return office();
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
    if (newerCareer() || readTape(storage, fixture, career)) {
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
    onSettings: gameSettings,
    getDifficultyLabel: () => difficultyName(difficulty),
    career,
    view: officeView,
    teamList: TEAMS,
    hasCheckpoint: !!saved,
    difficultyLabel: difficultyName(saved ? normalizeDifficulty(saved.difficulty) : difficulty),
    saveMessage,
    onPlay: () => {
      if (newerCareer()) {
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
function gameSettings(onRestart, trigger) {
  const onCourt = screen === "game";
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
    '<h2>Settings</h2><div class="sheetSettings">' +
      (!onCourt || inPractice
        ? '<label class="settingRow" for="hubDifficulty"><span>' +
          (inPractice ? "Practice difficulty" : "Default difficulty") +
          '<small id="hubOdds"></small></span><select id="hubDifficulty" aria-describedby="hubOdds">' +
          Object.keys(DIFFICULTIES)
            .map((key) => '<option value="' + key + '">' + difficultyName(key) + "</option>")
            .join("") +
          "</select></label>"
        : "") +
      row("sound", "Sound", "soundSetting") +
      row("camera", "Camera", "cameraSetting") +
      (coarse.matches ? row("thumbs", "Shooting hand", "thumbSetting") : "") +
      '<button class="settingRow" data-act="controls">How to play <span aria-hidden="true">›</span></button>' +
      '<button class="settingRow" data-act="fullscreen">Fullscreen</button>' +
      (onRestart
        ? '<button class="settingRow restartSetting" id="restartSave">Restart ' +
          (screen === "office" ? "franchise" : "player career") +
          "</button>"
        : "") +
      "</div>",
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
            text(el("modeLabel"), config.label + " · " + difficultyName(difficulty));
          }
        };
      }
      if (onRestart)
        el("restartSave").onclick = () => {
          close();
          onRestart();
        };
    },
  );
  if (trigger) dialogOpener = trigger;
  refreshPreferences();
}
function controls() {
  checkpoint();
  const touch = coarse.matches;
  const openCourt = screen === "game" && match?.state.openCourt;
  const rows = [
    [
      "Pull ↓",
      "Pull down from the ball grip to move the release marker. Lift inside the blue band with your crosshair on the rim. Ease your thumb back to correct an overpull.",
    ],
    [
      "Aim",
      "Slide your thumb right to move the target left, or left to move it right. A blue diamond marks the center.",
    ],
    ["Cancel", "Bring your thumb back to its starting point and lift to keep the ball."],
    [
      "At the rim",
      "Swipe down for a layup or up for a dunk. Lift in the blue band. A full straight dunk swipe goes for a tomahawk and a diagonal swipe goes for a reverse.",
    ],
  ];
  if (openCourt) {
    rows.push(
      ["Move", "Steer with the stick. Push to the edge to sprint or tap Drive for a burst."],
      [
        "Ball return",
        "After each shot, the ball bounces back to you. You can run to your next spot as it travels.",
      ],
    );
  } else {
    rows.push(
      [
        "Pressure",
        "Lift when the shot feels ready. Holding the gather gives the defense time to strip the ball. In Shootaround you can take your time.",
      ],
      [
        "Pass",
        "Tap for a situational pass. Flick from Pass toward a teammate to aim separately from your movement.",
      ],
      ["Move", "Steer with the stick. Push to the edge to sprint. Drive bursts past a defender."],
      [
        "Chemistry",
        "Find up to three different receivers per possession for +8 each. Assists add 4. Losing the ball on a steal or a shot-clock violation costs 8. Chemistry speeds up passes and helps open shots taken within two seconds of a catch.",
      ],
      [
        "Screen",
        "Call a pick-and-roll once per quarter. A neutral pass finds the rolling teammate.",
      ],
      ["Defense", "Tap Switch, Steal or Contest as the play develops."],
    );
  }
  if (!touch)
    rows.push(
      [
        "Keyboard",
        (openCourt
          ? "WASD or arrows move. L drives and Shift sprints. "
          : "WASD or arrows move. J passes or switches, L drives or challenges, Shift sprints, Q calls a screen. ") +
          "Hold K or Space, aim with left or right, and release in the blue band. At the rim, start with Shift held for a dunk or hold the shot key alone for a layup.",
      ],
      ["Mouse", "Drag back from the court or ball grip. P or Esc pauses."],
    );
  dialog(
    '<h2>How to play</h2><p>Follow the ring under your player. The camera looks toward the attacking basket.</p><dl class="controls">' +
      rows.map(([key, hint]) => "<dt><kbd>" + key + "</kbd></dt><dd>" + hint + "</dd>").join("") +
      '</dl><div class="buttons"><button class="primary" data-act="back">Got it</button></div>',
  );
}
function pause() {
  if (screen !== "game" || modal.open) return;
  checkpoint();
  const line =
    config.type === "rivals"
      ? "Daily Five · Shot " + config.ordinal + " of 5 · " + escapeHtml(config.label)
      : practice
        ? practice.makes + " / " + practice.attempts + " made in this session."
        : escapeHtml(config.home.fullName) +
          " " +
          match.state.score[0] +
          " – " +
          match.state.score[1] +
          " " +
          escapeHtml(config.away.fullName);
  const prospect =
    config.type === "playerGame"
      ? match.state.players.find((p) => p.id === config.lockedPlayerId)
      : null;
  const playerStatus = prospect
    ? "<p><b>" +
      escapeHtml(prospect.name) +
      "</b><br>" +
      prospect.points +
      " PTS · " +
      prospect.assists +
      " AST · " +
      prospect.rebounds +
      " REB<br>" +
      escapeHtml(config.goal) +
      " for +3 XP.</p>"
    : "";
  const chemistry = match.state.chemistry;
  const chemDetails = chemistry
    ? '<details class="preferences"><summary>Team chemistry</summary>' +
      chemistry
        .map(({ value, lastChange }, side) => {
          const name = side ? config.away.name : config.home.name;
          const change = lastChange
            ? " · " +
              escapeHtml(lastChange.reason) +
              " (" +
              (lastChange.delta > 0 ? "+" : "−") +
              Math.abs(lastChange.delta) +
              ")"
            : "";
          return "<p><b>" + escapeHtml(name) + " " + value + "/100</b>" + change + "</p>";
        })
        .join("") +
      "<p>Find a new receiver to gain 8, up to three per possession. Assisted baskets add 4. A steal against you or a shot-clock violation costs 8. Both teams start each game at zero.</p><p>At full chemistry, passes travel 12% faster and an open shot shortly after a catch gets a wider release window.</p></details>"
    : "";
  dialog(
    '<p class="smallCaps">' +
      escapeHtml(config.label) +
      ' · <span id="pauseDifficulty">' +
      difficultyName(config.difficulty) +
      "</span></p><h2>Timeout</h2><p>" +
      line +
      "</p>" +
      playerStatus +
      '<div class="pauseMain"><button class="primary" data-act="resume">Resume game</button></div>' +
      '<div class="sheetLinks"><button class="smallLink" data-act="settings">Settings</button>' +
      '<button class="smallLink" data-act="book">Signature book</button>' +
      '<button class="smallLink" data-act="quit">' +
      (["playerGame", "combine"].includes(config.type)
        ? "Leave appearance"
        : config.type === "rivals"
          ? "Return to Daily Five"
          : practice
            ? "Finish practice"
            : config.type === "career"
              ? "Save &amp; leave"
              : "Leave game") +
      "</button></div>" +
      chemDetails,
  );
  refreshPreferences();
}
function refreshPreferences() {
  if (el("pauseDifficulty")) text(el("pauseDifficulty"), difficultyName(config.difficulty));
  el("touchControls").classList.toggle("leftHanded", leftHanded);
  el("liveHud").classList.toggle("leftHanded", leftHanded);
  if (el("cameraSetting")) text(el("cameraSetting"), camera === "high" ? "High" : "Follow");
  if (el("thumbSetting")) text(el("thumbSetting"), leftHanded ? "Left thumb" : "Right thumb");
  if (el("soundSetting")) {
    text(el("soundSetting"), sound ? "On" : "Off");
    el("soundSetting").closest("button").setAttribute("aria-pressed", String(!!sound));
  }
}
function leaveDialog(target = "hub") {
  const prospectMode = ["combine", "playerGame"].includes(config.type);
  const careerMode = config.type === "career";
  const saved = checkpoint();
  dialog(
    "<h2>Leave the floor?</h2><p>" +
      (prospectMode
        ? config.type === "combine"
          ? "Your finished attempts are recorded. Return to the combine to take the next one."
          : "This appearance will restart from tipoff. Your completed games and draft progress are saved."
        : careerMode
          ? saved
            ? "Your franchise game is saved at the current possession."
            : "This possession could not be saved. The office will show your latest available game."
          : config.type === "rivals"
            ? "Your released shots are saved for this round. Continue from Daily Five in this tab."
            : friend
              ? "Leaving ends this game for both players."
              : "This exhibition or challenge will end without a recorded result.") +
      '</p><div class="buttons"><button class="primary" data-act="resume">Keep playing</button><button class="secondary" id="confirmLeave">' +
      (prospectMode
        ? "Player career"
        : careerMode
          ? "Return to office"
          : config.type === "rivals"
            ? "Return to Daily Five"
            : "Leave game") +
      "</button></div>",
    () => {
      el("confirmLeave").onclick = () => {
        stopFriend();
        showScreen("hub");
        if (prospectMode || target === "player") openPlayerCareer();
        else if (careerMode || target === "office") office();
        else if (config.type === "rivals") openRivals(rivalsDay);
        else hub();
      };
    },
  );
}
function paintTrace(cue) {
  const trace = el("touchTrace");
  const pull = inputs.getPullGesture();
  const pass = inputs.getPassGesture();
  const g = pull ?? (pass?.armed ? pass : null);
  el("touchControls").dataset.drawing = String(!!pull);
  if (!g) {
    trace.hidden = true;
    return;
  }
  const dx = g.x - g.originX,
    dy = g.y - g.originY;
  trace.hidden = false;
  trace.dataset.kind = pull?.kind === "dunk" ? "dunk" : pull ? "shot" : "pass";
  trace.dataset.aligned = String(!!pull?.armed && !!cue?.ready);
  trace.style.transform = "translate(" + g.originX + "px," + g.originY + "px)";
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
function currentShotGuide() {
  const s = match.state;
  const pull = inputs.getPullGesture();
  if (pull && shooterKey()) {
    if (pull.kind === "finish" || pull.kind === "dunk") return null;
    const p = s.players.find((player) => player.id === s.controlled);
    return aimShotGuide(p, pull, pull.kind);
  }
  return s.shotGuide;
}
function shotMeterLabel(cue, guide, pull) {
  if (cue.blocked) return "Blocked";
  if (cue.ready) return "Release";
  if (cue.phase === "rising")
    return pull ? (cue.mode === "dunk" ? "Swipe up ↑" : "Pull back ↓") : "Hold";
  if (cue.phase === "late") return pull ? "Ease back" : "Late";
  if (guide && !cue.aligned) {
    if (pull) return guide.aimError > 0 ? "Pull right →" : "← Pull left";
    return guide.aimError > 0 ? "Aim left ←" : "Aim right →";
  }
  return cue.reason;
}
function drawHud(now = performance.now(), guide = currentShotGuide()) {
  const s = match.state,
    p = s.players.find((p) => p.id === s.controlled);
  const sec = Math.max(0, Math.ceil(s.seconds - 1e-7));
  text(el("homePts"), s.score[0]);
  text(el("awayPts"), s.score[1]);
  text(el("clock"), Math.floor(sec / 60) + ":" + String(sec % 60).padStart(2, "0"));
  text(el("period"), s.quarter > 4 ? "OT" + (s.quarter - 4) : "Q" + s.quarter);
  text(el("shotClock"), Math.ceil(Math.max(0, s.shotClock) - 1e-7));
  drawChemistry(s);
  text(el("athleteName"), p ? "#" + p.number + " " + p.name : "—");
  const offense = s.possession === 0;
  const nearRim = offense && !!p && shotMode(p) === "dunk";
  const pull = inputs.getPullGesture();
  let cue = offense ? s.releaseCue : null;
  if (p && pull) {
    cue = pull.armed ? skillReleaseCue(s, p, pull.kind, pull.power, guide) : null;
  } else if (friend?.side === 1) {
    const gather = friend.guestGather;
    cue =
      gather && gather.owner === shooterKey() && p
        ? skillReleaseCue(
            s,
            p,
            gather.mode,
            keyboardShotPower(Math.max(0, (now - gather.start) / 1000)),
            guide,
          )
        : null;
  }
  const mode = cue?.mode ?? (nearRim ? "finish" : "jump");
  const playerLocked = config.type === "playerGame";
  const offBall = playerLocked && offense && s.ball.holder !== s.controlled;
  const passLabel = offBall ? "Call pass" : offense ? "Pass" : "Switch";
  text(el("passHint"), playerLocked && !offense ? "Guard your man" : passLabel);
  text(
    el("shootHint"),
    offense ? (nearRim ? "↓ Layup · ↑ Dunk" : "Drag back · aim") : "Tap grip to contest",
  );
  text(el("driveHint"), offBall ? "Cut" : offense ? "Drive" : "Steal");
  text(el("passControl"), passLabel);
  el("passControl").hidden = !!practice || (playerLocked && !offense);
  const passTitle = offBall
    ? "Call for the ball"
    : offense
      ? "Tap to pass or flick toward a teammate"
      : "Switch defender";
  if (el("passControl").title !== passTitle) el("passControl").title = passTitle;
  text(el("driveControl"), offBall ? "Cut" : offense ? "Drive" : "Steal");
  const pressured = offense && s.shotPressure?.warning === true;
  text(
    el("gripLabel"),
    pressured
      ? "Hurry"
      : offBall
        ? "Off ball"
        : !offense
          ? "Contest"
          : { finish: "↑ Dunk\n↓ Layup", dunk: "Dunk ↑", layup: "Layup ↓", jump: "Aim ↓" }[mode],
  );
  const grip = el("shotGrip");
  const returning =
    s.openCourt && !s.ball.holder && ["score", "miss", "block"].includes(s.lastEvent?.type);
  const gripLabel = returning
    ? "Ball returning"
    : inputs.isActivationHeld()
      ? "Activate again to release the shot"
      : nearRim
        ? "Swipe down for a layup or up for a dunk. Or activate twice to gather and release a layup."
        : offense
          ? "Pull back, steer the target onto the hoop and lift to shoot. Or activate twice to gather and release."
          : "Contest shot";
  if (grip.getAttribute("aria-label") !== gripLabel) grip.setAttribute("aria-label", gripLabel);
  grip.disabled = offense && !shooterKey();
  el("touchControls").dataset.defense = String(!offense);
  el("touchControls").dataset.finish = mode;
  paintTrace(cue);
  if (practice) {
    text(
      el("practiceLine"),
      config.type === "rivals"
        ? config.ordinal + "/5 · " + config.label
        : config.type === "combine"
          ? config.label + " · " + config.ordinal + "/" + config.total
          : practice.makes + " / " + practice.attempts + " made",
    );
    const inFlight = !s.ball.holder && s.phase !== "practiceResult";
    el("practiceSpot").disabled = inFlight;
  }
  const call = el("screenCall"),
    stage = s.playCall?.stage ?? "ready";
  call.disabled = !s.playCall?.available;
  call.dataset.phase = stage;
  text(
    el("screenLabel"),
    { setting: "Setting", screen: "Set", roll: "Rolling", used: "Used" }[stage] ?? "Screen",
  );
  const meter = el("meter");
  meter.hidden = !cue;
  if (cue) {
    const label = shotMeterLabel(cue, guide, pull);
    const name = { jump: "Jumper", layup: "Layup", dunk: "Dunk" }[cue.mode];
    meter.dataset.phase = cue.blocked
      ? "blocked"
      : cue.phase === "set" && !cue.ready
        ? "aim"
        : cue.phase;
    meter.style.setProperty("--meter-start", cue.start * 100 + "%");
    meter.style.setProperty("--meter-width", (cue.end - cue.start) * 100 + "%");
    meter.style.setProperty("--meter-mark", cue.progress * 100 + "%");
    meter.setAttribute("aria-valuenow", String(Math.round(cue.progress * 100)));
    meter.setAttribute("aria-valuetext", name + " · " + label);
    text(el("meterMode"), cue.perk || name);
    text(el("meterLabel"), label);
  }
  el("courtCall").hidden = !lastCall || s.elapsed - lastCall.time >= 1.0;
  const feedback = s.shotFeedback?.text ?? (s.elapsed < feedbackUntil ? feedbackText : "");
  el("feedback").classList.toggle("underPressure", pressured);
  text(
    el("feedback"),
    cue
      ? ""
      : pressured
        ? "Defense closing"
        : practice?.resetAt != null || returning
          ? practice.feedback
          : feedback,
  );
}
function scoringCall(event) {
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
  text(
    el("callCredit"),
    earned.length
      ? "Added to signature book · +" + event.points
      : team.name + " · +" + event.points,
  );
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
      audio.event(event);
      if (event.type === "score") scoringCall(event);
      if (practice) {
        if (event.type === "shot") {
          practice.attempts++;
          practice.feedback = event.release ?? "";
          if (config.type === "rivals" && rivalsRound?.shots.length === config.ordinal - 1) {
            const shot = event.skillInput;
            const grade = gradeRivalsShot(rivalsDay, config.ordinal - 1, shot);
            if (grade) {
              persistRivalsRound({
                ...rivalsRound,
                shots: [...rivalsRound.shots, shot],
                ...(config.ordinal === 5
                  ? { awardDay: courseAwardDay(rivalsDay, rivalsRound.startedAt, Date.now()) }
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
          if (event.type === "score") practice.makes++;
          if (config.type === "combine")
            playerCareer.recordDrill(config.id, event.type === "score");
          if (event.type === "block") {
            practice.feedback = event.text;
          } else {
            const result = event.type === "score" ? "Made" : "Missed";
            practice.feedback = practice.feedback ? result + " · " + practice.feedback : result;
          }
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
          "period",
          "rebound",
          "playcall",
          "screen",
          "roll",
        ].includes(event.type)
      ) {
        feedbackText = practice ? practice.feedback : event.text;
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
  const appearance = config.type === "playerGame" ? playerCareer.recordGame(config.id, s) : null;
  let eligible = participated;
  if (config.type === "career") {
    const newer = newerCareer();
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
      if (next !== career) persist(next);
      else eligible = false;
      clearTape(storage, config.id, tape.revision);
    }
    tape = null;
  } else if (config.type === "daily") {
    saveSetting(
      dailyLogKey,
      recordDailyFinish(dailyRecords(), config.dateKey, config.difficulty, s.score),
    );
  }
  const reward =
    eligible && (config.type !== "playerGame" || appearance)
      ? profile.award(config.type, { id: config.receiptId })
      : null;
  const closingCall =
    lastCall?.team === (won ? 0 : 1) && s.elapsed - lastCall.time < 0.85 ? lastCall.phrase : "";
  showScreen("results");
  function teamTable(team, i) {
    const rows = s.players
      .filter((p) => p.team === i)
      .sort((a, b) => b.points - a.points || b.rebounds - a.rebounds);
    return (
      '<section class="panel"><h2>' +
      escapeHtml(team.fullName) +
      "</h2>" +
      (s.chemistry
        ? '<p class="boxChem">Final chemistry <b>' + s.chemistry[i].value + " / 100</b></p>"
        : "") +
      "<table><thead><tr><th>Player</th><th>PTS</th><th>REB</th><th>AST</th><th>STL</th></tr></thead><tbody>" +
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
      playerGame: '<button class="primary" data-act="player">Player career →</button>',
      daily:
        '<button class="primary" data-act="shareDaily">Challenge a friend ↗</button><button class="secondary" data-act="rematch">Play again</button>',
      career: '<button class="primary" data-act="franchise">Front office</button>',
      friend: '<button class="primary" data-act="newFriend">New friend game</button>',
    }[config.type] ?? '<button class="primary" data-act="rematch">Play again</button>';
  el("resultsView").innerHTML =
    '<div class="screenHead"><div><p class="eyebrow">' +
    escapeHtml(config.label) +
    " · " +
    difficultyName(config.difficulty) +
    " · Final</p><h1>" +
    escapeHtml(won ? config.home.name : config.away.name) +
    " wins</h1>" +
    (closingCall ? '<span class="finalCall">' + escapeHtml(closingCall) + "</span>" : "") +
    '<div class="resultScore">' +
    s.score[0] +
    " – " +
    s.score[1] +
    '</div><p class="muted">' +
    escapeHtml(config.home.fullName) +
    " vs " +
    escapeHtml(config.away.fullName) +
    "</p>" +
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
        " REB</p><p>" +
        (appearance.promoted ? "Promoted to " : "") +
        escapeHtml(appearance.rank) +
        " · +" +
        appearance.xp +
        " career XP" +
        "</p>"
      : config.type === "playerGame"
        ? "<p>Open Player career for the latest recorded appearance.</p>"
        : "") +
    '<div class="buttons">' +
    primary +
    '<button class="secondary" data-act="card">Save scorecard</button><button class="secondary" data-act="hub">Home</button></div></div></div>' +
    '<details class="boxDisclosure"><summary>Box score</summary>' +
    (config.type === "daily"
      ? '<p class="statNote">Player stats cover the final 45 seconds and any overtime.</p>'
      : "") +
    '<div class="officeGrid">' +
    teamTable(config.home, 0) +
    teamTable(config.away, 1) +
    "</div></details>";
  if (reward?.gained) {
    const line = document.createElement("div");
    line.className = "matchProfileReward";
    line.textContent =
      "+" +
      reward.gained +
      " XP" +
      (reward.unlocked.length ? " · Unlocked " + reward.unlocked.join(", ") : "");
    el("resultsView").querySelector(".buttons").before(line);
  }
}
function showFinalPose(now) {
  const s = match.state;
  if (finalPoseStart === null) {
    const score = s.events.findLast(
      (event) => event.type === "score" && s.elapsed - event.time < 0.18,
    );
    if (!score?.celebration && !score?.highlight) {
      finish();
      return;
    }
    finalPoseStart = now;
  }
  const elapsed = (now - finalPoseStart) / 1000;
  if (elapsed >= 0.9) {
    finish();
    return;
  }
  const time = s.elapsed + elapsed;
  drawHud(now);
  arena.render(s, {
    home: config.home,
    away: config.away,
    time,
    camera,
    reducedMotion: motion.matches,
    quality: coarse.matches ? "low" : "high",
  });
  requestDraw();
}
function requestDraw() {
  if (framePending || document.hidden || modal.open || !["game", "hub"].includes(screen)) return;
  framePending = true;
  requestAnimationFrame(frame);
}
function frame(now) {
  framePending = false;
  const dt = lastFrame ? Math.max(0, Math.min(0.15, (now - lastFrame) / 1000)) : STEP;
  lastFrame = now;
  if (!match || document.hidden || modal.open || !["hub", "game"].includes(screen)) return;
  const playing = screen === "game";
  if (playing && friend?.remotePaused && match.state.phase !== "final") return;
  if (playing && finalPoseStart !== null) {
    showFinalPose(now);
    return;
  }
  if (!playing && motion.matches && !drawRequested) return;
  accumulator += dt;
  if (accumulator >= STEP) {
    const owner = playing ? shooterKey() : null;
    let input = playing ? inputs.poll() : { auto: true };
    if (
      playing &&
      (input.pullShot ||
        input.x ||
        input.z ||
        input.shoot ||
        input.pass ||
        input.action ||
        input.switch ||
        input.screen ||
        input.steal ||
        input.contest ||
        screenRequested)
    )
      participated = true;
    if (playing && screenRequested) {
      input.screen = true;
      screenRequested = false;
    }
    if (friend?.side === 1) {
      sendGuestControls(input, now);
      accumulator = 0;
    }
    while (accumulator + 1e-9 >= STEP) {
      if (input.pullShot && owner !== shooterKey()) input = { ...input, pullShot: undefined };
      if (cancelRestoredGather) {
        input = { ...input, cancelShot: true, shoot: false, pullShot: undefined };
        cancelRestoredGather = false;
      }
      const worldInput = playing ? screenToCourt(input, match.state.possession) : input;
      const control = playing && tape ? recordStep(tape, worldInput) : worldInput;
      const remote = friend?.remoteControls.read(match.state, now);
      if (friend?.cancelRemote) {
        remote.cancelShot = true;
        friend.cancelRemote = false;
      }
      match.update(STEP, control, remote);
      accumulator -= STEP;
      if (playing && tape && tape.tick % 360 === 0) checkpoint();
      if (match.state.phase === "final") break;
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
  if (playing) {
    consumeEvents();
    if (practice?.resetAt != null && match.state.elapsed >= practice.resetAt) {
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
  }
  if (friend?.side === 0 && (match.state.phase === "final" || now - friend.lastSnapshot >= 32)) {
    if (!sendCourt(now) && match.state.phase === "final") {
      requestDraw();
      return;
    }
  }
  if (match.state.phase === "final") {
    if (playing) showFinalPose(now);
    else hub();
    return;
  }
  if (drawRequested || now - lastDraw >= (coarse.matches || !playing ? 32 : 14)) {
    const guide = playing ? currentShotGuide() : null;
    if (playing) drawHud(now, guide);
    arena.render(match.state, {
      shotGuide: guide,
      home: config.home,
      away: config.away,
      time: match.state.elapsed,
      attract: !playing,
      floorContact: playing && audio.syncDribble(match.state),
      camera: playing ? camera : "follow",
      reducedMotion: motion.matches,
      quality: coarse.matches ? "low" : "high",
    });
    lastDraw = now;
    drawRequested = false;
  }
  if (playing || !motion.matches) requestDraw();
}
const actions = {
  hub: () => (screen === "game" ? leaveDialog() : hub()),
  franchise: office,
  rivals: () => selectRivalsDay(),
  profile: () => openProfile(),
  player: openPlayerCareer,
  careers: careersMenu,
  challenges: challengesMenu,
  settings: () => childDialog(() => gameSettings()),
  book: () => childDialog(openBook),
  practice: beginPractice,
  quick: quickMenu,
  solo: () => quick(),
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
  playToday: () => beginDaily(dailyFixture(undefined, TEAMS)),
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
  quit: () => {
    if (config.type === "practice") hub();
    else childDialog(() => leaveDialog());
  },
  rematch: () => {
    if (!finalState) return;
    const g = finalState.game;
    if (g.type === "daily") startGame(g);
    else quick(g.home, g.away, g.quarterSeconds);
  },
  shareDaily: () => invite(config.dateKey, finalState.state.score, config.difficulty),
  card: () => {
    if (finalState) {
      const { state: s, game: g } = finalState;
      const top = [...s.players].sort((a, b) => b.points - a.points)[0];
      downloadScorecard({
        home: g.home,
        away: g.away,
        score: s.score,
        chemistry: s.chemistry?.map((team) => team.value),
        modeTitle: g.label,
        dateKey: g.dateKey,
        detail: difficultyName(g.difficulty) + " · " + top.name + " · " + top.points + " PTS",
      });
    }
  },
};
el("practiceSpot").addEventListener("change", () => {
  if (config?.type === "practice") {
    practice.feedback = "";
    respot(el("practiceSpot").value);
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
el("screenCall").addEventListener("click", () => {
  if (screen === "game" && !modal.open) {
    screenRequested = true;
    el("arena").focus({ preventScroll: true });
  }
});
document.addEventListener("click", (event) => {
  const b = event.target.closest("[data-act]");
  if (b?.matches("a[href]")) {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0)
      return;
    event.preventDefault();
  }
  if (b) {
    if (screen === "hub" && !modal.open && b.closest("#hubModes, .mast")) homeEntry = b;
    actions[b.dataset.act]?.();
  }
});
document.addEventListener("keydown", (event) => {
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
  if (modal.open) return;
  if (screen === "hub" && config?.dateKey !== utcToday()) hub();
  if (screen === "rivals" && el("rivalsView").dataset.renderDay !== utcToday()) {
    if (rivalsFollowToday && !readRivalsRound(rivalsDay)?.shots.length) selectRivalsDay();
    else renderRivals();
  }
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden && screen === "game") pause();
  else {
    refreshDatedMenus();
    lastFrame = 0;
    requestDraw();
  }
});
window.addEventListener("pagehide", checkpoint);
window.addEventListener("resize", () => {
  drawRequested = true;
  requestDraw();
});
motion.addEventListener("change", () => {
  drawRequested = true;
  requestDraw();
});
window.addEventListener("storage", (event) => {
  if (
    !event.key ||
    event.key.startsWith(PROFILE_PREFIX) ||
    event.key.startsWith("rimwake.rivals.")
  ) {
    if (screen === "rivals") renderRivals();
    if (screen === "profile") profileMenu?.refresh();
  }
  if (event.key === PLAYER_CAREER_KEY && screen === "player") playerCareer.refresh();
  if (screen === "hub" && (event.key === PLAYER_CAREER_KEY || event.key === FRANCHISE_SAVE_KEY)) {
    updateHubCareers();
  }
  if (
    [
      FRANCHISE_SAVE_KEY,
      LEGACY_FRANCHISE_SAVE_KEY,
      CHECKPOINT_KEY,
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
else if (route.get("mode") === "quick") quickMenu();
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
  rivalsFollowToday = !pinned;
  openRivals(pinned ? day : utcToday());
} else if (["profile", "leaderboard"].includes(route.get("mode"))) openProfile();
else if (route.get("mode") === "comeback") actions.playToday();
else if (route.get("mode") === "shootaround")
  beginPractice(
    route.get("spot") ?? "rim",
    route.has("difficulty") ? readChallengeDifficulty(location.href) : difficulty,
  );
