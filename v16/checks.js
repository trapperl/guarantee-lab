"use strict";
const {validate,check,accepts}=require("../v15/brief");
const {extract}=require("./extract");

// One observable per packet. Every excerpt must address that observable.
// Check the domain only after extraction. Never search for an allowed answer.
function controls(packet){
  const packetId=validate(packet);
  check(packet.questions.length===1,"Scope one observable per packet");
  const [q]=packet.questions;
  const rows=packet.sources.map(s=>extract(s.kind,s.text));
  const carriers=new Set(rows.map(r=>r.carrier).filter(Boolean));
  const checks=packet.sources.map((s,i)=>{
    const {carrier,...reading}=rows[i];
    const key={id:q.id,source:s.id};
    if(carrier&&carriers.size>1)
      return {...key,state:"unknown",values:[],reason:"Incompatible result constructors: "+[...carriers].join(", ")};
    if(reading.values.some(v=>!accepts(q,v)))
      return {...key,state:"unknown",values:[],reason:"Extracted value outside the answer domain: "+reading.values.join(", ")};
    return {...key,...reading};
  });
  return {packetId,checks};
}
module.exports={controls};
