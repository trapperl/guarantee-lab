#!/usr/bin/env node
"use strict";
// Reproduce the historical suite using only the local interpreter.
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const {compare, compile} = require("../compare.js");
const {parse, inspect} = require("../engine.js");
const manifest = require("./cases.json");

function checkCase(spec) {
  const read = filename => fs.readFileSync(path.join(__dirname, spec.id, filename), "utf8");
  const policy = JSON.parse(read("policy.json"));
  const reference = compile(policy).table;
  const source = Object.fromEntries(["before", "after", "drift"].map(k => [k, read(k+".rt")]));
  const local = Object.fromEntries(Object.entries(source).map(([k, text]) => [k, parse(text)]));
  const report = Object.fromEntries(Object.entries(source).map(([k, text]) => [k, compare(policy, text)]));

  // The historical pair shares a contract. The separate, synthetic control
  // changes the contract while keeping the original behavior.
  const split = text => text.trim().split(/\n\{\s*\n/);
  for (const text of Object.values(source)) assert.equal(split(text).length, 2);
  assert.equal(split(source.before)[0], split(source.after)[0], "Historical contract changed");
  assert.equal(split(source.before)[1], split(source.drift)[1], "Control changed the original body");
  const {before, after, drift} = report;
  assert.equal(before.verdict, "block");
  assert.equal(after.verdict, "match");
  assert.equal(drift.verdict, "block");
  assert.equal(before.local.violations, spec.differences);
  assert.equal(before.counts.extraChoices + before.counts.missingChoices, 0);
  assert.equal(after.differingPairs, 0);
  assert.equal(after.local.pass, true);
  assert.equal(drift.local.pass, true, "Control should pass an isolated contract check");
  assert.equal(drift.counts.extraChoices, spec.differences);
  assert.equal(drift.counts.missingChoices, spec.differences);
  for (const [key,r] of Object.entries(report)) {
    assert.equal(r.policyInputs, spec.inputs);
    assert.equal(r.local.inputs, spec.inputs);
    assert.equal(r.local.unique, spec.inputs);
    assert.equal(r.counts.scopeAdded + r.counts.scopeLost, 0);
    assert.equal(r.counts.bodyOutsidePolicy, key==="after" ? 0 : spec.differences);
    assert.equal(r.differingPairs, r.counts.bodyOutsidePolicy);
    assert.equal(r.local.nativeProof, "not-run");
  }
  const first = before.witnesses.bodyOutsidePolicy;
  assert.deepEqual(first.candidate.args, spec.first.args);
  assert.deepEqual(drift.witnesses.bodyOutsidePolicy.candidate.args, spec.first.args);
  for (const w of [spec.first, spec.upstreamExample]) {
    const [a,b] = w.args;
    assert.notEqual(w.before,w.after);
    assert.deepEqual(reference[256*a+b], [w.after]);
    for (const [key,model] of Object.entries(local)) {
      const point = inspect(model,a,b);
      assert.equal(point.returned, key==="after" ? w.after : w.before);
      assert.equal(point.failed.length>0, key==="before");
    }
  }
  return {
    id:spec.id, inputs:spec.inputs, excluded:65536-spec.inputs,
    before:{verdict:before.verdict, differences:before.differingPairs},
    after:{verdict:after.verdict, differences:after.differingPairs},
    syntheticDrift:{localPass:drift.local.pass,verdict:drift.verdict,differences:drift.differingPairs},
    first:spec.first, upstreamExample:spec.upstreamExample, fix:spec.fix
  };
}

function run(selected=manifest) {
  assert.ok(selected.length>0, "No case selected");
  assert.equal(new Set(selected.map(c=>c.id)).size, selected.length);
  const results=[];
  for (const c of selected) {
    try { results.push(checkCase(c)); }
    catch (e) { results.push({id:c.id,error:e.message}); }
  }
  const passed=results.filter(r=>!Object.hasOwn(r,"error"));
  return {
    format:"guarantee-lab-historical/1", scope:"paired reductions of published fixes",
    nativeProof:"not-run", count:results.length, reproduced:passed.length,
    projects:new Set(selected.map(r=>r.project)).size,
    beforeBlocked:passed.filter(r=>r.before.verdict==="block").length,
    afterMatched:passed.filter(r=>r.after.verdict==="match").length,
    syntheticDriftBlocked:passed.filter(r=>r.syntheticDrift.verdict==="block").length,
    ok:results.length===passed.length, results
  };
}
if (require.main===module) {
  const args=process.argv.slice(2);
  if (args.length>1 || (args.length && !manifest.some(c=>c.id===args[0]))) {
    console.error("Usage: node historical/run.js [case-id]\nCases: "+manifest.map(c=>c.id).join(", "));
    process.exitCode=2;
  } else {
    const s=run(args.length ? manifest.filter(c=>c.id===args[0]) : manifest);
    console.log(JSON.stringify(s,null,2));
    if(!s.ok) process.exitCode=1;
  }
}
module.exports={run};
