#!/usr/bin/env node
"use strict";
const fs=require("node:fs");
const {readRecord}=require("../v10/pair");
const {prompts,freeze,prepare,assess}=require("./loop");
const {inspectContract}=require("./contract");
const usage=[
  "node v11/cli.js prompts",
  "node v11/cli.js inspect SOURCE HELPER",
  "node v11/cli.js freeze BRIEF PATCH SPEC",
  "node v11/cli.js prepare BRIEF PATCH SPEC REVIEWS",
  "node v11/cli.js assess BRIEF PATCH SPEC REVIEWS RECEIPT PIN [STRENGTHENED]",
].join("\n");
function read(file) {
  const fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);
  try {
    const stat=fs.fstatSync(fd);
    if(!stat.isFile()||stat.size>1024*1024) throw Error("Expected a bounded regular file");
    const buf=Buffer.alloc(stat.size);
    if(fs.readSync(fd,buf)!==stat.size) throw Error("Incomplete file");
    return new TextDecoder("utf8",{fatal:true,ignoreBOM:true}).decode(buf);
  } finally { fs.closeSync(fd); }
}
function run(args) {
  const [cmd,a,b,c,d,e,pin,next]=args;
  if(cmd==="prompts"&&args.length===1) return prompts;
  if(cmd==="inspect"&&args.length===3) return inspectContract(read(a),b);
  if(cmd==="freeze"&&args.length===4) return freeze(read(a),read(b),readRecord(c));
  if(cmd==="prepare"&&args.length===5) return prepare(read(a),read(b),readRecord(c),readRecord(d));
  if(cmd==="assess"&&[7,8].includes(args.length))
    return assess({brief:read(a),code:read(b),spec:readRecord(c),reviews:readRecord(d),
      receipt:readRecord(e),pin,next:next===undefined?undefined:readRecord(next)});
  throw Error(usage);
}
if(require.main===module) {
  try {
    const result=run(process.argv.slice(2));
    console.log(JSON.stringify(result,null,2).replace(/[\u202a-\u202e\u2066-\u2069]/g,
      c=>"\\u"+c.charCodeAt(0).toString(16)));
    if(result.status==="unsupported") process.exitCode=2;
    if(["work_remaining","gap"].includes(result.status)) process.exitCode=1;
  } catch(e) {
    console.error(e.message);
    process.exitCode=2;
  }
}
module.exports={run,read};
