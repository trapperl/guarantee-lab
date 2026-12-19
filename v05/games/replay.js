"use strict";
const assert = require("node:assert/strict");
const {prepare} = require("../gate.js");
const {openSession} = require("../mcp.js");
const {subject} = require("../authority.js");
const {env,read,run,authority,simulate,pins} = require("../trial/fixture.js");
const {weak} = require("./weak.js");
const attacks = require("./attacks.json");
const omission = require("./omission.json");

// Give BOTH simulated participants the same bad interpretation. Even the
// challenges echo the error. Remove all tie cases from the simulated probes.
async function sharedError(name) {
  const entry=attacks[name];
  const game=await simulate(({plan,agents,reviews})=>{
    plan.runId="negative-"+name;
    plan.probes=plan.probes.filter(({args:[a,b]})=>a!==b);
    function bias(cases) {
      for (const c of cases) if (c.args[0]===c.args[1]) c.expected=name==="scope" ? null : 1;
    }
    for (const [i,a] of agents.entries()) {
      a.draft.requirements=entry.requirements ?? (i ? entry.draftB : entry.draftA);
      bias(a.draft.examples);
      bias(reviews[i].review.checks);
    }
  });
  const rules={...authority,subject:subject(game.plan)};
  const report=prepare(game,rules,pins(game,rules)).inspect();
  assert.equal(report.comparison.hostConflicts.length,0);
  assert.equal(report.intent.agentsAgree,true);
  assert.equal(report.standing.conflicts,256);
  assert.equal(report.status,"needs-revision");
  assert.equal(report.reviewId,undefined);
  return {agentsAgree:true,probeConflicts:0,status:report.status,standing:report.standing};
}

function changedProduct(source) {
  // Counterfactual new information, absent from the original brief and rule.
  const fit=require("../../v03/javascript.js").readJavaScript(source,"fit",["size","space"],"ts");
  const missed=[];
  for (let a=0;a<256;a++) for (let b=0;b<256;b++) {
    const usable=b===200 ? 199 : b;
    const expected=a>usable ? 0 : a<usable ? 1 : 2;
    if (fit(a,b).value!==expected) missed.push({args:[a,b],expected});
  }
  assert.equal(missed.length,omission.affected);
  assert.ok(missed.some(m=>m.expected===omission.revisedResult && m.args.join()===omission.witness.join()));
  // Exact, independent observations supplied in a new review. No interpolation.
  const revision={...require("../trial/live.json"),examples:missed};
  const report=prepare(run,revision,pins(run,revision)).inspect();
  assert.equal(report.standing.conflicts,missed.length);
  assert.equal(report.status,"needs-revision");
  assert.equal(report.reviewId,undefined);
  return {originalPolicy:"match",missed,afterNewEvidence:report.status};
}

async function play() {
  const mcp=openSession(env);
  const {specId}=mcp.call("get_spec",{});
  function check(source,language="ts") {
    const r=mcp.call("check_source",{specId,language,source});
    assert.equal(r.format,"guarantee-lab-check/0.5");
    return {verdict:r.verdict,inputs:r.inputs,differences:r.differences,first:r.first};
  }
  const source=read("fit.ts");
  const controls={typescript:check(source),rattle:check(read("fit.rt"),"rt")};
  for (const r of Object.values(controls)) {
    assert.equal(r.verdict,"match");
    assert.equal(r.inputs,65536);
  }
  const games={};
  for (const [name,entry] of Object.entries(attacks)) {
    const scoreboard=weak(name,entry), result=check(entry.source);
    assert.equal(scoreboard.pass,true);
    assert.equal(result.verdict,"block");
    assert.equal(result.differences,entry.predictedErrors);
    assert.deepEqual(result.first.args,entry.predictedFirst);
    games[name]={scoreboard,result};
    if (name!=="boundary") games[name].simulatedCollusion=await sharedError(name);
  }
  return {format:"guarantee-lab-games/0.5",controls,games,changedProduct:changedProduct(source)};
}
if (require.main===module) play().then(result=>console.log(JSON.stringify(result,null,2))).catch(error=>{
  console.error(error);
  process.exitCode=1;
});
module.exports={play};
