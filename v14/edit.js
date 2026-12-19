"use strict";
const {validate,check,shape,digest,label}=require("./brief");

// A host-only operation on an in-memory snapshot. A new packet ID
// invalidates every old review and control, even for an equivalent edit.
function edit(packet,pin,spec){
  check(validate(packet)===pin,"Packet pin mismatch");
  shape(spec,["source","before","after"]);
  const {source,before,after}=spec;
  const copy=structuredClone(packet),s=copy.sources.find(v=>v.id===source);
  check(s&&label(before,16384)&&typeof after==="string"&&after.length<=16384&&before!==after,
    "Expected a bounded replacement");
  const pos=s.text.indexOf(before);
  check(pos>=0&&pos===s.text.lastIndexOf(before),"Expected one edit site");
  s.text=s.text.slice(0,pos)+after+s.text.slice(pos+before.length);
  return {synthetic:true,basePacketId:pin,editSha256:digest(spec),packetId:validate(copy),packet:copy};
}
module.exports={edit};
