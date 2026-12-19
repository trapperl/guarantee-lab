#!/usr/bin/env node
"use strict";
const assert=require("node:assert/strict");
const {hash}=require("../../v12/generate");
const {digest,propose}=require("../propose");
const {assess}=require("../review");
const {problems}=require("./problems");
const {sources,builds,file}=require("./files");
const {generate}=require("./json-input");
const {runtime}=require("./ring-run");
const {exercise}=require("./replacements");
const pins=require("./pins.json"),proofs=require("./proofs.json"),reviews=require("./reviews.json");
const diagnostics=require("./diagnostics.json"),measured=require("./runtime.json");
const plans=require("./plans.json"),messages=require("./messages.json");
const ring=require("./ring.json"),render=require("./render.json"),prompts=require("../prompts.json");

function verifyProofs(records,units){
  const seen=new Set(),byKind=new Map();
  for(const plan of plans.filter(p=>p.subject.kind!=="json")){
    const {kind,name}=plan.subject;
    const variants=kind==="ring"?["original","equivalent","cursor"]:["original","adjacent"];
    const keys=["original",...plan.proposals.map(r=>r.key)];
    byKind.set(kind,{name,variants,keys});
    for(const v of variants)for(const k of keys)seen.add([kind,v,k].join("/"));
  }
  assert.equal(records.length,seen.size);
  if(units)assert.equal(units.length,seen.size);
  for(const [i,r] of records.entries()){
    const {kind,variant,key,artifacts:a,status,exit,diagnostic}=r;
    assert.ok(seen.delete([kind,variant,key].join("/")),"Duplicate or extra proof record");
    const baseline=records.find(b=>b.kind===kind&&b.variant===variant&&b.key==="original");
    const reference=records.find(b=>b.kind===kind&&b.variant==="original"&&b.key===key);
    assert.ok(baseline&&reference);
    assert.equal(r.sourceSha256,baseline.sourceSha256);
    if(variant==="original")assert.equal(r.sourceSha256,plans.find(p=>p.subject.kind===kind).subject.sourceSha256);
    assert.equal(r.amended===r.sourceSha256,key==="original");
    assert.equal(a.rto,baseline.artifacts.rto);
    assert.equal(a.rti,reference.artifacts.rti);
    assert.equal(a.contracts,reference.artifacts.contracts);
    const proved=status==="proved";
    assert.ok(proved||status==="open-goal");
    if(key==="original"||variant==="original"||variant==="equivalent")assert.ok(proved);
    assert.equal(exit,proved?0:1);
    const tick=String.fromCharCode(96);
    assert.equal(diagnostic,proved?null:"error: "+tick+byKind.get(kind).name+tick+" has goals that its tactic doesn't prove");
    assert.deepEqual(Object.keys(a).sort(),["rti","rto","contracts",...(proved?["theorem","typing"]:[])].sort());
    for(const value of [r.compiled,r.amended,r.sourceSha256,...Object.values(a)])assert.match(value,/^[0-9a-f]{64}$/);
    if(units){
      const {text,support,name,...input}=units[i];
      const {artifacts,status,exit,diagnostic,...actual}=r;
      assert.deepEqual(actual,input);
    }
  }
  assert.equal(seen.size,0);
}
function verifyNative(data,root){
  for(const job of [proofs,measured,diagnostics])assert.equal(job.conclusion,"success");
  verifyProofs(proofs.records,root?builds(sources(root)):undefined);
  const r=data.find(d=>d.subject.kind==="ring");
  const lines=r.rows.map(({args,original},i)=>[...args,original,...r.variants.map(v=>v.outputs[i])].join(" ")+"\n").join("");
  assert.equal(measured.record.observations,hash(lines));
  assert.equal(measured.record.count,r.rows.length);
  assert.deepEqual(diagnostics.records.map(r=>r.id),["original","solidus","short","reorder","drop"]);
  if(root){
    const {units,program}=runtime(root);
    assert.equal(measured.record.program,hash(program));
    assert.deepEqual(measured.record.bodies,units.map(({id,sha256})=>({id,sha256})));
    const encoder=generate(file(root,render));
    assert.deepEqual(encoder.inputs,messages);
    assert.deepEqual(encoder.variants.map(({id,sha256})=>({id,sha256})),
      diagnostics.records.map(({id,sha256})=>({id,sha256})));
  }
}
function replay(root){
  for(const [key,value] of Object.entries({plans,reviews,proofs,ring,render,prompts,runtime:measured,messages,diagnostics}))
    assert.equal(digest(value),pins[key],key+" pin mismatch");
  const data=problems();
  verifyNative(data,root);
  const trials=data.map((d,i)=>{
    const {kind}=d.subject,p=plans[i];
    const regenerated=propose(d,p.evidenceSha256);
    assert.deepEqual(regenerated,p);
    const tested=exercise(d,reviews[kind]);
    const report=assess(d,p.evidenceSha256,reviews[kind]);
    return {kind,inputs:d.rows.length,tested,...report};
  });
  const results=trials.flatMap(t=>t.results),tested=trials.flatMap(t=>t.tested);
  const summary={projects:trials.length,proposals:results.length,reviewFindings:tested.length,
    strategyChecks:tested.reduce((sum,r)=>sum+r.checked,0),bothFoundExclusions:results.filter(r=>
      r.reviews.every(v=>v.outcome==="good-output-excluded")).length,
    outcomes:Object.fromEntries([...new Set(results.map(r=>r.status))].map(s=>[s,results.filter(r=>r.status===s).length])),
    nativeTargets:proofs.records.length,proved:proofs.records.filter(r=>r.status==="proved").length,
    openGoals:proofs.records.filter(r=>r.status==="open-goal").length};
  return {releaseAuthorized:false,autoApply:false,scope:"Replay of recorded native evidence and local policy checks",
    sourcesVerified:!!root,summary,trials};
}
if(require.main===module){
  try{
    const [flag,arg,...rest]=process.argv.slice(2);
    if(rest.length||flag!==undefined&&!((flag==="--summary"&&!arg)||
      (["--sources","--evidence","--pair"].includes(flag)&&arg)))
      throw Error("Expected --summary, --sources DIR or --evidence|--pair search|ring|json");
    const result=replay(flag==="--sources"?arg:undefined);
    let out=flag==="--summary"?result.summary:result;
    if(flag==="--evidence"||flag==="--pair"){
      assert.ok(Object.hasOwn(reviews,arg),"Unknown trial target");
      out=flag==="--pair"?reviews[arg]:problems().find(p=>p.subject.kind===arg);
    }
    console.log(JSON.stringify(out,null,2));
  }catch(e){console.error(e.message.slice(0,500));process.exitCode=2;}
}
module.exports={replay,verifyProofs,verifyNative};
