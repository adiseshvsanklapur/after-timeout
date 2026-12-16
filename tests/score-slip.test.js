import test from "node:test";
import assert from "node:assert/strict";
import {
  createAttendance,
  dailySlip,
  dailyTarget,
  readSlipTarget,
  shareSlip,
} from "../src/score-slip.js";

const day = "2026-12-15",
  ms = Date.parse(day + "T12:00Z");
const shots = ["jump", "jump", "jump", "jump", "layup"].map((kind) => ({ kind, aim: 0, power: 0 }));
test("a daily slip contains the graded sequence and opens the identical dated course", () => {
  const slip = dailySlip(
    day,
    shots,
    "https://example.org/after-timeout/?session=private#friend=secret",
  );
  const url = new URL(slip.url);
  assert.equal(url.pathname, "/after-timeout/");
  assert.deepEqual([...url.searchParams.keys()], ["mode", "day", "score"]);
  assert.equal(url.hash, "");
  assert.match(slip.text, /○ ○ ○ ○ ○/);
  assert.deepEqual(readSlipTarget(url.searchParams, day), { day, makes: 0, precision: 0 });
  url.searchParams.set("score", "1-101");
  assert.equal(readSlipTarget(url.searchParams, day), null);
  url.searchParams.append("score", "1-90");
  assert.equal(readSlipTarget(url.searchParams, day), null);
  assert.throws(() => dailySlip("2026-02-31", shots, "https://example.org"));
  assert.match(dailySlip(day, shots, "file:///tmp/index.html").url, /^https:/);
});
test("new personal goals remain attainable through a perfect day", () => {
  assert.match(dailyTarget(null), /first/);
  assert.match(dailyTarget({ makes: 3, precision: 260 }), /4 of five/);
  assert.match(dailyTarget({ makes: 5, precision: 488 }), /500 precision/);
  assert.match(dailyTarget({ makes: 5, precision: 500 }), /Perfect/);
});
test("share supports the native sheet, cancellation, full text copying and manual fallback", async () => {
  const slip = dailySlip(day, shots, "https://example.org/");
  assert.equal(
    (await shareSlip(slip, { share: async (p) => assert.deepEqual(p, slip) })).status,
    "shared",
  );
  const e = new Error();
  e.name = "AbortError";
  assert.equal(
    (
      await shareSlip(slip, {
        share: async () => {
          throw e;
        },
      })
    ).status,
    "cancelled",
  );
  let copied;
  assert.equal(
    (
      await shareSlip(slip, {
        clipboard: {
          writeText: async (s) => {
            copied = s;
          },
        },
      })
    ).status,
    "copied",
  );
  assert.equal(copied, slip.text + "\n" + slip.url);
  assert.equal((await shareSlip(slip, {})).status, "manual");
});
test("recent play tracks the real owner and on-date activity, survives midnight and ignores archive replays", () => {
  const log = createAttendance(null);
  log.mark("a", day, ms, ms + 1000);
  log.mark("a", day, ms, ms + 2000);
  log.mark("a", "2026-12-12", ms, ms + 1000);
  log.mark("b", "2026-12-14", ms - 86400000, ms - 86399999);
  assert.deepEqual(
    log
      .week("a", day)
      .filter((x) => x.played)
      .map((x) => x.day),
    [day],
  );
  assert.equal(log.week("b", day).filter((x) => x.played).length, 1);
  const start = Date.parse("2026-12-16T23:59:45Z");
  log.mark("a", "2026-12-16", start, start + 30000);
  assert.equal(log.week("a", "2026-12-17").filter((x) => x.played).length, 2);
  assert.equal(
    log.week("a", "2026-12-25").some((x) => x.played),
    false,
  );
});
