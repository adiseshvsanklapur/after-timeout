import test from "node:test";
import assert from "node:assert/strict";
import { dailyDoubleMarkup, recordDailyDouble } from "../src/daily-double.js";
import { createHeatStore, heatRun } from "../src/heat-check.js";
import { createAttendance } from "../src/score-slip.js";

const noon = Date.parse("2026-12-17T12:00Z");
const day = 86400000;
const asDay = ms => new Date(ms).toISOString().slice(0, 10);
const shots = trace => ({ recent: [...trace].map(mark => ({ made: mark === "o" })) });
function finish(attendance, startedAt, overrides) {
  return recordDailyDouble({
    attendance, startedAt, finishedAt: startedAt + 60000, id: "one", ...overrides,
  });
}
function daily(attendance, startedAt, overrides) {
  return finish(attendance, startedAt, {
    fixture: { type: "daily", dateKey: asDay(startedAt) },
    participated: true, state: { phase: "final", score: [82, 81] }, ...overrides,
  });
}
function rooftop(attendance, startedAt, trace, overrides) {
  return finish(attendance, startedAt, {
    heat: createHeatStore(null).record("one", shots(trace)), ...overrides,
  });
}

test("a win and three makes in one finished run count once, in either order", () => {
  const log = createAttendance(null);
  for (const trace of ["oxxx", "ooxxx", "ooxxx"]) {
    assert.equal(rooftop(log, noon, trace).heat, false);
  }
  assert.equal(finish(log, noon, { heat: { run: heatRun(shots("ooo")) } }), null);
  const run = rooftop(log, noon, "xoxoox");
  assert.deepEqual(run, { heat: true, comeback: false, days: 0, next: "startToday" });
  assert.match(dailyDoubleMarkup(run), /data-act="startToday"/);
  const result = daily(log, noon);
  assert.deepEqual(result, { heat: true, comeback: true, days: 1, next: "heat" });
  assert.equal(rooftop(log, noon, "xxx").days, 1);
  assert.equal(daily(log, noon).days, 1);
  const html = dailyDoubleMarkup(result);
  assert.match(html, /Daily Double 2\/2/);
  assert.match(html, /1 of last 7 days/);
  assert.match(html, /data-act="heat"/);
  assert.equal(daily(log, noon + day).days, 1);
  assert.equal(rooftop(log, noon + day, "oooooo").days, 2);
});

test("only a played daily win counts, regardless of the optional star or past Heat Check best", () => {
  const log = createAttendance(null);
  assert.equal(daily(log, noon, { state: { phase: "live", score: [82, 81] } }), null);
  assert.equal(daily(log, noon, { fixture: { type: "quick", dateKey: asDay(noon) } }), null);
  assert.equal(daily(log, noon, { participated: false }).comeback, false);
  for (const score of [[80, 81], [81, 81]]) {
    assert.equal(daily(log, noon, { state: { phase: "final", score } }).comeback, false);
  }
  const store = createHeatStore(null);
  store.record("one", shots("oooooo"));
  const heat = store.record("one", shots("ooxxx"));
  assert.equal(finish(log, noon, { heat }).heat, false);
  assert.equal(daily(log, noon).comeback, true);
  for (const key of ["one", "comeback.one"]) {
    assert.ok(log.week(key, asDay(noon)).every(entry => !entry.played));
  }
});

test("rolling totals intersect both goals by date and stay with the profile across reloads", () => {
  const data = new Map();
  const storage = { setItem: (k, v) => data.set(k, v), getItem: k => data.get(k) };
  const log = createAttendance(storage);
  for (let i = 0; i < 8; i++) {
    if (i !== 2) daily(log, noon + i * day);
    if (i !== 3) rooftop(log, noon + i * day, "oooxxx");
  }
  const restored = createAttendance(storage);
  assert.equal(rooftop(restored, noon + 7 * day, "xxx").days, 5);
  assert.equal(daily(restored, noon + 7 * day, { id: "two" }).days, 0);
  assert.equal(daily(restored, noon + 8 * day).days, 4);
});

test("archived games are excluded and midnight grace credits only the day of tipoff", () => {
  const log = createAttendance(null);
  const midnight = Date.parse("2026-12-18T00:00Z");
  const old = daily(log, midnight, { fixture: { type: "daily", dateKey: asDay(noon) } });
  assert.equal(old, null);
  assert.equal(dailyDoubleMarkup(old), "");
  assert.equal(rooftop(log, noon, "oooxxx").days, 0);
  assert.equal(daily(log, midnight - 10000), null);
  assert.deepEqual(rooftop(log, midnight, "xxx"), {
    comeback: false, heat: false, days: 1, next: "startToday",
  });
  daily(log, midnight);
  const end = midnight + day;
  assert.equal(rooftop(log, end - 10000, "oooxxx", { finishedAt: end + 3600000 }), null);
  assert.equal(daily(log, end).days, 1);
});
