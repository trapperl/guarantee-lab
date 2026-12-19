"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const {propose} = require("../v03/agent.js");
const {author,challenger} = require("../v03/trial/review.json");
const {alternatives} = require("./alternatives.js");

function proposal(...lines) {
  return propose({intent:"Choose a byte.",assumptions:[],
    requirements:["Function choose(a, b).",...lines].join("\n")});
}
function contains(candidates, expected) {
  const index = candidates.findIndex(c => c.values.every((v,i) => v === expected(i>>8,i&255)));
  assert.notEqual(index, -1, "missing alternative " + expected);
  return candidates[index];
}
function validate(candidates) {
  const seen = new Set();
  for (const {values,labels} of candidates) {
    assert.ok(values instanceof Int16Array);
    assert.equal(values.length,65536);
    assert.ok(values.some(x => x >= 0));
    assert.ok(values.every(x => x >= -1 && x <= 255));
    assert.ok(labels.length && labels.every(x => typeof x === "string"));
    const key = Buffer.from(values.buffer).toString("latin1");
    assert.ok(!seen.has(key));
    seen.add(key);
  }
}

test("agreement does not suppress strict, partial, reversed or scope readings", () => {
  const drafts = [propose(author), propose(challenger)];
  const cs = alternatives(drafts);
  validate(cs);
  assert.deepEqual(cs[0].labels,["draft 1","draft 2"]);
  assert.equal(contains(cs,(x,y) => x <= y ? x : 0),cs[0]);
  contains(cs,(x,y) => x < y ? x : 0);
  contains(cs,(x,y) => Math.min(x,y));
  contains(cs,(x,y) => y <= x ? y : 0);
  contains(cs,(x,y) => x > y ? x : 0);
  contains(cs,(x,y) => x === y ? -1 : x < y ? x : 0);
  for (const p of drafts) {
    Object.defineProperty(p.draft, "examples", {get(){ throw Error("examples must not be read"); }});
  }
  assert.deepEqual(alternatives(drafts),cs);
});

test("all original interpretations come first and both contribute edits", () => {
  const strict = propose({...author,examples:[],
    requirements:author.requirements.replace("at most","less than")});
  const cs = alternatives([propose(author),strict,strict]);
  assert.equal(cs[0].labels[0],"draft 1");
  assert.deepEqual(cs[1].labels.slice(0,2),["draft 2","draft 3"]);
  assert.ok(cs[1].labels.some(l => l.startsWith("draft 1:") && l.includes("equality")));
  assert.equal(contains(cs,(x,y) => x < y ? x : 0),cs[1]);
  contains(cs,(x,y) => x < y ? x : 255);
  validate(cs);
});

test("a separate tie rule can move to either neighboring guarded expression", () => {
  const cs = alternatives([proposal("When a is less than 10, return 7.",
    "When a is equal to 10, return 8.", "When a is greater than 10, return 9.")]);
  contains(cs,a => a <= 10 ? 7 : 9);
  contains(cs,a => a < 10 ? 7 : 9);
});

test("restricted domains are expanded, narrowed and swapped independently of returns", () => {
  const cs = alternatives([proposal("Require a is at most 1 and b is greater than 2.", "Return b.")]);
  validate(cs);
  assert.equal(contains(cs,(a,b) => a <= 1 && b > 2 ? b : -1),cs[0]);
  contains(cs,(a,b) => a < 1 && b > 2 ? b : -1);
  contains(cs,(a,b) => a <= 1 && b >= 2 ? b : -1);
  contains(cs,(a,b) => a <= 1 || b > 2 ? b : -1);
  contains(cs,(a,b) => b <= 1 && a > 2 ? a : -1);
  contains(cs,(a,b) => b);
  contains(cs,(a,b) => a <= 1 && b > 2 ? 0 : -1);
});

test("constants, singleton scopes and empty input", () => {
  assert.throws(() => alternatives([]), /proposal/);
  const cs = alternatives([proposal("Return 42.")]);
  for (const x of [0,1,42,255]) contains(cs,() => x);
  contains(cs,a => a);
  contains(cs,(a,b) => b);
  contains(cs,(a,b) => a === b ? -1 : 42);
  const small = alternatives([proposal("Require a is at most 0.", "Require b is at least 255.",
    "When a is less than b, return 7.")]);
  validate(small);
  contains(small,(a,b) => a === 0 && b === 255 ? 7 : -1);
  contains(small,(a,b) => a === 0 ? 7 : -1);
  contains(small,() => 7);
});
