#!/usr/bin/env node
"use strict";
// Independently replay the extra review eligibility with the old selector.
// Filter on exact standing facts only. This cannot issue a review ID.
const {replay}=require("../../v05/protocol.js");
const {resolve}=require("../../v05/authority.js");
const {propose}=require("../../v03/agent.js");
const {alternatives}=require("../../v04/alternatives.js");
const {select}=require("../../v04/select.js");
const {cases}=require("./cases.js");

function explain(item) {
  const {author,challenger}=replay(item.record);
  const facts=resolve(item.record.plan,item.rules);
  const original=alternatives([propose(author),propose(challenger)]);
  let live=original;
  const steps=[];
  while (live.length>1) {
    // Score only observable inputs using the unchanged v0.4 selector.
    const known=live.map(({values})=>{
      const row=new Int16Array(65536).fill(-1);
      for (const i of facts.keys()) row[i]=values[i];
      return {values:row};
    });
    const i=select(known);
    if (i===null) break;
    const expected=facts.get(i);
    live=live.filter(c=>c.values[i]===(expected??-1));
    steps.push({args:[i>>8,i&255],expected,remaining:live.length});
  }
  const consistent=live.filter(c=>[...facts].every(([i,x])=>c.values[i]===(x??-1)));
  return {name:item.name,interpretations:original.length,steps,remaining:consistent.length,
    survivors:consistent.map(c=>c.labels),releaseAuthorized:false};
}
async function run() {
  return (await cases()).filter(c=>["review-probes","partial-answers","insufficient-evidence"].includes(c.name)).map(explain);
}
if(require.main===module) run().then(r=>console.log(JSON.stringify(r,null,2)));
module.exports={explain,run};
