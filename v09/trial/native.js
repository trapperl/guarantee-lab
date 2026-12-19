#!/usr/bin/env node
"use strict";

// Read only the pinned cellindex source. No third-party build file is used.
// Lanternwold, Copyright 2026 the Lanternwold contributors (Apache-2.0).
// The extra assertions and alternative return policy are Guarantee Lab edits.
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const {hash} = require("../../v08/cases");
const {toolchain,buildOne} = require("../../v08/native");
const pin = require("../../v08/upstream.json");
const project = require("./projects.json").find(p=>p.id==="cellindex");

function variants(bytes) {
  assert.equal(hash(bytes),project.files["src/lib.rt"],"Unexpected cellindex source");
  const original = bytes.toString("utf8");
  const split = original.indexOf("\n{\n");
  assert.ok(split>0);
  const contract = original.slice(0,split);
  const originalBody = original.slice(split);
  const fallback = [
    "", "{",
    "    if x < 16 && y < 96 && z < 16 {",
    "        ((z * 16 + x) * 96 + y) as usize",
    "    } else { 0 }",
    "}", ""
  ].join("\n");
  const proof = fs.readFileSync(path.join(__dirname,"../../v07/overlap/proofs/Lib.antt"),"utf8");
  return [["original",originalBody,null],["clamp",originalBody,1440],["zero",fallback,0]]
    .map(([kind,body,expected])=>{
      const name="gl_index_"+kind;
      const assertion=expected===null ? "" :
        "\n    ensures observation { x ≡ 16 → y ≡ 0 → z ≡ 0 → result ≡ "+expected+" }";
      const edit=kind==="original" ? "" : "// Modified in memory by Guarantee Lab for the "+kind+" trial.\n";
      const source=edit+contract+assertion+body;
      const build='load("//bazel:rules.bzl", "rattle_library")\n\n' +
        'rattle_library(name = "'+name+'", proved = True, proves_on_build = True, sliced = False)\n';
      return {name,source,build,proof,record:{name,fn:"block_index",expectedNative:"proved",
        originalContract:hash(contract),sourceSha256:hash(source),bodySha256:hash(body),
        buildSha256:hash(build),proofSha256:hash(proof),observation:expected}};
    });
}

function run(cwd,file) {
  const programs=variants(fs.readFileSync(file));
  const chain=toolchain(cwd);
  assert.equal(chain.compilerSha256,pin.compilerSha256,"Expected the trial's pinned compiler");
  const temp=fs.mkdtempSync(path.join(cwd,"gl_index_"));
  let targets;
  try {
    targets=programs.map(p=>buildOne(cwd,temp,p));
  } finally {
    fs.rmSync(temp,{recursive:true,force:true});
  }
  assert.deepEqual(toolchain(cwd),chain);
  return {format:"guarantee-lab-pair/0.9",releaseAuthorized:false,toolchain:chain,
    repo:project.repo,revision:project.rev,path:"cellindex/src/lib.rt",args:[16,0,0],
    targets,status:targets.every(t=>t.asExpected)?"reproduced":"incomplete"};
}
if (require.main===module) {
  if (process.argv.length!==4) throw Error("Use node v09/trial/native.js RATTLE_WORKSPACE PINNED_LIB_RT");
  const report=run(fs.realpathSync(process.argv[2]),process.argv[3]);
  console.log(JSON.stringify(report,null,2));
  if(report.status!=="reproduced") process.exitCode=1;
}
module.exports={variants};
