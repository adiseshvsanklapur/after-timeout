import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { canonicalFixtureId } from "../src/league-ids.js";
import {
  TEAMS,
  TRAINING_COST,
  FRANCHISE_SAVE_KEY,
  FRANCHISE_SAVE_KEYS,
  LEGACY_FRANCHISE_SAVE_KEY,
  createFranchise,
  nextFixture,
  seasonSchedule,
  getTeam,
  getStandings,
  rotatePlayer,
  trainPlayer,
  recordResult,
  startNextSeason,
  saveFranchise,
  replaceFranchise,
  deleteFranchise,
  loadFranchise,
} from "../src/franchise.js";

function memoryStorage() {
  const data = new Map();
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    removeItem: (key) => data.delete(key),
  };
}

function play(career, win) {
  const fixture = nextFixture(career);
  assert.ok(fixture);
  return recordResult(career, fixture.id, {
    homeScore: win ? 42 : 21,
    awayScore: win ? 21 : 42,
  });
}

function regularSeason(career, win) {
  for (let i = 0; i < 5; i++) career = play(career, win);
  return career;
}

test("distinct league identities, 42 ordered players, and bounded performance ratings", () => {
  assert.equal(TEAMS.length, 6);
  assert.deepEqual(
    TEAMS.map((team) => team.name),
    ["Backspin", "Crosscut", "Ripline", "Slipstream", "Highrail", "Upshift"],
  );
  assert.equal(new Set(TEAMS.map((team) => team.short)).size, 6);
  assert.equal(new Set(TEAMS.map((t) => t.id)).size, 6);
  const rosters = TEAMS.flatMap((team) => team.players);
  assert.equal(rosters.length, 42);
  assert.equal(new Set(rosters.map((p) => p.id)).size, 42);
  assert.equal(new Set(rosters.map((p) => p.name)).size, 42);
  for (const team of TEAMS) {
    assert.equal(team.fullName, "Rimwake " + team.name);
    assert.equal(team.id, team.name.toLowerCase());
    assert.ok(team.players.every((player) => player.id.startsWith(team.id + "-")));
    assert.equal(new Set(team.players.map((p) => p.number)).size, 7);
    for (const p of team.players)
      for (const stat of ["shoot", "defense", "speed", "finish"]) {
        assert.ok(p[stat] > 0 && p[stat] <= 99);
      }
  }
});

test("round-robin pairs every club once, three games occur per round, regular standings balance", () => {
  for (const team of TEAMS) {
    let career = createFranchise(team.id, 24);
    const opponents = new Set();
    for (let round = 0; round < 5; round++) {
      const fixture = nextFixture(career);
      assert.equal(fixture.home.id, team.id);
      assert.equal(fixture.roundLabel, `Game ${round + 1} of 5`);
      assert.ok(!opponents.has(fixture.away.id));
      opponents.add(fixture.away.id);
      career = play(career, true);
      const played = career.games.filter((g) => g.round === round && g.stage === "regular");
      assert.equal(played.length, 3);
      assert.equal(new Set(played.flatMap((g) => [g.homeId, g.awayId])).size, 6);
    }
    const standings = getStandings(career);
    assert.equal(standings[0].teamId, team.id);
    assert.equal(standings[0].wins, 5);
    assert.ok(standings.every((s) => s.wins + s.losses === 5));
    assert.equal(
      standings.reduce((sum, s) => sum + s.differential, 0),
      0,
    );
    assert.equal(new Set(career.games.map((g) => [g.homeId, g.awayId].sort().join("/"))).size, 15);
    assert.deepEqual(
      career.playoffSeeds,
      standings.slice(0, 4).map((s) => s.teamId),
    );
  }
});

test("invalid scores, stale fixtures and duplicate completions cannot award results", () => {
  const initial = createFranchise("backspin", 0);
  const { id } = nextFixture(initial);
  for (const bad of [
    { homeScore: 22, awayScore: 22 },
    { homeScore: -1, awayScore: 0 },
    { homeScore: NaN, awayScore: 24 },
    null,
  ]) {
    assert.equal(recordResult(initial, id, bad), initial);
  }
  assert.equal(recordResult(initial, "different", { homeScore: 41, awayScore: 39 }), initial);
  const finals = { homeScore: 27, awayScore: 26 };
  const updated = recordResult(initial, id, finals);
  assert.deepEqual(recordResult(initial, id, finals), updated);
  assert.equal(recordResult(updated, id, finals), updated);
  assert.equal(updated.history.length, 1);
  assert.equal(initial.history.length, 0);
  assert.equal(updated.funds, initial.funds + 2);
});

test("the office schedule previews the playable fixtures and keeps each result in club order", () => {
  for (const team of TEAMS) {
    let career = createFranchise(team.id, 37);
    const opponents = seasonSchedule(career).map((row) => row.opponentId);
    assert.equal(new Set(opponents).size, 5);
    for (let i = 0; i < opponents.length; i++) {
      const schedule = seasonSchedule(career);
      assert.deepEqual(
        schedule.filter((row) => row.upNext),
        [schedule[i]],
      );
      assert.equal(opponents[i], nextFixture(career).away.id);
      assert.deepEqual(
        schedule.map((row) => row.opponentId),
        opponents,
      );
      assert.ok(schedule.slice(i).every((row) => row.score === null));
      career = play(career, i % 2 === 0);
      assert.deepEqual(seasonSchedule(career)[i].score, i % 2 === 0 ? [42, 21] : [21, 42]);
    }
    assert.ok(seasonSchedule(career).every((row) => row.score && !row.upNext));
    while (nextFixture(career)) career = play(career, true);
    const next = startNextSeason(career);
    assert.ok(seasonSchedule(next).every((row) => row.score === null));
    assert.equal(seasonSchedule(next)[0].opponentId, nextFixture(next).away.id);
    assert.equal(next.honors.length, 1);
  }
});

test("benched personnel can start, upgrades affect playable team and funds, updates are immutable", () => {
  const initial = createFranchise("backspin", 13);
  const [starter, , , , , bench] = getTeam(initial).players;
  const rotated = rotatePlayer(initial, starter.id, bench.id);
  assert.deepEqual(rotated.rotation.slice(0, 1), [bench.id]);
  assert.equal(nextFixture(rotated).home.players[0].id, bench.id);
  assert.equal(getTeam(initial).players[0].id, starter.id);
  assert.equal(rotatePlayer(initial, starter.id, starter.id), initial);
  const trained = trainPlayer(rotated, bench.id, "shoot");
  assert.equal(getTeam(trained).players[0].shoot, bench.shoot + 3);
  assert.equal(trained.funds, 0);
  assert.equal(trainPlayer(trained, bench.id, "shoot"), trained);
  assert.equal(trainPlayer(rotated, "absent", "speed"), rotated);
  assert.equal(trainPlayer(rotated, bench.id, "dunk"), rotated);
  assert.equal(TEAMS[0].players[5].shoot, bench.shoot);
});

test("playoffs pair first with fourth, then award one trophy and carry growth and roster into year two", () => {
  let career = createFranchise("backspin", 31);
  const starter = career.rotation[0],
    reserve = career.rotation[5];
  career = rotatePlayer(trainPlayer(career, reserve, "defense"), starter, reserve);
  const semi = regularSeason(career, true);
  assert.equal(semi.stage, "semifinal");
  assert.equal(nextFixture(semi).away.id, semi.playoffSeeds[3]);
  assert.equal(startNextSeason(semi), semi);
  const final = play(semi, true);
  assert.equal(final.stage, "final");
  assert.equal(new Set(final.finalists).size, 2);
  assert.ok(final.finalists.includes("backspin"));
  const champion = play(final, true);
  assert.equal(champion.stage, "offseason");
  assert.equal(champion.funds, final.funds + 5);
  assert.deepEqual(champion.honors, [
    {
      season: 1,
      result: "champion",
      championId: "backspin",
      wins: 5,
      losses: 0,
      rank: 1,
    },
  ]);
  assert.equal(nextFixture(champion), null);
  assert.equal(champion.games.length, 18);
  const yearTwo = startNextSeason(champion);
  assert.equal(yearTwo.season, 2);
  assert.equal(yearTwo.stage, "regular");
  assert.equal(getTeam(yearTwo).players[0].id, reserve);
  assert.deepEqual(getTeam(yearTwo), getTeam(champion));
  assert.equal(yearTwo.honors.length, 1);
  assert.equal(yearTwo.history.length, 7);
  assert.equal(yearTwo.games.length, 0);
  assert.equal(yearTwo.funds, champion.funds);
  assert.notEqual(nextFixture(yearTwo).id, nextFixture(career).id);
});

test("missed playoffs, semifinal loss and final loss all resolve a unique league champion", () => {
  const initial = createFranchise("backspin", 5);
  const semi = regularSeason(initial, true);
  for (const [career, result, historyLength] of [
    [regularSeason(initial, false), "missed playoffs", 5],
    [play(semi, false), "semifinalist", 6],
    [play(play(semi, true), false), "runner-up", 7],
  ]) {
    assert.equal(career.stage, "offseason");
    assert.equal(career.honors[0].result, result);
    assert.notEqual(career.honors[0].championId, "backspin");
    assert.equal(career.games.length, 18);
    assert.equal(career.history.length, historyLength);
    assert.equal(
      career.honors[0].championId,
      career.games.at(-1).homeScore > career.games.at(-1).awayScore
        ? career.games.at(-1).homeId
        : career.games.at(-1).awayId,
    );
  }
});

test("an entire deterministic campaign can be saved and resumed before each fixture", () => {
  const slot = memoryStorage();
  let career = createFranchise("slipstream", 71);
  assert.equal(loadFranchise(slot), null);
  for (let n = 0; n < 7; n++) {
    assert.equal(saveFranchise(slot, career), true);
    const loaded = loadFranchise(slot);
    assert.deepEqual(loaded, career);
    assert.deepEqual(nextFixture(loaded), nextFixture(career));
    assert.deepEqual(play(loaded, true), play(career, true));
    career = play(loaded, true);
  }
  assert.ok(saveFranchise(slot, career));
  assert.ok(saveFranchise(slot, career));
  assert.deepEqual(loadFranchise(slot), career);
  career = startNextSeason(career);
  assert.ok(saveFranchise(slot, career));
  assert.deepEqual(loadFranchise(slot), career);
});

test("corrupt and denied storage recover, stale tabs cannot overwrite newer saves", () => {
  const slot = memoryStorage();
  const initial = createFranchise("backspin", 3);
  const trained = trainPlayer(initial, initial.rotation[0], "shoot");
  const rotated = rotatePlayer(initial, initial.rotation[0], initial.rotation[5]);
  slot.setItem(FRANCHISE_SAVE_KEY, "truncated[");
  assert.equal(loadFranchise(slot), null);
  assert.ok(saveFranchise(slot, initial));
  assert.ok(saveFranchise(slot, trained));
  assert.equal(saveFranchise(slot, initial), false);
  assert.equal(saveFranchise(slot, rotated), false);
  assert.equal(saveFranchise(slot, createFranchise("backspin", 7)), false);
  assert.equal(saveFranchise(slot, createFranchise("crosscut", 3)), false);
  assert.deepEqual(loadFranchise(slot), trained);
  const bad = { ...trained, rotation: [trained.rotation[0]] };
  assert.equal(saveFranchise(slot, bad), false);
  assert.deepEqual(loadFranchise(slot), trained);
  slot.setItem(FRANCHISE_SAVE_KEY, JSON.stringify(bad));
  assert.equal(loadFranchise(slot), null);
  const denied = {
    getItem() {
      throw Error("unavailable");
    },
    setItem() {
      throw Error("quota");
    },
  };
  assert.equal(saveFranchise(denied, initial), false);
  assert.equal(loadFranchise(denied), null);
  assert.equal(saveFranchise(undefined, initial), false);
  assert.equal(loadFranchise(undefined), null);
  assert.equal(TRAINING_COST, 3);
});

test("a released v1 championship save retains every result, award, upgrade and lineup", () => {
  // Generated on v0.3.0 before changing club IDs. The old stored fixture key
  // sorts longbeach before sacramento; their new IDs sort in the opposite order.
  const raw = readFileSync(new URL("./fixtures/franchise-v1.json", import.meta.url), "utf8");
  const old = JSON.parse(raw);
  const slot = memoryStorage();
  slot.setItem(LEGACY_FRANCHISE_SAVE_KEY, raw);
  const resumed = loadFranchise(slot);
  let replay = createFranchise("highrail", old.seed);
  replay = rotatePlayer(
    trainPlayer(replay, replay.rotation[5], "finish"),
    replay.rotation[0],
    replay.rotation[5],
  );
  while (replay.stage !== "offseason") replay = play(replay, true);
  assert.deepEqual(resumed, replay);
  assert.equal(getTeam(resumed).players[0].name, "Andre Marr");
  assert.deepEqual(getStandings(resumed), getStandings(replay));
  assert.equal(slot.getItem(FRANCHISE_SAVE_KEY), null);
  assert.equal(saveFranchise(slot, { ...replay, funds: 0 }), false);
  assert.equal(saveFranchise(slot, replay), true);
  assert.equal(JSON.parse(slot.getItem(FRANCHISE_SAVE_KEY)).version, 2);
  assert.equal(slot.getItem(LEGACY_FRANCHISE_SAVE_KEY), raw);
  const nextSeason = startNextSeason(resumed);
  assert.ok(saveFranchise(slot, nextSeason));
  slot.setItem(
    LEGACY_FRANCHISE_SAVE_KEY,
    JSON.stringify({ ...old, revision: old.revision + 4, funds: 2 }),
  );
  assert.deepEqual(loadFranchise(slot), nextSeason);
  assert.doesNotMatch(
    slot.getItem(FRANCHISE_SAVE_KEY),
    /davis|oakland|fresno|monterey|sacramento|longbeach/,
  );
  assert.deepEqual(nextFixture(startNextSeason(resumed)), nextFixture(startNextSeason(replay)));
  const first = nextFixture(createFranchise("highrail", 71));
  assert.equal(canonicalFixtureId("sacramento-71-1-regular-0-longbeach-sacramento"), first.id);
  assert.equal(first.seed, 627072874);
});

test("replacing a franchise keeps other modes intact and stale sessions cannot restore the old club", () => {
  const slot = memoryStorage();
  const first = createFranchise("backspin", 112);
  const replacement = createFranchise("upshift", 113);
  slot.setItem("rimwake.player.v1", "untouched");
  assert.equal(replaceFranchise(slot, null, first), "saved");
  const changed = trainPlayer(first, first.rotation[0], "shoot");
  assert.ok(saveFranchise(slot, changed));
  assert.equal(replaceFranchise(slot, first, replacement), "stale");
  assert.deepEqual(loadFranchise(slot), changed);
  assert.equal(replaceFranchise(slot, changed, replacement), "saved");
  assert.deepEqual(loadFranchise(slot), replacement);
  assert.equal(slot.getItem("rimwake.player.v1"), "untouched");
  assert.equal(saveFranchise(slot, play(changed, true)), false);
  assert.equal(replaceFranchise(slot, changed, createFranchise("upshift", 114)), "stale");
  assert.deepEqual(loadFranchise(slot), replacement);
  assert.equal(replaceFranchise(null, replacement, first), "unavailable");
});

test("restart replaces a migrated legacy slot and a failed write preserves the current club", () => {
  const slot = memoryStorage();
  const legacy = readFileSync(new URL("./fixtures/franchise-v1.json", import.meta.url), "utf8");
  slot.setItem(LEGACY_FRANCHISE_SAVE_KEY, legacy);
  const previous = loadFranchise(slot),
    next = createFranchise("ripline", 722);
  const denied = {
    getItem: slot.getItem,
    setItem() {
      throw Error("quota");
    },
  };
  assert.equal(replaceFranchise(denied, previous, next), "unavailable");
  assert.deepEqual(loadFranchise(slot), previous);
  assert.equal(replaceFranchise(slot, previous, next), "saved");
  assert.deepEqual(loadFranchise(slot), next);
});

test("deletion removes the franchise across save generations and a fresh club can be signed", () => {
  const club = createFranchise("backspin", 17);
  const raw = JSON.stringify(club);
  const legacy = readFileSync(new URL("./fixtures/franchise-v1.json", import.meta.url), "utf8");
  for (const key of FRANCHISE_SAVE_KEYS) {
    const slot = memoryStorage();
    slot.setItem(LEGACY_FRANCHISE_SAVE_KEY, legacy);
    slot.setItem(key, key === LEGACY_FRANCHISE_SAVE_KEY ? legacy : raw);
    slot.setItem("rimwake.player.v1", "my guard");
    slot.setItem("rimwake.profile.v1.xp", "500");
    const selected = loadFranchise(slot);
    assert.equal(deleteFranchise(slot, selected), "deleted");
    for (const oldKey of FRANCHISE_SAVE_KEYS.slice(1)) assert.equal(slot.getItem(oldKey), null);
    assert.equal(deleteFranchise(slot, selected), "deleted");
    assert.equal(loadFranchise(slot), null);
    // An older game or tab may still finish the fixture after deletion.
    slot.setItem("rimwake.franchise.v3", raw);
    assert.equal(loadFranchise(slot), null);
    assert.equal(saveFranchise(slot, selected), false);
    assert.equal(slot.getItem("rimwake.player.v1"), "my guard");
    assert.equal(slot.getItem("rimwake.profile.v1.xp"), "500");
    const next = createFranchise("upshift", 18);
    assert.equal(replaceFranchise(slot, null, next), "saved");
    assert.deepEqual(loadFranchise(slot), next);
    assert.equal(deleteFranchise(slot, selected), "stale");
    assert.deepEqual(loadFranchise(slot), next);
  }
});

test("a stale delete or a failed storage write preserves the saved season", () => {
  const slot = memoryStorage();
  const club = createFranchise("upshift", 19);
  const changed = play(club, true);
  assert.ok(saveFranchise(slot, changed));
  assert.equal(deleteFranchise(slot, club), "stale");
  const denied = { ...slot, setItem() { throw Error("Write denied"); } };
  assert.equal(deleteFranchise(denied, changed), "unavailable");
  assert.deepEqual(loadFranchise(slot), changed);
});

test("the city franchise has 30 distinct markets, intact original rosters and persistent fictional players", async () => {
  const { CITY_TEAMS, createCityFranchise } = await import("../src/franchise.js");
  assert.equal(CITY_TEAMS.length, 30);
  assert.equal(CITY_TEAMS.filter((t) => t.conference === "East").length, 15);
  for (const key of ["id", "short", "name"])
    assert.equal(new Set(CITY_TEAMS.map((t) => t[key])).size, 30);
  for (const name of [
    "San Francisco",
    "Los Angeles A",
    "Los Angeles B",
    "Salt Lake City",
    "Indianapolis",
    "Minneapolis",
  ]) {
    assert.ok(CITY_TEAMS.some((team) => team.name === name));
  }
  const players = CITY_TEAMS.flatMap((team) => team.players);
  assert.equal(players.length, 210);
  for (const key of ["id", "name"]) assert.equal(new Set(players.map((p) => p[key])).size, 210);
  for (const team of TEAMS)
    assert.deepEqual(team.players, CITY_TEAMS.find((city) => city.id === team.id).players);
  for (const team of CITY_TEAMS) {
    const career = createCityFranchise(team.id, 19);
    const fixture = nextFixture(career);
    assert.equal(fixture.home.name, team.name);
    assert.equal(fixture.away.id, team.rivalId);
    assert.equal(fixture.away.rivalId, team.id);
    assert.equal(fixture.rivalry, team.rivalry);
    assert.ok(saveFranchise(memoryStorage(), career));
    assert.equal(new Set(seasonSchedule(career).map((game) => game.opponentId)).size, 10);
  }
});

test("city league simulates 150 distinct regular games and correctly resolves every playoff exit", async () => {
  const { createCityFranchise, playoffPairings } = await import("../src/franchise.js");
  for (const [regularWins, playoffWins, finish] of [
    [0, 0, "missed playoffs"],
    [10, 0, "quarterfinalist"],
    [10, 1, "semifinalist"],
    [10, 2, "runner-up"],
    [10, 3, "champion"],
  ]) {
    const store = memoryStorage();
    let career = createCityFranchise("citytor", 421);
    for (let i = 0; i < 10; i++) {
      career = play(career, i < regularWins);
      assert.ok(saveFranchise(store, career));
      const week = career.games.filter((g) => g.stage === "regular" && g.round === i);
      assert.equal(week.length, 15);
      assert.equal(new Set(week.flatMap((g) => [g.homeId, g.awayId])).size, 30);
    }
    assert.equal(
      new Set(
        career.games
          .filter((g) => g.stage === "regular")
          .map((g) => [g.homeId, g.awayId].sort().join("/")),
      ).size,
      150,
    );
    assert.equal(career.playoffSeeds.length, 8);
    assert.equal(playoffPairings(career, "quarterfinal")[0][1], career.playoffSeeds[7]);
    assert.ok(getStandings(career).every((row) => row.wins + row.losses === 10));
    let round = 0;
    while (career.stage !== "offseason") {
      career = play(career, round++ < playoffWins);
      assert.ok(saveFranchise(store, career));
      assert.deepEqual(loadFranchise(store), career);
    }
    assert.equal(career.games.length, 157);
    assert.equal(career.honors[0].result, finish);
    assert.equal(career.honors[0].championId === career.teamId, finish === "champion");
    const next = startNextSeason(career);
    assert.ok(saveFranchise(store, next));
    assert.deepEqual(next.history, career.history);
    const { rivalryRecord } = await import("../src/franchise.js");
    const ledger = rivalryRecord(next, nextFixture(next).away.id);
    assert.ok(ledger.last && ledger.wins + ledger.losses >= 1);
  }
});

test("a previous slot finishes on its original schedule and expands without stale older writes", async () => {
  const { createCityFranchise, PREVIOUS_FRANCHISE_SAVE_KEY } = await import("../src/franchise.js");
  const store = memoryStorage();
  let old = createFranchise("backspin", 21);
  old = play(old, true);
  const fixture = nextFixture(old);
  store.setItem(PREVIOUS_FRANCHISE_SAVE_KEY, JSON.stringify(old));
  const loaded = loadFranchise(store);
  assert.deepEqual(nextFixture(loaded), fixture);
  assert.equal(getTeam(loaded).name, "San Francisco");
  while (old.stage !== "offseason") old = play(old, true);
  const next = startNextSeason(old);
  assert.ok(saveFranchise(store, next));
  assert.equal(next.league, createCityFranchise("backspin", 123).league);
  assert.equal(next.honors[0].wins, 5);
  assert.equal(seasonSchedule(next).length, 10);
  store.setItem(PREVIOUS_FRANCHISE_SAVE_KEY, JSON.stringify(old));
  assert.deepEqual(loadFranchise(store), next);
  assert.deepEqual(getTeam(next).players, getTeam(old).players);
});
