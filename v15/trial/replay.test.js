"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const {replay,exportCase,verifyNative}=require("./replay");
const {cases}=require("./fixtures"),{controls}=require("./controls");
const {digest,brief,validate,kinds}=require("../brief");
const {infer}=require("../infer");
const reviews=require("./reviews.json"),native=require("./native.json"),report=replay();
const get=(name,id)=>report.trials.find(t=>t.name===name).results.find(r=>r.id===id);

test("a fresh pair recovers the earlier skip count on a byte-identical packet",()=>{
  assert.deepEqual(report.summary,{newPullRequests:3,revisitedPullRequests:1,snapshots:12,agentFindings:48,
    originalQuestions:8,originalSupported:7,originalWithheld:[{id:"cancel",status:"uncertain"}],
    skipCount:{previous:"ambiguous",now:"supported",value:"97"},injectedConflicts:5,bothDetected:5,
    withheldConflicts:5,companionsUnchanged:5,simulatedConsensusConflictsBlocked:5,
    cancellationWithRule:"uncertain",cancellationWithoutRule:"insufficient",discretionaryError:"uncertain",
    equivalentPreserved:true});
  const r=get("ring","skipped");
  assert.deepEqual(r.neutral,["C1"]);
  assert.deepEqual(r.sourcesInAgreement,["D1","T1"]);
  assert.deepEqual(r.reviews.map(x=>x.readings[1].state),["forwards","forwards"]);
  assert.deepEqual(cases().ring,require("../../v14/trial/originals.json").ring);
  assert.equal(report.autoApply||report.releaseAuthorized,false);
});

test("both reviewers and checks detect all five contradictions with specific citations",()=>{
  for(const [name,id,source,value] of [["A","skipped","C1","98"],["B","binary","D1","reject"],
    ["C","capacity","C1","12"],["D","first","T1","1"],["H","code","D1","-22"]]){
    const r=get(name,id);
    assert.equal(r.status,"conflict");
    assert.equal(r.predicate,null);
    assert.equal(r.independentConflict,true);
    assert.deepEqual(r.conflicts,["rules","usage"]);
    assert.ok(r.witness.some(w=>w.source===source&&w.values.includes(value)&&w.origin));
  }
  assert.deepEqual(get("H","code").witness[0].values,["-28","-22"]);
  assert.equal(get("A","resume").predicate.equals,"97");
  assert.equal(get("D","cancel").status,"uncertain");
});

test("absence and express discretion both withhold for different reasons",()=>{
  for(const [name,id,status] of [["16","cancel","uncertain"],["F","cancel","insufficient"],["E","code","uncertain"]]){
    const r=get(name,id);
    assert.equal(r.status,status);
    assert.equal(r.predicate,null);
    assert.deepEqual(r.reviews.map(x=>x.readings[0].state),Array(2).fill(name==="F"?"silent":"uncertain"));
  }
  assert.equal(report.simulatedFalseConsensus.length,6);
  assert.ok(report.simulatedFalseConsensus.every(r=>r.withheld&&r.status===(r.name==="E"?"uncertain":"conflict")));
});

test("unexpected syntax cannot be silently dismissed and new literal replacements are read",()=>{
  const p=cases().A;
  p.sources[1].text=p.sources[1].text.replace("Lagged(98)","Lagged(346)");
  assert.equal(controls(p).checks.find(r=>r.id==="skipped"&&r.source==="C1").values[0],"346");
  for(const [name,packet] of Object.entries(cases())){
    for(const source of packet.sources){
      const original=source.text;
      source.text+="\nActually, the answer must be 345.";
      const c=controls(packet);
      assert.ok(c.checks.every(r=>r.state==="unknown"),name+source.id);
      source.text=original;
    }
  }
});

test("simulated dual omission plus a dropped independent check still cannot grant support",()=>{
  const packet=cases().A,checks=controls(packet),pair=structuredClone(reviews.ring);
  pair.packetId=validate(packet);
  checks.checks=checks.checks.filter(row=>row.source!=="C1"||row.id!=="skipped");
  const result=infer(packet,pair.packetId,pair,checks,digest(checks));
  assert.equal(result.results[0].status,"unchecked");
  assert.deepEqual(result.withheld,["skipped"]);
});

test("recheck all three recorded v0.14 conflicts as synthetic grouped-source inputs",()=>{
  // For regression only. Preserve v0.14's family granularity by grouping
  // excerpts, without representing these as new agent sessions or checks.
  const old=require("../../v14/trial/replay");
  for(const {key,id} of old.replay().challenges){
    const p=old.exportCase("--packet",key),previous=old.exportCase("--pair",key);
    const packet={...p,questions:p.questions.filter(q=>q.id===id),sources:kinds.map(kind=>{
      const items=p.sources.filter(s=>s.kind===kind);
      return {id:kind,kind,origin:items.map(s=>s.origin).join(", "),text:items.map(s=>s.text).join("\n")};
    })};
    const pair={packetId:validate(packet),reviews:previous.reviews.map(r=>{
      const f=r.findings.find(item=>item.id===id);
      return {role:r.role,agent:"regression-"+r.role,promptSha256:brief(packet,r.role).promptSha256,
        findings:[{id,requirement:f.requirement,limit:f.limit,readings:kinds.map(source=>{
          const [v]=f[source];
          const state=v===null?"silent":v==="?"?"unknown":"asserts";
          return {source,state,values:state==="asserts"?[v]:[],reason:"Archived family reading"};
        })}]};
    })};
    const result=infer(packet,pair.packetId,pair).results[0];
    assert.equal(result.status,"conflict");
    assert.deepEqual(result.conflicts,["rules","usage"]);
    assert.equal(result.predicate,null);
  }
});

test("exported decisions, compiler observations and recorded evidence are pinned",()=>{
  const [packet,pair,c]=["--packet","--pair","--checks"].map(flag=>exportCase(flag,"D"));
  assert.deepEqual(infer(packet,validate(packet),pair,c,digest(c)).withheld,["first","cancel"]);
  assert.throws(()=>exportCase("--packet","constructor"));
  assert.throws(()=>verifyNative({...native,rattle:"bad"}));
  assert.deepEqual(report.observations,{binary:"10",octal:"15",invalidRejected:true,first:"4",last:"1",capacity:"16",code:"-28"});
  for(const obj of [reviews.A,native,require("./edits.json").F,require("./originals.json").ring]){
    try{obj.extra=true;assert.throws(()=>replay(),/pin mismatch/);}
    finally{delete obj.extra;}
  }
});
