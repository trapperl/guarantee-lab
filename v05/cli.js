#!/usr/bin/env node
"use strict";
const {load,check} = require("./gate.js");
const {readJSON} = require("../v04/gate.js");
const {interview} = require("../v04/interview.js");
async function main(args,env=process.env) {
  const [command,file]=args;
  if (command==="check" && args.length===2) return check(file,env);
  if (!["ask","audit","interview"].includes(command) || args.length!==1)
    throw Error("Use ask, audit, interview or check SOURCE");
  const {session,inspect}=load(env);
  const path=env.GUARANTEE_OWNER_FILE;
  if (command==="interview") {
    if (!path) throw Error("Set GUARANTEE_OWNER_FILE for a live interview");
    return interview(session,path);
  }
  const transcript=path ? readJSON(path) : session.start();
  if (command==="ask") return {...session.next(transcript),transcript};
  return inspect(transcript);
}
if (require.main===module) main(process.argv.slice(2)).then(result=>{
  console.log(JSON.stringify(result,null,2));
  if (!(result.verdict==="match" || result.reviewId || result.status==="complete" ||
      (process.argv[2]==="ask" && result.status==="question"))) process.exitCode=1;
}).catch(error=>{
  console.log(JSON.stringify({verdict:"unassessed",reason:error.message},null,2));
  process.exitCode=2;
});
module.exports={main};
