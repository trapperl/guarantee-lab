#!/usr/bin/env node
"use strict";
const {read}=require("../v11/cli");
const {readRecord}=require("../v10/pair");
const {generate,materialize}=require("./generate");
const {challenge,brief}=require("./challenge");
const {assess}=require("./assess");
const {checks}=require("./checks");

function run(args){
  const [cmd,file,name,pair,arg,pin]=args;
  if(cmd==="prompts"&&args.length===1) return ["rules","usage"].map(brief);
  if(cmd==="generate"&&(args.length===3||args.length===5&&pair==="--limit"&&/^\d+$/.test(arg)))
    return generate(read(file),name,arg===undefined?{}:{limit:Number(arg)});
  if(cmd==="emit"&&args.length===4){
    const source=read(file);
    return materialize(source,generate(source,name,{limit:128}),pair);
  }
  if(cmd==="challenge"&&args.length===4) return challenge(read(file),name,readRecord(pair));
  if(cmd==="scalar"&&args.length===4) return require("./scalar").scalar(read(file),name,readRecord(pair));
  if(cmd==="assess"&&args.length===6) {
    const {plan,...review}=challenge(read(file),name,readRecord(pair));
    const report=assess(plan,readRecord(arg),pin);
    return {...review,status:"observations",truncated:plan.truncated,
      ...report,suggested:checks(report)};
  }
  throw Error([
    "node v12/cli.js prompts",
    "node v12/cli.js generate FILE NAME [--limit N]",
    "node v12/cli.js emit FILE NAME ID",
    "node v12/cli.js challenge FILE NAME PAIR",
    "node v12/cli.js scalar FILE NAME PAIR",
    "node v12/cli.js assess FILE NAME PAIR RECEIPT PIN"
  ].join("\n"));
}
if(require.main===module){
  try {
    const r=run(process.argv.slice(2));
    if(typeof r==="string") process.stdout.write(r);
    else {
      console.log(JSON.stringify(r,null,2).replace(/[\u202a-\u202e\u2066-\u2069]/g,
        c=>"\\u"+c.charCodeAt(0).toString(16)));
      if(r.status==="unsupported") process.exitCode=2;
      else if(r.model) process.exitCode=r.counts.changed?1:0;
      else if(r.truncated||r.plan?.truncated||r.mutants?.length===0||r.plan?.mutants.length===0||
         r.results?.length===0||r.results?.some(row=>row.outcome!=="no-difference-observed")) process.exitCode=1;
    }
  } catch(e) { console.error(e.message);process.exitCode=2; }
}
module.exports={run};
