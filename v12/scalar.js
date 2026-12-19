"use strict";
const {items}=require("../v09/items");
const {compareScalar}=require("../v10/scalar");
const {challenge}=require("./challenge");
const {materialize}=require("./generate");

function selected(source,name) {
  const {functions,warnings}=items(source);
  const matches=functions.filter(f=>f.name===name||f.name==="r#"+name);
  // An absent or ambiguous item is unsupported by compareScalar.
  if(!warnings.length&&matches.length===1) return matches[0];
}

function scalar(source,name,pair) {
  const review=challenge(source,name,pair);
  const {plan}=review,original=selected(source,name);
  const counts={changed:0,equal:0,unsupported:0};
  const results=plan.mutants.map(({id,sha256,operator})=>{
    const variant=selected(materialize(source,plan,id),name);
    const comparison=compareScalar(original,variant);
    counts[comparison.status]++;
    return {id,sha256,operator,...comparison};
  });
  // Keep every witness even when the overall comparison is incomplete.
  let reason;
  if(!results.length) reason="No generated mutations to compare.";
  else if(plan.truncated) reason="The generator reached its mutation limit.";
  else if(counts.unsupported) reason="Some mutations could not be compared in this model.";
  return {...review,model:"v10 comparison-only u8",nativeProof:"not-run",
    scope:"Compares returns on admitted inputs for the listed mutants. Contract flags apply only to the reported witness.",
    status:reason?"unsupported":counts.changed?"changed":"equal",...(reason?{reason}:{}),counts,results};
}

module.exports={scalar};
