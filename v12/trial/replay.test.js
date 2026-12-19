"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const {replay,packet,verifyPlan,analyze}=require("./replay");
const {projects}=require("./inputs");
const plans=require("./plans.json");
const observed=require("./observations.json").records;
const proofs=require("./proofs.json").records;
const {hash}=require("../generate");
const {allowed,inputs}=require("./domain");
const report=replay();
const [prune,credit,search]=report.trials;

test("three pinned PRs, original proofs and complete observation coverage",()=>{
  assert.equal(report.releaseAuthorized,false);
  assert.deepEqual(report.summary,{projects:3,generated:31,observations:38575,violations:30,suggestedTests:9,
    permittedDifferences:1,provedVariants:1,openGoals:30,changedOnReviewerProbes:15,
    checkedByExamples:29,passedExamples:1});
  for(const t of report.trials){
    assert.equal(t.originalProof,"proved");
    assert.ok(t.review.agreement&&t.review.answers.every(a=>a.consistent==="yes"));
    for(const m of t.variants){
      assert.ok(m.witness);
      if(m.proof==="open-goal") assert.ok(m.violations>0&&!m.witness.allowed.includes(m.witness.actual));
    }
  }
});
test("a bound clamp passes the PR examples but changes the unconditional decision",()=>{
  const survivor=prune.variants.filter(v=>v.examplesPassed);
  assert.equal(survivor.length,1);
  const [r]=survivor;
  assert.equal(r.operator,"clamp-bound");
  assert.equal(r.violations,22);
  assert.deepEqual(r.distinguishedBy,["rules","usage"]);
  assert.deepEqual(r.witness,{args:["0","1",false,"1"],original:"true",actual:"false",allowed:["true"]});
  assert.equal(inputs("prune").filter(([a,,,d])=>BigInt(d)<=BigInt(a)).length,150);
  assert.equal(credit.variants.length,21);
  assert.ok(credit.variants.every(v=>v.examplesPassed===false));
  assert.equal(inputs("credit").filter(([a,b])=>a<8&&b<8).length,1024);
});
test("adjacent duplicates are distinguishable and permitted, both agents' proposed inputs miss them",()=>{
  const r=search.variants.find(v=>v.operator==="adjacent-match");
  assert.equal(r.outcome,"permitted-difference");
  assert.deepEqual(r.distinguishedBy,[]);
  assert.equal(r.proof,"proved");
  assert.equal(r.examplesPassed,null);
  assert.equal(r.violations,0);
  assert.equal(r.changed,75);
  assert.deepEqual(r.witness,{args:[[0,0],0],original:"Some(0)",actual:"Some(1)",allowed:["Some(0)","Some(1)"]});
  assert.deepEqual(allowed("search",[[],0]),["-"]);
});
test("missing, swapped, forgone and inconsistent results cannot replay",()=>{
  const p=projects[2],plan=plans.search;
  for(const edit of [
    a=>a.pop(),a=>a.push(a.at(-1)),a=>a.at(-2).outputs="",
    a=>a.at(-1).fixture=false,a=>a.at(-1).sha256=plan.sourceSha256,
    (a,b)=>b.pop(),(a,b)=>b.splice(-1,1,b.at(-2)),(a,b)=>b.at(-1).status="incomplete",
    (a,b)=>delete b.at(-2).artifacts.theorem,(a,b)=>b.at(-1).artifacts.contracts=hash("new rule"),
    (a,b)=>b.at(-1).diagnostic="out of memory",(a,b)=>b.at(-1).planId="new"
  ]){
    const a=structuredClone(observed), b=structuredClone(proofs);
    edit(a,b);
    assert.throws(()=>packet(p,plan,a,b));
  }
  const data=packet(p,plan,observed,proofs);
  assert.throws(()=>analyze(p,data,hash("replacement")),/pin/);
  const tampered=structuredClone(plan);
  tampered.mutants.pop();
  assert.throws(()=>verifyPlan(p,tampered));
});
test("stored references are pinned even if someone edits a reviewer, observation or proof in place",()=>{
  for(const record of [observed[0],proofs[0],require("./reviews.json").credit.reviews[1]]){
    try { record.override=true;assert.throws(()=>replay(),/pin mismatch/); }
    finally { delete record.override; }
  }
});
test("suggestions cover every demonstrated violation and keep caller choices separate",()=>{
  for(const [i,t] of report.trials.entries()){
    const ids=t.suggested.tests.flatMap(s=>s.newlyCovered);
    assert.deepEqual(ids.sort(),t.variants.filter(v=>v.violations).map(v=>v.id).sort());
    const {receipt}=packet(projects[i],plans[projects[i].id],observed,proofs);
    for(const s of t.suggested.tests){
      const k=receipt.probes.findIndex(p=>p.input===s.input);
      assert.ok(s.policy.allowed.includes(receipt.probes[k].original));
      for(const id of s.newlyCovered) assert.ok(!s.policy.allowed.includes(receipt.runs.find(r=>r.id===id).outputs[k]));
    }
  }
  assert.deepEqual(report.trials.map(t=>t.suggested.tests.length),[2,6,1]);
  assert.deepEqual(search.suggested.questions.map(q=>q.input),["[[0,0],0]"]);
});
