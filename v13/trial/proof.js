"use strict";
const fs=require("node:fs"),path=require("node:path");
const {spawnSync}=require("node:child_process");
const {sources,builds}=require("./files");
const {hash}=require("../../v12/generate");
const flags=["--ignore_all_rc_files","build","--jobs=2","--color=no","--noshow_progress",
  "--@rules_rust//rust/toolchain/channel=nightly","--incompatible_strict_action_env",
  "--sandbox_default_allow_network=false","--define=checked=off","--lockfile_mode=off"];
const root=path.resolve(process.argv[2]),cwd=path.resolve(process.argv[3]);

for(const [index,unit] of builds(sources(root)).entries()){
  const {kind,name,variant,key,text,support,...pins}=unit;
  const dir="gl_specs/pkg_"+index,target="//"+dir+":"+kind;
  const files={...support,"src/lib.rt":text,
    "BUILD.bazel":'load("//bazel:rules.bzl","rattle_library")\nrattle_library(name="'+kind+'",proved=True,proves_on_build=True,sliced=False)\n'};
  for(const [file,contents] of Object.entries(files)){
    const dest=path.join(cwd,dir,file);
    fs.mkdirSync(path.dirname(dest),{recursive:true});
    fs.writeFileSync(dest,contents,{flag:"wx"});
  }
  const r=spawnSync("bazel",[...flags,target],{cwd,encoding:"utf8",maxBuffer:8*1024*1024,timeout:1800000});
  const log=r.stdout+"\n"+r.stderr,artifacts={};
  for(const ext of ["rti","rto","contracts","theorem","typing"]){
    const file=path.join(cwd,"bazel-bin",dir,kind+"."+ext);
    if(fs.existsSync(file)&&fs.statSync(file).size>0)artifacts[ext]=hash(fs.readFileSync(file));
  }
  const diagnostic=log.split("\n").find(l=>l.includes(String.fromCharCode(96)+name+String.fromCharCode(96))&&
    /has goals that (?:its tactic doesn't prove|proofs\/ doesn't answer)/.test(l))||null;
  const status=r.status===0&&Object.keys(artifacts).length===5?"proved":
    r.status===1&&diagnostic&&artifacts.rti&&artifacts.rto&&artifacts.contracts&&!artifacts.theorem&&!artifacts.typing&&
    /goal \S+, line \d+/.test(log)?"open-goal":"incomplete";
  console.log("CHECK "+JSON.stringify({kind,variant,key,...pins,artifacts,status,exit:r.status,diagnostic}));
  if(status==="incomplete"||status!=="proved"&&(variant==="original"||key==="original"||variant==="equivalent")){
    console.log(log.slice(-2600));process.exitCode=1;
  }
}
