#!/usr/bin/env node
"use strict";
const {execFileSync}=require("node:child_process");
const {readJSON}=require("../v04/gate.js");
const {inspectChange}=require("../v05/guard.js");
const {verify}=require("./review.js");

// Trusted host only. Never load modules, reports or reviewers from the PR.
function maintenance(dir,base,head,oldRecord,newRecord,decision,ledger,env=process.env) {
  const diff=inspectChange(dir,base,head);
  if(diff.status!=="independent-review") throw Error("Use the product check for a submission");
  const submissions=execFileSync("git",["--no-replace-objects","--git-dir="+dir,
    "diff-tree","-r","--no-renames","--no-commit-id","--ignore-submodules=none","--name-only","-z",
    base,head,"--","submissions"],{timeout:30000,env:{PATH:process.env.PATH,
      GIT_CONFIG_GLOBAL:"/dev/null",GIT_CONFIG_NOSYSTEM:"1",GIT_TERMINAL_PROMPT:"0"}});
  if(submissions.length) throw Error("Separate maintenance and product changes");
  if(oldRecord?.build!==base || newRecord?.build!==head ||
      oldRecord?.format!=="guarantee-lab-observations/0.6")
    throw Error("Independent measurements must identify the exact base and head commits");
  const receipt=verify(oldRecord,newRecord,decision,ledger,env);
  return {...receipt,base,head,filesChanged:diff.changes};
}
if (require.main===module) {
  try {
    const [dir,base,head,oldFile,newFile,decisionFile]=process.argv.slice(2);
    if(process.argv.length!==8 || !process.env.GUARANTEE_LEDGER_FILE) throw Error("Missing host inputs");
    const result=maintenance(dir,base,head,readJSON(oldFile),readJSON(newFile),readJSON(decisionFile),
      readJSON(process.env.GUARANTEE_LEDGER_FILE));
    console.log(JSON.stringify(result,null,2));
  } catch(error) {
    console.log(JSON.stringify({status:"hold",reason:error.message,releaseAuthorized:false}));
    process.exitCode=2;
  }
}
module.exports={maintenance};
