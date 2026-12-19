"use strict";
const originals=require("./originals.json"),edits=require("./edits.json");
const {validate}=require("../brief");
const {edit}=require("../../v14/edit");
function cases(){
  const packets=structuredClone(originals);
  for(const [id,{base,...spec}] of Object.entries(edits)){
    const original=originals[base];
    packets[id]=edit(original,validate(original),spec).packet;
  }
  return packets;
}
module.exports={cases};
