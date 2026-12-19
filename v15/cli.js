#!/usr/bin/env node
"use strict";
const {readRecord}=require("../v10/pair");
const {print}=require("../v14/cli");
const {edit}=require("../v14/edit");
const {brief,check,validate}=require("./brief");
const {infer}=require("./infer");

const usage=[
  "node v15/cli.js inspect PACKET",
  "node v15/cli.js brief PACKET PIN rules|usage",
  "node v15/cli.js infer PACKET PIN PAIR [CHECKS CHECK_PIN]",
  "node v15/cli.js inject PACKET PIN EDIT"
].join("\n");

function run(args){
  check(Array.isArray(args)&&args.every(s=>typeof s==="string"&&s.length),usage);
  const [cmd,file,pin,arg,checks,controlPin]=args;
  if(cmd==="inspect"&&args.length===2){
    const packet=readRecord(file);
    return {packetId:validate(packet),subject:packet.subject,revision:packet.revision,
      questions:packet.questions.length,excerpts:packet.sources.length};
  }
  if(cmd==="brief"&&args.length===4){
    const result=brief(readRecord(file),arg);
    check(result.packetId===pin,"Packet pin mismatch");
    return result;
  }
  if(cmd==="inject"&&args.length===4){
    const packet=readRecord(file);
    validate(packet);
    return edit(packet,pin,readRecord(arg));
  }
  if(cmd==="infer"&&[4,6].includes(args.length)){
    return infer(readRecord(file),pin,readRecord(arg),checks?readRecord(checks):undefined,controlPin);
  }
  throw Error(usage);
}

if(require.main===module){
  try{
    const result=run(process.argv.slice(2));
    print(result);
    if(result.withheld?.length)process.exitCode=1;
  }catch(e){
    console.error(e instanceof SyntaxError?"Invalid JSON input":e.message.slice(0,280));
    process.exitCode=2;
  }
}
module.exports={run,print};
