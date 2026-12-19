"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const {digest,validate,brief}=require("./brief");
const {infer}=require("./infer");
const {edit}=require("./edit");

function fixture(){
  const packet={
    subject:"Queue consumer",revision:"fixed-123",
    questions:[{id:"next",question:"Which value does the first read return after 4 then 8?",format:"decimal"},
      {id:"empty",question:"What happens on an empty queue?",format:["wait","error"]}],
    sources:[{id:"D",kind:"docs",origin:"policy.md#L1",text:"Read the oldest value, or wait."},
      {id:"C",kind:"caller",origin:"app.rt#L9",text:"assert_eq!(q.recv().await, 4)"},
      {id:"T",kind:"test",origin:"test.rt#L10",text:"expect(4); expect_wait();"}]};
  const packetId=validate(packet);
  const pair={packetId,reviews:["rules","usage"].map((role,i)=>({
    role,agent:"reader-"+i,promptSha256:brief(packet,role).promptSha256,
    findings:[
      {id:"next",requirement:"Oldest first",limit:"Two enqueues",docs:["4","D"],caller:["4","C"],test:["4","T"]},
      {id:"empty",requirement:"Wait on empty",limit:"No close",docs:["wait","D"],caller:[null],test:["wait","T"]}
    ]}))};
  const receipt={packetId,checks:packet.questions.map((q,i)=>({id:q.id,kind:"test",method:"Independent assertion check",
    reading:[i===0?"4":"wait","T"]}))};
  return {packet,packetId,pair,receipt};
}
const run=({packet,packetId,pair,receipt})=>infer(packet,packetId,pair,receipt,digest(receipt));

test("infer scoped predicates only from corroborated, independently checked answers",()=>{
  const f=fixture(),r=run(f);
  assert.deepEqual(r.withheld,[]);
  assert.equal(r.releaseAuthorized,false);
  assert.equal(r.autoApply,false);
  assert.deepEqual(r.results.map(a=>a.predicate.equals),["4","wait"]);
  assert.deepEqual(r.results[0].predicate,{question:f.packet.questions[0].question,equals:"4"});
  assert.equal(r.results[0].reviews[0].readings[0].citations[0].origin,"policy.md#L1");
  assert.notEqual(brief(f.packet,"rules").promptSha256,brief(f.packet,"usage").promptSha256);
  assert.throws(()=>brief(f.packet,"admin"));
  f.pair.reviews.reverse();
  f.pair.reviews[0].findings.reverse();
  assert.deepEqual(run(f).results,r.results);
});
test("no majority or source priority can erase a single contradiction",()=>{
  for(const source of ["docs","test","caller"]){
    const f=fixture();f.pair.reviews[0].findings[0][source][0]="8";
    const r=run(f);
    assert.deepEqual(r.withheld,["next"]);
    assert.equal(r.results[0].status,"conflict");
    assert.equal(r.results[0].predicate,null);
    assert.equal(r.results[0].witness.length,2);
    assert.equal(r.results[1].predicate.equals,"wait");
  }
});
test("both agents can agree on an unsupported answer and still be stopped",()=>{
  const f=fixture();
  for(const r of f.pair.reviews)for(const k of ["docs","caller","test"])r.findings[0][k][0]="8";
  assert.equal(run(f).results[0].status,"disagreement");
  f.receipt.checks.push({id:"next",kind:"docs",method:"Decode rule independently",reading:["8","D"]});
  const r=run(f).results[0];
  assert.equal(r.independentConflict,true);
  assert.deepEqual(r.conflicts,[]);
  assert.equal(r.status,"conflict");
});
test("separate ambiguity, disagreement, missing corroboration and missing independent checks",()=>{
  const f=fixture(),b=f.pair.reviews[1].findings[0];
  b.caller=["?","C"];
  assert.equal(run(f).results[0].status,"ambiguous");
  b.caller=[null];
  assert.equal(run(f).results[0].status,"disagreement");
  for(const r of f.pair.reviews) {
    r.findings[0].caller=[null];
    r.findings[0].docs=[null];
  }
  assert.equal(run(f).results[0].status,"insufficient");
  const clean=fixture();
  const report=infer(clean.packet,clean.packetId,clean.pair);
  assert.ok(report.results.every(r=>r.status==="unchecked"&&!r.predicate));
  clean.receipt.checks.shift();
  assert.deepEqual(run(clean).withheld,["next"]);
});
test("refuse forged authority, source swaps, incomplete findings and malformed values",()=>{
  for(const alter of [
    f=>f.pair.reviews.pop(),f=>f.pair.reviews.push(f.pair.reviews[0]),
    f=>f.pair.reviews[1].agent="READER-0",f=>f.pair.reviews[1].role="rules",
    f=>f.pair.reviews[1].promptSha256=f.pair.reviews[0].promptSha256,
    f=>f.pair.packetId=digest("wrong"),f=>f.pair.releaseAuthorized=true,
    f=>f.pair.reviews[1].findings.pop(),f=>f.pair.reviews[1].findings[1].id="next",
    f=>f.pair.reviews[0].findings[0].test=["8","D"],f=>f.pair.reviews[0].findings[0].docs=["4","D","D"],
    f=>f.pair.reviews[0].findings[0].caller=[null,"C"],f=>f.pair.reviews[0].findings[0].docs=["?"],
    f=>f.pair.reviews[1].findings[0].test=["4"],f=>f.pair.reviews[1].findings[0].test=["4","missing"],
    f=>f.pair.reviews[0].findings[0].test=[4,"T"],f=>f.pair.reviews[1].findings[0].test=["04","T"],
    f=>f.pair.reviews[0].findings[1].docs=["sometimes","D"],f=>f.receipt.checks.push(f.receipt.checks[0]),
    f=>f.receipt.checks[0].method="",f=>f.receipt.checks[0].reading=["4","D"],
    f=>f.packet.questions[0].question="New question?",f=>f.packet.sources[1].text+="!",
    f=>f.packet.sources[0].id="T",f=>f.packet.revision="changed",f=>f.packet.override=true
  ]){
    const f=fixture();alter(f);assert.throws(()=>run(f),undefined,String(alter));
  }
  const f=fixture();
  assert.throws(()=>infer(f.packet,f.packetId,f.pair,f.receipt,digest("different")),/unpinned/);
});
test("host perturbations are literal, scoped, unambiguous and invalidate all old evidence",()=>{
  const {packet,packetId,pair,receipt}=fixture();
  const spec={source:"D",before:"oldest",after:"newest $&"};
  const out=edit(packet,packetId,spec);
  assert.ok(out.synthetic);
  assert.equal(out.packet.sources[0].text,"Read the newest $& value, or wait.");
  assert.equal(validate(packet),packetId);
  assert.notEqual(out.packetId,packetId);
  assert.throws(()=>infer(out.packet,out.packetId,pair),/Stale/);
  pair.packetId=out.packetId;
  assert.throws(()=>infer(out.packet,out.packetId,pair,receipt,digest(receipt)),/Stale/);
  for(const changes of [{before:"e"},{before:"absent"},{before:""},{after:"oldest"},{source:"X"},{skip:true}])
    assert.throws(()=>edit(packet,packetId,{...spec,...changes}));
  assert.throws(()=>edit(packet,digest("bogus"),spec));
});
