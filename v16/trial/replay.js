#!/usr/bin/env node
"use strict";
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const {digest,hash}=require("../../v15/brief"),{print}=require("../cli");
const {infer}=require("../infer"),{controls}=require("../checks");
const {cases,challenges}=require("./fixtures"),{discovery}=require("./discovery");
const {plan}=require("./inputs"),pins=require("./pins.json");
const reviews=require("./reviews.json"),originals=require("./originals.json"),scan=require("./scan.json");
const manifest=require("./manifest.json");

function verify(root){
  for(const file of ["v16/extract.js","v16/checks.js","v16/scan.js","v16/infer.js",
    "v15/brief.js","v15/prompts.json","v15/infer.js","v14/brief.js","v14/prompts.json"]){
    assert.equal(hash(fs.readFileSync(path.resolve(__dirname,"../..",file))),pins.reader[file],"Reader drift: "+file);
  }
  for(const [name,value] of Object.entries({manifest,topics:require("./topics.json"),originals,
    extra:require("./extra.json"),reviews,scan}))assert.equal(digest(value),pins[name],name+" pin mismatch");
  if(root)assert.deepEqual(discovery(root),scan,"Full-source discovery drift");
}
function snapshot(name,packet){
  const pin=pins.snapshots[name];
  assert.equal(digest(reviews[name]),pin.pair,"Review drift");
  const report=infer(packet,pin.packet,reviews[name]);
  assert.equal(report.controlSha256,pin.controls,"Control drift");
  return {name,synthetic:!Object.hasOwn(originals,name),...report};
}
function simulate(name,base,packet){
  // Rebind a copy of both original readings to the changed input so the
  // run exercises the checker even if the stale-review guard is bypassed.
  const pin=pins.snapshots[name].packet,pair=structuredClone(reviews[base]);
  pair.packetId=pin;
  const r=infer(packet,pin,pair).results[0];
  assert.deepEqual(r.conflicts,[]);
  return {status:r.status,withheld:r.withheld,independentConflict:r.independentConflict};
}
function replay(root){
  verify(root);
  const packets=cases(),changes=challenges();
  assert.deepEqual(Object.keys(packets).sort(),Object.keys(reviews).sort());
  const trials=Object.entries(packets).map(([name,p])=>snapshot(name,p));
  const result=name=>trials.find(t=>t.name===name).results[0];
  const clean=Object.keys(originals).map(name=>{
    const r=result(name);
    const unknown=r.controls.filter(row=>row.state==="unknown").map(row=>row.source);
    return {name,status:r.status,value:r.predicate?.equals??null,unknown};
  });
  const generated=Object.entries(changes).filter(([,m])=>m.generated).map(([name,m])=>{
    const r=result(name);
    return {name,base:m.base,change:m.change,status:r.status,withheld:r.withheld,
      reviewers:r.conflicts,independent:r.independentConflict,simulated:simulate(name,m.base,packets[name])};
  });
  const other=Object.entries(changes).filter(([,m])=>!m.generated).map(([name,m])=>{
    const r=result(name);
    return {name,status:r.status,value:r.predicate?.equals??null,reviewers:r.conflicts,
      simulated:simulate(name,m.base,packets[name])};
  });
  const summary={
    pullRequests:Object.keys(manifest).length,originalQuestions:clean.length,
    originalSupported:clean.filter(r=>r.status==="supported").length,
    originalHeld:clean.filter(r=>r.status!=="supported").map(r=>r.name),
    originalExcerpts:scan.sample,recognizedExcerpts:scan.sample-clean.reduce((n,r)=>n+r.unknown.length,0),
    fullLineHits:scan.fullLineHits,fullLineComplete:scan.completePackets,
    snapshots:trials.length,agentFindings:trials.reduce((n,t)=>n+t.results.length*2,0),
    generatedEdits:generated.length,bothDetected:generated.filter(m=>m.reviewers.length===2).length,
    independentConflicts:generated.filter(m=>m.independent).length,withheld:generated.filter(m=>m.withheld).length,
    simulatedConsensusBlocked:generated.filter(m=>m.simulated.withheld&&m.simulated.independentConflict).length,
    additionalCases:Object.fromEntries(other.map(m=>[m.name,m.status]))
  };
  return {releaseAuthorized:false,autoApply:false,gitSourcesVerified:!!root,frozenReader:pins.freeze,
    summary,originals:clean,generated,other,scan,trials};
}
function exportCase(flag,name){
  const packets=cases();
  assert.ok(Object.hasOwn(packets,name),"Unknown snapshot");
  const packet=packets[name];
  snapshot(name,packet);
  if(flag==="--packet")return packet;
  if(flag==="--pair")return reviews[name];
  if(flag==="--checks")return controls(packet);
  if(flag==="--plan")return plan(name);
  throw Error("Unknown export");
}
if(require.main===module){
  try{
    const [flag,arg,...extra]=process.argv.slice(2);
    if(extra.length||flag!==undefined&&!((flag==="--summary"&&!arg)||
       (["--sources","--packet","--pair","--checks","--plan"].includes(flag)&&arg)))
      throw Error("Expected --summary, --sources DIR or --packet|--pair|--checks|--plan NAME");
    const r=replay(flag==="--sources"?arg:undefined);
    print(flag==="--summary"?r.summary:flag&&flag!=="--sources"?exportCase(flag,arg):r);
  }catch(e){console.error(e.message.slice(0,400));process.exitCode=2;}
}
module.exports={replay,exportCase};
