#!/usr/bin/env node
"use strict";
const {read}=require("../v03/cli.js");
const {generate}=require("../v03/spec.js");
const {id}=require("../v05/protocol.js");
const {check,shape,compare,inputsFor}=require("./changes.js");
const {enforce}=require("./ledger.js");

const actor=s=>typeof s==="string" && /^[a-z0-9][a-z0-9._:-]{0,127}$/.test(s);
const text=s=>typeof s==="string" && s.trim().length>0 && s.length<=4096;
const load=file=>file.endsWith(".txt") ? generate(read(file)).policy : JSON.parse(read(file));

// The launcher obtains the IDs and actor identities from separate trusted
// channels. No field of a decision document can authenticate its own writer.
function verify(before,after,decision,ledger,env=process.env) {
  const report=compare(before,after);
  check(report.baseline===env.GUARANTEE_BASELINE_ID && report.candidate===env.GUARANTEE_CANDIDATE_ID,
    "The host must pin both exact snapshots");
  check(id(decision)===env.GUARANTEE_DECISION_ID,"Missing or stale external decision pin");
  shape(decision,["changeId","ledgerId","proposer","reviewer","explanations"]);
  const {changeId,proposer,reviewer,explanations}=decision;
  check(changeId===report.changeId,"Decision belongs to another change");
  check(decision.ledgerId===env.GUARANTEE_LEDGER_ID,"Decision belongs to another ledger");
  check(actor(proposer) && actor(reviewer) && proposer!==reviewer &&
    proposer===env.GUARANTEE_PROPOSER && reviewer===env.GUARANTEE_REVIEWER,
    "A separately authenticated independent reviewer is required");
  check(Array.isArray(explanations),"Expected an explanation list");
  const remaining=new Set(report.required.map(x=>x.key));
  for(const item of explanations) {
    shape(item,["key","reason","reference","observation"]);
    check(remaining.delete(item.key),"Duplicate or unknown explanation");
    check([item.reason,item.reference,item.observation].every(text),
      "Every expansion requires a reason, evidence reference and observation");
  }
  check(!remaining.size,"Missing explanations for "+[...remaining].join(", "));
  check(!report.failures.length,"Recorded failures cannot be waived by explanation");
  enforce(before,after,ledger,env.GUARANTEE_LEDGER_ID);
  return {status:"review-recorded",changeId,reviewer,explained:explanations.length,
    decisionId:id(decision),releaseAuthorized:false};
}

function main(args,env=process.env) {
  const [mode,oldFile,newFile,decision]=args;
  if(mode==="inputs" && args.length===4) return inputsFor(load(oldFile),load(newFile),decision);
  if(mode==="diff" && args.length===3) {
    const report=compare(load(oldFile),load(newFile));
    return {...report,status:report.failures.length ? "blocked" :
      report.required.length ? "explanation-required" : "no-expansion-observed",releaseAuthorized:false};
  }
  if(mode==="verify" && args.length===4) {
    check(env.GUARANTEE_LEDGER_FILE,"The host must supply the case ledger");
    return verify(load(oldFile),load(newFile),JSON.parse(read(decision)),JSON.parse(read(env.GUARANTEE_LEDGER_FILE)),env);
  }
  throw Error("Use diff BEFORE AFTER, inputs BEFORE AFTER KEY or verify BEFORE AFTER DECISION.json");
}
if(require.main===module) {
  try {
    const result=main(process.argv.slice(2));
    console.log(JSON.stringify(result,null,2));
    if(["blocked","explanation-required"].includes(result.status)) process.exitCode=1;
  } catch(error) {
    console.log(JSON.stringify({status:"unassessed",reason:error.message,releaseAuthorized:false},null,2));
    process.exitCode=2;
  }
}
module.exports={verify,main};
