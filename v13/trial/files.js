"use strict";
const fs=require("node:fs"),path=require("node:path");
const {spawnSync}=require("node:child_process");
const {hash}=require("../../v12/generate");
const {load,projects}=require("../../v12/trial/inputs");
const {target,insert}=require("../clauses");

function file(root,p,download=false) {
  const name=path.join(root,path.basename(p.path));
  if(download&&!fs.existsSync(name)){
    const url="https://raw.githubusercontent.com/"+p.repo+"/"+p.head+"/"+p.path;
    const r=spawnSync("curl",["-fsS","--retry","3","--proto","=https","--max-time","30",url],{maxBuffer:524288});
    if(r.status!==0||hash(r.stdout)!==p.sha256) throw Error("Missing or changed "+p.path);
    fs.mkdirSync(root,{recursive:true});
    fs.writeFileSync(name,r.stdout,{flag:"wx"});
  }
  const contents=fs.readFileSync(name);
  if(hash(contents)!==p.sha256) throw Error("Source mismatch "+p.path);
  return contents.toString("utf8");
}
function sources(root,download=false) {
  const ring=file(root,require("./ring.json"),download);
  const search=load(root,projects.find(p=>p.id==="search"),download);
  const fn=target(ring,"position");
  const other=body=>ring.slice(0,fn.endOffset-fn.body.length)+"{\n    "+body+"\n}"+ring.slice(fn.endOffset);
  return [
    {kind:"ring",name:"position",params:["next","unread","capacity"],keys:["cyclic","nonwrap"],
      code:{original:ring,equivalent:other("if next < unread { next + (capacity - unread) } else { next - unread }"),
        cursor:other("next")},support:{"proofs/Lib.antt":"pub from Rattle.core.specs.Lemmas.Auto use auto as default_tactic\n"}},
    {kind:"search",name:"find",params:["items","key"],keys:["first","runStart"],
      code:{original:search.source,adjacent:search.variants.find(v=>v.operator==="adjacent-match").text},
      support:Object.fromEntries(Object.entries(search.files).filter(([f])=>f.endsWith(".antt")))}
  ];
}
function builds(inputs){
  const out=[];
  for(const {kind,name,params,keys,code,support} of inputs){
    for(const [variant,source] of Object.entries(code)){
      for(const key of ["original",...keys]){
        const subject={kind,name,params,sourceSha256:hash(source)};
        const changed=key==="original"?source:insert(source,subject,key);
        const compiled=kind==="search"?changed:target(changed,name).source+"\n";
        out.push({kind,variant,key,name,sourceSha256:hash(source),amended:hash(changed),compiled:hash(compiled),
          text:compiled,support});
      }
    }
  }
  return out;
}
module.exports={file,sources,builds};
if(require.main===module) {
  const [root,mode]=process.argv.slice(2);
  if(mode==="json")file(root,require("./render.json"),true);
  else if(mode==="proof")builds(sources(root,true));
  else throw Error("Expected DIR json|proof");
}
