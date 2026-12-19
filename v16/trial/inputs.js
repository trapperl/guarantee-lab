"use strict";
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const {spawnSync}=require("node:child_process");
const {hash}=require("../../v15/brief");
const {assemble:buildPacket}=require("../packet");
const manifest=require("./manifest.json"),topics=require("./topics.json");

function sources(root,download=false){
  const files={};
  for(const [key,{repo,head,files:entries}] of Object.entries(manifest)){
    files[key]={};
    for(const [name,p] of Object.entries(entries)){
      const dest=path.join(root,key,name);
      if(!fs.existsSync(dest)&&download){
        const url="https://raw.githubusercontent.com/"+repo+"/"+head+"/"+p.path;
        const r=spawnSync("curl",["-fsS","--retry","3","--proto","=https","--max-time","30",url],{maxBuffer:1048576});
        assert.ok(r.status===0&&hash(r.stdout)===p.sha256,"Fetch or pin failed for "+p.path);
        fs.mkdirSync(path.dirname(dest),{recursive:true});
        fs.writeFileSync(dest,r.stdout,{flag:"wx"});
      }
      const bytes=fs.readFileSync(dest);
      assert.equal(hash(bytes),p.sha256,"Stale source "+name);
      files[key][name]=new TextDecoder("utf8",{fatal:true,ignoreBOM:true}).decode(bytes);
    }
  }
  return files;
}
function plan(name){
  assert.ok(Object.hasOwn(topics,name),"Unknown packet");
  const {pr,subject,questions,refs}=topics[name];
  const {repo,number,head,files:entries}=manifest[pr];
  return {subject,revision:repo+"#"+number+"@"+head,questions,
    refs:refs.map(ref=>({...ref,file:entries[ref.file].path,sha256:entries[ref.file].sha256}))};
}
function assemble(files){
  return Object.fromEntries(Object.entries(topics).map(([name,{pr,refs}])=>
    [name,buildPacket(plan(name),refs.map(ref=>files[pr][ref.file]))]));
}
function verifySources(root,download=false){
  const files=sources(root,download);
  assert.deepEqual(assemble(files),require("./originals.json"));
  return files;
}
if(require.main===module)verifySources(process.argv[2],true);
module.exports={sources,assemble,verifySources,plan};
