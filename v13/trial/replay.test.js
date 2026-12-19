"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const {replay,verifyProofs,verifyNative}=require("./replay");
const {problems}=require("./problems");
const {exercise}=require("./replacements");
const proofs=require("./proofs.json"),reviews=require("./reviews.json");
const report=replay(),[search,ring,json]=report.trials;
test("three PR targets, two independent assignments per plan and seven decisions",()=>{
  assert.deepEqual(report.summary,{projects:3,proposals:7,reviewFindings:14,strategyChecks:2386,
    bothFoundExclusions:5,outcomes:{overconstrained:5,candidate:1,incomplete:1},
    nativeTargets:15,proved:11,openGoals:4});
  assert.equal(report.releaseAuthorized,false);
  assert.equal(report.autoApply,false);
  for(const t of report.trials){
    assert.equal(t.tested.length,t.results.length*2);
    for(const r of t.results){
      assert.equal(new Set(r.reviews.map(v=>v.agent)).size,2);
      for(const v of r.reviews)assert.ok(v.valid&&v.intended);
      const measured=t.tested.filter(s=>s.key===r.key);
      assert.ok(measured.every(x=>x.checked>=t.inputs));
      assert.ok(measured.every(x=>(x.excluded>0)===(r.status==="overconstrained")));
    }
  }
});
test("a proof on the original does not make extra tie-breaking requirements necessary",()=>{
  for(const r of search.results){
    assert.equal(r.status,"overconstrained");
    assert.ok(r.reviews.every(v=>v.outcome==="good-output-excluded"));
    const runs=proofs.records.filter(x=>x.kind==="search"&&x.key===r.key);
    assert.deepEqual(runs.map(x=>x.status),["proved","open-goal"]);
    assert.equal(runs[0].artifacts.contracts,runs[1].artifacts.contracts);
  }
  assert.equal(proofs.records.find(r=>r.variant==="adjacent"&&r.key==="original").status,"proved");
});
test("separate preserved FIFO implementations from a surviving wrong slot",()=>{
  const [full,partial]=ring.results;
  assert.equal(full.status,"candidate");
  assert.equal(full.probe.validPairs,1552);
  assert.equal(full.probe.excludedGood,0);
  assert.equal(full.probe.retainedWrong,0);
  assert.equal(partial.status,"incomplete");
  assert.deepEqual(partial.probe.remainingWitness,{args:[0,1,2],output:0});
  assert.equal(partial.probe.retainedWrong,885);
  const runs=proofs.records.filter(r=>r.kind==="ring"&&r.key==="cyclic");
  assert.deepEqual(runs.map(r=>r.status),["proved","proved","open-goal"]);
  assert.equal(new Set(runs.map(r=>r.artifacts.rto)).size,3);
});
test("semantic JSON differences are checked separately from representation preferences",()=>{
  assert.deepEqual(json.results.map(r=>r.key),["ordered","literalSlash","longControl"]);
  for(const r of json.results)assert.ok(r.reviews.every(v=>v.outcome==="good-output-excluded"));
  const d=problems()[2],changed=structuredClone(reviews.json);
  changed.reviews[1].findings[0].output=d.rows[0].original;
  assert.throws(()=>exercise(d,changed),/differs/);
});
test("missing, inconsistent and incomplete verification evidence is rejected",()=>{
  for(const alter of [
    r=>r.pop(),r=>r[2]=r[1],r=>r.at(-1).diagnostic="timeout",r=>r.at(-1).status="incomplete",
    r=>r[0].exit=1,r=>delete r[2].artifacts.theorem,r=>r[1].artifacts.rto=r[3].artifacts.rto,
    r=>r[4].amended=r[4].sourceSha256,r=>r[1].compiled="wrong"
  ]){
    const rows=structuredClone(proofs.records);
    alter(rows);assert.throws(()=>verifyProofs(rows));
  }
  const d=problems();
  d[1].rows[0].original++;
  assert.throws(()=>verifyNative(d));
  for(const record of [proofs.records[0],require("./diagnostics.json").records[0],reviews.search,
    require("../prompts.json"),require("./plans.json")[1]]){
    try{record.fake=true;assert.throws(()=>replay(),/pin mismatch/);}
    finally{delete record.fake;}
  }
});
