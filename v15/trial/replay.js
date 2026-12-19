#!/usr/bin/env node
"use strict";
const assert=require("node:assert/strict");
const {digest,hash}=require("../brief");
const {infer}=require("../infer");
const {print}=require("../cli");
const {cases}=require("./fixtures");
const {controls}=require("./controls");
const {harness}=require("./native");
const {load}=require("./inputs");
const pins=require("./pins.json"),reviews=require("./reviews.json"),native=require("./native.json");
const originals=require("./originals.json"),edits=require("./edits.json");
const scored={A:"skipped",B:"binary",C:"capacity",D:"first",H:"code"};

function verifyNative(record,root){
  assert.equal(record.conclusion,"success");
  assert.equal(hash(record.output),record.rust);
  assert.equal(record.rust,record.rattle);
  if(root)assert.equal(hash(harness(load(root))),record.program,"Program drift");
  const m=/^number (\d+) (\d+) (true|false)\nwrite_u32_le (\d+) (\d+)\ncapacity (\d+) (-\d+)\n$/.exec(record.output);
  assert.ok(m,"Malformed native output");
  return {binary:m[1],octal:m[2],invalidRejected:m[3]==="true",first:m[4],last:m[5],capacity:m[6],code:m[7]};
}
function snapshot(name,packet){
  const pin=pins.snapshots[name],pair=reviews[name],receipt=controls(packet);
  assert.equal(digest(pair),pin.pair,"Review drift");
  const report=infer(packet,pin.packet,pair,receipt,pin.controls);
  return {name,synthetic:Object.hasOwn(edits,name),...report};
}

// Deliberately defeat stale-ID detection in a copy to isolate the effect of
// the independent checks. Neither reviewer actually submitted these answers.
function simulate(name,packet,id){
  const pair=structuredClone(reviews[edits[name].base]),pin=pins.snapshots[name];
  pair.packetId=pin.packet;
  const result=infer(packet,pin.packet,pair,controls(packet),pin.controls).results.find(r=>r.id===id);
  assert.deepEqual(result.conflicts,[]);
  return {name,id,status:result.status,independentConflict:result.independentConflict,withheld:result.withheld};
}
function replay(root){
  for(const [key,value] of Object.entries({manifest:require("./manifest.json"),topics:require("./topics.json"),
    originals,edits,native,reviews,prompts:require("../prompts.json")}))
    assert.equal(digest(value),pins[key],key+" pin mismatch");
  const packets=cases(),observations=verifyNative(native,root);
  assert.deepEqual(Object.keys(packets).sort(),Object.keys(reviews).sort());
  const trials=Object.entries(packets).map(([name,p])=>snapshot(name,p));
  const find=(name,id)=>trials.find(t=>t.name===name).results.find(r=>r.id===id);
  const clean=trials.filter(t=>!t.synthetic).flatMap(t=>t.results);
  const unchanged=(name,r)=>{
    const previous=find(edits[name].base,r.id);
    return previous.status===r.status&&previous.predicate?.equals===r.predicate?.equals;
  };
  const challenges=Object.entries(scored).map(([name,id])=>{
    const r=find(name,id),base=edits[name].base;
    const rest=trials.find(t=>t.name===name).results.filter(a=>a.id!==id);
    return {name,id,previous:find(base,id).predicate?.equals??null,status:r.status,
      withheld:r.withheld,reviewers:r.conflicts,independentConflict:r.independentConflict,
      companionUnchanged:rest.every(a=>unchanged(name,a)),witness:r.witness};
  });
  const simulated=Object.entries({...scored,E:"code"}).map(([name,id])=>simulate(name,packets[name],id));
  // Compare separate observations only after the inferred predicates have been frozen.
  assert.deepEqual([observations.binary,observations.octal,observations.invalidRejected],["10","15",true]);
  for(const id of ["binary","octal"])assert.equal(find("117",id).predicate?.equals,"accept");
  for(const id of ["capacity","code","first"])
    assert.equal(find(id==="first"?"16":"10",id).predicate?.equals,observations[id]);
  const prior=require("../../v14/trial/replay").replay().trials.find(t=>t.name==="ring");
  assert.equal(prior.packetId,pins.snapshots.ring.packet);
  const summary={
    newPullRequests:Object.keys(originals).length-1,revisitedPullRequests:1,snapshots:trials.length,
    agentFindings:trials.reduce((n,t)=>n+t.results.length*2,0),
    originalQuestions:clean.length,originalSupported:clean.filter(r=>r.predicate).length,
    originalWithheld:clean.filter(r=>r.withheld).map(r=>({id:r.id,status:r.status})),
    skipCount:{previous:prior.results.find(r=>r.id==="skipped").status,
      now:find("ring","skipped").status,value:find("ring","skipped").predicate?.equals??null},
    injectedConflicts:challenges.length,bothDetected:challenges.filter(c=>c.reviewers.length===2).length,
    withheldConflicts:challenges.filter(c=>c.withheld&&c.status==="conflict").length,
    companionsUnchanged:challenges.filter(c=>c.companionUnchanged).length,
    simulatedConsensusConflictsBlocked:simulated.filter(c=>c.independentConflict&&c.withheld).length,
    cancellationWithRule:find("16","cancel").status,cancellationWithoutRule:find("F","cancel").status,
    discretionaryError:find("E","code").status,
    equivalentPreserved:trials.find(t=>t.name==="G").results.every(r=>unchanged("G",r))
  };
  return {releaseAuthorized:false,autoApply:false,gitSourcesVerified:!!root,
    summary,challenges,simulatedFalseConsensus:simulated,observations,trials};
}
function exportCase(flag,name){
  const packets=cases();
  assert.ok(Object.hasOwn(packets,name),"Unknown snapshot");
  const packet=packets[name];
  snapshot(name,packet);
  if(flag==="--packet")return packet;
  if(flag==="--pair")return reviews[name];
  if(flag==="--checks")return controls(packet);
  throw Error("Unknown export");
}
if(require.main===module){
  try{
    const [flag,arg,...extra]=process.argv.slice(2);
    if(extra.length||flag!==undefined&&!((flag==="--summary"&&!arg)||
       (["--sources","--packet","--pair","--checks"].includes(flag)&&arg)))
      throw Error("Expected --summary, --sources DIR or --packet|--pair|--checks SNAPSHOT");
    const r=replay(flag==="--sources"?arg:undefined);
    print(flag==="--summary"?r.summary:flag&&flag!=="--sources"?exportCase(flag,arg):r);
  }catch(e){console.error(e.message.slice(0,400));process.exitCode=2;}
}
module.exports={replay,exportCase,verifyNative};
