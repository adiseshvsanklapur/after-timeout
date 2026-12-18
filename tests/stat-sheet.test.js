import assert from "node:assert/strict";
import test from "node:test";
import { createMatch, viewForSide } from "../src/engine.js";
import { TEAMS } from "../src/franchise.js";
import { applyCourt, courtPacket } from "../src/friend-match.js";
import { createStatSheet, statComparison } from "../src/stat-sheet.js";

const fixture = { home: TEAMS[0], away: TEAMS[1], seed: 11, multiplayer: true };

// Record the actual table cells and column labels without a browser dependency.
function render(state, { final, start } = {}) {
  const tables = [];
  const doc = {
    createElementNS: (_, tag) => doc.createElement(tag),
    createElement(tag) {
      const element = {
        ownerDocument: doc, children: [], dataset: {}, classList: { toggle() {} },
        setAttribute(key, value) { this[key] = value; },
        addEventListener() {},
        append(...children) { this.children.push(...children); },
        replaceChildren(...children) { this.children = children; },
        add(name) {
          const child = doc.createElement(name);
          this.append(child);
          return child;
        },
        createTHead() { return this.head = this.add("thead"); },
        createTBody() { return this.body = this.add("tbody"); },
        createTFoot() { return this.foot = this.add("tfoot"); },
        insertRow() { return this.add("tr"); },
        insertCell() { return this.add("td"); },
      };
      if (tag === "table") tables.push(element);
      return element;
    },
  };
  const sheet = createStatSheet(doc.createElement("div"), state, { ...fixture, start }, { id: "box", final });
  return { ...sheet, tables };
}

const cells = row => row.children.map(cell => cell.textContent);

test("the live player table and team totals show blocks separately from steals on the next play", () => {
  const state = createMatch(fixture).state;
  const { tables, update } = render(state);
  for (const table of tables) {
    const labels = table.head.children[0];
    assert.deepEqual(cells(labels), ["Player", "OVR", "PTS", "REB", "AST", "STL", "BLK"]);
    assert.equal(labels.children.at(-1)["aria-label"], "Blocks");
    assert.ok(table.body.children.every(row => cells(row).at(-1) === "0"));
  }
  const home = state.players.filter(p => p.team === 0);
  Object.assign(home[0], { steals: 2, blocks: 1 });
  home[1].blocks++;
  state.lastEvent = { id: 9, type: "block" };
  update();
  assert.deepEqual(cells(tables[0].body.children[0]).slice(-2), ["2", "1"]);
  assert.deepEqual(cells(tables[0].foot.children[0]).slice(-2), ["2", "2"]);
  assert.deepEqual(cells(tables[1].foot.children[0]).slice(-2), ["0", "0"]);
  assert.deepEqual(statComparison(state).at(-1), ["Blocks", 2, 0]);
});

test("the final sorted player rows retain blocks while a comeback total counts only its closing stretch", () => {
  const start = { quarter: 4, seconds: 45, homeScore: 74, awayScore: 77 };
  const state = createMatch({ ...fixture, start }).state;
  Object.assign(state.players[3], { points: 4, blocks: 3 });
  state.score[0] += 4;
  const { tables: [team] } = render(state, { final: true, start });
  assert.deepEqual(cells(team.body.children[0]).slice(2), ["4", "0", "0", "0", "3"]);
  assert.deepEqual(cells(team.foot.children[0]), ["This stretch", "4", "0", "0", "0", "3"]);
  assert.deepEqual(statComparison(state)[0], ["Points", 78, 77]);
});

test("mirrored opponents keep their own blocks and older snapshots show unknown stats as dashes", () => {
  const state = createMatch(fixture).state;
  state.players[0].blocks = 1;
  const guest = viewForSide(createMatch(fixture).state, 1);
  const packet = courtPacket(viewForSide(state, 1), 0);
  assert.equal(applyCourt(guest, packet), true);
  assert.deepEqual(statComparison(guest).at(-1), ["Blocks", 0, 1]);
  delete packet.box;
  assert.equal(applyCourt(guest, packet), true);
  assert.deepEqual(statComparison(guest).at(-1), ["Blocks", "—", "—"]);
  const { tables } = render(guest);
  assert.equal(cells(tables[1].body.children[0]).at(-1), "—");
  assert.equal(cells(tables[1].foot.children[0]).at(-1), "—");
});
