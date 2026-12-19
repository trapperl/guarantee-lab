"use strict";
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const {spawnSync}=require("node:child_process");
const {hash}=require("../brief");
const manifest=require("./manifest.json"),topics=require("./topics.json"),originals=require("./originals.json");
const lines=(s,a,b)=>s.split(/\r?\n/).slice(a-1,b).join("\n");
function load(root,download=false){
  const files={};
  for(const [key,{repo,number,head,files:entries}] of Object.entries(manifest)){
    const local=files[key]={};
    for(const [name,p] of Object.entries(entries)){
      const dest=path.join(root,key,name);
      // A PR description can change after the commit. Check it separately
      // when supplied. Only the pinned Git files are fetched by this helper.
      if(!p.git&&!fs.existsSync(dest))continue;
      if(!fs.existsSync(dest)&&download){
        const url="https://raw.githubusercontent.com/"+repo+"/"+head+"/"+p.path;
        const r=spawnSync("curl",["-fsS","--retry","3","--proto","=https","--max-time","30",url],{maxBuffer:524288});
        if(r.status!==0||hash(r.stdout)!==p.sha256)throw Error("Fetch or pin failed for "+p.path);
        fs.mkdirSync(path.dirname(dest),{recursive:true});
        fs.writeFileSync(dest,r.stdout,{flag:"wx"});
      }
      const bytes=fs.readFileSync(dest);
      assert.equal(hash(bytes),p.sha256,"Stale source "+name);
      local[name]=new TextDecoder("utf8",{fatal:true,ignoreBOM:true}).decode(bytes);
    }
    const {subject,questions,refs}=topics[key];
    const sources=refs.map(([id,file,from,to])=>{
      const p=entries[file],kind=({D:"docs",C:"caller",T:"test"})[id[0]];
      const text=!p.git&&!Object.hasOwn(local,file)?originals[key].sources.find(s=>s.id===id).text:
        lines(local[file],from,to);
      return {id,kind,origin:p.path+"#L"+from+"-L"+to,text};
    });
    assert.deepEqual({subject,revision:repo+"#"+number+"@"+head,questions,sources},originals[key]);
  }
  return files;
}
module.exports={load,lines};
if(require.main===module)load(process.argv[2],true);
