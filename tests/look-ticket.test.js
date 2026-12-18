import test from "node:test";
import assert from "node:assert/strict";
import { shotCenter } from "../src/engine.js";
import { createLastLook, lastLookFixture } from "../src/last-look.js";
import {
  createLookBook,
  createLookTrace,
  lookSlip,
  mountLookTicket,
  readLookTarget,
} from "../src/look-ticket.js";

const date = (i = 0) => new Date(Date.UTC(2026, 11, 18 + i)).toISOString().slice(0, 10);
const fixture = lastLookFixture(date());
const owner = "my-private-id";
const url = "https://me:pw@rimwake.example/game/?old=private#address";
const miss = { won: false, points: 0, reason: "miss", secondsLeft: 3.5 };
const win = { won: true, points: 3, reason: "score", secondsLeft: 1.01 };
function memory() {
  const entries = new Map();
  return {
    entries,
    getItem: (key) => entries.get(key),
    setItem: (key, value) => entries.set(key, value),
  };
}

test("the book preserves first wins, grants styles only for wins and counts seven UTC days", () => {
  const store = memory(), book = createLookBook(store);
  const attempt = (result) => book.record({ owner, fixture, result });
  const blank = book.read(owner, date());
  assert.equal(blank.firstWin, null);
  assert.equal(blank.attempts, 0);
  assert.deepEqual(blank.days.map((d) => d.day), ["Sat", "Sun", "Mon", "Tue", "Wed", "Thu", "Fri"]);
  assert.deepEqual(attempt({ ...miss, points: 2, assisted: true, reason: "short", secondsLeft: 0 }).styles, []);
  assert.deepEqual(attempt(win).styles, ["Three"]);
  attempt({ ...win, assisted: true, secondsLeft: 1 });
  attempt(win);
  const after = createLookBook(store).read(owner, date());
  assert.equal(after.firstWin, 2);
  assert.equal(after.attempts, 4);
  assert.equal(after.wins, 3);
  assert.deepEqual(after.styles, ["Three", "Playmaker", "Buzzer beater"]);
  assert.deepEqual(book.read("other", date()), blank);
  assert.equal(book.read(owner, date(6)).days[0].wins, 3);
  assert.ok(book.read(owner, date(7)).days.every((d) => d.wins === 0));
  const two = book.record({ owner, fixture: lastLookFixture(date(1)), result: { ...win, points: 2 } });
  assert.deepEqual(two.styles, ["Inside"]);
  assert.equal(two.firstWin, 1);
});

test("storage failures, invalid saves and old challenges leave recent progress usable", () => {
  const store = memory();
  const book = createLookBook(store);
  for (let i = 0; i < 70; i++) book.record({ owner, fixture: lastLookFixture(date(i)), result: win });
  book.record({ owner, fixture, result: miss });
  assert.equal(book.read(owner, date()).attempts, 1);
  assert.ok(book.read(owner, date(69)).days.every((d) => d.wins === 1));
  const [[key, records]] = store.entries;
  assert.equal(Object.keys(JSON.parse(records)).length, 31);
  store.setItem(key, "bad-json");
  assert.equal(book.read(owner, date()).attempts, 0);
  store.setItem(key, JSON.stringify({ [date()]: { attempts: 5, wins: 6, styles: ["Three"] } }));
  assert.deepEqual(book.read(owner, date()).styles, []);
  store.getItem = store.setItem = () => { throw new Error("Private browsing"); };
  book.record({ owner, fixture, result: miss });
  assert.equal(book.record({ owner, fixture, result: win }).firstWin, 2);
  assert.equal(book.read(owner, date()).wins, 1);
  assert.throws(() => book.record({ owner, fixture, result: null }));
  assert.throws(() => book.read(owner, "2026-02-30"));
});

function shootAndPass() {
  const fixture = lastLookFixture(date(2));
  const game = createLastLook(fixture);
  const trace = createLookTrace();
  const tick = (input) => trace.capture(game.update(1 / 60, input));
  trace.capture(game.state);
  tick({ pass: true });
  for (let n = 0; n < 40 && !game.state.ball.holder; n++) tick();
  const p = game.state.players.find((player) => player.id === game.state.ball.holder);
  const input = { aim: shotCenter(p), power: 0.638, kind: "jump" };
  for (let i = 0; i < 30; i++) tick({ pullShot: { ...input, phase: "aim" } });
  tick({ pullShot: { ...input, phase: "release" } });
  const path = trace.points();
  for (let i = 0; i < 120 && !game.result; i++) tick();
  const { state, result } = game;
  assert.equal(result.won, true);
  assert.equal(result.passes, 1);
  assert.deepEqual(trace.points(), path, "the shot flight never moves the release spot");
  const history = createLookBook(null).record({ owner, fixture, result });
  return { fixture, state, result, history, trace, url };
}

test("a real catch-and-shoot keeps the correct pass endpoints and anonymous route in a link", () => {
  const payload = shootAndPass();
  const route = payload.trace.points();
  const { spot } = payload.state.events.find((e) => e.type === "shot");
  assert.deepEqual([route.at(-1).x, route.at(-1).z], spot);
  assert.equal(route.filter((p) => p.pass).length, 1);
  const slip = lookSlip(payload);
  assert.doesNotMatch(JSON.stringify(slip), /private|address|pw|Playmaker/);
  const address = new URL(slip.url);
  assert.equal(address.pathname, "/game/");
  assert.deepEqual([...address.searchParams.keys()], ["mode", "day", "play"]);
  const target = readLookTarget(address.searchParams);
  assert.equal(target.dateKey, date(2));
  assert.equal(target.won, true);
  assert.equal(target.reason, "score");
  assert.equal(target.points, 3);
  assert.ok(Math.abs(target.secondsLeft - payload.result.secondsLeft) <= 0.0051);
  assert.equal(target.path.length, route.length);
  target.path.forEach((p, i) => {
    assert.equal(p.pass, route[i].pass);
    assert.ok(Math.hypot(p.x - route[i].x, p.z - route[i].z) < 0.09);
  });
  for (const url of ["file:///some/desktop.html", "http://127.0.0.1:8000/", "http://localhost:8000/"])
    assert.match(lookSlip({ ...payload, url }).url, /^https:\/\/rimwake\.adivsanklapur\.workers\.dev\/play\?/);
});

test("every non-winner can also issue a challenge with a valid target", () => {
  const fixture = lastLookFixture(date(2));
  const trace = createLookTrace();
  trace.capture(createLastLook(fixture).state);
  for (const reason of ["short", "miss", "turnover", "block", "clock"]) {
    const result = { ...miss, reason, points: reason === "short" ? 2 : 0, secondsLeft: 0 };
    const history = createLookBook(null).record({ owner, fixture, result });
    const share = lookSlip({ fixture, result, trace, history, url });
    const target = readLookTarget(new URL(share.url).searchParams);
    assert.equal(target.reason, reason);
    assert.equal(target.won, false);
    assert.equal(target.path.length, 1);
  }
});

test("duplicate params, wrong date, impossible clock and malformed routes are rejected", () => {
  const source = new URL(lookSlip(shootAndPass()).url).searchParams;
  for (const name of ["mode", "day", "play"]) {
    const params = new URLSearchParams(source);
    params.append(name, source.get(name));
    assert.equal(readLookTarget(params), null);
    params.delete(name);
    assert.equal(readLookTarget(params), null);
  }
  const path = source.get("play").split(".")[2];
  for (const [name, value] of [
    ["mode", "comeback"], ["day", date(3)], ["day", "2026-02-31"], ["day", ""],
    ["play", "3.801." + path], ["play", "c.1." + path], ["play", "2.1." + path],
    ["play", "3.0." + "a".repeat(65)],
    ["play", "x.1." + path], ["play", "2.5.__8"], ["play", "2.5.aaaaa"], ["play", "<script>"],
  ]) {
    const params = new URLSearchParams(source);
    params.set(name, value);
    assert.equal(readLookTarget(params), null, name + "=" + value);
  }
});

test("long dribbles remain bounded and keep the first and last spots", () => {
  const trace = createLookTrace();
  const { state } = createLastLook(fixture);
  const player = state.players[0];
  trace.capture(state);
  for (let i = 0; i < 480; i++) {
    player.x = 5.2 + i / 90;
    player.z = Math.sin(i / 8) * 3;
    trace.capture(state);
  }
  const route = trace.points();
  assert.ok(route.length <= 24 && route.length > 2);
  assert.equal(route[0].x, 5.2);
  assert.ok(Math.abs(route.at(-1).x - player.x) < 0.15);
  const slip = lookSlip({ fixture, result: miss, trace, history: { attempts: 1 }, url });
  const params = new URL(slip.url).searchParams;
  assert.ok(params.get("play").split(".")[2].length <= 64);
  assert.equal(readLookTarget(params).path.length, route.length);
});

test("only a played fixture reveals the other route, style goals stay achievable", () => {
  const payload = shootAndPass();
  const target = readLookTarget(new URL(lookSlip(payload).url).searchParams);
  const root = {};
  mountLookTicket(root, { ...payload, target, history: createLookBook(null).read(owner, date(2)) });
  assert.doesNotMatch(root.innerHTML, /ticketGuest/);
  mountLookTicket(root, { ...payload, target });
  assert.match(root.innerHTML, /ticketGuest/);
  assert.match(root.innerHTML, /Win with 1s or less/);
  assert.doesNotMatch(root.innerHTML, /Inside|undefined|NaN/);
  assert.equal((root.innerHTML.match(/class="ticketDay /g) ?? []).length, 7);
  mountLookTicket(root, { ...payload, target: { ...target, dateKey: date(1) } });
  assert.doesNotMatch(root.innerHTML, /ticketGuest/);
});

test("warmups and calendar boundaries always share the selected UTC day, even on a later date", () => {
  const book = createLookBook(null);
  for (const day of [date(-6), date(-1), date(), "2026-12-31", "2027-01-01", "2028-02-29"]) {
    const fixture = lastLookFixture(day);
    const trace = createLookTrace();
    trace.capture(createLastLook(fixture).state);
    const history = book.record({ owner, fixture, result: miss });
    const slip = lookSlip({ fixture, trace, result: miss, history, url });
    const pick = readLookTarget(new URL(slip.url).searchParams);
    assert.equal(pick.dateKey, day);
    assert.equal(history.days.at(-1).dateKey, day);
    if (fixture.number <= 0) assert.equal(slip.title, "Rimwake · Last Look · " + day);
    else assert.equal(slip.title, "Rimwake · Last Look #" + String(fixture.number).padStart(3, "0"));
  }
  assert.equal(book.read(owner, "2027-01-01").days.at(-2).attempts, 1);
  assert.equal(book.read(owner, "2028-03-01").days.at(-2).attempts, 1);
});

test("step-backs survive route simplification and defenders freeze at release", () => {
  const trace = createLookTrace();
  const { state } = createLastLook(fixture);
  for (const x of [5.2, 5.8, 6.1, 6.3, 5.9, 5.7, 5.2]) {
    state.players[0].x = x;
    trace.capture(state);
  }
  assert.deepEqual(trace.points().map((p) => p.x), [5.2, 6.3, 5.2]);
  const shot = { id: 2, type: "shot", team: 0, spot: [5.2, 0] };
  state.events.push(shot);
  state.lastEvent = shot;
  trace.capture(state);
  const snapshot = structuredClone(trace.defense);
  state.players[5].x = 9;
  state.phase = "lastLookResult";
  trace.capture(state);
  assert.equal(snapshot.length, 5);
  assert.deepEqual(trace.defense, snapshot);
});
