#!/usr/bin/env node
"use strict";
const path = require("node:path");
const {inspectChange,readBlob} = require("./guard.js");
const {locked,identify} = require("./gate.js");
const {checkSource} = require("../v03/source.js");

// External host entry point. No policy, target or executable is selected
// by the PR. Only a regular source blob reaches the bounded interpreter.
function checkPR(dir,base,head,env=process.env) {
  const change=inspectChange(dir,base,head);
  if (change.status!=="candidate-only") return {...change,verdict:"block"};
  if (env.GUARANTEE_CANDIDATE_PATH!==change.path)
    throw Error("The trusted host must select the exact submission path");
  const lock=locked(env);
  const language=path.extname(change.path).slice(1);
  const result=checkSource(lock.s,readBlob(dir,change.blob),language);
  return {...identify(result,lock),change};
}
if (require.main===module) {
  try {
    if (process.argv.length!==5) throw Error();
    const result=checkPR(...process.argv.slice(2));
    console.log(JSON.stringify(result,null,2));
    if (result.verdict!=="match") process.exitCode=1;
  } catch {
    console.error("PR unassessed. Check the trusted installation, base, head, pins and candidate format.");
    process.exitCode=2;
  }
}
module.exports={checkPR};
