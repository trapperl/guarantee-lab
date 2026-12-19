"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const {digest} = require("../v03/spec.js");
const {subject,resolve} = require("./authority.js");

const example = (a,b,expected) => ({args:[a,b],expected});
const plan = {intent:"Return x unless y is zero.",function:"pick",parameters:["x","y"],
  expectedInputs:65280,probes:[example(7,1,7)]};
const policy = {version:1,id:"sample",function:"pick",parameters:["x","y"],rows:[
  {when:[["y","==",0]],exclude:true},
  {when:[["y","!=",0]],allow:["x"]}
]};
function review(p = plan,changes = {}) {
  return {subject:subject(p),delegation:"review",policy:null,examples:[],...changes};
}

test("subject binds the ordered task and probes, independent of run ID", () => {
  assert.equal(subject({...plan,runId:"new"}),digest(JSON.stringify([
    plan.intent,"pick",["x","y"],65280,[example(7,1,7)]
  ])));
  assert.throws(() => resolve({...plan,probes:[]},review()),/subject/);
});

test("trusted probes, explicit exclusions, zero and unknowns are distinct", () => {
  const facts = resolve(plan,review(plan,{examples:[example(7,1,7),example(1,0,null),example(0,255,0)]}));
  assert.deepEqual(facts,new Map([[0x0701,7],[0x0100,null],[255,0]]));
  assert.equal(facts.get(0x0107),undefined);
  assert.equal(facts.get(0),undefined);
});

test("reject malformed authority, delegation, probes and examples", () => {
  for (const changes of [{extra:1},{delegation:"auto"},{delegation:"exact-policy"},{examples:{}},{policy:false}]) {
    assert.throws(() => resolve(plan,review(plan,changes)));
  }
  const {policy:unused,...incomplete} = review();
  assert.throws(() => resolve(plan,incomplete));
  for (const probes of [undefined,{},[null],[{args:[0,1]}],[{args:[0],expected:0}],
    [{...example(1,1,1),extra:1}],[example(-1,2,1)],[example(0,256,1)],[example(0,1,"2")],
    [example(0,1,1.1)],[example(0,1,256)]]) {
    const p = {...plan,probes};
    assert.throws(() => resolve(p,review(p)));
    assert.throws(() => resolve(plan,review(plan,{examples:probes})));
  }
});

test("reject contradictions between examples, probes and declared scope", () => {
  for (const examples of [[example(7,1,0)],[example(2,0,null),example(2,0,1)]]) {
    assert.throws(() => resolve(plan,review(plan,{examples})),/Conflicting/);
  }
  const p = {...plan,expectedInputs:1};
  assert.throws(() => resolve(p,review(p,{examples:[example(1,1,1)]})),/scope/);
  const full = {...plan,expectedInputs:65536};
  assert.throws(() => resolve(full,review(full,{examples:[example(2,0,null)]})),/scope/);
});

test("a complete policy supplies all facts under either delegation", () => {
  for (const delegation of ["review","exact-policy"]) {
    const facts = resolve(plan,review(plan,{policy,delegation}));
    assert.equal(facts.size,65536);
    for (let i=0; i<65536; i++) assert.equal(facts.get(i),(i & 255) === 0 ? null : i >> 8);
  }
});

test("policy must be total, single-valued even off probes, aligned and consistent", () => {
  for (const [changes,reason] of [
    [{function:"other"},/signature/],[{parameters:["y","x"]},/signature/],
    [{rows:[{when:[],allow:["x"]}]},/scope/],
    [{rows:[policy.rows[1]]},/covers/],
    [{rows:[policy.rows[0],{...policy.rows[1],allow:["x",7]}]},/single-valued/],
    [{rows:[policy.rows[0],{...policy.rows[1],allow:[0]}]},/Conflicting/]
  ]) assert.throws(() => resolve(plan,review(plan,{policy:{...policy,...changes}})),reason);
  assert.throws(() => resolve(plan,review(plan,{policy,examples:[example(1,0,0)]})),/Conflicting/);
});
