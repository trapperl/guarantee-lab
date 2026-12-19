"use strict";
const fs=require("node:fs"),path=require("node:path");
const {spawnSync}=require("node:child_process");
const {projects,load}=require("./inputs");
const {hash}=require("../generate");
const {extra,search,inputs,tags}=require("./domain");

function expression(id,index) {
  const name="candidate_"+index;
  if(id==="search") return search.map(([items,k])=>
    "match "+name+"(&["+items.join(",")+"], "+k+") { Some(n)=>out.push((48u8+n as u8) as char), None=>out.push('-') }").join("\n");
  const add=args=>"out.push(if "+name+"("+args+") { '1' } else { '0' });";
  if(id==="prune"){
    const gains="[i128::MIN,-1i128,0i128,1i128,i128::MAX]";
    return "for a in "+gains+" { for b in "+gains+" { for p in [false,true] { for d in "+gains+" { "+
      add("a,b,p,d")+" } } } }\n"+extra.map(args=>add(args.join(","))).join("\n");
  }
  const values="["+tags.map(n=>n+"u8").join(",")+"]";
  return "for a in "+values+" { for b in "+values+" { "+
    ["c","d","e","f"].map(k=>"for "+k+" in [false,true] { ").join("")+add("a,b,c,d,e,f")+" } } } } } }";
}

// Both compilers see the exact implementation bodies. The proof job uses
// original declarations with contracts. This executable omits annotations.
function runner({plan,project,variants}) {
  const functions=variants.map(({fn},i)=>{
    const signature=fn.signature.replace("fn "+plan.name+"(","fn candidate_"+i+"(");
    return signature+" "+fn.body+"\nfn run_"+i+"() {\nlet mut out = String::new();\n"+
      expression(project.id,i)+'\nprintln!("{}", out);\n}';
  });
  return functions.join("\n")+"\nfn main() {\n"+variants.map((_,i)=>"run_"+i+"();").join("\n")+"\n}\n";
}

function run(cwd,command,args) {
  const r=spawnSync(command,args,{cwd,encoding:"utf8",timeout:900000,maxBuffer:8*1024*1024});
  if(r.status!==0) throw Error(command+" failed: "+String(r.error||r.stderr||r.stdout).slice(-2600));
  return r.stdout.trimEnd();
}

function fixtures({files,variants},dir){
  if(!files["src/cases.rs"]) return variants.map(()=>null);
  const cases=files["src/cases.rs"];
  const crates=variants.map(({fn},i)=>"mod unit_"+i+" {\n"+fn.signature+" "+fn.body+"\npub mod cases {\n"+cases+"\n}\n}");
  const main=variants.map((_,i)=>'println!("{}", std::panic::catch_unwind(unit_'+i+'::cases::check).is_ok());');
  const source=crates.join("\n")+"\nfn main(){\nstd::panic::set_hook(Box::new(|_| {}));\n"+main.join("\n")+"\n}";
  fs.writeFileSync(path.join(dir,"fixture.rs"),source,{flag:"wx"});
  run(dir,process.env.RUSTC,["--edition=2024","-Awarnings","fixture.rs","-o","fixture"]);
  const lines=run(dir,"./fixture",[]).split("\n");
  if(lines.length!==variants.length||!lines.every(x=>x==="true"||x==="false")||lines[0]!=="true")
    throw Error("Missing checks or failing original fixture");
  return lines.map(s=>s==="true");
}

function main(stash,cwd) {
  let failed=false;
  for(const p of projects){
    try{
      const data=load(stash,p),name="gl_"+p.id;
      const dir=path.join(cwd,name);
      fs.mkdirSync(dir);
      const tested=fixtures(data,dir);
      const source=runner(data);
      fs.writeFileSync(path.join(dir,"host.rs"),source,{flag:"wx"});
      run(dir,process.env.RUSTC,["--edition=2024","-Awarnings","host.rs","-o","host"]);
      const rust=run(dir,"./host",[]);
      console.log("HOST "+JSON.stringify({project:p.id,planId:data.plan.planId,tested,digest:hash(rust)}));
      fs.mkdirSync(path.join(dir,"src"));
      fs.writeFileSync(path.join(dir,"src/main.rt"),"#![dialect(Rust)]\n"+source,{flag:"wx"});
      fs.writeFileSync(path.join(dir,"BUILD.bazel"),'load("//bazel:rules.bzl","rattle_binary")\nrattle_binary(name="'+name+'",deps=["//library/std"],proved=False,const_eval=True)\n',{flag:"wx"});
      run(cwd,"bazel",["--ignore_all_rc_files","build","--jobs=2","--color=no","--noshow_progress",
        "--@rules_rust//rust/toolchain/channel=nightly","--incompatible_strict_action_env",
        "--sandbox_default_allow_network=false","--define=checked=off","--lockfile_mode=off","//"+name+":"+name]);
      const output=run(cwd,path.join(cwd,"bazel-bin",name,name),[]);
      if(output!==rust) throw Error("Native/host disagreement in "+name);
      const lines=output.split("\n"),n=inputs(p.id).length;
      if(lines.length!==data.variants.length||!lines.every(s=>s.length===n&&/^[0123-]+$/.test(s)))
        throw Error("Incomplete native observations");
      data.variants.forEach((v,i)=>console.log("OBS "+JSON.stringify({project:p.id,planId:data.plan.planId,
        id:v.id,sha256:v.sha256,fixture:tested[i],outputs:lines[i]})));
    }catch(e){failed=true;console.error(p.id+" "+e.message);}
  }
  if(failed) process.exitCode=1;
}
if(require.main===module) main(path.resolve(process.argv[2]),path.resolve(process.argv[3]));
module.exports={runner};
