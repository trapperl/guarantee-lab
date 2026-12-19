"use strict";
const fs=require("node:fs"),path=require("node:path");
const {spawnSync}=require("node:child_process");
const {generate,materialize,hash}=require("../generate");
const {items}=require("../../v09/items");
const projects=require("./projects.json");

function load(root,p,fetchMissing=false) {
  const files={};
  for(const {path:relative,sha256} of p.files){
    const file=path.join(root,p.id,relative);
    if(!fs.existsSync(file)&&fetchMissing) {
      const url="https://raw.githubusercontent.com/"+p.repo+"/"+p.head+"/"+p.prefix+relative;
      const r=spawnSync("curl",["-fsS","--proto","=https","--retry","3","--max-time","30",url],{maxBuffer:524288});
      if(r.status!==0||hash(r.stdout)!==sha256) throw Error("Fetch or source pin failed: "+url);
      fs.mkdirSync(path.dirname(file),{recursive:true});
      fs.writeFileSync(file,r.stdout,{flag:"wx"});
    }
    const data=fs.readFileSync(file);
    if(hash(data)!==sha256) throw Error("Source pin mismatch: "+file);
    files[relative]=data.toString("utf8");
  }
  const name=p.id==="search"?"find":p.id;
  const source=files["src/main.rt"]||files["src/lib.rt"];
  const plan=generate(source,name);
  const variants=[{id:"original",operator:"original",sha256:hash(source)},...plan.mutants].map(m=>{
    const text=m.id==="original"?source:materialize(source,plan,m.id);
    const fn=items(text,{offsets:true}).functions.find(f=>f.name===name);
    if(!fn||fn.uncertain||hash(text.slice(fn.startOffset,fn.endOffset-fn.body.length))!==plan.headerSha256)
      throw Error("Changed declaration");
    return {id:m.id,operator:m.operator,sha256:m.sha256,text,fn};
  });
  return {project:p,files,source,plan,variants};
}
module.exports={projects,load};
if(require.main===module) for(const p of projects) load(process.argv[2],p,true);
