#!/usr/bin/env node
"use strict";
const assert=require("node:assert/strict");
const {projects,load}=require("./inputs");
const plans=require("./plans.json"), reviews=require("./reviews.json"), prompts=require("./prompts.json");
const predictions=require("./probes.json");
const proofs=require("./proofs.json"), observations=require("./observations.json");
const {checkReviews,challenge}=require("../challenge");
const {inputs,allowed}=require("./domain");
const {hash}=require("../generate");
const {assess}=require("../assess");
const {checks}=require("../checks");
const digest=value=>hash(JSON.stringify(value));
const isHash=s=>typeof s==="string"&&/^[a-f0-9]{64}$/.test(s);

function verifyPlan(p,plan) {
  const {planId,...body}=plan;
  assert.equal(digest(body),planId);
  assert.equal(plan.sourceSha256,p.files.find(f=>f.path.endsWith(".rt")).sha256);
  assert.equal(plan.name,p.id==="search"?"find":p.id);
  assert.equal(plan.releaseAuthorized,false);
  assert.equal(plan.truncated,false);
  assert.equal(plan.limit,32);
  assert.ok(plan.mutants.length&&plan.proposals===plan.mutants.length);
  assert.equal(new Set(plan.mutants.map(m=>m.sha256)).size,plan.mutants.length);
  for(const m of plan.mutants) {
    assert.ok(isHash(m.sha256)&&m.sha256!==plan.sourceSha256);
    assert.equal(m.id,digest([plan.version,plan.sourceSha256,plan.name,m.sha256]).slice(0,24));
  }
}

function verifyProof(r,base,name) {
  const proved=r.status==="proved";
  assert.ok(proved||r.status==="open-goal");
  assert.equal(r.exit,proved?0:1);
  if(proved) assert.equal(r.diagnostic,null);
  else assert.equal(r.diagnostic,"error: "+String.fromCharCode(96)+name+String.fromCharCode(96)+" has goals that its tactic doesn't prove");
  const artifacts=["rti","rto","contracts",...(proved?["theorem","typing"]:[])];
  assert.deepEqual(Object.keys(r.artifacts).sort(),artifacts.sort());
  assert.ok(isHash(r.compiled)&&Object.values(r.artifacts).every(isHash));
  for(const k of ["rti","contracts"]) assert.equal(r.artifacts[k],base.artifacts[k]);
}

// "1"/"0" are booleans for the predicates. For find, "-" is None and
// the digits encode Some(index). Use strings to retain every i128 bit.
function decode(id,s) {
  if(id==="search") return s==="-"?"None":"Some("+s+")";
  return s==="1"?"true":"false";
}

function packet(p,plan,records,proofRecords,root) {
  verifyPlan(p,plan);
  const review=checkReviews(plan,reviews[p.id]);
  const [host,...rows]=records.filter(r=>r.project===p.id);
  const proof=proofRecords.filter(r=>r.project===p.id);
  const expect=[{id:"original",sha256:plan.sourceSha256},...plan.mutants];
  const domain=inputs(p.id),base=rows[0],search=p.id==="search";
  assert.equal(host.planId,plan.planId);
  assert.equal(host.digest,hash(rows.map(r=>r.outputs).join("\n")));
  assert.deepEqual(host.tested,rows.map(r=>r.fixture));
  assert.equal(base.fixture,search?null:true);
  assert.equal(proof[0].status,"proved");
  assert.equal(rows.length,expect.length);
  assert.equal(proof.length,expect.length);
  assert.equal(new Set(proof.map(r=>r.artifacts.rto)).size,expect.length);
  const fresh=root?load(root,p):null;
  if(fresh) assert.deepEqual(challenge(fresh.source,plan.name,reviews[p.id]).plan,plan);
  for(const [i,m] of expect.entries()){
    for(const r of [rows[i],proof[i]]){
      assert.equal(r.planId,plan.planId);
      assert.equal(r.id,m.id);
      assert.equal(r.sha256,m.sha256);
    }
    verifyProof(proof[i],proof[0],plan.name);
    if(fresh) {
      const v=fresh.variants[i];
      assert.equal(hash(v.text),m.sha256);
      assert.equal(hash(search?v.text:v.fn.source+"\n"),proof[i].compiled);
    }
    const {outputs,fixture}=rows[i];
    assert.equal(outputs.length,domain.length);
    assert.ok((search?/^[0123-]+$/:/^[01]+$/).test(outputs));
    assert.ok(search?fixture===null:typeof fixture==="boolean");
    if(!search) {
      const covered=([a,b,mode,d])=>p.id==="credit"?a<8&&b<8:BigInt(d)<=BigInt(a);
      assert.equal(fixture,domain.every((args,k)=>!covered(args)||allowed(p.id,args).includes(outputs[k])));
    }
  }
  const probes=domain.map((args,k)=>({
    input:JSON.stringify(args),original:decode(p.id,base.outputs[k]),
    policy:{source:p.repo+"@"+p.head+" "+plan.name+" postconditions (trial interpretation)",
      allowed:allowed(p.id,args).map(s=>decode(p.id,s))}
  }));
  const runs=rows.slice(1).map(({id,sha256,outputs})=>({
    id,sha256,status:"executed",outputs:[...outputs].map(s=>decode(p.id,s))
  }));
  return {review,proof,rows,receipt:{planId:plan.planId,probes,runs}};
}

function analyze(p,data,pin) {
  const {review,proof,rows,receipt}=data;
  const report=assess(plans[p.id],receipt,pin);
  assert.equal(report.baselineConflicts.length,0);
  const reviewers=review.answers.map(({role})=>{
    const indices=predictions[p.id][role].map(([args,expected])=>{
      const k=receipt.probes.findIndex(o=>o.input===JSON.stringify(args));
      assert.ok(k>=0,"Missing reviewer probe");
      assert.equal(receipt.probes[k].original,expected);
      return k;
    });
    return {role,indices};
  });
  const variants=report.results.map(({id,operator,outcome,observations,action},i)=>{
    const diff=observations.filter(o=>o.original!==o.actual);
    const bad=diff.filter(o=>o.outcome==="policy-violation");
    // Prefer a short readable input among equally decisive witnesses.
    const w=(bad.length?bad:diff).sort((x,y)=>x.input.length-y.input.length)[0];
    const witness=w?{args:JSON.parse(w.input),original:w.original,actual:w.actual,allowed:w.policy.allowed}:null;
    const distinguishedBy=reviewers.filter(({indices})=>indices.some(k=>
      observations[k].original!==observations[k].actual)).map(r=>r.role);
    return {id,operator,examplesPassed:rows[i+1].fixture,distinguishedBy,proof:proof[i+1].status,outcome,
      changed:diff.length,violations:bad.length,witness,action};
  });
  return {pr:p.repo+"#"+p.number,name:plans[p.id].name,review,inputs:receipt.probes.length,
    originalProof:proof[0].status,receiptSha256:report.receiptSha256,suggested:checks(report),variants};
}

function replay(root) {
  const pins=require("./pins.json");
  for(const [key,item] of Object.entries({projects,prompts,reviews,probes:predictions,plans,proofs,observations}))
    assert.equal(digest(item),pins[key],key+" pin mismatch");
  for(const r of [proofs,observations]) assert.equal(r.conclusion,"success");
  const total=projects.reduce((n,p)=>n+plans[p.id].mutants.length,0);
  assert.equal(proofs.records.length,total+projects.length);
  assert.equal(observations.records.length,total+2*projects.length);
  const trials=projects.map(p=>{
    const data=packet(p,plans[p.id],observations.records,proofs.records,root);
    return analyze(p,data,pins.receipts[p.id]);
  });
  const all=trials.flatMap(t=>t.variants);
  const summary={
    projects:trials.length,generated:all.length,observations:trials.reduce((n,t)=>n+t.inputs*(1+t.variants.length),0),
    violations:all.filter(r=>r.outcome==="policy-violation").length,
    suggestedTests:trials.reduce((n,t)=>n+t.suggested.tests.length,0),
    permittedDifferences:all.filter(r=>r.outcome==="permitted-difference").length,
    provedVariants:all.filter(r=>r.proof==="proved").length,
    openGoals:all.filter(r=>r.proof==="open-goal").length,
    changedOnReviewerProbes:all.filter(r=>r.distinguishedBy.length).length,
    checkedByExamples:all.filter(r=>r.examplesPassed!==null).length,
    passedExamples:all.filter(r=>r.examplesPassed===true).length
  };
  return {releaseAuthorized:false,scope:"Stored evidence, no compiler invocation",
    regenerated:!!root,summary,trials};
}
if(require.main===module) {
  try{
    const [flag,value,...rest]=process.argv.slice(2);
    if(flag!==undefined&&(!["--sources","--receipt"].includes(flag)||!value||rest.length))
      throw Error("Expected --sources DIR or --receipt prune|credit|search");
    const report=replay(flag==="--sources"?value:undefined);
    if(flag==="--receipt"){
      const p=projects.find(p=>p.id===value);
      assert.ok(p,"Unknown project");
      console.log(JSON.stringify(packet(p,plans[p.id],observations.records,proofs.records).receipt));
    } else console.log(JSON.stringify(report,null,2));
  }catch(e){console.error(e.message.slice(0,500));process.exitCode=2;}
}
module.exports={replay,packet,analyze,verifyPlan};
