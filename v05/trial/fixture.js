"use strict";
const fs = require("node:fs");
const path = require("node:path");
const {id,collect} = require("../protocol.js");
const run = require("./run.json");
const authority = require("./authority.json");
const read = name => fs.readFileSync(path.join(__dirname,name),"utf8");
const env = {};
for (const line of read("demo.env").split("\n")) {
  const match=/^export (GUARANTEE_[A-Z_]+)=(\S+)$/.exec(line);
  if (match) env[match[1]]=match[1].endsWith("_FILE") ? path.resolve(__dirname,"../..",match[2]) : match[2];
}

// Synthetic negative controls only. These are simulated channels, never
// credentials or real release pins. Production must obtain the pins separately.
async function simulate(change) {
  const copy=structuredClone(run);
  change(copy);
  const channels=copy.agents.map((a,i)=>{
    const replies=[a.draft,copy.reviews[i].review];
    return {agentId:"sim-"+i,contextId:"sim-context-"+i,ask:async()=>replies.shift()};
  });
  return collect(copy.plan,channels,()=>{});
}
const pins=(r=run,a=authority)=>({runId:id(r),authorityId:id(a)});
module.exports={env,read,run,authority,simulate,pins};
