"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const {propose,digest,evaluateOutput}=require("./propose");
const {assess}=require("./review");
const {brief}=require("./brief");
const {insert}=require("./clauses");
const {problems}=require("./trial/problems");
const reviews=require("./trial/reviews.json");
const [search,ring,json]=problems();
const plan=d=>propose(d,digest(d));
const pair=d=>structuredClone(reviews[d.subject.kind]);
const review=(d,p=pair(d))=>assess(d,digest(d),p);

test("rule discovery uses old-permitted choices only, orders and keys repeat exactly",()=>{
  for(const d of [search,ring,json])assert.deepEqual(plan(d),plan(structuredClone(d)));
  assert.deepEqual(plan(search).proposals.map(p=>p.key),["first","runStart"]);
  assert.deepEqual(plan(json).proposals.map(p=>p.key),["ordered","literalSlash","longControl"]);
  assert.deepEqual(plan(json).invalidAlternatives,[{id:"drop",invalidRows:3}]);
  assert.ok(plan(json).discarded.some(d=>d.key==="canonical"&&d.reason==="baseline-conflict"));
  for(const d of [search,json]){
    const invalid=structuredClone(d);
    invalid.variants=[invalid.variants.at(-1)];
    assert.equal(plan(invalid).status,"abstain");
  }
  const equivalent=structuredClone(ring);
  equivalent.variants.pop();
  assert.equal(plan(equivalent).status,"abstain");
});
test("both agents agreeing with harmless examples cannot remove automatic counterexamples",()=>{
  const d=structuredClone(search),p=pair(d);
  for(const r of p.reviews)for(const f of r.findings){
    f.args=[[1],1];f.output=0;f.reason="This works.";f.implementation="Take the first.";
  }
  const a=review(d,p);
  assert.equal(a.releaseAuthorized,false);
  assert.equal(a.autoApply,false);
  for(const r of a.results){
    assert.ok(r.reviews.every(x=>x.outcome==="preserved"));
    assert.equal(r.status,"overconstrained");
    assert.deepEqual(r.probe.goodWitness,{args:[[0,0],0],output:1});
  }
});
test("unresolved caller intent cannot be settled by a majority or by copying the original",()=>{
  const d=structuredClone(search),p=pair(d);
  d.subject.intent="unknown";
  assert.throws(()=>review(d,p),/another plan/);
  p.planId=plan(d).planId;
  assert.ok(review(d,p).results.every(r=>r.status==="intent-unresolved"));
  d.subject.intent="first";
  p.planId=plan(d).planId;
  for(const r of p.reviews)for(const f of r.findings){
    f.args=[[9,1,9],9];f.output=0;
  }
  assert.deepEqual(review(d,p).results.map(r=>r.status),["candidate","incomplete"]);
});
test("checks all findings and forbids votes, stale prompts and aliasing of identities",()=>{
  for(const bad of [
    p=>p.reviews.pop(),p=>p.reviews.push(p.reviews[0]),p=>p.planId="old",
    p=>p.reviews[0].role="usage",p=>p.reviews[1].agent=p.reviews[0].agent.toUpperCase(),
    p=>p.reviews[1].promptSha256=p.reviews[0].promptSha256,p=>p.skip=["first"],
    p=>p.reviews[0].findings.pop(),p=>p.reviews[1].findings[0].key="runStart",
    p=>p.reviews[0].findings[0].approve=true,p=>p.reviews[1].findings[1].reason=" ",
    p=>p.reviews[1].findings[0].args=[[-1],1]
  ]){
    const p=pair(search);bad(p);
    assert.throws(()=>review(search,p));
  }
  const p=pair(ring);
  p.reviews[1].findings[0].output=-1;
  assert.equal(review(ring,p).results[0].status,"review-inconclusive");
});
test("source, requirement and complete measurement matrix are bound before review",()=>{
  for(const edit of [
    d=>d.subject.params.reverse(),d=>d.subject.sourceSha256=digest("other"),
    d=>d.subject.requirement="something else",d=>d.variants.reverse(),
    d=>d.rows.reverse(),d=>d.variants[0].outputs[0]=null
  ]){
    const d=structuredClone(search);edit(d);
    assert.throws(()=>propose(d,digest(search)),/pin mismatch/);
  }
  for(const edit of [
    d=>d.rows.splice(0,1,d.rows[1]),d=>d.rows[2].args=[[],4294967296],
    d=>d.subject.intent="maybe",d=>d.variants[0].outputs.pop(),d=>d.subject.params[0]="x) {",
    d=>d.subject.params[1]=d.subject.params[0],d=>d.variants.push(d.variants[0]),d=>d.trust=true
  ]){
    const d=structuredClone(search);edit(d);assert.throws(()=>plan(d));
  }
  const d=structuredClone(ring);d.rows[1].original=0;
  assert.equal(plan(d).status,"baseline-conflict");
  assert.throws(()=>review(d));
});
test("original requirements allow an in-bounds cursor which violates FIFO",()=>{
  const r=evaluateOutput(ring.subject,[0,1,2],0);
  assert.ok(r.valid&&!r.intended&&!r.accepts.cyclic&&r.accepts.nonwrap);
  for(let c=1;c<=10;c++)for(let n=0;n<c;n++)for(let u=1;u<=c;u++)
    for(let out=0;out<c;out++){
      const o=evaluateOutput(ring.subject,[n,u,c],out);
      assert.equal(o.intended,(n+c-u)%c===out);
      assert.equal(o.accepts.cyclic,o.intended);
      if(o.intended)assert.equal(o.accepts.nonwrap,true);
    }
  for(const a of [[0,0,2],[2,1,2],[0,3,2],[0,1,257]])assert.throws(()=>evaluateOutput(ring.subject,a,0));
});
test("generator never changes the signature, preconditions or implementation",()=>{
  const source="#[total]\nfn pick(a:u8,b:u8)->u8\n    requires { a ≤ b }\n    ensures choice { (result ≡ a) ⊎ (result ≡ b) }\n{ a }\n";
  const s={name:"pick",params:["a","b"],kind:"choice",sourceSha256:require("../v12/generate").hash(source)};
  const result=insert(source,s,"min");
  assert.equal(result.replace(/    ensures gl_min .*\n/,""),source);
  assert.throws(()=>insert(source,s,"requires"));
  assert.throws(()=>insert(source,{...s,params:["b","a"]},"min"));
  assert.throws(()=>insert(source+"\n",s,"min"),/Stale/);
  assert.throws(()=>insert(result,{...s,sourceSha256:require("../v12/generate").hash(result)},"min"));
  assert.throws(()=>brief(plan(search),"author"));
});
