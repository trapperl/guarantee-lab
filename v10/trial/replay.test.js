"use strict";
const {test}=require("node:test"),assert=require("node:assert/strict");
const {reviewPackets,download,replay}=require("./replay");
const {parseLog}=require("./logs");
const fs=require("node:fs"),path=require("node:path");
const read=kind=>fs.readFileSync(path.join(__dirname,kind+".txt"),"utf8");

test("published agent packets retain controls and separate author reports from observations",()=>{
  const cases=reviewPackets();
  assert.equal(cases.reduce((n,c)=>n+c.changedItems,0),17);
  for(const c of cases) {
    if([52,61].includes(c.number)){
      assert.deepEqual(c.predictions,["work","work"]);
      assert.equal(c.tasks,undefined);
      assert.equal(c.nextAction,"collect_paired_observations");
    } else {
      assert.deepEqual(c.predictions,["output","output"]);
      assert.equal(c.changedDrafts,0);
      assert.equal(c.tasks.length,6);
      assert.ok(c.tasks.some(t=>t.actions.includes("retain_control")));
      assert.ok(c.tasks.some(t=>t.actions.includes("collect_observation")));
      assert.ok(c.tasks.every(t=>t.discrepancies.length===0));
      assert.ok(c.tasks.filter(t=>t.observed).every(t=>t.observed.required===null));
    }
  }
});
test("reject a mismatched downloaded source before using any packet",async()=>{
  await assert.rejects(()=>download("unused",async url=>{
    assert.ok(url.startsWith("https://raw.githubusercontent.com/anthropics/rattle/"));
    return new Response("wrong source");
  }),/pin mismatch/);
});
test("archived action outputs match all three pins, separately from agent predictions",()=>{
  const result=replay();
  assert.equal(result.releaseAuthorized,false);
  assert.equal(result.sourcePacketsRechecked,false);
  assert.deepEqual(parseLog("probe",read("probe")),result.evidence.probe);
  assert.deepEqual(result.evidence.probe.map(x=>x.tests),[2,2,2]);
  assert.deepEqual(result.evidence.native.map(x=>[x.tests,x.theorems]),[[31,2],[31,2],[31,2]]);
});
