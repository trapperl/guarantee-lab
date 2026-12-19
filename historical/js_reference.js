#!/usr/bin/env node
"use strict";
// Optional reference run. Fetching and executing are separate operations.
// Only use this with a trusted checkout. No third-party code is vendored.
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const {createHash} = require("node:crypto");
const {runInNewContext} = require("node:vm");
const {stripTypeScriptTypes} = require("node:module");
const hashes = require("./source-hashes.json");
const cases = require("./cases.json");
const {parse} = require("../engine.js");

function verify(file,bytes) {
  assert.equal(createHash("sha256").update(bytes).digest("hex"),hashes[file],"Source mismatch: "+file);
  return bytes;
}
async function download(root) {
  for (const file of Object.keys(hashes)) {
    const rev=file.split("/")[0];
    const project=cases.find(c=>c.parent===rev || c.fix===rev).project;
    const dst=path.join(root,file);
    if (fs.existsSync(dst)) { verify(file,fs.readFileSync(dst)); continue; }
    const response=await fetch("https://raw.githubusercontent.com/"+project+"/"+file,
                               {redirect:"error",signal:AbortSignal.timeout(30000)});
    if (!response.ok) throw Error("Fetch failed for "+file+" ("+response.status+")");
    const data=verify(file,Buffer.from(await response.arrayBuffer()));
    fs.mkdirSync(path.dirname(dst),{recursive:true});
    fs.writeFileSync(dst,data,{flag:"wx"});
  }
  console.log("Checked "+Object.keys(hashes).length+" source files. No code executed.");
}
function readCache(root) {
  const texts=new Map();
  for(const key of Object.keys(hashes)) {
    const data=verify(key,fs.readFileSync(path.join(root,key)));
    texts.set(key,data.toString("utf8"));
  }
  return texts;
}
// Resolve the few imports locally. This is a module adapter, not an isolation boundary.
function original(id,rev,texts) {
  function get(p) {
    const key=rev+"/"+p;
    assert.ok(texts.has(key),"Missing pinned source "+key);
    return texts.get(key);
  }
  const run=src=>runInNewContext(src,{}, {timeout:2000,codeGeneration:{strings:false,wasm:false}});
  if(id==="d3-bisect") {
    const code=["ascending","descending","bisector"].map(f=>get("src/"+f+".js")
      .replace(/^import .*$/gm,"").replace("export default function","function")).join("\n");
    const left=run(code+"\nbisector((box,key)=>ascending(box.value,key)).left");
    const boxes=[{value:1},{value:2},{value:3}];
    return (n,key)=>left(boxes.slice(0,n),key);
  }
  if(id==="date-overlap") {
    const code=["toDate","areIntervalsOverlapping"].map(f=>stripTypeScriptTypes(get("src/"+f+"/index.ts"))
      .replace(/^import .*$/gm,"").replace("export function","function")).join("\n");
    const overlap=run(code+"\nareIntervalsOverlapping");
    const iso=m=>new Date(m*60000).toISOString();
    return (start,end)=>Number(overlap({start:iso(start),end:iso(180)},{start:iso(-30),end:iso(end)}));
  }
  if(id==="ramda-swap") {
    const file=get("source/swap.js");
    const section=file.slice(file.indexOf("var swapList ="),file.indexOf("var swapString ="));
    const swap=run(section+"\nswapList");
    const inputs=Array.from({length:256},(_,n)=>Array.from({length:n},(_,i)=>i));
    return (n,index)=>{
      const out=swap(0,index,inputs[n]);
      return Number(out.length!==n || out.some((v,i)=>v!==i));
    };
  }
  if(id==="underscore-index") {
    const indexOf=run(get("underscore.js")+"\n_.indexOf");
    const lists=Array.from({length:256},(_,n)=>Array.from({length:n},(_,i)=>i+1).concat([NaN,NaN]));
    return (absolute,offset)=>indexOf(lists[absolute],NaN,absolute-offset);
  }
  throw Error("Unknown JS case "+id);
}

const domains={
  "d3-bisect": (n,key)=>n===2 || n===3,
  "date-overlap": (start,end)=>start>=34 && start<=166,
  "ramda-swap": (n,index)=>n>0 && index>0,
  "underscore-index": (absolute,offset)=>offset<=absolute
};
function replay(c,texts) {
  const read=side=>parse(fs.readFileSync(path.join(__dirname,c.id,side+".rt"),"utf8"));
  const old=read("before"),fixed=read("after");
  const parent=original(c.id,c.parent,texts),fix=original(c.id,c.fix,texts);
  let inputs=0,differences=0,beforeMismatches=0,afterMismatches=0;
  let first=null;
  for(let a=0;a<256;a++) for(let b=0;b<256;b++) {
    const included=domains[c.id](a,b);
    assert.equal(included,old.domain(a,b));
    assert.equal(included,fixed.domain(a,b));
    if(!included) continue;
    inputs++;
    const before=parent(a,b),after=fix(a,b);
    if(before!==after) { differences++; first??={args:[a,b],before,after}; }
    if(before!==old.run(a,b)) beforeMismatches++;
    if(after!==fixed.run(a,b)) afterMismatches++;
  }
  const {args}=c.upstreamExample;
  const upstreamExample={args,before:parent(...args),after:fix(...args)};
  assert.deepEqual(first,c.first);
  assert.deepEqual(upstreamExample,c.upstreamExample);
  assert.equal(inputs,c.inputs);
  assert.equal(differences,c.differences);
  return {id:c.id,inputs,differences,beforeMismatches,afterMismatches,first,upstreamExample,
          parent:c.parent,fix:c.fix,ok:beforeMismatches===0 && afterMismatches===0};
}
async function main(args) {
  if(args.length!==2 || !["--download","--replay"].includes(args[0])) {
    throw Error("Usage: node historical/js_reference.js --download|--replay CACHE_DIR");
  }
  const root=path.resolve(args[1]);
  if(args[0]==="--download") return download(root);
  const texts=readCache(root);
  const results=Object.keys(domains).map(id=>replay(cases.find(c=>c.id===id),texts));
  const ok=results.every(r=>r.ok);
  console.log(JSON.stringify({node:process.version,method:"pinned JS/TS functions vs local models",
    nativeProof:"not-run",ok,results},null,2));
  if(!ok) process.exitCode=1;
}
if (require.main===module) main(process.argv.slice(2)).catch(e=>{console.error(e.message);process.exitCode=2;});

// v0.3 reuses only the digest-checked source loader and argument adapters.
module.exports = {readCache, original};
