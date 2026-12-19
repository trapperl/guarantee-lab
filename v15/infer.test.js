"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const {infer}=require("./infer"),{validate,digest,brief}=require("./brief");

const states={
  pass:["forwards",[]],none:["silent",[]],open:["uncertain",[]],unknown:["unknown",[]],
  a:["asserts",["4"]],b:["asserts",["8"]],both:["conflict",["4","8"]]
};
function row(source,label){
  const [state,values]=states[label];
  return {source,state,values:[...values],reason:"Synthetic "+label};
}
function setup(){
  const packet={subject:"Queue",revision:"1",questions:[{id:"next",question:"Read after writes 4 then 8?",format:"decimal"}],
    sources:[{id:"D",kind:"docs",origin:"policy",text:"Return oldest."},
      {id:"C",kind:"caller",origin:"worker",text:"return queue.pop()"},
      {id:"T",kind:"test",origin:"example",text:"expect(4)"}]};
  const packetId=validate(packet);
  const readings=()=>[row("D","a"),row("C","pass"),row("T","a")];
  const pair={packetId,reviews:["rules","usage"].map(role=>({role,agent:role+"1",
    promptSha256:brief(packet,role).promptSha256,findings:[{id:"next",requirement:"Return 4",
      limit:"Only these two writes",readings:readings()}]}))};
  const checks={packetId,checks:readings().map(r=>({id:"next",...r}))};
  return {packet,pair,checks};
}
function run({packet,pair,checks}){
  return infer(packet,validate(packet),pair,checks,digest(checks)).results[0];
}
function update(f){
  f.pair.packetId=f.checks.packetId=validate(f.packet);
}

test("only silence and forwarding are interchangeable across all 343 caller triples",()=>{
  let count=0,supported=0;
  for(const a of Object.keys(states))for(const b of Object.keys(states))for(const c of Object.keys(states)){
    const f=setup();
    f.pair.reviews[0].findings[0].readings[1]=row("C",a);
    f.pair.reviews[1].findings[0].readings[1]=row("C",b);
    f.checks.checks[1]={id:"next",...row("C",c)};
    const result=run(f),triple=[a,b,c];
    const ok=triple.every(k=>["pass","none"].includes(k))||triple.every(k=>k==="a");
    assert.equal(!result.withheld,ok,triple.join("/"));
    if(ok){assert.equal(result.predicate.equals,"4");supported++;}
    else assert.equal(result.predicate,null);
    if(triple.includes("b")||triple.includes("both"))assert.equal(result.status,"conflict");
    count++;
  }
  assert.deepEqual([count,supported],[343,9]);
});

test("uncertainty, unreadable text, disagreement and missing checks are different holds",()=>{
  for(const [state,status] of [["open","uncertain"],["unknown","unknown"],["a","disagreement"]]){
    const f=setup();
    f.pair.reviews[0].findings[0].readings[1]=row("C",state);
    const r=run(f);
    assert.equal(r.status,status);
    assert.deepEqual(r.disputed,["C"]);
  }
  const f=setup();
  f.checks.checks.splice(1,1);
  assert.deepEqual(run(f).unchecked,["C"]);
  assert.equal(run(f).status,"unchecked");
  assert.equal(infer(f.packet,validate(f.packet),f.pair).results[0].status,"unchecked");
});

test("silence supplies no votes, even with two unanimous agents and a control",()=>{
  const f=setup();
  for(const r of f.pair.reviews)r.findings[0].readings[0]=row("D","none");
  f.checks.checks[0]={id:"next",...row("D","none")};
  assert.equal(run(f).status,"insufficient");
  const g=setup();
  g.packet.sources.splice(1,1);
  for(const r of g.pair.reviews)r.findings[0].readings.splice(1,1);
  g.checks.checks.splice(1,1);
  update(g);
  assert.deepEqual(run(g).missing,["caller"]);
  assert.equal(run(g).status,"insufficient");
  for(const field of ["kind","origin","text"]){
    const h=setup();
    h.packet.sources[2][field]=h.packet.sources[0][field];
    update(h);
    assert.equal(run(h).status,"insufficient");
  }
});

test("a conflict within one family or excerpt takes precedence over an uncertain answer",()=>{
  const f=setup();
  f.packet.sources.push({id:"D2",kind:"docs",origin:"policy #2",text:"Return newest."});
  for(const r of f.pair.reviews)r.findings[0].readings.push(row("D2","open"));
  f.checks.checks.push({id:"next",...row("D2","b")});
  update(f);
  assert.deepEqual(run(f).witness.map(r=>r.source),["D","D2"]);
  assert.equal(run(f).independentConflict,true);
  f.checks.checks[3]={id:"next",...row("D2","both")};
  const r=run(f);
  assert.equal(r.status,"conflict");
  assert.deepEqual(r.witness[0].values,["4","8"]);
});

test("readings from different people cannot be combined to invent a source conflict",()=>{
  const f=setup();
  for(const r of f.pair.reviews[1].findings[0].readings)if(r.state==="asserts")r.values=["8"];
  const result=run(f);
  assert.equal(result.status,"disagreement");
  assert.equal(result.witness,null);
  assert.equal(result.predicate,null);
});

test("a different ID cannot hide contradictory predicates for the same question",()=>{
  const {packet}=setup();
  packet.questions.push({...packet.questions[0],id:"again",question:" "+packet.questions[0].question});
  assert.throws(()=>validate(packet),/Duplicate question/);
  assert.throws(()=>brief(packet,"usage"),/Duplicate question/);
});

test("reject missing, stale, malformed and misattributed records",()=>{
  for(const mutate of [
    f=>f.pair.reviews.pop(), f=>f.pair.reviews[1].agent="RULES1",f=>f.pair.reviews[1].role="rules",
    f=>f.pair.reviews[1].promptSha256=f.pair.reviews[0].promptSha256,f=>f.pair.packetId="old",
    f=>f.pair.releaseAuthorized=true,f=>f.pair.reviews[0].findings=[],
    f=>f.checks.checks.push(f.checks.checks[0]),f=>f.checks.packetId="old",
    f=>f.checks.checks[0].id="other",f=>f.checks.checks[0].source="bad",f=>f.packet.sources[0].text+="!",
    (_,rows)=>rows.pop(),(_,rows)=>rows[0]=row("D","pass"),(_,rows)=>rows[1].reason="",
    (_,rows)=>rows[0].values=[4],(_,rows)=>rows[0].values=["04"],(_,rows)=>rows[1].values=["8"],
    (_,rows)=>rows[1].state="?",(_,rows)=>rows[0].source="T",(_,rows)=>rows[2].source="invented",
    (_,rows)=>Object.assign(rows[0],{state:"conflict",values:["4","4"]})
  ]){
    const f=setup();
    mutate(f,f.pair.reviews[0].findings[0].readings);
    assert.throws(()=>run(f),undefined,String(mutate));
  }
  const f=setup();
  assert.throws(()=>infer(f.packet,validate(f.packet),f.pair,f.checks,"bad"));
});
