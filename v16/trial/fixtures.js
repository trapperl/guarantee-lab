"use strict";
const {validate}=require("../../v15/brief"),{edit}=require("../../v14/edit");
const {mutations}=require("../challenge");
const originals=require("./originals.json"),extra=require("./extra.json");

function challenges(){
  const out={};
  for(const [base,p] of Object.entries(originals)){
    for(const m of mutations(p,validate(p)).mutations)
      out["m"+(Object.keys(out).length+1)]={base,generated:true,...m};
  }
  for(const [name,{base,...change}] of Object.entries(extra)){
    const p=originals[base];
    out[name]={base,generated:false,change,...edit(p,validate(p),change)};
  }
  return out;
}
function cases(){
  return {...originals,...Object.fromEntries(Object.entries(challenges()).map(([k,m])=>[k,m.packet]))};
}
module.exports={cases,challenges};
