"use strict";
const assert = require("node:assert/strict");
const {test} = require("node:test");
const path = require("node:path");
const fs = require("node:fs");
const {spawnSync} = require("node:child_process");
const {run} = require("./run.js");
const cases = require("./cases.json");
const summary = require("./results.json");

test("every case cites a pinned test and distinct revisions",()=>{
  const directories=fs.readdirSync(__dirname,{withFileTypes:true}).filter(d=>d.isDirectory()).map(d=>d.name).sort();
  assert.deepEqual(directories,cases.map(c=>c.id).sort());
  for(const c of cases) {
    for(const rev of [c.parent,c.fix]) assert.match(rev,/^[0-9a-f]{40}$/);
    assert.notEqual(c.parent,c.fix);
    assert.ok(c.test.startsWith("https://github.com/"+c.project+"/blob/"+c.fix+"/"));
    assert.ok(0<c.differences && c.differences<c.inputs);
  }
});
test("offline recheck matches the checked-in evidence",()=>{
  const report=run();
  assert.equal(report.ok,true);
  assert.deepEqual(report,summary);
});
test("a false witness or count must fail even when the verdict is correct",()=>{
  const png=cases.find(c=>c.id==="png-transparency");
  for(const bad of [{...png,differences:2},{...png,upstreamExample:{args:[1,0],before:1,after:255}}]){
    const report=run([bad]);
    assert.equal(report.ok,false);
    assert.equal(report.reproduced,0);
  }
});
test("a typo cannot be silently scored as an empty suite",()=>{
  const cli=spawnSync(process.execPath,[path.join(__dirname,"run.js"),"missing-case"],{encoding:"utf8"});
  assert.equal(cli.status,2);
  assert.match(cli.stderr,/Usage/);
});
test("a repair substituted for the buggy body fails the negative control",()=>{
  const png=cases.find(c=>c.id==="png-transparency");
  const original=fs.readFileSync;
  const repaired=original(path.join(__dirname,png.id,"after.rt"),"utf8");
  const patch=(p,...args)=>p===path.join(__dirname,png.id,"before.rt")?repaired:original(p,...args);
  try {
    fs.readFileSync=patch;
    const report=run([png]);
    assert.equal(report.ok,false);
    assert.equal(report.reproduced,0);
  } finally { fs.readFileSync=original; }
});
