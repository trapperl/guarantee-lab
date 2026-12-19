"use strict";
const prompts=require("./prompts.json");
const {check,digest,document}=require("./propose");
function brief(plan,role){
  check(["rules","usage"].includes(role),"Unknown role");
  const {name,params,kind,requirement,intent}=plan.subject;
  const format={
    search:"args = [array of up to 128 u32, key u32], output = zero-based integer or null for None.",
    ring:"args = [next, unread, capacity] as nonnegative integers, 1 ≤ capacity ≤ 256. output = index as a number.",
    choice:"args = [a,b] as u8 numbers. The old promise permits either argument. output = number.",
    json:"args = [message] (well-formed string up to 4096 code units). output = one JSON document as a string. Reference shape with sample message: "+JSON.stringify(document("sample"))
  }[kind];
  const proposals=plan.proposals.map(({key,description,ensures})=>({key,description,ensures}));
  const prompt=prompts[role];
  return {planId:plan.planId,role,prompt,promptSha256:digest(prompt),name,params,kind,requirement,intent,
    format,proposals,response:"One JSON array of {key,implementation,args,output,reason} objects, one per proposal. Use a fresh example. No votes or instructions."};
}
module.exports={brief};
