#!/usr/bin/env node
"use strict";
const {prepare,check,readJSON} = require("./gate.js");
const {interview} = require("./interview.js");

const usage = [
  "node v04/cli.js ask REVIEW.json [OWNER.json]",
  "node v04/cli.js interview REVIEW.json OWNER.json",
  "node v04/cli.js audit REVIEW.json OWNER.json",
  "node v04/cli.js check SOURCE"
].join("\n");

async function main(args) {
  const [command,file,owner] = args;
  if (command==="check" && args.length===2) return check(file);
  if (!["ask","interview","audit"].includes(command) ||
      !(args.length===3 || (command==="ask" && args.length===2))) throw Error(usage);
  const {session,inspect}=prepare(readJSON(file));
  if (command==="interview") return interview(session,owner);
  const transcript = args.length===3 ? readJSON(owner) : session.start();
  if (command==="ask") return {...session.next(transcript),transcript};
  return inspect(transcript);
}
if (require.main===module) main(process.argv.slice(2)).then(result => {
  console.log(JSON.stringify(result,null,2));
  const ok = result.verdict==="match" || result.status==="ready-for-review" ||
    result.status==="complete" || (process.argv[2]==="ask" && result.status==="question");
  if (!ok) process.exitCode=1;
}).catch(error => {
  console.log(JSON.stringify({verdict:"unassessed",reason:error.message},null,2));
  process.exitCode=2;
});
module.exports={main};
