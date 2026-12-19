"use strict";
const fs=require("node:fs"),path=require("node:path");
const {spawnSync}=require("node:child_process");
const {projects,load}=require("./inputs");
const {hash}=require("../generate");
const flags=["--ignore_all_rc_files","build","--jobs=2","--color=no","--noshow_progress",
  "--@rules_rust//rust/toolchain/channel=nightly","--incompatible_strict_action_env",
  "--sandbox_default_allow_network=false","--define=checked=off","--lockfile_mode=off"];
const stash=path.resolve(process.argv[2]);
const cwd=path.resolve(process.argv[3]);
const folder=path.join(cwd,"gl_mutations");
fs.mkdirSync(folder);
const results=[];
for(const p of projects) {
  const {files,plan,variants}=load(stash,p);
  const name=p.id==="search"?"search":"gl_"+p.id;
  for(const [index,v] of variants.entries()){
    const rel="gl_mutations/"+p.id+"_"+index,target="//"+rel+":"+name;
    const src=p.id==="search"?v.text:v.fn.source+"\n";
    const content={"src/lib.rt":src,
      "BUILD.bazel":'load("//bazel:rules.bzl", "rattle_library")\nrattle_library(name = "'+name+'", proved = True, proves_on_build = True, sliced = False)\n'};
    for(const [file,data] of Object.entries(files)) if(file.endsWith(".antt")) content[file]=data;
    for(const [file,data] of Object.entries(content)){
      const dest=path.join(cwd,rel,file);
      fs.mkdirSync(path.dirname(dest),{recursive:true});
      fs.writeFileSync(dest,data,{flag:"wx"});
    }
    const r=spawnSync("bazel",[...flags,target],{cwd,encoding:"utf8",maxBuffer:8*1024*1024,timeout:1800000});
    const log=r.stdout+"\n"+r.stderr;
    const artifacts={};
    for(const extension of ["rti","rto","contracts","theorem","typing"]){
      const file=path.join(cwd,"bazel-bin",rel,name+"."+extension);
      if(fs.existsSync(file)&&fs.statSync(file).size>0) artifacts[extension]=hash(fs.readFileSync(file));
    }
    const goal=log.split("\n").find(l=>l.includes(String.fromCharCode(96)+plan.name+String.fromCharCode(96))&&
      /has goals that (?:its tactic doesn't prove|proofs\/ doesn't answer)/.test(l));
    const status=r.status===0&&Object.keys(artifacts).length===5?"proved":
      r.status===1&&goal&&artifacts.contracts&&!artifacts.theorem&&/goal \S+, line \d+/.test(log)?"open-goal":"incomplete";
    const record={project:p.id,planId:plan.planId,id:v.id,sha256:v.sha256,compiled:hash(src),artifacts,status,exit:r.status,diagnostic:goal||null};
    console.log("PROOF "+JSON.stringify(record));
    if(status==="incomplete"||index===0&&status!=="proved") console.log(log.slice(-3000));
    results.push(record);
    if(index===0&&status!=="proved") break;
  }
}
if(results.some(r=>r.status==="incomplete"||r.id==="original"&&r.status!=="proved")) process.exitCode=1;
