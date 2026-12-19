"use strict";
const fs=require("node:fs"),path=require("node:path");
const {spawnSync}=require("node:child_process");
const {sources}=require("./files");
const {target}=require("../clauses");
const {hash}=require("../../v12/generate");

function runtime(root){
  const ring=sources(root).find(p=>p.kind==="ring");
  const units=Object.entries(ring.code).map(([id,source])=>{
    const f=target(source,ring.name);
    const body=f.signature+" "+f.body;
    return {id,body,sha256:hash(body)};
  });
  const program=units.map(({id,body})=>body.replace("fn position(","fn "+id+"(")).join("\n")+
    "\nfn main() {\nfor c in 1usize..9 { for x in 0usize..c { for y in 1usize..=c {\n"+
    'println!("{} {} {} {} {} {}", x,y,c,original(x,y,c),equivalent(x,y,c),cursor(x,y,c));\n} } }\n}\n';
  return {units,program};
}
function run(cwd,command,args){
  const r=spawnSync(command,args,{cwd,timeout:900000,maxBuffer:8*1024*1024});
  if(r.status!==0)throw Error(command+" failed: "+String(r.error||r.stderr||r.stdout).slice(-2600));
  return r.stdout;
}
function main(root,cwd){
  const {units,program}=runtime(root),dir=path.join(cwd,"gl_ring");
  fs.mkdirSync(path.join(dir,"src"),{recursive:true});
  fs.writeFileSync(path.join(dir,"src/main.rt"),"#![dialect(Rust)]\n"+program,{flag:"wx"});
  fs.writeFileSync(path.join(dir,"BUILD.bazel"),'load("//bazel:rules.bzl","rattle_binary")\nrattle_binary(name="gl_ring",deps=["//library/std"],proved=False,const_eval=True)\n',{flag:"wx"});
  fs.writeFileSync(path.join(dir,"host.rs"),program,{flag:"wx"});
  run(dir,process.env.RUSTC,["--edition=2024","-Awarnings","host.rs","-o","host"]);
  const host=run(dir,"./host",[]);
  run(cwd,"bazel",["--ignore_all_rc_files","build","--jobs=2","--color=no","--noshow_progress",
    "--@rules_rust//rust/toolchain/channel=nightly","--incompatible_strict_action_env",
    "--sandbox_default_allow_network=false","--define=checked=off","--lockfile_mode=off","//gl_ring:gl_ring"]);
  const native=run(cwd,path.join(cwd,"bazel-bin/gl_ring/gl_ring"),[]);
  if(!host.equals(native)||native.toString().trim().split("\n").length!==204)throw Error("Mismatched ring outputs");
  console.log("RING "+JSON.stringify({program:hash(program),bodies:units.map(({id,sha256})=>({id,sha256})),
    observations:hash(native),count:204}));
}
if(require.main===module)main(path.resolve(process.argv[2]),path.resolve(process.argv[3]));
module.exports={runtime};
