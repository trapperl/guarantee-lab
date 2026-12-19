#!/usr/bin/env node
"use strict";
const {readRecord}=require("../v10/pair");
const {brief,check,validate}=require("./brief");
const {infer}=require("./infer");
const {edit}=require("./edit");

function run(args){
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
  if(cmd==="inject"&&args.length===4)return edit(readRecord(file),pin,readRecord(arg));
  if(cmd==="infer"&&[4,6].includes(args.length)){
    return infer(readRecord(file),pin,readRecord(arg),checks?readRecord(checks):undefined,controlPin);
  }
  throw Error([
    "node v14/cli.js inspect PACKET",
    "node v14/cli.js brief PACKET PIN rules|usage",
    "node v14/cli.js infer PACKET PIN PAIR [CHECKS CHECK_PIN]",
    "node v14/cli.js inject PACKET PIN EDIT"
  ].join("\n"));
}
function print(result){
  console.log(JSON.stringify(result,null,2).replace(/[\u202a-\u202e\u2066-\u2069]/g,
    c=>"\\u"+c.charCodeAt(0).toString(16)));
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
