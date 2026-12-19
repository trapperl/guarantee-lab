"use strict";
const fs=require("node:fs"),path=require("node:path");
const {spawnSync}=require("node:child_process");
const {load,lines}=require("./inputs");
const {hash,check}=require("../brief");
const edits=require("./edits.json");

// This adapter is specific to the pinned PRs. It never runs reviewer text.
function substitute(source,{before,after}){
  check(source.split(before).length===2,"Expected a unique edit");
  return source.replace(before,()=>after);
}
function harness(files){
  const ring=files.ring["broadcast.rt"],panic=files.panic["panicking.rt"];
  const model=files.prune["main.rt"],cases=files.prune["cases.rs"];
  const snippets=[
    lines(ring,41,41)+"\n"+lines(ring,46,48),
    lines(model,5,5)+"\n"+lines(model,8,10),
    lines(panic,179,200)
  ];
  for(const [i,key] of ["original","I"].entries()){
    const calls=lines(panic,105,108);
    snippets.push("fn message"+i+"(index: usize, len: usize) {\n"+
      "    let mut buffer = [0; 1024];\n    let end = 0usize;\n"+
      (i?substitute(calls,edits[key]):calls)+
      '\n    let mut s = String::new();\n    for i in 0..end { s.push(buffer[i] as char); }\n    println!("message'+i+' {}",s);\n}');
  }
  for(const [i,key] of ["original","P","E"].entries()){
    const body=i?substitute(cases,edits[key]):cases;
    // Keep the original test inputs and expected-value expression. Count
    // expectation mismatches instead of aborting on the first disagreement.
    snippets.push(body.replace("pub fn check() {","fn sample"+i+"() {\n    let mut mismatches = 0usize;\n    let mut tested = 0usize;")
      .replace("super::prune(","prune(")
      .replace("assert_eq!(cut, !keep);","tested += 1;\n                        if cut == keep { mismatches += 1; }")
      .trimEnd().slice(0,-1)+'    println!("sample'+i+' {} {}",tested,mismatches);\n}');
  }
  snippets.push(`fn main(){
    let mut ring = [0usize; 3];
    let mut next = 0usize;
    for value in 0usize..100 {
        ring[next] = value;
        next = (next + 1) % 3;
    }
    println!("resume {}", ring[position(next,3,3)]);
    message0(usize::MAX,2);
    message1(usize::MAX,2);
    sample0();
    sample1();
    sample2();
}`);
  return snippets.join("\n\n")+"\n";
}
function run(cwd,program,args){
  const r=spawnSync(program,args,{cwd,timeout:900000,maxBuffer:8*1024*1024});
  if(r.status!==0)throw Error(program+" failed "+String(r.error||r.stderr||r.stdout).slice(-3000));
  return r.stdout;
}
function main(root,cwd){
  const program=harness(load(root)),dir=path.join(cwd,"gl_infer");
  fs.mkdirSync(path.join(dir,"src"),{recursive:true});
  fs.writeFileSync(path.join(dir,"src/main.rt"),"#![dialect(Rust)]\n"+program,{flag:"wx"});
  fs.writeFileSync(path.join(dir,"BUILD.bazel"),'load("//bazel:rules.bzl","rattle_binary")\nrattle_binary(name="gl_infer",deps=["//library/std"],proved=False,const_eval=True)\n',{flag:"wx"});
  fs.writeFileSync(path.join(dir,"host.rs"),program,{flag:"wx"});
  run(dir,process.env.RUSTC,["--edition=2024","-Awarnings","host.rs","-o","host"]);
  const host=run(dir,"./host",[]);
  run(cwd,"bazel",["--ignore_all_rc_files","build","--jobs=2","--color=no","--noshow_progress",
    "--@rules_rust//rust/toolchain/channel=nightly","--incompatible_strict_action_env",
    "--sandbox_default_allow_network=false","--define=checked=off","--lockfile_mode=off","//gl_infer:gl_infer"]);
  const output=run(cwd,path.join(cwd,"bazel-bin/gl_infer/gl_infer"),[]);
  check(output.equals(host),"Cross-compiler disagreement");
  console.log("OBSERVATIONS "+JSON.stringify({program:hash(program),output:output.toString("utf8"),rust:hash(host),rattle:hash(output)}));
}
if(require.main===module)main(path.resolve(process.argv[2]),path.resolve(process.argv[3]));
module.exports={harness};
