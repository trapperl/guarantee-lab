"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const path=require("node:path");
const fs=require("node:fs");
const {id}=require("../v05/protocol.js");
const {compare,inputsFor}=require("./changes.js");
const {verify,main}=require("./review.js");
const {ledgerFor,extend}=require("./ledger.js");
const {cases}=require("./lab/cases.js");
const old=require("./lab/baseline.json");
const fixed=require("./lab/revision.json");
const ledger=require("./lab/ledger.json");

const policy=rows=>({version:1,id:"sample",function:"reorder",parameters:["stock","threshold"],rows});
const prior=policy([{when:[],allow:[1]}]);
const next=policy([{when:[["stock","<","threshold"]],allow:[1,2]},
  {when:[["stock","==","threshold"]],allow:[1]},
  {when:[["stock",">","threshold"]],allow:[1,3]}]);
const examples={kind:"policy",function:"reorder",parameters:["stock","threshold"],
  examples:[{args:[10,10],expected:1}]};

// Mock external identities in tests only. No agent can set the actual host pins.
function simulate(a,b,registry,change=()=>{}) {
  const diff=compare(a,b);
  const decision={changeId:diff.changeId,proposer:"engineering",reviewer:"independent",
    ledgerId:id(registry),explanations:diff.required.map(x=>({key:x.key,
      reason:"Exercise the proposed product exception for "+x.key,reference:"synthetic fixture",
      observation:"A known input in this region is "+JSON.stringify(x.first ?? x.key)}))};
  change(decision);
  const pins={GUARANTEE_BASELINE_ID:id(a),GUARANTEE_CANDIDATE_ID:id(b),
    GUARANTEE_DECISION_ID:id(decision),GUARANTEE_PROPOSER:decision.proposer,
    GUARANTEE_REVIEWER:decision.reviewer,GUARANTEE_LEDGER_ID:id(registry)};
  return (overrides={})=>verify(a,b,decision,registry,{...pins,...overrides});
}

test("a one-word boundary change would legalize the very defect under repair",()=>{
  const p=name=>path.join(__dirname,"examples",name);
  const report=main(["diff",p("reorder.txt"),p("reorder-proposal.txt")]);
  assert.equal(report.status,"explanation-required");
  assert.equal(report.compared,65536);
  assert.equal(report.changedPairs,256);
  assert.equal(report.removedOutputs,256);
  assert.deepEqual(report.required,[{key:"allow-0",count:256,
    membersId:id(Array.from({length:256},(_,k)=>257*k)),first:{args:[0,0],before:[1],after:[0]}}]);
});

test("all output groups, including scope loss, must be visible",()=>{
  const a=compare(prior,next);
  assert.deepEqual(a.required.map(g=>[g.key,g.count]),[["allow-2",32640],["allow-3",32640]]);
  const shrink=policy([{when:[["stock","==","threshold"]],exclude:true},
    {when:[["stock","!=","threshold"]],allow:[1]}]);
  const lost=compare(prior,shrink);
  assert.equal(lost.required[0].key,"drop-obligation-1");
  assert.equal(lost.required[0].count,256);
  assert.equal(compare(shrink,prior).required[0].key,"include-input-1");
  const restored=policy([{when:[["stock","==","threshold"]],allow:["stock"]},
    {when:[["stock","!=","threshold"]],allow:[1]}]);
  assert.equal(compare(shrink,restored).required.length,256);
  assert.deepEqual(inputsFor(shrink,restored,"include-input-42").inputs,[[42,42]]);
  assert.throws(()=>compare(prior,{...prior,parameters:["threshold","stock"]}),/signature/);
  assert.deepEqual(compare(prior,{...prior,id:"rename"}).required,[]);
});

test("review needs an exact explanation per new permission and independent pins",()=>{
  const valid=simulate(prior,next,examples);
  assert.equal(valid().status,"review-recorded");
  assert.equal(valid().releaseAuthorized,false);
  for(const k of ["BASELINE_ID","CANDIDATE_ID","DECISION_ID","LEDGER_ID","PROPOSER","REVIEWER"])
    assert.throws(()=>valid({["GUARANTEE_"+k]:"changed"}));
  for(const change of [
    d=>d.explanations.pop(), d=>d.explanations.push(d.explanations[0]),
    d=>d.explanations[0].reason=" ", d=>d.explanations[0].reference="",
    d=>d.explanations[0].observation="", d=>d.reviewer=d.proposer,
    d=>d.approved=true,d=>d.changeId=id("stale")
  ]) assert.throws(()=>simulate(prior,next,examples,change)());
});

test("a rationale cannot retire a frozen product witness or excuse a previous failing case",()=>{
  const protectedPair={...examples,examples:[{args:[1,2],expected:1}]};
  assert.throws(()=>simulate(prior,next,protectedPair)(),/protected observation/);
  assert.throws(()=>simulate(old,old,ledger)(),/cannot be waived/);
  assert.equal(simulate(old,fixed,ledger)().status,"review-recorded");
  const permitted=structuredClone(fixed);
  const r=permitted.rows.find(r=>r.name==="bad-boundary");
  Object.assign(r,{exit:0,outcome:"match",differences:0,reviewId:id("test")});
  const report=compare(fixed,permitted);
  assert.deepEqual(report.required[0].gained,["command-success","source-match"]);
  assert.equal(report.failures.length,1);
  assert.throws(()=>simulate(fixed,permitted,ledger)(),/cannot be waived/);
});

test("a successful result with a different review also needs justification",()=>{
  const changed=structuredClone(fixed);
  changed.rows[0].reviewId=id("different");
  assert.deepEqual(compare(fixed,changed).required[0].gained,["different-review"]);
  delete changed.rows[0].reviewId;
  assert.throws(()=>compare(fixed,changed),/requires a review ID/);
});

test("a changed scope, missing observation or reclassified control invalidates the replay",()=>{
  for(const edit of [
    b=>b.rows.pop(), b=>b.rows.reverse(), b=>b.rows[0].expected="observe",
    b=>b.rows[1].name=b.rows[0].name, b=>b.suite=id("reduced"),
    b=>b.rows[0].differences=1, b=>b.rows[0].outcome="pending",
    b=>b.rows[0].exit=null, b=>b.selfApproved=true
  ]) {
    const b=structuredClone(fixed);
    edit(b);
    assert.throws(()=>compare(old,b));
  }
});

test("the external ledger admits only appended cases and binds actual input contents",async()=>{
  const inputs=await cases();
  assert.deepEqual(ledgerFor(inputs),ledger);
  assert.equal(ledger.suite,old.suite);
  const revised=[...inputs,{...inputs[0],name:"next-control"}];
  const pin=id(ledger);
  assert.equal(extend(ledger,pin,revised).entries.length,ledger.entries.length+1);
  assert.throws(()=>extend(ledger,pin,inputs.slice(1)));
  assert.throws(()=>extend(ledger,id("other"),revised));
  revised[0]={...inputs[0],source:"replacement"};
  assert.throws(()=>extend(ledger,pin,revised));
});

test("two proposals gain review eligibility, neither gains an unattended or source match",()=>{
  for(const name of ["noise","simplify"]) {
    const candidate=require("./lab/proposals/"+name+".json");
    const diff=compare(old,candidate);
    assert.deepEqual(diff.required.map(x=>x.key),["review-probes","partial-answers"]);
    for(const row of diff.required) assert.deepEqual(row.gained,["command-success","review-eligible"]);
    assert.ok(diff.failures.find(x=>x.key==="live-approved"));
    assert.throws(()=>simulate(old,candidate,ledger)(),/cannot be waived/);
  }
  for (const name of ["speed","cost"])
    assert.deepEqual(compare(old,require("./lab/proposals/"+name+".json")).changed,[]);
  assert.equal(compare(old,require("./lab/proposals/usability.json")).lost.length,5);
});

test("all five proposal records and the v0.6 front end identify the actual tested bytes",()=>{
  const {digest}=require("../v03/spec.js");
  for (const name of ["speed","cost","simplify","noise","usability"]) {
    const bytes=fs.readFileSync(path.join(__dirname,"lab","proposals",name+".patch"));
    assert.equal(digest(bytes),require("./lab/proposals/"+name+".json").build);
  }
  assert.equal(digest(fs.readFileSync(path.join(__dirname,"cli.js"))),fixed.build);
  const delta=compare(old,fixed);
  assert.equal(delta.failures.length,0);
  assert.equal(delta.required.length,0);
  assert.equal(delta.lost.length,5);
});
