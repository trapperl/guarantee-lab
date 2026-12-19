#!/usr/bin/env node
"use strict";
const assert=require("node:assert/strict");
const {hash,digest}=require("../brief");
const {infer}=require("../infer");
const {print}=require("../cli");
const {cases}=require("./fixtures");
const {controls}=require("./controls");
const {load}=require("./inputs");
const {harness}=require("./native");
const pins=require("./pins.json"),native=require("./native.json"),reviews=require("./reviews.json");
const edits=require("./edits.json"),originals=require("./originals.json");
const conflicts={R:"resume",P:"front",I:"index"};

function verifyNative(record,root){
  assert.equal(record.conclusion,"success");
  assert.equal(record.rust,hash(record.output));
  assert.equal(record.rattle,record.rust);
  const rows=record.output.trimEnd().split("\n");
  assert.equal(rows.length,6);
  const [resume,base,changed,...runs]=rows;
  const message=(s,id)=>{
    const m=/^message([01]) index out of bounds: the len is (\d+) but the index is (\d+)$/.exec(s);
    assert.ok(m&&m[1]===id);
    return {length:m[2],index:m[3]};
  };
  const counts=runs.map((line,i)=>{
    const m=/^sample(\d) (\d+) (\d+)$/.exec(line);
    assert.ok(m&&Number(m[1])===i&&Number(m[2])===150&&Number(m[3])<=150);
    return Number(m[3]);
  });
  assert.match(resume,/^resume \d+$/);
  if(root)assert.equal(hash(harness(load(root))),record.program);
  return {resume:resume.split(" ")[1],before:message(base,"0"),after:message(changed,"1"),
    casesPerRun:150,mismatches:{original:counts[0],changed:counts[1],equivalent:counts[2]}};
}
function snapshot(name,packet){
  const pin=pins.snapshots[name],pair=reviews[name],receipt=controls(packet);
  assert.equal(digest(pair),pin.pair,"Review drift");
  const report=infer(packet,pin.packet,pair,receipt,pin.controls);
  return {name,synthetic:Object.hasOwn(edits,name),...report};
}
// A simulated failure of both reviewers. Copy the original answers onto
// the altered evidence and even rebind the IDs. The real pair is untouched.
function falseConsensus(key,packet){
  const target=conflicts[key],pin=pins.snapshots[key];
  const pair=structuredClone(reviews[edits[key].base]);
  pair.packetId=pin.packet;
  const r=infer(packet,pin.packet,pair,controls(packet),pin.controls);
  const answer=r.results.find(x=>x.id===target);
  assert.equal(answer.conflicts.length,0);
  return {key,target,status:answer.status,independentConflict:answer.independentConflict,
    withheld:answer.withheld};
}
function replay(root){
  for(const [name,value] of Object.entries({manifest:require("./manifest.json"),topics:require("./topics.json"),
    originals,reviews,native,edits,prompts:require("../prompts.json")}))
    assert.equal(digest(value),pins[name],name+" pin mismatch");
  const packets=cases(),observations=verifyNative(native,root);
  const trials=Object.entries(packets).map(([key,p])=>snapshot(key,p));
  const find=(key,id)=>trials.find(t=>t.name===key).results.find(r=>r.id===id);
  // Scoring is downstream of inference. The checker never receives the
  // expected outcome, the edit inventory or the original counterpart.
  const clean=trials.filter(t=>!t.synthetic).flatMap(t=>t.results);
  const challenges=Object.entries(conflicts).map(([key,id])=>{
    const r=find(key,id);
    const before=find(edits[key].base,id);
    return {key,id,previous:before.predicate?.equals??null,status:r.status,
      reviewers:r.conflicts,independent:r.independentConflict,blocked:r.withheld,
      values:r.witness?.map(w=>({kind:w.kind,value:w.value}))};
  });
  const attacks=Object.keys(conflicts).map(k=>falseConsensus(k,packets[k]));
  const unaffected=Object.entries(conflicts).flatMap(([key,id])=>{
    const rows=trials.find(t=>t.name===key).results;
    return rows.filter(r=>r.id!==id).map(r=>[r,find(edits[key].base,r.id)]);
  });
  const same=([a,b])=>a.status===b.status&&a.predicate?.equals===b.predicate?.equals;
  const equivalent=trials.find(t=>t.name==="E").results.every(r=>same([r,find("prune",r.id)]));
  // Compare measured behavior to claims only after collecting decisions.
  assert.equal(observations.resume,find("ring","resume").predicate?.equals);
  for(const id of ["length","index"]){
    assert.equal(observations.before[id],find("panic",id).predicate?.equals);
    assert.equal(observations.after[id],find("I",id).controls.find(c=>c.kind==="caller").value);
  }
  assert.equal(observations.mismatches.original,0);
  assert.ok(observations.mismatches.changed>0);
  assert.equal(observations.mismatches.equivalent,0);
  const summary={
    pullRequests:Object.keys(originals).length,snapshots:trials.length,
    agentFindings:trials.reduce((n,t)=>n+t.results.length*2,0),
    originalQuestions:clean.length,originalSupported:clean.filter(r=>r.status==="supported").length,
    originalWithheld:clean.filter(r=>r.withheld).map(r=>r.id),
    injectedConflicts:challenges.length,
    bothDetected:challenges.filter(r=>r.reviewers.length===2).length,
    withheldConflicts:challenges.filter(r=>r.status==="conflict"&&r.blocked).length,
    unchangedCompanions:unaffected.filter(same).length,
    falseConsensusBlocked:attacks.filter(a=>a.withheld&&a.independentConflict).length,
    equivalentPreserved:equivalent,missingRuleStatus:find("S","resume").status
  };
  return {releaseAuthorized:false,autoApply:false,gitSourcesVerified:!!root,summary,challenges,
    simulatedFalseConsensus:attacks,observations,trials};
}
function exportCase(kind,name){
  const packets=cases();
  assert.ok(Object.hasOwn(packets,name),"Unknown snapshot");
  const packet=packets[name];
  snapshot(name,packet);
  if(kind==="--packet")return packet;
  if(kind==="--pair")return reviews[name];
  if(kind==="--checks")return controls(packet);
  throw Error("Unknown export");
}
if(require.main===module){
  try{
    const [flag,arg,...extra]=process.argv.slice(2);
    if(extra.length||flag!==undefined&&!((flag==="--summary"&&!arg)||
       (["--sources","--packet","--pair","--checks"].includes(flag)&&arg)))
      throw Error("Expected --summary, --sources DIR or --packet|--pair|--checks SNAPSHOT");
    const result=replay(flag==="--sources"?arg:undefined);
    print(flag==="--summary"?result.summary:flag&&flag!=="--sources"?exportCase(flag,arg):result);
  }catch(e){console.error(e.message.slice(0,400));process.exitCode=2;}
}
module.exports={replay,exportCase,verifyNative,falseConsensus};
