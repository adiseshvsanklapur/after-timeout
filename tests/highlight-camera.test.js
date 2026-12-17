import test from "node:test";
import assert from "node:assert/strict";
import { highlightCamera } from "../src/broadcast.js";
import { createHighlightDirector } from "../src/highlights.js";
import { createMatch, viewForSide } from "../src/engine.js";

const start = (extra = {}) => ({
  elapsed: 4, phase: "live", quarter: 1, quarters: 4, seconds: 24, score: [5, 3], possession: 0,
  ball: { holder: null }, players: [{ id: "guard", x: 5.2, z: 0 }], ...extra,
});
const shot = (extra = {}) => ({ type: "shot", id: 12, time: 4, playerId: "guard", team: 0, points: 3, range: 7.2, ...extra });
const make = () => ({ ...shot(), type: "score", time: 4.8, id: 13 });

test("wide threes, specialty threes and all dunk styles get a camera at release in every playing mode", () => {
  for (const type of ["quick","friend","daily","run","career","playerGame","rivals","combine","practice"]) {
    for (const event of [shot({range: 13}), shot({highlight: "lookAway"}),
      ...["power","reverse","tomahawk"].map(dunkStyle => shot({points: 2, dunk: true, dunkStyle}))]) {
      const director = createHighlightDirector(), state = start(), fixture = { type, featuredAtmosphere: type === "daily" };
      const cut = director.observe(event, state, fixture);
      assert.equal(cut.madeAt, null);
      assert.equal(cut.featured, fixture.featuredAtmosphere);
      assert.equal(director.frame(state), cut);
      assert.ok(director.speed(state) < 1);
      assert.equal(director.observe(make(), state, fixture), cut);
      assert.equal(cut.madeAt, 4.8);
      assert.equal(director.speed({...state, elapsed: 4.9}), 1);
      assert.equal(director.frame({...state, elapsed: 5.15, phase: "final"}), cut);
      assert.equal(director.frame({...state, elapsed: 5.75}), null);
    }
  }
  const director = createHighlightDirector();
  assert.equal(director.observe(shot(), start(), {}), null);
  assert.equal(director.observe(shot({points: 2, range: 1}), start(), {}), null);
  assert.ok(director.observe(shot(), start({practiceShooterId:"guard"}), {}));
  assert.equal(director.observe(shot(), start({practiceShooterId:"guard", openCourt:true}), {}), null);
  assert.equal(director.observe(shot(), start({quarter:4, seconds:3, score:[5,7]}), {}).title,"Clutch three");
});

test("defenders and off-ball guards get a real-time inset; rebounds and blocks restore the next live possession", () => {
  const director = createHighlightDirector(), state = start({lockedPlayerId:"other"});
  const event = shot({dunk:true,points:2,range:0.9});
  assert.equal(director.observe(event, state, {}).inset, true);
  assert.equal(director.speed(state), 1);
  const remote = start({possession:1});
  assert.equal(director.observe({...event,team:1}, remote, {}).inset,true);
  assert.equal(director.speed(remote), 1);
  assert.equal(director.frame({...remote, ball:{holder:"other"}}), null);
  assert.equal(director.frame({...remote, possession:0}), null);
  for (const outcome of ["miss","block","rebound","pass","steal","inbound","turnover","tip"]) {
    director.observe(event,state,{});
    director.observe({type:outcome},state,{});
    assert.equal(director.frame(state),null);
    assert.equal(director.observe(make(),state,{}),null);
  }
  director.observe(event,state,{});
  director.dismiss();
  assert.equal(director.speed(state),1);
  assert.ok(director.observe(make(),state,{}),"A skipped camera still identifies the made shot for the crowd");
  assert.equal(director.frame(state,4.85),null);
  director.reset();
  assert.equal(director.observe(make(),state,{}),null);
});

test("the actual shot in a friend's mirrored packet is a full cut for its shooter and an inset for its defender", () => {
  const game = createMatch({seed:21, multiplayer:true, practiceSpot:{x:11.05,z:.25}});
  game.update(1/60,{pullShot:{phase:"release",kind:"dunk",power:1,aim:1}});
  for (const side of [0,1]) {
    const view = viewForSide(game.state, side), director = createHighlightDirector();
    const cut = director.observe(view.lastEvent,view,{type:"friend"});
    assert.equal(cut.kind,"dunk");
    assert.equal(cut.inset,Boolean(side));
    assert.equal(cut.dir,side ? -1 : 1);
    assert.equal(cut.title,"Eastbay");
  }
});

test("both lenses frame the real ball and rim on either end at phone, inset and desktop sizes", () => {
  for (const [w,h] of [[94,58],[320,568],[390,844],[1180,780],[844,390]]) {
    for (const dir of [-1,1]) {
      for (const [x,z,kind] of [[11.05,.25,"dunk"],[12.7,-1.5,"dunk"],[-13.2,-6.7,"range"],[5.9,6.4,"range"]]) {
        const cut = {dir, x:x*dir, z:z*dir, kind, madeAt:null};
        for (const t of [0,.2,.55,.91,1]) {
          const pos = {x:(x+(12.4-x)*t)*dir, y:2.1+.95*t+(kind==="range"?20:2)*t*(1-t), z:z*(1-t)*dir};
          const lens = highlightCamera(w,h,cut,pos);
          const framed = [lens(pos.x,pos.y,pos.z),lens(12.4*dir,3.05,0)];
          if (kind==="dunk") framed.push(lens(cut.x,0,cut.z));
          for (const p of framed) assert.ok(p.depth>1 && p.x>w*.045 && p.x<w*.955 && p.y>h*.065 && p.y<h*.935,
            JSON.stringify({w,h,dir,kind,t,p}));
        }
      }
    }
  }
});
