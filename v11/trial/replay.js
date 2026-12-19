#!/usr/bin/env node
"use strict";
const assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path");
const {prepare,assess,digest}=require("../loop");
const {inspectContract}=require("../contract");
const {read:readSource}=require("../cli");
const {verifyProbes,verifyProof}=require("./logs");
const {contrast,isolated}=require("./controls");
const table=require("./table.json"),spec=require("./initial.json"),reviews=require("./reviews.json");
const next=require("./strengthened.json");
const read=name=>fs.readFileSync(path.join(__dirname,name),"utf8");
const brief=read("brief.txt"),code=read("repair.patch");
const features=["literals","comments"];
const value=(r,variant)=>Object.hasOwn(r,variant)?r[variant]:r.repair;
const large="340282366920938463463374607431768211456f64";

// Each run asserted every value in the table. A passing assertion on an
// intentionally wrong variant is evidence of what it did, not acceptance.
function recorded() {
  const prepared=prepare(brief,code,spec,reviews), log=read("probe.txt");
  const probes=verifyProbes(log);
  const hashes=new Map();
  for(const [,variant,feature,sha] of log.matchAll(/^SOURCE (\w+) (\w+) ([a-f0-9]{64})$/gm))
    hashes.set(variant+"/"+feature,sha);
  const instances={author:"repair11",rules:"rules11",usage:"usage11"};
  const submissions={};
  for(const {id,feature} of prepared.substitutions) {
    const [role,stage]=id.split("/");
    const variant=stage==="review"?"shared":role;
    submissions[id]=hashes.get(variant+"/"+feature);
  }
  const observations=[],upstreamDifferences=[];
  for(const f of features) {
    const ref=f==="literals"?"upstream21":"upstream22";
    for(const row of table[f]) {
      const expected=value(row,ref), variants={};
      for(const v of ["shared","rules","usage"]) variants[hashes.get(v+"/"+f)]=value(row,v);
      if(expected!==row.repair) upstreamDifferences.push({feature:f,input:row.input,upstream:expected,repair:row.repair});
      // Use the PR as a comparison baseline on this public subset. Leave the
      // independently observed Rust/Rattle difference explicitly unresolved.
      const policy=row.input===large?null:{expected,source:ref+" helper under the compatibility brief"};
      observations.push({feature:f,input:row.input,actual:row.repair,policy,variants,source:"probe.txt"});
    }
  }
  assert.deepEqual(upstreamDifferences,[{feature:"literals",input:large,upstream:null,repair:large.slice(0,-3)}]);
  const rust=read("rust.txt");
  assert.equal(digest(rust),"ec6a1625d3b77f8f3f71f21e94689f4e647d81d39b42eeb5c4c5f6d51393baa6");
  assert.ok(rust.split("\n").includes("large="+large.slice(0,-3)));
  const receipt={runId:prepared.runId,instances,submissions,observations};
  return {receipt,upstreamDifferences,probes};
}

function contractResults() {
  const out={};
  for(const [feature,name] of [["literals","decimal_byte"],["comments","ordinary_comment"]]){
    const block=code.match(new RegExp("\\+#\\[total\\]\\n\\+fn "+name+"[^]*?\\n\\+\\}","g"));
    assert.equal(block?.length,1);
    const source=block[0].replace(/^\+/gm,"");
    const result=inspectContract(source,name);
    assert.equal(result.status,"exact");
    out[feature]={result,affected:[]};
    for(const [variant,edits] of Object.entries(table.mutations)){
      const {find,replace}=edits[feature];
      if(source.includes(find))
        out[feature].affected.push({variant,result:inspectContract(source.replace(find,()=>replace),name)});
    }
  }
  return out;
}

// Optional independent check on a checkout after applying repair.patch.
// The two first-round reviewers used slightly different edits that produced
// identical bytes. Verify the actual text, not just their similarity.
function verifySources(root) {
  const log=read("probe.txt");
  for(const [feature,file] of [["literals","splice/eager.rt"],["comments","rs_text.rt"]]){
    const src=readSource(path.join(root,"rattle/compiler/syntax/expand/src",file));
    const matches=(kind,s)=>log.includes(["SOURCE",kind,feature,digest(s)].join(" ")+"\n");
    assert.ok(matches("repair",src),"Repaired source changed: "+file);
    for(const [name,r] of Object.entries(reviews)) for(const stage of ["review","challenge"]){
      const {find,replace}=r[stage].find(row=>row.feature===feature).mutation;
      assert.equal(src.split(find).length,2);
      assert.ok(matches(stage==="review"?"shared":name,src.replace(find,()=>replace)),
        "Substitution no longer reproduces the measured source");
    }
  }
  return {files:2,submissions:8};
}
function replay(logRoot=__dirname) {
  const {receipt,upstreamDifferences,probes}=recorded();
  const log=(file)=>fs.readFileSync(path.join(logRoot,file+".txt"),"utf8");
  assert.deepEqual(verifyProbes(log("probe")),probes);
  const proof=verifyProof(log("repair"),"repair");
  const negativeControl=contrast(log("contrast"));
  const originalSuite=isolated(log("isolated"),read("probe.txt"));
  const pin=read("receipt.sha256").trim();
  const initial=assess({brief,code,spec,reviews,receipt,pin});
  const result=assess({brief,code,spec,reviews,receipt,pin,next});
  return {releaseAuthorized:false,scope:"Replay of stored evidence. No compilation or release decision.",
    probes,proof,negativeControl,originalSuite,contracts:contractResults(),upstreamDifferences,
    initialActions:initial.actions,result};
}
if(require.main===module) {
  try {
    const [flag,dir,...rest]=process.argv.slice(2);
    if(flag==="--receipt"&&dir===undefined) {
      const {receipt}=recorded();
      assert.equal(digest(receipt),read("receipt.sha256").trim());
      // Escape controls for terminal safety without changing the parsed data.
      console.log(JSON.stringify(receipt,null,2).replace(/\u202e/g,"\\u202e"));
    } else {
      if(flag!==undefined&&(!["--sources","--logs"].includes(flag)||!dir||rest.length))
        throw Error("Expected --receipt, --sources DIR or --logs DIR");
      const report=replay(flag==="--logs"?dir:undefined);
      if(flag==="--sources") report.sources=verifySources(dir);
      console.log(JSON.stringify(report,null,2).replace(/\u202e/g,"\\u202e"));
    }
  } catch(e) { console.error(e.message);process.exitCode=2; }
}
module.exports={recorded,replay,contractResults,verifySources};
