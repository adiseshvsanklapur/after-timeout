import test from "node:test";
import assert from "node:assert/strict";
import { ARCHETYPES, scoutingReport } from "../src/scouting.js";
import { TEAMS, createFranchise, getTeam, trainPlayer, rotatePlayer } from "../src/franchise.js";
import { createMatch, viewForSide } from "../src/engine.js";
import { playerDevelopment } from "../src/player-career.js";

test("the active rosters and reserves represent six distinct scouting roles", () => {
  const players = TEAMS.flatMap((team) => team.players);
  const roles = new Set(players.map((p) => scoutingReport(p).role));
  assert.deepEqual(roles, new Set(Object.keys(ARCHETYPES)));
  assert.equal(new Set(Object.values(ARCHETYPES).map((role) => role.path)).size, 6);
  for (const player of players) {
    assert.equal(scoutingReport(player).overall,
      Math.round((player.shoot + player.finish + player.speed + player.defense) / 4));
  }
});

test("role and overall follow a trained starter and mirror across a friend match", () => {
  let career = createFranchise(TEAMS[0].id, 302);
  const club = getTeam(career);
  const reserve = club.players[5];
  career = trainPlayer(career, reserve.id, "shoot");
  career = rotatePlayer(career, club.players[0].id, reserve.id);
  const home = getTeam(career);
  const report = scoutingReport(home.players[0]);
  assert.equal(report.ratings.shoot, reserve.shoot + 3);
  const match = createMatch({ home, away: TEAMS[1], seed: 302, multiplayer: true });
  const active = match.state.players[0];
  assert.equal(active.rosterId, reserve.id);
  assert.deepEqual(scoutingReport(active), report);
  assert.deepEqual(scoutingReport(viewForSide(match.state, 1).players[0]), report);
});

test("prospect progression and older incomplete ratings use the active engine values", () => {
  const first = playerDevelopment({ build: "slasher", xp: 0 }).current;
  const grown = playerDevelopment({ build: "slasher", xp: 32 }).current;
  assert.equal(scoutingReport(grown).role, "slasher");
  assert.equal(scoutingReport(grown).overall - scoutingReport(first).overall, 4);
  const returning = { shoot: 110, speed: 12, defense: null };
  const home = { ...TEAMS[0], players: [returning, ...TEAMS[0].players.slice(1)] };
  const match = createMatch({ home, away: TEAMS[1], seed: 403 });
  assert.deepEqual(scoutingReport(returning), scoutingReport(match.state.players[0]));
});
