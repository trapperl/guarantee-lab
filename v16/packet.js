#!/usr/bin/env node
"use strict";
const fs=require("node:fs");
const {validate,check,shape,hash}=require("../v15/brief");
const {readRecord}=require("../v10/pair");
const {print}=require("../v14/cli");

// Only process explicitly supplied files, in reference order. The plan's
// 'file' strings are citation labels and never used for filesystem access.
function assemble(plan,texts){
  shape(plan,["subject","revision","questions","refs"]);
  const {subject,revision,questions,refs}=plan;
  check(Array.isArray(questions)&&questions.length===1&&Array.isArray(refs)&&
    refs.length>0&&refs.length<=64&&texts.length===refs.length,"Expected one question and one input per reference");
  const sources=refs.map((ref,i)=>{
    const keys=["id","kind","file","from","to","sha256"];
    if(Object.hasOwn(ref,"start"))keys.push("start","end");
    shape(ref,keys);
    const {id,kind,file,from,to,start,end,sha256}=ref;
    check(typeof file==="string"&&file.trim()&&hash(texts[i])===sha256,"File label or source digest mismatch");
    const lines=texts[i].split(/\r?\n/);
    check(Number.isSafeInteger(from)&&Number.isSafeInteger(to)&&1<=from&&from<=to&&to<=lines.length,"Invalid line range");
    const excerpt=lines.slice(from-1,to).join("\n");
    if(Object.hasOwn(ref,"start"))check(Number.isSafeInteger(start)&&Number.isSafeInteger(end)&&
      0<=start&&start<end&&end<=excerpt.length,"Invalid character range");
    const text=excerpt.slice(start,end);
    check(text.isWellFormed(),"Split Unicode character");
    return {id,kind,origin:file+"#L"+from+"-L"+to,text};
  });
  const packet={subject,revision,questions,sources};
  validate(packet);
  return packet;
}
function source(file){
  const fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);
  try{
    const s=fs.fstatSync(fd);
    check(s.isFile()&&s.size<=1048576,"Expected a regular file up to 1 MiB");
    const data=Buffer.alloc(s.size);
    check(fs.readSync(fd,data)===s.size,"Truncated input");
    return new TextDecoder("utf8",{fatal:true,ignoreBOM:true}).decode(data);
  }finally{fs.closeSync(fd);}
}
if(require.main===module){
  try{
    const [file,...paths]=process.argv.slice(2);
    check(file&&paths.length&&paths.length<=64,"Expected PLAN FILE...");
    const plan=readRecord(file);
    check(plan.refs?.length===paths.length,"Expected one file per reference");
    print(assemble(plan,paths.map(source)));
  }catch(e){console.error(e instanceof SyntaxError?"Invalid JSON input":e.message.slice(0,280));process.exitCode=2;}
}
module.exports={assemble};
