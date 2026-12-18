import { lastLookFixture } from "./last-look.js";

const MAX_POINTS = 24;
const DAY = 86400000;
const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const styles = ["Three", "Inside", "Playmaker", "Buzzer beater"];
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

function validDay(day) {
  return typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day) &&
    Number.isFinite(Date.parse(day)) && new Date(day).toISOString().slice(0, 10) === day;
}

// Keep the start, release, pass endpoints and sharpest turns. A full eight
// seconds of dribbling travels in a maximum of 64 characters in a shared URL.
function simplify(samples) {
  const points = samples.slice();
  while (points.length > 2) {
    let least = Infinity, index = 0;
    for (let i = 1; i < points.length - 1; i++) {
      const a = points[i - 1], b = points[i], c = points[i + 1];
      const area = Math.abs((b.x - a.x) * (c.z - a.z) - (c.x - a.x) * (b.z - a.z));
      // A step-back and a drive can retrace the same line, with zero area.
      const change = (b.x - a.x) * (b.x - c.x) + (b.z - a.z) * (b.z - c.z);
      const weight = area + Math.max(0, change) + (b.pass || c.pass ? 1000 : 0);
      if (weight < least) {
        least = weight;
        index = i;
      }
    }
    if (least > 0.035 && points.length <= MAX_POINTS) break;
    points.splice(index, 1);
  }
  return points;
}

export function createLookTrace() {
  const samples = [];
  let defense = [];
  let eventId = 0, passing = false, settled = false;
  function add(x, z, force = false) {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return;
    const prev = samples.at(-1);
    const gap = prev ? Math.hypot(x - prev.x, z - prev.z) : Infinity;
    if (!passing && gap < (force ? 0.001 : 0.15)) return;
    samples.push({ x: clamp(x, -14, 14), z: clamp(z, -7.5, 7.5), pass: passing && !!prev });
    passing = false;
  }
  function capture(state) {
    if (settled) return;
    if (state.phase === "lastLookResult" || state.lastEvent?.id > eventId) {
      defense = state.players.filter((p) => p.team === 1).map(({ x, z }) => ({ x, z }));
    }
    if (state.lastEvent?.id > eventId) {
      for (const event of state.events) {
        if (event.id <= eventId) continue;
        eventId = event.id;
        if (event.type === "shot" && event.team === 0) {
          add(...event.spot, true);
          settled = true;
          return;
        }
        if (event.type === "pass" && event.team === 0) {
          const from = state.players.find((p) => p.id === event.playerId);
          if (from) add(from.x, from.z, true);
          passing = true;
        }
        if (event.type === "steal" && event.team === 1) {
          if (passing) add(state.ball.x, state.ball.z, true);
          settled = true;
          return;
        }
      }
    }
    const carrier = state.players.find((p) => p.id === state.ball.holder);
    if (carrier?.team === 0) add(carrier.x, carrier.z);
  }
  return { capture, points: () => simplify(samples), get defense() { return defense; } };
}

function earned(result) {
  if (!result.won) return [];
  const awards = [result.points === 3 ? "Three" : "Inside"];
  if (result.assisted) awards.push("Playmaker");
  if (result.secondsLeft <= 1) awards.push("Buzzer beater");
  return awards;
}

function dayStats(entry) {
  const { attempts, wins, firstWin } = entry ?? {};
  if (Number.isSafeInteger(attempts) && attempts > 0 && Number.isSafeInteger(wins) &&
      wins >= 0 && wins <= attempts &&
      (wins === 0 ? firstWin === null :
        Number.isSafeInteger(firstWin) && firstWin > 0 && firstWin <= attempts - wins + 1)) {
    const badges = wins && Array.isArray(entry.styles) ? entry.styles : [];
    return { attempts, wins, firstWin, styles: styles.filter((s) => badges.includes(s)) };
  }
  return { attempts: 0, wins: 0, firstWin: null, styles: [] };
}

// One small local book per profile. Keep the latest month of dated editions
// and a slot for an older shared edition so replaying it cannot erase this week.
export function createLookBook(storage) {
  const pending = new Map();
  function load(key) {
    try {
      const data = pending.get(key) ?? JSON.parse(storage?.getItem(key) || "{}");
      if (data && typeof data === "object" && !Array.isArray(data)) return data;
    } catch {
      // Storage is optional, including in private tabs.
    }
    return {};
  }
  function summary(book, day) {
    if (!validDay(day)) throw new RangeError("Choose a Last Look date.");
    const days = Array.from({ length: 7 }, (_, i) => {
      const date = new Date(Date.parse(day) - (6 - i) * DAY);
      const dateKey = date.toISOString().slice(0, 10);
      const { attempts, wins } = dayStats(book[dateKey]);
      return { dateKey, day: weekdays[date.getUTCDay()], attempts, wins };
    });
    return { ...dayStats(book[day]), days };
  }
  const keyFor = (owner) => "rimwake.last-look.v1." + owner;
  function read(owner, day) {
    return summary(load(keyFor(owner)), day);
  }
  function record({ owner, fixture, result }) {
    const day = fixture.dateKey;
    if (!validDay(day) || typeof result?.won !== "boolean")
      throw new RangeError("Finish a dated Last Look first.");
    const key = keyFor(owner), book = load(key);
    const entry = dayStats(book[day]);
    entry.attempts++;
    if (result.won) {
      entry.wins++;
      entry.firstWin ??= entry.attempts;
      entry.styles = [...new Set([...entry.styles, ...earned(result)])];
    }
    const recent = Object.keys(book).filter((d) => validDay(d) && d !== day).sort().slice(-30);
    const next = Object.fromEntries(recent.map((d) => [d, dayStats(book[d])]));
    next[day] = entry;
    try {
      storage.setItem(key, JSON.stringify(next));
      pending.delete(key);
    } catch {
      pending.set(key, next);
    }
    return summary(next, day);
  }
  return { read, record };
}

// One eighth of a metre per step. The high bit of the second byte means
// this segment was a pass. No profile ID, name or device data is exported.
function pack(points) {
  let bytes = "";
  for (const { x, z, pass } of points) {
    bytes += String.fromCharCode(Math.round((x + 14) * 8), Math.round((z + 7.5) * 8) | (pass ? 128 : 0));
  }
  return btoa(bytes).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

function unpack(value) {
  const points = [];
  let bytes;
  try {
    bytes = atob(value.replaceAll("-", "+").replaceAll("_", "/"));
  } catch {
    return null;
  }
  if (bytes.length % 2 || bytes.length > 2 * MAX_POINTS) return null;
  for (let i = 0; i < bytes.length; i += 2) {
    const x = bytes.charCodeAt(i) / 8 - 14;
    const z = (bytes.charCodeAt(i + 1) & 127) / 8 - 7.5;
    const pass = bytes.charCodeAt(i + 1) >= 128;
    if (x > 14 || z > 7.5 || (!i && pass)) return null;
    points.push({ x, z, pass });
  }
  return pack(points) === value ? points : null;
}

const reasonCodes = { miss: "m", clock: "c", block: "b", turnover: "t" };
const reasons = { m: "miss", c: "clock", b: "block", t: "turnover" };
function releaseTime(result) {
  return result.secondsLeft.toFixed(2) + "s";
}

function route(fixture, trace) {
  const [x, z] = fixture.start.formation.offense[0];
  const path = trace.points();
  return path.length ? path : [{ x, z, pass: false }];
}

export function lookSlip({ fixture, result, trace, history, url }) {
  let address = new URL(url);
  if (!["http:", "https:"].includes(address.protocol) ||
      ["localhost", "127.0.0.1", "[::1]", "0.0.0.0"].includes(address.hostname))
    address = new URL("https://rimwake.adivsanklapur.workers.dev/play");
  address.username = address.password = address.hash = address.search = "";
  const outcome = result.points || reasonCodes[result.reason];
  const ticks = Math.round(result.secondsLeft * 100);
  address.searchParams.set("mode", "last-look");
  address.searchParams.set("day", fixture.dateKey);
  address.searchParams.set("play", outcome + "." + ticks + "." + pack(route(fixture, trace)));
  const title = "Rimwake · Last Look" +
    (fixture.number > 0 ? " #" + String(fixture.number).padStart(3, "0") : " · " + fixture.dateKey);
  const task = "Down " + (fixture.need - 1) + ". " + fixture.start.seconds + " seconds. One possession.";
  const finish = !result.won ? "I came up short. Can you win it?" :
    history.firstWin === history.attempts
      ? "Won on try " + history.attempts + " with " + releaseTime(result) + " left."
      : "First win on try " + history.firstWin + ". This shot left " + releaseTime(result) + ".";
  return { title, text: title + "\n" + task + "\n" + finish, url: address.href };
}

// A route is only a visual comparison. It never counts toward either
// player's local history, awards or any server-side competition.
export function readLookTarget(params) {
  if (!params || ["mode", "day", "play"].some((key) => params.getAll(key).length !== 1) ||
      params.get("mode") !== "last-look") return null;
  const day = params.get("day");
  if (!validDay(day)) return null;
  const match = /^([23mcbt])\.(0|[1-9]\d{0,2})\.([A-Za-z0-9_-]{3,64})$/.exec(params.get("play"));
  if (!match) return null;
  const [, code, clock, packed] = match;
  const fixture = lastLookFixture(day);
  const secondsLeft = Number(clock) / 100;
  if (secondsLeft > fixture.start.seconds || (code === "c" && secondsLeft !== 0)) return null;
  const path = unpack(packed);
  if (!path?.length) return null;
  const [x, z] = fixture.start.formation.offense[0];
  if (Math.hypot(path[0].x - x, path[0].z - z) > 0.1) return null;
  const points = Number(code) || 0;
  // A point can move by up to 8.84 cm after quantization on both axes.
  const last = path.at(-1);
  const beyond = Math.max(Math.hypot(last.x - 12.4, last.z) - 6.75, Math.abs(last.z) - 6.6);
  if ((points === 2 && beyond > 0.1) || (points === 3 && beyond < -0.1)) return null;
  const won = points >= fixture.need;
  const reason = points ? (won ? "score" : "short") : reasons[code];
  return { dateKey: day, points, won, reason, secondsLeft, path };
}

function pitch(full) {
  // Coordinates match the engine's court in metres. Expand the frame only if
  // a player actually takes the ball back across half court.
  const half = `
    <path d="M0 -7.5H14V7.5H0Z M14 -6.6H10.98A6.75 6.75 0 0 0 10.98 6.6H14"/>
    <path fill="currentColor" fill-opacity=".14" d="M14 -2.45H8.2V2.45H14"/>
    <path d="M8.2 -1.8A1.8 1.8 0 0 0 8.2 1.8 M12.4 -1.25A1.25 1.25 0 0 0 12.4 1.25"/>
    <path stroke-dasharray=".45 .3" d="M8.2 -1.8A1.8 1.8 0 0 1 8.2 1.8"/>
    <path stroke-width=".16" d="M9 -2.45v-.28M10 -2.45v-.28M11 -2.45v-.28M9 2.45v.28M10 2.45v.28M11 2.45v.28"/>
    <path stroke="#fff6e3" stroke-width=".19" d="M12.94 -.92V.92"/>
    <circle stroke="#fff6e3" stroke-width=".14" cx="12.4" cy="0" r=".32"/>`;
  return `<g fill="none" stroke="currentColor" stroke-width=".095" color="#7487c4">
    <circle cx="0" cy="0" r="1.8"/>${half}
    ${full ? '<g transform="scale(-1 1)">' + half + '</g>' : ""}
  </g>`;
}

function plot(path, result, friend = false) {
  const start = path[0], end = path.at(-1);
  const shot = !["clock", "turnover"].includes(result.reason);
  const line = path.map((p) => p.x.toFixed(2) + "," + p.z.toFixed(2)).join(" ");
  const passes = path.map((p, i) => p.pass ?
    `<line x1="${path[i-1].x}" y1="${path[i-1].z}" x2="${p.x}" y2="${p.z}"/>` : "").join("");
  const marker = friend
    ? '<path fill="#17254d" stroke-width=".22" d="M0 -1.05L1.05 0 0 1.05 -1.05 0Z"/>'
    : `<g transform="rotate(-27)">
        <circle r=".7" fill="currentColor" stroke="#11162f" stroke-width=".13"/>
        <path stroke="#11162f" stroke-width=".085"
          d="M-.68 0H.68 M0 -.68V.68M-.48 -.48Q-.13 0 -.48 .48 M.48 -.48Q.13 0 .48 .48"/>
      </g>`;
  return `<g class="ticketRoute${friend ? " ticketGuest" : ""}" fill="none" stroke="currentColor">
    <polyline class="ticketTrail" points="${line}" pathLength="1" stroke-linejoin="round" stroke-width=".32"/>
    <g class="ticketCatch" stroke="#17254d" stroke-width=".35" stroke-dasharray=".24 .35">${passes}</g>
    <circle fill="#17254d" stroke-width=".2" cx="${start.x}" cy="${start.z}" r=".32"/>
    ${shot ? `<line class="ticketAim" x1="${end.x}" y1="${end.z}" x2="12.4" y2="0" stroke-width=".16" stroke-dasharray=".32 .22"/>` : ""}
    <g transform="translate(${end.x} ${end.z})"><g class="ticketBall">${marker}</g></g>
    ${result.points ? '<circle class="ticketMake" cx="12.4" cy="0" r=".72" stroke-width=".14"/>' : ""}
  </g>`;
}

function outcome(result) {
  if (result.points) return "+" + result.points;
  return { block: "Block", clock: "Time", miss: "Miss", turnover: "Lost" }[result.reason];
}

function comparison(result, player) {
  const time = ["clock", "turnover"].includes(result.reason) ? "No shot" : releaseTime(result) + " left";
  return `<div class="ticketCompare"><span>${player}</span>
    <strong>${outcome(result)}</strong><small>${time}</small></div>`;
}

function stats(result, guest) {
  if (guest) return comparison(result, "You") + comparison(guest, "Friend");
  const shot = Number.isFinite(result.range);
  const distance = shot ? Math.round(result.range / 0.3048) + " ft" : "—";
  return `<div><span>Range</span><strong>${distance}</strong></div>
    <div><span>${shot ? "At release" : "Time left"}</span><strong>${releaseTime(result)}</strong></div>
    <div><span>Passes</span><strong>${result.passes}</strong></div>`;
}

const goals = {
  "Inside": "Win with a two",
  "Three": "Hit a three",
  "Playmaker": "Win off an assist",
  "Buzzer beater": "Win with 1s or less",
};

function progress(history, need) {
  const options = styles.filter((key) => key !== "Inside" || need === 2);
  const next = history.wins && !history.styles.includes("Playmaker")
    ? "Playmaker" : options.find((key) => !history.styles.includes(key));
  const marks = options.map((key) => {
    const have = history.styles.includes(key);
    return `<li class="${have ? "ticketEarned" : ""}" aria-label="${key}, ${have ? "earned" : "unearned"}">
      <i aria-hidden="true">${have ? "✓" : "○"}</i>${key}</li>`;
  }).join("");
  const goal = !history.wins ? (need === 2 ? "Win with any basket" : "Win with a three") :
    next ? "Next · " + goals[next] : "All styles earned";
  const days = history.days.map(({ dateKey, day, wins, attempts }) => {
    const label = wins ? "won" : attempts ? "played" : "unplayed";
    return `<li class="ticketDay ${label}" aria-label="${dateKey}, ${label}">
      ${day}<b aria-hidden="true">${wins ? "✓" : attempts ? "●" : "–"}</b></li>`;
  }).join("");
  const wins = history.days.filter((d) => d.wins).length;
  return `<div class="ticketGoals">
      <div><span>Styles</span><strong>${goal}</strong></div>
      <ul>${marks}</ul>
    </div>
    <div class="ticketWeek"><div><span>Last 7</span><strong>${wins} / 7</strong></div>
      <ol aria-label="Last seven challenges">${days}</ol></div>`;
}

export function mountLookTicket(root, { fixture, result, trace, history, target }) {
  const path = route(fixture, trace);
  const guest = target?.dateKey === fixture.dateKey && history.attempts ? target : null;
  const full = [...path, ...(guest?.path ?? [])].some((p) => p.x < -2.4);
  const chart = full ? "-15.5 -9 31 18" : "-3.7 -8.7 19.3 17.4";
  const defense = trace.defense.map(({ x, z }) =>
    `<path transform="translate(${x} ${z})" d="M-.23 -.23L.23 .23M-.23 .23L.23 -.23"/>`).join("");
  const alt = (guest
    ? "Your play in orange. Your friend’s in blue."
    : "Your route to the basket. The ball marks your last spot.") +
    " Dashed lines mark passes. Crosses mark your defenders.";
  root.innerHTML = `<section class="lookTicket" aria-label="Last Look play diagram">
      <div class="ticketPlay">
        <svg role="img" aria-label="${alt}" viewBox="${chart}" xmlns="http://www.w3.org/2000/svg">
          ${pitch(full)}
          <g stroke="#c7d2fc" stroke-width=".16" stroke-linecap="round">${defense}</g>
          ${guest ? plot(guest.path, guest, true) : ""}${plot(path, result)}
        </svg>
        <div class="ticketStats">${stats(result, guest)}</div>
      </div>
      ${progress(history, fixture.need)}
    </section>`;
}
