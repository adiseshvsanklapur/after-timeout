import test from "node:test";
import assert from "node:assert/strict";
import { lastLookFixture } from "../src/last-look.js";
import { createLookBook, createLookTrace, lookSlip } from "../src/look-ticket.js";
import { edition, lookInvitation, lookPrompt, playbookRows, lookRecap, stakes } from "../src/playbook.js";

const today = "2026-12-18";
const fixture = lastLookFixture(today);
const open = search => lookInvitation(new URLSearchParams(search), today);

test("the launch archive contains seven different identifiable plays with exact date links", () => {
  const h = createLookBook(null).read("user", today);
  const rows = playbookRows(h);
  const days = Array.from(rows.matchAll(/<a href="\?mode=last-look&amp;day=([0-9-]+)" data-day="\1"/g), m => m[1]);
  assert.deepEqual(days, h.days.map(d => d.dateKey).reverse());
  assert.equal(new Set(days.map(d => lastLookFixture(d).title)).size, 7);
  assert.equal(edition(fixture), "#001");
  assert.equal(edition(lastLookFixture(days.at(-1))), "Warmup");
  assert.ok(days.every(d => open("mode=last-look&day=" + d).day === d));
  assert.equal((rows.match(/aria-current=/g) || []).length, 1);
});

test("only real published plays open from an invitation and only matching routes survive", () => {
  for (const arg of ["2026-12-19", "2026-12-11", "2026-02-30", "invalid", "2026-12-14&day=" + today]) {
    const route = open("mode=last-look&day=" + arg);
    assert.equal(route.day, today);
    assert.ok(route.warning);
    assert.equal(route.target, null);
  }
  const slip = lookSlip({ fixture, trace: createLookTrace(), result: { reason:"clock", points:0, secondsLeft:0 },
    history: { attempts:1, firstWin:null }, url:"https://example.org/" });
  const route = open(new URL(slip.url).search);
  assert.equal(route.target.reason, "clock");
  assert.equal(route.day, today);
  assert.equal(route.warning, "");
  assert.equal(open("mode=last-look&day=2026-12-13&play=bad").day, "2026-12-13");
  assert.equal(open("mode=last-look").warning, "");
});

test("goals respect the winning score and already-earned styles", () => {
  const two = lastLookFixture("2026-12-19");
  assert.equal(stakes(two), "Any basket wins");
  assert.match(stakes(fixture), /three/);
  assert.match(lookPrompt(fixture, {wins:0}), /Down 2/);
  const h = {wins:1,styles:["Three"]};
  assert.match(lookPrompt(fixture, h), /assist/);
  h.styles.push("Playmaker", "Buzzer beater");
  assert.match(lookPrompt(fixture, h), /All styles/);
  assert.match(lookPrompt(two, h), /inside/);
});

test("coaching distinguishes a made two, blocks, short pulls, and early and late releases", () => {
  const tip = (reason, shot) => lookRecap({won:false, reason}, shot)[1];
  assert.match(tip("short"), /ties/);
  assert.match(tip("block"), /pass/);
  assert.match(tip("miss", {release:"Short"}), /farther/);
  assert.match(tip("miss", {releaseMs:-27}), /27 ms early.*longer/);
  assert.match(tip("miss", {releaseMs:20}), /20 ms late.*sooner/);
  assert.match(tip("clock"), /before zero/);
});
