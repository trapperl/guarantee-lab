"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const {replay,exportCase,verifyNative}=require("./replay");
const {cases}=require("./fixtures");
const {controls}=require("./controls");
const {digest}=require("../brief");
const {infer}=require("../infer");
const reviews=require("./reviews.json"),native=require("./native.json");
const report=replay();
const result=(name,id)=>report.trials.find(t=>t.name===name).results.find(r=>r.id===id);

test("reconstruct eight packets and all independent inferences",()=>{
  assert.deepEqual(report.summary,{pullRequests:3,snapshots:8,agentFindings:32,
    originalQuestions:6,originalSupported:5,originalWithheld:["skipped"],injectedConflicts:3,
    bothDetected:3,withheldConflicts:3,unchangedCompanions:3,falseConsensusBlocked:3,
    equivalentPreserved:true,missingRuleStatus:"ambiguous"});
  assert.equal(result("panic","index").predicate.equals,"18446744073709551615");
  assert.equal(result("ring","skipped").status,"ambiguous");
  assert.deepEqual(result("ring","skipped").reviews.map(r=>r.readings[1].value),[null,"?"]);
  assert.equal(result("S","resume").predicate,null);
  assert.equal(report.releaseAuthorized,false);
});
test("changing each source family independently produces a concrete contradictory pair",()=>{
  for(const [key,id,kind,value,other] of [
    ["R","resume","docs","99","97"],["P","front","test","prune","keep"],
    ["I","index","caller","2","18446744073709551615"]
  ]){
    const r=result(key,id);
    assert.equal(r.status,"conflict");
    assert.deepEqual(r.conflicts,["rules","usage"]);
    assert.equal(r.independentConflict,true);
    assert.equal(r.predicate,null);
    assert.ok(r.witness.some(v=>v.kind===kind&&v.value===value));
    assert.ok(r.witness.some(v=>v.kind!==kind&&v.value===other));
  }
  assert.ok(report.simulatedFalseConsensus.every(r=>r.withheld&&r.independentConflict));
});
test("the independent readers derive facts from content, not the snapshot name",()=>{
  const p=cases();
  p.panic.sources.find(s=>s.id==="T3").text=p.panic.sources.find(s=>s.id==="T3").text.replace("18446744073709551615","7");
  const c=controls(p.panic);
  assert.equal(c.checks.find(v=>v.kind==="test"&&v.id==="index").reading[0],"7");
  p.prune.sources.find(s=>s.id==="T1").text=p.prune.sources.find(s=>s.id==="T1").text.replace("upper >=","upper >");
  assert.equal(controls(p.prune).checks.find(v=>v.id==="tie"&&v.kind==="test").reading[0],"prune");
  p.ring.questions[0].question="Unrelated question";
  assert.throws(()=>controls(p.ring),/Unsupported/);
});
test("control observations bind the native run and cross-compiler agreement",()=>{
  assert.deepEqual(report.observations.mismatches,{original:0,changed:20,equivalent:0});
  assert.equal(report.observations.after.index,"2");
  assert.equal(report.observations.resume,"97");
  for(const change of [{output:native.output+"extra"},{rattle:digest("bogus")},{conclusion:"failure"}])
    assert.throws(()=>verifyNative({...native,...change}));
});
test("exports reproduce the decision and changed evidence fails replay",()=>{
  const p=exportCase("--packet","P"),pair=exportCase("--pair","P"),c=exportCase("--checks","P");
  assert.deepEqual(infer(p,digest(p),pair,c,digest(c)).withheld,["front"]);
  assert.throws(()=>exportCase("--packet","__proto__"));
  for(const obj of [native,reviews.P,require("./originals.json").ring,require("./edits.json").P]){
    try{obj.skip=true;assert.throws(()=>replay(),/pin mismatch/);}
    finally{delete obj.skip;}
  }
});
