"use strict";
const fs=require("node:fs"),path=require("node:path");
const {spawnSync}=require("node:child_process");
const {generate}=require("./json-input");

function literal(input){
  return '"'+Array.from(input,c=>{
    const n=c.codePointAt(0);
    if(n<32||n>=127) return "\\u{"+n.toString(16)+"}";
    return c==='"'||c==="\\" ? "\\"+c : c;
  }).join("")+'"';
}

// Put the two functions in a private module per variant to preserve their
// exact names and bodies in both builds. Keep framing out of the encoder.
function runner({inputs,variants}){
  const modules=variants.map(({id,source})=>"mod encoder_"+id+" {\n"+source+"\n}");
  const values=inputs.map(literal).join(",\n");
  const calls=variants.map(({id})=>'for text in values { println!("{}", encoder_'+id+'::json_build_error(text)); }');
  return modules.join("\n")+"\nfn main() {\nlet values = [\n"+values+"\n];\n"+calls.join("\n")+"\n}\n";
}

function run(cwd,command,args){
  const r=spawnSync(command,args,{cwd,timeout:900000,maxBuffer:8*1024*1024});
  if(r.status!==0) throw Error(command+" failed: "+String(r.error||r.stderr||r.stdout).slice(-2600));
  return r.stdout;
}

function observations({inputs,variants},host,native){
  if(!host.equals(native)) throw Error("Rattle and rustc output bytes disagree");
  const lines=new TextDecoder("utf-8",{fatal:true}).decode(native).split("\n");
  if(lines.pop()!==""||lines.length!==inputs.length*variants.length)
    throw Error("Incomplete encoder observations");
  lines.forEach(line=>JSON.parse(line));
  return variants.map(({id,sha256},i)=>({
    id,sha256,outputs:lines.slice(i*inputs.length,(i+1)*inputs.length)
  }));
}

function main(file,cwd){
  const data=generate(fs.readFileSync(file,"utf8")),source=runner(data);
  const name="gl_encode",dir=path.join(cwd,name);
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir,"host.rs"),source,{flag:"wx"});
  run(dir,process.env.RUSTC||"rustc",["--edition=2024","-Awarnings","host.rs","-o","host"]);
  const host=run(dir,"./host",[]);
  fs.mkdirSync(path.join(dir,"src"));
  fs.writeFileSync(path.join(dir,"src/main.rt"),"#![dialect(Rust)]\n"+source,{flag:"wx"});
  fs.writeFileSync(path.join(dir,"BUILD.bazel"),'load("//bazel:rules.bzl","rattle_binary")\nrattle_binary(name="'+name+'",deps=["//library/std"],proved=False,const_eval=True)\n',{flag:"wx"});
  run(cwd,"bazel",["--ignore_all_rc_files","build","--jobs=2","--color=no","--noshow_progress",
    "--@rules_rust//rust/toolchain/channel=nightly","--incompatible_strict_action_env",
    "--sandbox_default_allow_network=false","--define=checked=off","--lockfile_mode=off","//"+name+":"+name]);
  const native=run(cwd,path.join(cwd,"bazel-bin",name,name),[]);
  for(const record of observations(data,host,native)) console.log("ENCODE "+JSON.stringify(record));
}

if(require.main===module) main(path.resolve(process.argv[2]),path.resolve(process.argv[3]));
module.exports={runner,observations};
