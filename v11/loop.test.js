"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path");
const {run}=require("./cli");
const {freeze,prepare,assess,digest}=require("./loop");
const {recorded,contractResults}=require("./trial/replay");
const read=name=>fs.readFileSync(path.join(__dirname,"trial",name),"utf8");
const json=name=>JSON.parse(read(name+".json"));
const fixture=()=>({brief:read("brief.txt"),code:read("repair.patch"),spec:json("initial"),next:json("strengthened"),
  reviews:json("reviews"),receipt:structuredClone(receipt),pin});
const {receipt}=recorded(),pin=read("receipt.sha256").trim();
function repin(x) { x.pin=digest(x.receipt); return x; }
function refresh(x) {
  x.receipt.runId=prepare(x.brief,x.code,x.spec,x.reviews).runId;
  return repin(x);
}

test("two roles make eight submissions, two pairs reproduce the same changed source",()=>{
  const x=fixture(), before=assess({...x,next:undefined}), after=assess(x);
  assert.equal(before.counts.caughtAfter,0);
  assert.equal(before.actions.filter(a=>a.type==="add_case").length,8);
  assert.equal(before.actions.filter(a=>a.type==="close_gap").length,6);
  assert.deepEqual(after.counts,{before:32,after:40,probes:8,submissions:8,distinct:6,caughtBefore:0,caughtAfter:6});
  assert.equal(after.releaseAuthorized,false);
  assert.equal(after.status,"work_remaining");
  assert.deepEqual(after.actions.map(a=>a.type),["resolve_intent","review_rule_wording"]);
  assert.equal(after.changes.filter(c=>c.submissions.length===2).length,2);
  assert.deepEqual(after.predictionErrors,[]);
  assert.equal(after.changes.flatMap(c=>c.distinguishedBy).length,8);
});
test("reject stale code, spec, brief, predictions, identities and evidence",()=>{
  for(const edit of [
    x=>x.brief+=" altered",x=>x.code+=" changed",x=>x.spec.literals.rule+=" changed",
    x=>x.reviews.usage.review[0].codeFinding+=" edit",
    x=>x.reviews.rules.challenge[0].mutation.replace+=" edit",
    x=>x.receipt.observations[0].actual="another",
    x=>x.pin="0".repeat(64)
  ]) {
    const x=fixture();edit(x);
    assert.throws(()=>assess(x),/pin mismatch|Stale/);
  }
  for(const edit of [
    r=>r.instances.usage=r.instances.author.toUpperCase(),
    r=>delete r.instances.rules, r=>r.releaseAuthorized=true,
    r=>r.observations.pop(),r=>r.observations.push(r.observations[0]),
    r=>delete r.observations[0].policy, r=>r.observations[0].variants={},
    r=>r.observations[0].actual={},
    r=>r.submissions["usage/challenge/comments"]=r.submissions["usage/challenge/literals"]
  ]) {
    const x=fixture();edit(x.receipt);assert.throws(()=>assess(repin(x)));
  }
});
test("one surviving check catches the shared error even when both predictions are wrong",()=>{
  const x=fixture();
  const row=x.receipt.observations.find(r=>r.input==="001f_32");
  assert.equal(row.policy.expected,null);
  row.actual="001";
  x.next.literals.cases.find(c=>c.input===row.input).expected="001";
  x.reviews.rules.review[0].probe.expected="001";
  // Keep the usage probe and mark its prediction wrong as well.
  x.reviews.usage.review[0].probe.expected="0012";
  const result=assess(refresh(x));
  assert.ok(result.actions.some(a=>a.type==="repair_code"&&a.expected===null));
  assert.ok(result.actions.some(a=>a.type==="repair_spec"&&a.expected===null));
  assert.equal(result.predictionErrors.length,2);
  assert.equal(result.counts.caughtAfter,6);
  // The same source change is also distinguished by the other new input.
  // Only when both inputs lose their correct answers does it escape.
  x.receipt.observations.find(r=>r.input==="00_12f_64").actual="0012";
  x.next.literals.cases.find(c=>c.input==="00_12f_64").expected="0012";
  assert.equal(assess(repin(x)).counts.caughtAfter,5);
});
test("unobserved inputs, deleted cases, scope drift and changed expectations require a new review",()=>{
  for(const edit of [
    n=>n.comments.cases.shift(),n=>n.comments.cases[0].expected=0,
    n=>n.comments.cases.push({input:"x",expected:null}),
    n=>n.comments.cases.push(n.comments.cases[0]),n=>delete n.literals,n=>n.comments.rule=""
  ]){
    const x=fixture();edit(x.next);assert.throws(()=>assess(x));
  }
});
test("no votes, missing findings or recycled probes, even on consensus",()=>{
  for(const edit of [
    r=>delete r.usage, r=>r.rules.review.pop(),r=>r.usage.review[0].approved=true,
    r=>r.usage.challenge[0].probe=r.rules.review[0].probe,
    r=>r.usage.challenge[1].probe=r.rules.challenge[1].probe,
    r=>r.rules.review[0].probe.input="0007f64",
    r=>r.rules.review[0].specFinding=" ",
    r=>r.rules.review[1].mutation.replace=r.rules.review[1].mutation.find
  ]){
    const x=fixture();edit(x.reviews);
    assert.throws(()=>prepare(x.brief,x.code,x.spec,x.reviews));
  }
});
test("a survivor needs a new distinguishing probe even if predictions agree",()=>{
  const x=fixture(),sha=x.receipt.submissions["usage/challenge/literals"];
  for(const row of x.receipt.observations) if(row.feature==="literals") row.variants[sha]=row.actual;
  const r=assess(repin(x));
  assert.equal(r.counts.caughtAfter,5);
  assert.ok(r.actions.some(a=>a.type==="find_distinguishing_input"&&a.change===sha));
  assert.ok(r.predictionErrors.some(p=>p.name==="usage/challenge/literals"));
});
test("helper postconditions constrain the opener but cannot cover the scanner",()=>{
  const out=contractResults();
  assert.equal(out.literals.result.inputs,65536);
  assert.equal(out.comments.result.inputs,16777216);
  assert.deepEqual(out.literals.affected,[]);
  const [fault]=out.comments.affected;
  assert.equal(fault.variant,"usage");
  assert.equal(fault.result.unsound,1);
  assert.deepEqual(fault.result.witnesses.unsound.args,[47,47,42]);
});
test("CLI exposes frozen IDs, role prompts and model results",()=>{
  const f=file=>path.join(__dirname,"trial",file),x=fixture();
  const args=[f("brief.txt"),f("repair.patch"),f("initial.json")];
  assert.deepEqual(run(["freeze",...args]),freeze(x.brief,x.code,x.spec));
  const work=run(["prepare",...args,f("reviews.json")]);
  assert.equal(work.runId,receipt.runId);
  assert.equal(work.tests.length,40);
  assert.notEqual(work.commitments.rules.prompt,work.commitments.usage.prompt);
  assert.equal(run(["inspect",f("brief.txt"),"id"]).status,"unsupported");
  assert.throws(()=>run(["approve"]));
});
test("roles cannot self-reveal peers, redirect the host or request a verdict",t=>{
  const {openSession}=require("./mcp");
  const f=file=>path.join(__dirname,"trial",file);
  const args=[f("brief.txt"),f("repair.patch"),f("initial.json")];
  const author=openSession(["author",args[0]]);
  assert.deepEqual(author.tools.map(t=>t.name),["repair_brief"]);
  assert.throws(()=>openSession(["author",...args]));
  const rules=openSession(["rules",...args]), usage=openSession(["usage",...args]);
  assert.equal(rules.call("repair_brief",{}).phase,"review");
  assert.notEqual(rules.call("repair_brief",{}).promptDigest,usage.call("repair_brief",{}).promptDigest);
  assert.equal(rules.call("repair_brief",{}).candidateId,usage.call("repair_brief",{}).candidateId);
  assert.throws(()=>rules.call("read_peer",{}));
  assert.throws(()=>rules.call("read_patch",{offset:-1}));
  assert.throws(()=>rules.call("read_patch",{path:"new/file"}));
  assert.throws(()=>rules.call("read_spec",{feature:"constructor"}));
  assert.throws(()=>rules.call("approve",{}));
  assert.equal(rules.call("read_patch",{}).sourceData,read("repair.patch"));
  assert.equal(rules.call("read_spec",{feature:"literals"}).specData.cases.length,16);
  assert.throws(()=>openSession(["usage",...args,f("reviews.json")]));
  const dir=fs.mkdtempSync(path.join(require("node:os").tmpdir(),"peer-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const file=path.join(dir,"peer.json");
  const peer=json("reviews").rules.review;
  fs.writeFileSync(file,JSON.stringify(peer));
  const session=openSession(["usage",...args,file]);
  fs.writeFileSync(file,"[]");
  assert.equal(session.call("repair_brief",{}).phase,"challenge");
  assert.deepEqual(session.call("read_peer",{}).peerData,peer);
});
