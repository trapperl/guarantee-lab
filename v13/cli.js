#!/usr/bin/env node
"use strict";
const {read}=require("../v11/cli");
const {readRecord}=require("../v10/pair");
const {propose,check}=require("./propose");
const {brief}=require("./brief");
const {assess}=require("./review");
const {insert}=require("./clauses");
const {fromReceipt}=require("./import");
function run(args){
  const [cmd,file,pin,arg,source,key]=args;
  if(cmd==="import"&&args.length===5)return fromReceipt(read(file),pin,readRecord(arg),source);
  if(cmd==="propose"&&args.length===3)return propose(readRecord(file),pin);
  if(cmd==="brief"&&args.length===4){
    const plan=propose(readRecord(file),pin);
    check(plan.status==="review-required","No proposals for review");
    return brief(plan,arg);
  }
  if(cmd==="assess"&&args.length===4)return assess(readRecord(file),pin,readRecord(arg));
  if(cmd==="preview"&&args.length===6){
    const data=readRecord(file),report=assess(data,pin,readRecord(arg));
    check(report.results.some(r=>r.key===key&&r.status==="candidate"),"Not a surviving candidate");
    return insert(read(source),data.subject,key);
  }
  throw Error([
    "node v13/cli.js import SOURCE NAME RECEIPT RECEIPT_PIN",
    "node v13/cli.js propose EVIDENCE PIN",
    "node v13/cli.js brief EVIDENCE PIN rules|usage",
    "node v13/cli.js assess EVIDENCE PIN PAIR",
    "node v13/cli.js preview EVIDENCE PIN PAIR SOURCE KEY"
  ].join("\n"));
}
if(require.main===module){
  try{
    const result=run(process.argv.slice(2));
    if(typeof result==="string")process.stdout.write(result);
    else {
      console.log(JSON.stringify(result,null,2).replace(/[\u202a-\u202e\u2066-\u2069]/g,
        c=>"\\u"+c.charCodeAt(0).toString(16)));
      if(["baseline-conflict","abstain"].includes(result.status)||
        result.results?.some(r=>r.status!=="candidate"))process.exitCode=1;
    }
  }catch(e){console.error(e.message.slice(0,250));process.exitCode=2;}
}
module.exports={run};
