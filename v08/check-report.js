#!/usr/bin/env node
"use strict";

// Check consistency and input drift only. Verifying a JSON report cannot
// replace re-running the native compiler or authenticating a build host.
const fs = require("node:fs");
const assert = require("node:assert/strict");
const {cases} = require("./cases");
const pin = require("./upstream.json");
const sha256 = /^[0-9a-f]{64}$/;

function check(report) {
  assert.equal(report.format,"guarantee-lab-native/0.8");
  assert.equal(report.releaseAuthorized,false);
  assert.equal(report.status,"reproduced");
  assert.equal(report.upstream,pin.revision);
  assert.equal(report.toolchain.revision,pin.revision);
  assert.equal(report.toolchain.bazel,pin.bazel);
  assert.equal(report.toolchain.compilerSha256,pin.compilerSha256);
  const programs = cases();
  assert.equal(report.targets.length,programs.length);
  for (const [index,{record}] of programs.entries()) {
    const t = report.targets[index];
    for (const k of Object.keys(record)) assert.deepEqual(t[k],record[k],record.name+" "+k);
    assert.equal(t.asExpected,true);
    assert.equal(t.native,record.expectedNative);
    assert.match(t.logSha256,sha256);
    const proved = record.expectedNative === "proved";
    assert.equal(t.bazelExit,proved ? 0 : 1);
    const expected = ["rti","rto","contracts"];
    if (proved) expected.push("theorem","typing");
    assert.deepEqual(Object.keys(t.outputs).sort(),expected.sort(),record.name+" artifacts");
    for (const output of Object.values(t.outputs)) {
      assert.ok(Number.isSafeInteger(output.bytes) && output.bytes>0);
      assert.match(output.sha256,sha256);
    }
    if (proved) assert.deepEqual(t.goals,[]);
    else {
      const goals=t.goals.map(line=>/^\s*goal returns-clause-(\w+), line 10 :/.exec(line)?.[1]);
      assert.deepEqual(goals.sort(),["invalid_left","invalid_right"]);
    }
  }
  return programs.length;
}

if (require.main===module) {
  if (process.argv.length!==3) throw Error("Use node v08/check-report.js REPORT.json");
  const count=check(JSON.parse(fs.readFileSync(process.argv[2],"utf8")));
  console.log("Consistent records for " + count + " targets. No new proofs ran.");
}
module.exports={check};
