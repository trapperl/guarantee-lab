#!/usr/bin/env node
"use strict";
const fs=require("node:fs");
const path=require("node:path");
const assert=require("node:assert/strict");
const {analyze}=require("./engine.js");
const {compare}=require("./compare.js");
const independent=require("./independent.json");
const cases=require("./benchmark.json");
const read=name=>fs.readFileSync(path.join(__dirname,name),"utf8");
const results=[];
assert.equal(new Set(cases.map(c=>c.case)).size,cases.length);
for(const c of cases) {
  const id=c.case;
  const source=read((c.reference?"reference/":"cases/")+id+".rt");
  const prior=independent.find(f=>f.id===id);
  if(prior) assert.equal(prior.source,source,"Mismatch with independently written fixture "+id);
  let r;
  if (c.policy===null) {
    let reason=null;
    try { analyze(source); } catch(err){reason=err.message;}
    assert.match(reason||"",/Unsupported character "\+"/);
    r={verdict:"unassessed",differingPairs:null,reason,local:{issues:["unsupported"],pass:null}};
  } else {
    const policy=JSON.parse(read("policies/"+c.policy+".json"));
    r=compare(policy,source);
  }
  const localPrimary=r.local.issues[0]||"pass";
  const ok=r.verdict===c.verdict && c.differingPairs===r.differingPairs &&
     (!c.check || r.counts[c.check]===c.differingPairs) &&
     (!prior || prior.expected===localPrimary);
  results.push({id,ok,localPrimary,expected:c.verdict,verdict:r.verdict,
    differingPairs:r.differingPairs,counts:r.counts,witnesses:r.witnesses,reason:r.reason,
    localIssues:r.local.issues,localPass:r.local.pass,localWitnesses:r.local.witnesses});
}
for (const f of independent) assert.ok(results.find(r=>r.id===f.id));
const byVerdict={};
for(const r of results) byVerdict[r.verdict]=(byVerdict[r.verdict]||0)+1;
const ok=results.every(r=>r.ok);
console.log(JSON.stringify({format:"guarantee-lab-pilot/1",node:process.version,nativeProof:"not-run",
  fixtureCount:results.length,expectationsMet:results.filter(r=>r.ok).length,byVerdict,ok,results},null,2));
if(!ok) process.exitCode=1;
