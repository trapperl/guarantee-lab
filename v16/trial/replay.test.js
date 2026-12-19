"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const {replay,exportCase}=require("./replay"),{validate,digest}=require("../../v15/brief");
const {mutations}=require("../challenge"),{infer}=require("../infer");
const {assemble}=require("../packet"),{controls}=require("../checks");
const report=replay(),reviews=require("./reviews.json");

test("all original and edited records replay with the frozen reader",()=>{
  assert.deepEqual(report.summary,{pullRequests:6,originalQuestions:8,originalSupported:5,
    originalHeld:["help","lock","spawn"],originalExcerpts:24,recognizedExcerpts:18,
    fullLineHits:14,fullLineComplete:["block"],snapshots:24,agentFindings:48,generatedEdits:12,
    bothDetected:12,independentConflicts:12,withheld:12,simulatedConsensusBlocked:12,
    additionalCases:{m13:"conflict",m14:"uncertain",m15:"supported",m16:"unknown"}});
  assert.deepEqual(report.originals.map(r=>r.value),["-61","-32","Empty","Disconnected","0",null,null,null]);
  assert.equal(report.gitSourcesVerified||report.autoApply||report.releaseAuthorized,false);
  assert.equal(report.scan.sample,report.originals.length*3);
});
test("generated conflicts cite both the changed literal and the opposing source",()=>{
  const affected=new Set();
  for(const row of report.generated){
    const {change}=row,r=report.trials.find(t=>t.name===row.name).results[0];
    assert.deepEqual(r.conflicts,["rules","usage"]);
    assert.ok(r.witness.some(w=>w.source===change.source&&w.values[0]===change.after));
    assert.ok(r.witness.some(w=>w.source!==change.source&&w.values[0]===change.before));
    assert.equal(r.predicate,null);
    assert.ok(row.simulated.independentConflict&&row.simulated.withheld);
    affected.add(change.source);
  }
  assert.deepEqual(affected,new Set(["C","D","T"]));
});
test("holds survive apparent consensus and neutral renaming preserves the original result",()=>{
  const result=k=>report.trials.find(t=>t.name===k).results[0];
  for(const name of ["help","spawn","m16"]){
    const r=result(name);
    assert.equal(r.status,"unknown");
    assert.ok(r.reviews.every(review=>review.readings.filter(row=>row.state==="asserts").length>=2));
    assert.equal(r.predicate,null);
  }
  assert.deepEqual(result("m15").predicate,result("stall").predicate);
  assert.equal(result("m14").predicate,null);
  assert.ok(report.other.find(r=>r.name==="m13").simulated.independentConflict);
});
test("no review data is consulted during mutation or check generation",()=>{
  const p=exportCase("--packet","eof"),c=controls(p),pin=validate(p);
  const edited=mutations(p,pin);
  assert.throws(()=>mutations(p,digest("bogus")));
  const saved=reviews.eof;
  try{
    delete reviews.eof;
    assert.deepEqual(controls(p),c);
    assert.deepEqual(mutations(p,pin),edited);
  }finally{reviews.eof=saved;}
  assert.equal(validate(p),pin);
  for(const m of edited.mutations){
    assert.notEqual(m.packetId,pin);
    assert.throws(()=>infer(m.packet,m.packetId,saved),/Stale reviews/);
  }
  assert.equal(mutations(p,pin).skipped.length,0);
});
test("new input and value create new checks with no project lookup or answer list",()=>{
  const p=structuredClone(exportCase("--packet","block"));
  p.subject="Independent client";p.revision="new";
  p.sources[0].text="The getter reports 439810.";
  p.sources[1].text="return transport.current();";
  p.sources[2].text="assert_eq!(client.current(), 439810);";
  const a=controls(p);
  assert.deepEqual(a.checks.map(r=>r.values[0]||r.state),["439810","forwards","439810"]);
  const generated=mutations(p,a.packetId);
  assert.equal(generated.mutations.length,2);
  assert.deepEqual(generated.mutations.map(m=>m.change.after),["439811","439811"]);
  p.sources[2].text="assert_eq!(client.current(439810), 439810);";
  assert.equal(mutations(p,validate(p)).mutations.length,1);
});
test("local plans are bounded, verify all supplied file hashes and never follow citation paths",()=>{
  const source="first\nQuery returns 5.\n";
  const {hash}=require("../../v15/brief");
  const ref={file:"metadata/only",from:2,to:2,id:"D",kind:"docs",sha256:hash(source)};
  const plan={subject:"test",revision:"1",questions:[{id:"n",question:"Count?",format:"decimal"}],refs:[ref]};
  const p=assemble(plan,[source]);
  assert.equal(p.sources[0].text,"Query returns 5.");
  assert.throws(()=>assemble(plan,[source+"!"]));
  assert.throws(()=>assemble(plan,[]));
  for(const change of [{from:0},{to:4},{start:0},{start:3,end:1},{path:"another"}])
    assert.throws(()=>assemble({...plan,refs:[{...ref,...change}]},[source]));
});
test("bad exports, altered evidence, or stale checks cannot be used for a successful replay",()=>{
  assert.throws(()=>exportCase("--plan","m1"));
  assert.throws(()=>exportCase("--packet","__proto__"));
  for(const obj of [require("./originals.json").live,require("./extra.json").m13,
    reviews.block,require("./scan.json"),require("./topics.json").lock]){
    try{obj.unexpected=true;assert.throws(()=>replay(),/pin mismatch/);}
    finally{delete obj.unexpected;}
  }
});
