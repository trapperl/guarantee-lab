#!/usr/bin/env node
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const {scan,meta} = require("../audit");
const {digest} = require("../project");
const manifest = require("./projects.json");

// Only this opt-in setup command accesses the network. Never load project
// scripts or build files. The scanner operates on ordinary local files.
async function download(root) {
  fs.mkdirSync(root);
  for(const {id,repo,project,rev,files} of manifest) {
    for(const [name,sha] of Object.entries(files)) {
      const url="https://raw.githubusercontent.com/"+repo+"/"+rev+"/"+project+"/"+name;
      const r=await fetch(url,{redirect:"error",signal:AbortSignal.timeout(30000)});
      if (!r.ok) throw Error("HTTP "+r.status+" for "+url);
      const b=Buffer.from(await r.arrayBuffer());
      assert.equal(digest(b),sha,"Source mismatch for "+name);
      const file=path.join(root,id,name);
      fs.mkdirSync(path.dirname(file),{recursive:true});
      fs.writeFileSync(file,b,{flag:"wx"});
    }
  }
}
function replay(root) {
  const projects=[];
  for(const {id,repo,project,rev,files} of manifest) {
    const folder=path.join(root,id);
    const session=scan(folder);
    const report=session.report;
    const all=scan(folder,{all:true}).report;
    for (const r of [report,all]) {
      assert.deepEqual(Object.fromEntries(r.files.map(f=>[f.file,f.sha256])),files,"Input drift in "+id);
      assert.equal(r.coverage.warningCount,0);
    }
    const extra={};
    if (id==="cellindex") {
      const [f]=report.findings;
      assert.equal(f.rule,"multiple-results");
      assert.deepEqual(f.args,[16,0,0]);
      extra.edge=session.evaluate(f.id,f.args,[1440,0,24576]);
      extra.inside=session.evaluate(f.id,[15,0,0],[1440,0,24576]);
      assert.deepEqual(extra.edge.results.map(v=>v.allowed),[true,true,false]);
      assert.deepEqual(extra.inside.results.map(v=>v.allowed),[true,false,false]);
    }
    projects.push({id,repo,project,rev,publicReport:report,...extra,
      allFunctions:{coverage:all.coverage,findings:all.findings,
        exhaustive:all.functions.filter(f=>f.exhaustive)}});
  }
  return {...meta,projects};
}
if (require.main===module) {
  const [cmd,root,...more]=process.argv.slice(2);
  if (!root || more.length || !["download","scan"].includes(cmd))
    throw Error("Use node v09/trial/replay.js download NEW_DIR or scan EXISTING_DIR");
  if(cmd==="download") download(root).catch(e=>{console.error(e.message);process.exitCode=2;});
  else console.log(JSON.stringify(replay(root),null,2));
}
module.exports={replay};
