import test from "node:test";
import assert from "node:assert/strict";
import { readChallengeTarget, compareFinish, inviteUrl, shareChallenge } from "../src/invite.js";

const base = "https://player.example/after-timeout/?clutch=2026-12-13&beat=77-79&utm_old=1#last";
const day = "2026-12-15";
const final = [83, 81];
const url = `https://player.example/after-timeout/?clutch=${day}&beat=83-81`;
test("a locally opened game shares a playable public challenge", () => {
  assert.equal(
    inviteUrl(day, "file:///some/local/game/index.html?mode=comeback", final),
    `https://adiseshvsanklapur.github.io/after-timeout/?clutch=${day}&beat=83-81`,
  );
});
test("a friend's final belongs to a fixed date and survives a project subpath", () => {
  assert.equal(inviteUrl(day, base, final), url);
  assert.deepEqual(readChallengeTarget(url, day), final);
  assert.equal(readChallengeTarget(url, "2026-12-16"), null);
  assert.equal(readChallengeTarget(url.replace(day, "today"), day), null);
  assert.equal(inviteUrl(day, base), `https://player.example/after-timeout/?clutch=${day}`);
});
test("invalid dates, an ambiguous query, and impossible or excessively large targets are ignored", () => {
  for (const score of [
    "999999-77",
    "74-74",
    "86-86",
    "72-80",
    "084-77",
    "88.5-88",
    "<img>",
    "77-80&beat=82-77",
  ]) {
    assert.equal(readChallengeTarget(url.replace("83-81", score), day), null);
  }
  assert.equal(readChallengeTarget(url + "&clutch=" + day, day), null);
  assert.equal(readChallengeTarget("bad url", day), null);
  assert.equal(readChallengeTarget(url.replace(day, "2026-02-30"), "2026-02-30"), null);
  assert.throws(() => inviteUrl(day, base, [75, 75]), RangeError);
});
test("equal margins tie even at different scores; a smaller loss can beat a larger one", () => {
  assert.deepEqual(compareFinish([96, 94], final), { difference: 0, outcome: "tied" });
  assert.deepEqual(compareFinish([80, 81], [74, 77]), { difference: 2, outcome: "beat" });
  assert.deepEqual(compareFinish([78, 79], final), { difference: -3, outcome: "behind" });
  assert.equal(compareFinish(final, null), null);
});
test("use system sharing with a date and target; cancelling never copies a link", async () => {
  const data = { dateKey: day, score: final, locationHref: base };
  let native;
  const success = await shareChallenge(data, {
    share(payload) {
      native = payload;
    },
  });
  assert.deepEqual(success, { status: "shared", url });
  assert.equal(native.url, url);
  assert.match(native.text, /83–81/);
  let copied = false;
  const abort = await shareChallenge(data, {
    share() {
      throw new DOMException("Cancelled", "AbortError");
    },
    clipboard: {
      writeText() {
        copied = true;
      },
    },
  });
  assert.equal(abort.status, "cancelled");
  assert.equal(copied, false);
});
test("share failures fall back to a copy or a link the player can select", async () => {
  const data = { dateKey: day, score: final, locationHref: base };
  let copied;
  const blocked = await shareChallenge(data, {
    share() {
      throw Error("Permission denied");
    },
    clipboard: {
      writeText(s) {
        copied = s;
      },
    },
  });
  assert.equal(blocked.status, "copied");
  assert.equal(copied, url);
  assert.deepEqual(await shareChallenge(data, {}), { status: "manual", url });
});
