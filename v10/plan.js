"use strict";
const {digest}=require("../v09/project");
const {readRecord}=require("./pair");

// Only the host may choose the pin. An evidence digest checks identity of the
// host record, not the truth of its observations or its policy authority.
function plan(pair,evidence,pin) {
  if(!/^[a-f0-9]{64}$/.test(pin)||digest(JSON.stringify(evidence))!==pin)
    throw Error("Evidence does not match the independent host pin");
  if(evidence?.reviewId!==pair.reviewId||!Array.isArray(evidence.observations)||
     Object.keys(evidence).length!==2||evidence.observations.length>6)
    throw Error("Expected observations for this review only");
  const tasks=new Map();
  for(const {draft,prediction,challenge} of pair.queue) {
    for(const probe of [draft.probe,prediction.probe,challenge.probe]) {
      if(!tasks.has(probe)) tasks.set(probe,{probe,actions:["collect_observation"],discrepancies:[]});
    }
  }
  const valid=s=>typeof s==="string"&&s.trim()!==""&&s.length<=4096;
  const seen=new Set();
  for(const row of evidence.observations) {
    const task=tasks.get(row?.probe);
    if(!task||seen.has(row.probe)||Object.keys(row).length!==5||
       ![row.base,row.head,row.source].every(valid)||row.required!==null&&!valid(row.required))
      throw Error("Expected one unambiguous host observation per exact probe");
    seen.add(row.probe);
    const changed=row.base!==row.head;
    const actions=[];
    task.observed=row;
    for(const {role,draft,prediction} of pair.queue) {
      if(draft.probe===row.probe&&(draft.base!==row.base||prediction.priorProbeChanged!==changed))
        task.discrepancies.push({role,phase:"draft"});
      if(prediction.probe===row.probe&&
         (prediction.base!==row.base||prediction.head!==row.head||
          prediction.category==="unknown"||(prediction.category!=="unchanged")!==changed))
        task.discrepancies.push({role,phase:"predict"});
    }
    if(task.discrepancies.length) actions.push("recheck_predictions");
    if(row.required!==null&&row.head!==row.required) actions.push("propose_repair_and_regression_test");
    else if(changed&&row.required===null) actions.push("resolve_intent_for_exact_input");
    else if(changed) actions.push("propose_regression_test");
    if(!actions.length) actions.push("retain_control");
    task.actions=actions;
  }
  return {reviewId:pair.reviewId,releaseAuthorized:false,
    scope:"Exact observed strings only. Preserve the challenges and check remaining changes independently.",
    tasks:[...tasks.values()]};
}

if(require.main===module) {
  try {
    const [base,head,record,file,pin,...extra]=process.argv.slice(2);
    if(!pin||extra.length>1||extra.length&&extra[0]!=="--rust")
      throw Error("Usage: node v10/plan.js BASE HEAD PAIR EVIDENCE PIN [--rust]");
    const {report}=require("./review").compare(base,head,{rust:extra.length>0});
    const pair=require("./pair").checkPair(report,readRecord(record));
    console.log(JSON.stringify(plan(pair,readRecord(file),pin),null,2));
  } catch(e) { console.error(e.message); process.exitCode=2; }
}
module.exports={plan};
