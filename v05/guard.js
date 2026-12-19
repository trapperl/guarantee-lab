#!/usr/bin/env node
"use strict";
// Run only from a trusted installation, never from a proposed checkout.
// This file has no dependencies on other project files or on proposed code.
const {execFileSync} = require("node:child_process");
const {isAbsolute} = require("node:path");
const oid = s => typeof s==="string" && /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(s);
function git(dir,args,maxBuffer=8*1024*1024) {
  return execFileSync("git",["--no-replace-objects","--git-dir="+dir,...args],{
    env:{PATH:process.env.PATH,GIT_CONFIG_GLOBAL:"/dev/null",GIT_CONFIG_NOSYSTEM:"1",
      GIT_TERMINAL_PROMPT:"0",LC_ALL:"C"},
    timeout:30000,maxBuffer,stdio:["ignore","pipe","pipe"]
  });
}
function inspectChange(gitDir,base,head) {
  if (!isAbsolute(gitDir) || !oid(base) || !oid(head)) throw Error("Expected a trusted Git directory and full commit IDs");
  for (const sha of [base,head]) {
    if (git(gitDir,["cat-file","-t",sha]).toString().trim()!=="commit") throw Error("Expected a commit");
  }
  git(gitDir,["merge-base","--is-ancestor",base,head]);
  const diff=git(gitDir,["diff-tree","-r","--raw","--no-abbrev","-z","--no-commit-id",
    "--no-renames","--no-ext-diff","--no-textconv","--ignore-submodules=none",base,head,"--"]);
  // NUL fields preserve arbitrary filenames. Latin-1 is one-to-one and only
  // an ASCII candidate path can pass. Do not log raw untrusted filenames.
  const fields=diff.toString("latin1").split("\0");
  if (fields.pop()!=="" || !fields.length || fields.length%2) throw Error("Missing or malformed tree difference");
  const changes=fields.length/2;
  const hold={status:"independent-review",base,head,changes};
  if (changes!==1) return hold;
  const [record,path]=fields;
  const match=/^:(000000|100644) 100644 ([a-f0-9]+) ([a-f0-9]+) ([AM])$/.exec(record);
  if (!match || !oid(match[2]) || !oid(match[3]) ||
      !/^submissions\/[a-z][a-z0-9_-]{0,63}\.(py|js|ts|rt)$/.test(path)) return hold;
  return {status:"candidate-only",base,head,changes,path,blob:match[3]};
}

function readBlob(dir,blob) {
  if (!oid(blob)) throw Error("Expected a full blob ID");
  const bytes=git(dir,["cat-file","blob",blob],262144);
  if (bytes.length>262144) throw Error("Submission exceeds 256 KiB");
  return new TextDecoder("utf-8",{fatal:true,ignoreBOM:true}).decode(bytes);
}
if (require.main===module) {
  try {
    if (process.argv.length!==5) throw Error();
    const report=inspectChange(...process.argv.slice(2));
    console.log(JSON.stringify(report));
    if (report.status!=="candidate-only") process.exitCode=1;
  } catch {
    console.error("Unable to verify the complete PR against the current trusted base. Hold for review.");
    process.exitCode=2;
  }
}
module.exports={inspectChange,readBlob};
