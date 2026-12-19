"use strict";
const fs=require("node:fs"),path=require("node:path");
const {spawnSync}=require("node:child_process");
const {load,lines}=require("./inputs");
const {hash,check}=require("../brief");

// Only these pinned source ranges enter the program. This exercises neither
// async I/O nor the scheduler, and never runs text supplied by a reviewer.
function harness(files){
  const contracts=files[117]["contracts.rt"],io=files[16]["io.rt"],join=files[10]["join_set.rt"];
  // Instantiate the packing loop at the actual call site. Return its buffer
  // instead of awaiting write_all.
  const call=lines(io,180,180).trim().match(/^write_integer!\((write_u32_le), (u32), (4), (true)\);$/);
  check(call,"Expected the pinned write_u32_le instantiation");
  const [,name,type,width,little]=call;
  const loop=lines(io,73,81).replaceAll("$width",width).replaceAll("$little",little);
  return `${lines(contracts,101,132)}

fn ${name}(value: ${type}) -> [u8; ${width}] {
${loop}
    buf
}

struct Probe { count: usize }
impl Probe {
${lines(join,25,25)}
    fn guard(&self) -> Result<(), isize> {
${lines(join,29,29)}
        Ok(())
    }
}

fn main() {
    let binary = number("0b1010").unwrap_or(0u128);
    let octal = number("0o17").unwrap_or(0u128);
    let rejected = number("0b2").is_none();
    println!("number {} {} {}", binary, octal, rejected);
    let buf = write_u32_le(0x01020304);
    println!("write_u32_le {} {}", buf[0], buf[3]);
    let full = Probe { count: 16 };
    let code = match full.guard() { Err(e) => e, Ok(()) => 0 };
    println!("capacity {} {}", full.capacity(), code);
}
`;
}
function run(cwd,program,args){
  const r=spawnSync(program,args,{cwd,timeout:900000,maxBuffer:8*1024*1024});
  if(r.status!==0)throw Error(program+" failed "+String(r.error||r.stderr||r.stdout).slice(-3000));
  return r.stdout;
}
function main(root,cwd){
  const program=harness(load(root)),dir=path.join(cwd,"gl_evidence");
  fs.mkdirSync(path.join(dir,"src"),{recursive:true});
  fs.writeFileSync(path.join(dir,"src/main.rt"),"#![dialect(Rust)]\n"+program,{flag:"wx"});
  fs.writeFileSync(path.join(dir,"BUILD.bazel"),'load("//bazel:rules.bzl","rattle_binary")\nrattle_binary(name="gl_evidence",deps=["//library/std"],proved=False,const_eval=True)\n',{flag:"wx"});
  fs.writeFileSync(path.join(dir,"host.rs"),program,{flag:"wx"});
  run(dir,process.env.RUSTC,["--edition=2024","-Awarnings","host.rs","-o","host"]);
  const host=run(dir,"./host",[]);
  run(cwd,"bazel",["--ignore_all_rc_files","build","--jobs=2","--color=no","--noshow_progress",
    "--@rules_rust//rust/toolchain/channel=nightly","--incompatible_strict_action_env",
    "--sandbox_default_allow_network=false","--define=checked=off","--lockfile_mode=off","//gl_evidence:gl_evidence"]);
  const output=run(cwd,path.join(cwd,"bazel-bin/gl_evidence/gl_evidence"),[]);
  check(output.equals(host),"Cross-compiler disagreement");
  check(output.toString("utf8")==="number 10 15 true\nwrite_u32_le 4 1\ncapacity 16 -28\n","Unexpected control observations");
  console.log("OBSERVATIONS "+JSON.stringify({program:hash(program),output:output.toString("utf8"),rust:hash(host),rattle:hash(output)}));
}
if(require.main===module)main(path.resolve(process.argv[2]),path.resolve(process.argv[3]));
module.exports={harness};
