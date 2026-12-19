"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const {plan}=require("./plan");
const {checkPair}=require("./pair");
const {compare,hash}=require("./review");
const path=require("node:path");
const {report}=compare(path.join(__dirname,"examples/base"),path.join(__dirname,"examples/head"));
const record=require("./examples/pair.json"),sample=require("./examples/evidence.json");
const pair=checkPair(report,record);

test("route each exact input independently and preserve missing controls",()=>{
  const result=plan(pair,sample,hash(sample));
  assert.equal(result.releaseAuthorized,false);
  assert.deepEqual(result.tasks.map(t=>t.actions),[
    ["resolve_intent_for_exact_input"],["collect_observation"],
    ["propose_repair_and_regression_test"],["retain_control"]
  ]);
  const edited=structuredClone(sample);
  edited.observations[1].required="20";
  assert.deepEqual(plan(pair,edited,hash(edited)).tasks[2].actions,["propose_regression_test"]);
});
test("unanimously wrong reviewers cannot overrule an observation",()=>{
  const edited=structuredClone(record);
  const [one,two]=edited.reviewers;
  two.predict={...one.predict};
  two.predict.head=one.predict.head="255";
  const [task]=plan(checkPair(report,edited),sample,hash(sample)).tasks;
  assert.deepEqual(task.discrepancies,[{role:"contract",phase:"predict"},{role:"usage",phase:"predict"}]);
  assert.deepEqual(task.actions,["recheck_predictions","resolve_intent_for_exact_input"]);
});
test("reject stale evidence, duplicate observations, invalid pins and votes",()=>{
  assert.throws(()=>plan(pair,sample,"0".repeat(64)),/pin/);
  for(const mutate of [
    x=>x.reviewId="old",x=>x.observations.push(x.observations[1]),
    x=>x.observations[0].probe="other",x=>delete x.observations[0].required,
    x=>x.observations[0].required=true,x=>x.observations[0].approve=true
  ]){
    const edited=structuredClone(sample);
    mutate(edited);
    assert.throws(()=>plan(pair,edited,hash(edited)));
  }
});
