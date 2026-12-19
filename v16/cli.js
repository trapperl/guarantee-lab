#!/usr/bin/env node
"use strict";
const {readRecord}=require("../v10/pair");
const {check,validate}=require("../v15/brief");
const {run:previous,print}=require("../v15/cli");

const usage=[
  "node v16/cli.js scan KIND FILE",
  "node v16/cli.js inspect PACKET",
  "node v16/cli.js brief PACKET PIN rules|usage",
  "node v16/cli.js checks PACKET PIN",
  "node v16/cli.js infer PACKET PIN PAIR",
  "node v16/cli.js inject PACKET PIN EDIT"
].join("\n");

function run(args){
  check(Array.isArray(args)&&args.every(s=>typeof s==="string"&&s.length),usage);
  if(args[0]==="scan"&&args.length===3)return require("./scan").scanFile(args[1],args[2]);
  const [cmd,file,pin,arg]=args;
  if((cmd==="inspect"&&args.length===2)||(["brief","inject"].includes(cmd)&&args.length===4))
    return previous(args);
  if(cmd==="checks"&&args.length===3){
    const packet=readRecord(file);
    check(validate(packet)===pin,"Packet pin mismatch");
    return require("./checks").controls(packet);
  }
  // Receipts are for inspection only. Inference always derives its own checks.
  if(cmd==="infer"&&args.length===4)return require("./infer").infer(readRecord(file),pin,readRecord(arg));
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
