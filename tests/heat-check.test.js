import test from "node:test";
import assert from "node:assert/strict";
import {
  HEAT_COURSE, HEAT_PREFIX, compareHeat, createHeatStore, heatHint, heatLives, heatPace,
  heatRecap, heatRun, heatScore, heatSlip, heatTimeline, readHeatTarget,
} from "../src/heat-check.js";
import { createMatch, shotCenter, shotTiming, timedShotPower } from "../src/engine.js";
import { createShotLog, recordShot } from "../src/stat-sheet.js";

const logOf = trace => ({ recent: [...trace].map(mark => ({ made: mark === "o" })) });
const result = trace => heatRun(logOf(trace));
const storageOf = () => {
  const data = new Map();
  return { getItem: key => data.get(key), setItem: (key, value) => data.set(key, value) };
};

test("a six-station rooftop ladder keeps one shooter and level, and all six shots are attainable", () => {
  const log = createShotLog();
  const holds = [.434, .511, .376, .299, .208, .101];
  assert.deepEqual(HEAT_COURSE.map(spot => spot.feet), [16, 24, 30, 35, 41, 84]);
  for (const [i, spot] of HEAT_COURSE.entries()) {
    const match = createMatch(spot);
    const s = match.state;
    const player = s.players.find(p => p.id === s.practiceShooterId);
    assert.equal(player.name, "Nico Lin");
    assert.equal(spot.venue, "Rooftop");
    assert.equal(s.difficulty, "medium");
    assert.ok(!s.openCourt);
    assert.ok(!s.careerPerks);
    assert.equal(heatRun(log).makes, i);
    assert.ok(heatHint(spot, false) && heatHint(spot, true));
    const power = timedShotPower(holds[i], shotTiming(player));
    match.update(1 / 60, { pullShot: { phase: "release", power, aim: shotCenter(player) } });
    recordShot(log, s.lastEvent);
    assert.ok(log.pending);
    assert.equal(heatRun(log).makes, i);
    assert.equal(heatRun(log).done, false);
    for (let tick = 0; tick < 180 && s.phase !== "practiceResult"; tick++) match.update(1 / 60);
    recordShot(log, s.lastEvent);
    assert.equal(heatRun(log).makes, i + 1);
    assert.equal(heatRun(log).done, i === holds.length - 1);
  }
  assert.equal(heatRun(log).won, true);
  assert.equal(heatScore(heatRun(log)), "Perfect 6/6");
});

test("three settled misses end a run, including after a make and a duplicate rim event", () => {
  const log = createShotLog();
  const store = createHeatStore(storageOf());
  for (const [i, make] of [false, true, false, false].entries()) {
    const shot = createMatch(HEAT_COURSE[log.fgm]);
    const player = shot.state.players[0];
    shot.update(1 / 60, { pullShot: { phase: "release", power: make ? .55 : .04, aim: shotCenter(player) } });
    recordShot(log, shot.state.lastEvent);
    assert.equal(store.record("one", log), null);
    assert.equal(heatRun(log).done, false);
    for (let tick = 0; tick < 180 && shot.state.phase !== "practiceResult"; tick++) shot.update(1 / 60);
    recordShot(log, shot.state.lastEvent);
    recordShot(log, shot.state.lastEvent);
    assert.equal(log.fga, i + 1);
    assert.equal(heatRun(log).done, i === 3);
  }
  assert.equal(heatLives(result("xox")), "Last life");
  assert.equal(store.record("one", log).run.trace, "xoxx");
  assert.equal(heatRun(log).lives, 0);
  assert.equal(heatRun(log).won, false);
  assert.equal(heatRun(createShotLog()).lives, 3);
});

test("a best belongs to its profile and survives a reload, with fewer misses breaking cleared-course ties", () => {
  const storage = storageOf();
  storage.setItem(HEAT_PREFIX + "one", "oxxxo");
  const store = createHeatStore(storage);
  assert.equal(store.best("one"), null);
  assert.equal(store.record("one", logOf("ox")), null);
  assert.equal(store.best("one"), null);
  assert.equal(store.record("one", logOf("xxx")).improved, true);
  assert.equal(store.record("one", logOf("xooooxx")).improved, true);
  assert.equal(store.record("one", logOf("oooooxxx")).improved, true);
  assert.equal(store.record("one", logOf("xoooooxx")).improved, false);
  assert.equal(store.record("one", logOf("xoooxooo")).improved, true);
  assert.equal(store.record("one", logOf("oooooxo")).improved, true);
  assert.equal(store.record("one", logOf("oxooooo")).improved, false);
  assert.equal(store.best("one").trace, "oooooxo");
  assert.equal(store.record("one", logOf("oooooo")).improved, true);
  assert.equal(store.record("one", logOf("xxx")).improved, false);
  assert.equal(createHeatStore(storage).best("one").trace, "oooooo");
  assert.equal(store.best("two"), null);
  const session = createHeatStore(null);
  assert.equal(session.record("two", logOf("ooxxx")).persisted, false);
  assert.equal(session.best("two").makes, 2);
});

test("a self-reported challenge carries only a finished course and handles ties explicitly", () => {
  const run = result("xoooxx");
  const slip = heatSlip(run, "https://example.org/rimwake/?difficulty=easy&unused=123#friend=something");
  assert.equal(slip.url, "https://example.org/rimwake/?mode=heat&beat=1-xoooxx");
  assert.match(slip.text, /× ● ● ● × ×/);
  assert.match(slip.text, /Self-reported/);
  const target = readHeatTarget(new URL(slip.url).searchParams);
  assert.deepEqual(target, run);
  assert.equal(compareHeat(result("oooxxx"), target), 0);
  assert.equal(compareHeat(result("ooooxxx"), target), 1);
  assert.equal(compareHeat(result("ooxxx"), target), -1);
  assert.equal(compareHeat(result("oooooo"), result("xoooooo")), 1);
  const perfect = heatSlip(result("oooooo"), "file:///Downloads/game/index.html");
  assert.match(perfect.text, /match a perfect six/);
  const winner = result("oooooo");
  assert.match(heatRecap({ run: winner, best: winner, improved: true, persisted: true }), /data-finish="perfect"/);
  assert.equal(perfect.url, "https://rimwake.adivsanklapur.workers.dev/?mode=heat&beat=1-oooooo");
  assert.throws(() => heatSlip(result("oox"), "https://example.org"), RangeError);
  const recap = heatRecap({ run, improved: true, best: run, persisted: true }, target);
  assert.match(recap, /<h1>Tie game<\/h1>/);
  assert.match(recap, /New best/);
  assert.match(recap, /heatRetry/);
  assert.match(recap, /heatShare/);
  assert.equal((recap.match(/scope="row"/g) ?? []).length, 6);
  const solo = heatRecap({ run, improved: false, best: run, persisted: true }, null);
  assert.equal((solo.match(/<li /g) ?? []).length, 6);
  assert.doesNotMatch(solo, /heatDuel/);
});

test("same-attempt comparisons reveal only the shots reached, stop at a friend's finish and show the final outcome", () => {
  const target = result("oxoxx");
  assert.equal(heatPace(result(""), target), "");
  assert.equal(heatPace(result("o"), null), "");
  assert.equal(heatPace(result("x"), target), "Friend hit · Down 1");
  assert.equal(heatPace(result("o"), target), "Friend hit · Even");
  assert.equal(heatPace(result("oo"), target), "Friend missed · Up 1");
  assert.equal(heatPace(result("oo"), result("oxooooo")), "Friend missed · Up 1");
  assert.equal(heatPace(result("oooxxo"), target), "Friend finished · Up 2");
  assert.equal(heatPace(result("oxoxx"), target), "Tie game");
  assert.equal(heatPace(result("xxx"), target), "Friend wins");
  assert.equal(heatPace(result("oooxxx"), target), "You win");
  assert.equal(heatPace(result("xoooooo"), result("oooooo")), "Friend wins");
});

test("matched attempts use independent distances and a dash once a player finishes", () => {
  const run = result("xoooxx");
  const friend = result("xxx");
  assert.deepEqual(heatTimeline(run), [
    { made: false, feet: 16 }, { made: true, feet: 16 }, { made: true, feet: 24 },
    { made: true, feet: 30 }, { made: false, feet: 35 }, { made: false, feet: 35 },
  ]);
  assert.deepEqual(heatTimeline(friend).map(shot => shot.feet), [16, 16, 16]);
  const recap = heatRecap({ run, improved: true, best: run, persisted: true }, friend);
  assert.match(recap, /<h1>You win<\/h1>/);
  assert.match(recap, /class="heatWinner">You /);
  assert.equal((recap.match(/aria-label="No shot"/g) ?? []).length, 3);
  assert.match(recap, /scope="row">3<\/th>.*?24 ft<\/td>.*?16 ft<\/td>/);
  const clear = result("xoooooo");
  const lost = heatRecap({ run: clear, improved: true, best: clear, persisted: true }, result("oooooo"));
  assert.match(lost, /<h1>Friend wins<\/h1>/);
  assert.match(lost, /class="heatWinner">Friend /);
  assert.match(lost, /You · 1 miss .*Friend · 0 misses/);
});

test("challenge links reject partial courses, duplicate parameters, wrong editions and extra shots after completion", () => {
  for (const query of [
    "", "beat=1-xxx", "mode=heat", "mode=heat&mode=heat&beat=1-xxx",
    "mode=heat&beat=1-xxx&beat=1-xxx", "mode=heat&beat=2-xxx", "mode=heat&beat=1-x",
    "mode=heat&beat=1-xxxo", "mode=heat&beat=1-oooooox", "mode=heat&beat=1-oooxxxo",
    "mode=heat&beat=1-XXXX", "mode=heat&beat=1-%3Cimg%3E", "mode=heat&beat=1-xxx%0A",
  ]) assert.equal(readHeatTarget(new URLSearchParams(query)), null, query);
});
