#!/usr/bin/env node
"use strict";
const fs=require("node:fs"), os=require("node:os"), path=require("node:path");
const assert=require("node:assert/strict");
const {compare,hash,meta}=require("../review");
const {checkPair}=require("../pair");
const {plan}=require("../plan");
const {digest}=require("../../v09/project");
const {parseLog}=require("./logs");
const prompts=require("./prompts.json");
const archive=require("./reviews.json");
const observations=require("./observations.json");
const pins={
  A:"00c0d0d1bba27687730114a7136d0194181c8ee2177db817df98fe55fa0aaad5",
  C:"ebb2d25fbb3e2455a1e2c2f2c150d2114d1e56637a5cc509c0ef4f9ec9533e19"
};
const render=(role,phase)=>({sha256:digest(prompts[role][phase])});

function reviewPackets(root) {
  assert.deepEqual(archive.records.map(r=>[r.id,r.number]),[["A",22],["B",61],["C",21],["D",52]]);
  assert.deepEqual(Object.keys(observations),Object.keys(pins));
  return archive.records.map(({id,number,files,headSnapshot,record})=>{
    const snapshots={base:record.baseSnapshot,head:headSnapshot};
    const reviewId=hash([meta.version,snapshots]);
    const report={reviewId,snapshots,coverage:{changedFiles:files.length},warningCount:0};
    const pair=checkPair(report,record,render);
    if(root) {
      const {report:actual}=compare(path.join(root,"base",id),path.join(root,"head",id));
      assert.equal(actual.reviewId,reviewId);
      assert.equal(actual.warningCount,0);
      assert.deepEqual(actual.changedFiles,files);
      assert.equal(actual.coverage.modeled,0);
    }
    const tasks=pins[id]?plan(pair,observations[id],pins[id]).tasks:undefined;
    return {number,reviewId,changedItems:files.reduce((n,f)=>n+f.changedItems,0),
      predictions:record.reviewers.map(r=>r.predict.category),
      changedDrafts:record.reviewers.filter(r=>r.predict.priorProbeChanged).length,
      observationScope:tasks?"native helper probes":"PR author report only",
      tasks,nextAction:tasks?"check_intent_and_remaining_inputs":"collect_paired_observations"};
  });
}

// Fetch only pinned public implementation blobs. Never invoke repository code.
async function download(root,get=fetch) {
  for(const {id,head,files} of archive.records) {
    for(const [side,rev] of [["base",archive.base],["head",head]]) {
      if(!/^[A-D]$/.test(id)||!/^([a-f0-9]{40})$/.test(rev)) throw Error("Invalid revision");
      for(const row of files) {
        if(!/^rattle\/(?:[a-z_]+\/)+[a-z_]+\.rt$/.test(row.file)) throw Error("Invalid source path");
        const url="https://raw.githubusercontent.com/anthropics/rattle/"+rev+"/"+row.file;
        const response=await get(url,{redirect:"error",signal:AbortSignal.timeout(30000)});
        if(!response.ok) throw Error("Could not fetch "+url+" ("+response.status+")");
        const buf=Buffer.from(await response.arrayBuffer());
        if(digest(buf)!==row[side]) throw Error("Source pin mismatch "+row.file);
        const dest=path.join(root,side,id,row.file);
        fs.mkdirSync(path.dirname(dest),{recursive:true});
        fs.writeFileSync(dest,buf,{flag:"wx"});
      }
    }
  }
}

function replay(root,logs=__dirname) {
  const cases=reviewPackets(root);
  const evidence={};
  for(const kind of ["probe","native"]) {
    const raw=fs.readFileSync(path.join(logs,kind+".txt"),"utf8");
    evidence[kind]=parseLog(kind,raw);
    assert.deepEqual(evidence[kind].map(r=>r.sha),
      [archive.base,...[21,22].map(n=>archive.records.find(r=>r.number===n).head)]);
  }
  return {releaseAuthorized:false,sourcePacketsRechecked:!!root,
    checks:"Archived evidence only. No native compilation performed.",cases,evidence};
}

async function main(args) {
  const usage="Usage: node v10/trial/replay.js [--fetch | --sources DIR] [--logs DIR]";
  let root,logs,online=false;
  while(args.length) {
    const flag=args.shift();
    if(flag==="--fetch"&&!online&&!root) online=true;
    else if(flag==="--sources"&&!online&&!root&&args[0]&&!args[0].startsWith("--")) root=args.shift();
    else if(flag==="--logs"&&!logs&&args[0]&&!args[0].startsWith("--")) logs=args.shift();
    else throw Error(usage);
  }
  if(online) root=fs.mkdtempSync(path.join(os.tmpdir(),"rattle-packets-"));
  try {
    if(online) await download(root);
    console.log(JSON.stringify(replay(root,logs),null,2));
  } finally {
    if(online) fs.rmSync(root,{recursive:true,force:true});
  }
}
if(require.main===module) main(process.argv.slice(2)).catch(e=>{console.error(e.message);process.exitCode=2;});
module.exports={reviewPackets,download,replay};
