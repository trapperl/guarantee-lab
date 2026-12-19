"use strict";
const {test} = require("node:test");
const assert = require("node:assert/strict");
const {generate} = require("./spec.js");
const {checkSource,batch} = require("./source.js");
const {prepare} = require("./public-specs.js");
const {compare} = require("../compare.js");
const {read} = require("./cli.js");
const path = require("node:path");

test("all seven reviewed spec translations are reproducible", () => {
  assert.deepEqual(prepare().artifacts,require("./specs.json"));
});

test("a Rattle contract matching the wrong code still fails the new check", () => {
  const s = generate(read(path.join(__dirname,"examples/indicator.txt")));
  const candidate = read(path.join(__dirname,"../cases/threshold-agree-wrong.rt"));
  const result = checkSource(s,candidate,"rt");
  assert.ok(result.local.pass);
  assert.equal(result.verdict,"block");
  assert.equal(result.counts.bodyOutsidePolicy,256);
  assert.equal(compare(s.policy,s.rattle).verdict,"match");
});

test("arithmetic errors outside byte range are violations, not silently truncated", () => {
  const s = generate("Function keep(a, b).\nRequire a is equal to 255.\nReturn a.");
  const result = checkSource(s,"def keep(a,b): return a + b","py");
  assert.equal(result.verdict,"block");
  assert.equal(result.outOfRange,255);
  assert.deepEqual(result.first,{args:[255,1],actual:256,expected:255,sourceLine:1,requirementLine:3});
  assert.throws(() => batch(s,{values:[255]}),/Incomplete/);
  assert.throws(() => batch(s,{values:Array(256).fill(null)}),/non-integer/);
});

test("unknown syntax, unreachable returns and unsupported defaults fail closed", () => {
  const draft = body => generate("Function pick(a, b).\n"+body);
  assert.throws(() => draft("Require a is below 2.\nWhen a is above 2, return a.\nOtherwise, return b."),/unreachable/);
  assert.throws(() => draft("When a is equal to 2, return a.\nWhen b is equal to 5, return 0.\nOtherwise, return b."),/Overlaps/);
  assert.throws(() => draft("When a is equal to 2, return a.\nWhen a is equal to 5, return 0.\nOtherwise, return b."),/guard/);
  assert.throws(() => draft("Usually return a."));
  const s = draft("Require a is not equal to b.\nReturn b.");
  assert.equal(s.meta.inputs,65536-256);
  assert.equal(s.ruleLine(0),null);
});
