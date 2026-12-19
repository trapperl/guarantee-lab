"use strict";
const fs=require("node:fs");
const {hash,check,kinds}=require("../v15/brief");
const {extract}=require("./extract");

// Discovery is separate from adjudication. Line matches cannot establish
// that a particular operation is reached or two use sites share a contract.
function scan(kind,text){
  check(kinds.includes(kind),"Expected docs, caller or test");
  check(typeof text==="string"&&Buffer.byteLength(text)<=1048576,"Expected at most 1 MiB of UTF-8");
  const lines=text.split(/\r?\n/),candidates=[];
  let count=0;
  lines.forEach((line,i)=>{
    const result=extract(kind,line);
    if(result.state!=="unknown"){
      count++;
      if(count<=500)candidates.push({line:i+1,text:line,...result});
    }
  });
  return {kind,sha256:hash(text),count,truncated:count>candidates.length,candidates};
}
function scanFile(kind,file){
  const fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);
  try{
    const stat=fs.fstatSync(fd);
    check(stat.isFile()&&stat.size<=1048576,"Expected a bounded regular file");
    const data=Buffer.alloc(stat.size);
    check(fs.readSync(fd,data)===stat.size,"Truncated input");
    return scan(kind,new TextDecoder("utf8",{fatal:true,ignoreBOM:true}).decode(data));
  }finally{fs.closeSync(fd);}
}
module.exports={scan,scanFile};
