"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const {run}=require("./run.js");
const saved=require("./results.json");

test("independent drafts, reciprocal checks and deliberate faults replay from their frozen inputs",()=>{
  const result=JSON.parse(JSON.stringify(run()));
  const {upstream,...expected}=saved;
  assert.deepEqual(result,expected);
  assert.equal(result.distinctFresh,31);
  assert.equal(result.agreement.inputs,2164293632);
  assert.equal(result.controls.gap.counts.violations,0);
  assert.equal(result.controls.agreement.standalone,"match");
  assert.equal(result.controls.agreement.againstReference,"block");
  assert.equal(result.releaseAuthorized,false);
});

const root=process.env.GUARANTEE_PUBLIC_CACHE;
test("both upstream pairs reproduce with actual interpreted Rattle expectations",
  {skip:root ? false : "Set GUARANTEE_PUBLIC_CACHE to run the historical replay"},()=>{
    const actual=JSON.parse(JSON.stringify(run(root)));
    assert.deepEqual(actual,saved);
    const {date,swap}=actual.upstream;
    assert.equal(date.inputs+swap.inputs,24335);
    assert.equal(date.beforeMismatches+swap.beforeMismatches,4544);
    assert.equal(date.afterMismatches+swap.afterMismatches,0);
  });
