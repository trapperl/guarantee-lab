"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const path=require("node:path");
const fs=require("node:fs");
const {spawnSync}=require("node:child_process");
const {compare,compile}=require("./compare.js");
const indicator=require("./policies/indicator.json");
const preview=require("./policies/preview.json");
const source=name=>fs.readFileSync(path.join(__dirname,"cases",name+".rt"),"utf8");
const attempt=rows=>()=>compile({...indicator,rows});
test("policy errors cannot become a pass",()=>{
  assert.throws(attempt([]),/rows/);
  assert.throws(attempt(indicator.rows.slice(0,1)),/covers/);
  assert.throws(attempt([...indicator.rows,{when:[],allow:[1]}]),/Overlapping/);
  assert.throws(attempt([...indicator.rows,{when:[[0,">",1]],allow:[1]}]),/Unreachable/);
  assert.throws(attempt([{when:[],exclude:true}]),/excludes/);
  assert.throws(attempt([{when:[],allow:[false]}]),/byte/);
  assert.throws(attempt([{when:[],allow:[256]}]),/byte/);
  assert.throws(attempt([{when:[],allow:["bad_name"]}]),/Unknown/);
  assert.throws(attempt([{when:[],allow:[0],exclude:true}]),/Invalid/);
  assert.throws(attempt([{when:[],allow:[]}]),/Invalid/);
  assert.throws(attempt([{when:[[1,"=",1]],allow:[0]}]),/Invalid/);
  assert.throws(()=>compile({...indicator,extra:1}),/version/);
  assert.throws(()=>compare(indicator,source("palette-choice")),/differ/);
});
test("identical values collapse into one choice while distinct choices remain allowed",()=>{
  const r=compare(preview,source("palette-choice"));
  assert.equal(r.local.ambiguous,65280);
  assert.equal(r.verdict,"match");
  assert.equal(r.differingPairs,0);
  assert.deepEqual(r.rowCoverage,[65536]);
});
test("the independent rule catches a change made in both code and contract",()=>{
  const r=compare(indicator,source("threshold-agree-wrong"));
  assert.equal(r.local.pass,true);
  assert.equal(r.differingPairs,256);
  assert.equal(r.counts.extraChoices,256);
  assert.equal(r.counts.missingChoices,256);
  assert.equal(r.counts.bodyOutsidePolicy,256);
  assert.deepEqual(r.witnesses.bodyOutsidePolicy.candidate.args,[0,0]);
  assert.deepEqual(r.witnesses.bodyOutsidePolicy.expected,[1]);
  assert.equal(r.witnesses.bodyOutsidePolicy.candidate.returned,0);
});
test("permitted return cannot excuse a narrower local contract violated by its own code",()=>{
  const code=source("preview-narrowed").replace("    first\n}","    second\n}");
  const r=compare(preview,code);
  assert.equal(r.local.violations,65280);
  assert.equal(r.counts.bodyOutsidePolicy,0);
  assert.equal(r.verdict,"block");
});
test("CLI distinguishes accepted, held and unassessed inputs",()=>{
  for(const [file,status,verdict] of [["threshold-correct",0,"match"],["threshold-hidden-tie",1,"block"],["unsupported-addition",2,"unassessed"]]){
    const result=spawnSync(process.execPath,["compare.js","policies/indicator.json","cases/"+file+".rt"],{cwd:__dirname,encoding:"utf8"});
    assert.equal(result.status,status);
    assert.equal(JSON.parse(result.stdout).verdict,verdict);
  }
});
