#!/usr/bin/env node
"use strict";
// Fresh processes. Use only on trusted, separately inspected local copies.
const {spawnSync}=require("node:child_process");
const {performance}=require("node:perf_hooks");
const assert=require("node:assert/strict");
const path=require("node:path");
const {env}=require("../../v05/trial/fixture.js");
const {digest}=require("../../v03/spec.js");
const roots=process.argv.slice(2).map(x=>path.resolve(x));
if (roots.length!==3) throw Error("Supply the separate base, speed and cost directories");
const names=["base","speed","cost"];
const times={node:process.version};
for (const [label,args] of [["audit",["audit"]],["check",["check","v05/trial/fit.ts"]]]) {
  const durations=names.map(()=>[]);
  let expected;
  for (let round=0;round<5;round++) for (let n=0;n<roots.length;n++) {
    const i=(round+n)%roots.length;
    const start=performance.now();
    const result=spawnSync(process.execPath,["--permission","--allow-fs-read="+roots[i],
      "--allow-fs-read="+path.resolve(__dirname,"../../v05/trial"),"v05/cli.js",...args],
    {env,cwd:roots[i],timeout:60000});
    durations[i].push(Math.round(performance.now()-start));
    assert.equal(result.status,0);
    expected??=digest(result.stdout);
    assert.equal(digest(result.stdout),expected);
  }
  const medianMs=durations.map(series=>[...series].sort((a,b)=>a-b)[2]);
  times[label]={stdoutSha256:expected,builds:names.map((name,i)=>({name,ms:durations[i],
    medianMs:medianMs[i],reductionPercent:Math.round(1000*(1-medianMs[i]/medianMs[0]))/10}))};
}
console.log(JSON.stringify(times,null,2));
