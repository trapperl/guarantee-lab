"use strict";
const {scan}=require("../scan");
const {verifySources}=require("./inputs");
const topics=require("./topics.json"),originals=require("./originals.json");
const {controls}=require("../checks");

// Compare a whole-file pass to the fixed sample. Do not give the scanner
// the line number, expected value, case label, or human-selected substring.
function discovery(root){
  const files=verifySources(root),runs=new Map(),evidence=[];
  for(const [name,{pr,refs}] of Object.entries(topics)){
    const packet=originals[name],checks=controls(packet).checks;
    for(const [i,ref] of refs.entries()){
      const {kind,file,from,to}=ref,key=[pr,file,kind].join("/");
      if(!runs.has(key))runs.set(key,scan(kind,files[pr][file]));
      const c=runs.get(key).candidates.find(v=>v.line===from&&from===to&&v.text===packet.sources[i].text);
      const hit=!!(c&&c.state===checks[i].state&&c.values.join()===checks[i].values.join());
      evidence.push({name,source:ref.id,kind,hit,scopedReading:checks[i].state});
    }
  }
  return {files:new Set([...runs.values()].map(r=>r.sha256)).size,passes:runs.size,
    candidates:[...runs.values()].reduce((n,r)=>n+r.count,0),
    truncated:[...runs.values()].some(r=>r.truncated),sample:evidence.length,
    fullLineHits:evidence.filter(e=>e.hit).length,completePackets:Object.keys(topics).filter(name=>
      evidence.filter(e=>e.name===name).every(e=>e.hit)),evidence};
}
module.exports={discovery};
