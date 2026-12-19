#!/usr/bin/env node
"use strict";
const {main:review}=require("../v05/cli.js");
const {settings}=require("../v05/gate.js");

// Keep the original review and pin semantics. A spec ID alone never clears a build.
async function main(args,env=process.env) {
  const result=await review(args,env);
  return args[0]==="check" ? {...result,format:"guarantee-lab-check/0.6",reviewStandard:"0.5"} : result;
}

// Keep stdout machine-readable. Point the developer to one reproducible failure.
function explainFailure(result) {
  const call=args=>result.function+"("+args.join(", ")+")";
  const first=result.first;
  if (first) {
    const location=first.sourceLine==null ? "" : " at source line "+first.sourceLine;
    return call(first.args)+" returned "+first.actual+location+
      ". Requirement line "+first.requirementLine+" expects "+first.expected+".";
  }
  // Rattle reports scope, contract and body witnesses separately.
  const witnesses=result.witnesses || {};
  for (const [key,reason] of [
    ["bodyOutsidePolicy","returned a value outside the policy"],
    ["scopeLost","is excluded but required by the policy"],
    ["extraChoices","allows a value outside the policy"],
    ["missingChoices","disallows a value required by the policy"],
    ["scopeAdded","is included but excluded by the policy"]
  ]) {
    const witness=witnesses[key];
    if (witness) return call(witness.candidate.args)+" "+reason+
      (witness.output===undefined ? "" : " ("+witness.output+")")+".";
  }
  return "Inspect the source check report for details.";
}

if (require.main===module) main(process.argv.slice(2)).then(result=>{
  console.log(JSON.stringify(result,null,2));
  const command=process.argv[2];
  // The review ID identifies the approved rule even when the source fails.
  if (command==="check") {
    if (result.verdict!=="match") {
      process.exitCode=1;
      console.error("[%s] %s",result.verdict,explainFailure(result));
    }
  } else if (!(result.reviewId || result.status==="complete" ||
      (command==="ask" && result.status==="question"))) process.exitCode=1;
}).catch(error=>{
  console.log(JSON.stringify({verdict:"unassessed",reason:error.message},null,2));
  process.exitCode=2;
  if (process.argv[2]==="check" && process.argv.length===4) {
    const missing=settings.filter(key=>!process.env[key]);
    if (missing.length) console.error("Ask your trusted host for "+missing.join(", ")+".");
  }
});
module.exports={main};
