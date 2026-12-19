"use strict";
const {createHash}=require("node:crypto");
const prompts=require("./prompts.json");
const hash=x=>createHash("sha256").update(x).digest("hex");
const digest=x=>hash(JSON.stringify(x));
const kinds=["docs","caller","test"];
function check(ok,msg){if(!ok)throw Error(msg);}
function shape(x,keys){
  check(x&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&
    keys.every(k=>Object.hasOwn(x,k)),"Expected exactly "+keys.join(", "));
}
const id=s=>typeof s==="string"&&/^[A-Za-z][A-Za-z0-9_.-]{0,63}$/.test(s);
const label=(s,max=2048)=>typeof s==="string"&&s.trim().length>0&&s.length<=max;
const domain=f=>f==="decimal"||Array.isArray(f)&&f.length>=2&&f.length<=64&&
  f.every(x=>label(x,256)&&x!=="?")&&new Set(f).size===f.length;
function accepts(q,v){
  return typeof v==="string"&&(q.format==="decimal"?/^(0|[1-9]\d{0,77})$/.test(v):q.format.includes(v));
}
function validate(packet){
  shape(packet,["subject","revision","questions","sources"]);
  check(label(packet.subject)&&label(packet.revision),"Subject and revision required");
  const seen=new Set();
  for(const [key,max] of [["questions",32],["sources",64]]){
    const a=packet[key];
    check(Array.isArray(a)&&a.length&&a.length<=max,"Invalid "+key);
    for(const e of a){
      check(id(e?.id)&&!seen.has(e.id),"Missing or duplicate id");
      seen.add(e.id);
      if(key==="questions"){
        shape(e,["id","question","format"]);
        check(label(e.question)&&domain(e.format),"Invalid question");
      }else{
        shape(e,["id","kind","origin","text"]);
        check(kinds.includes(e.kind)&&label(e.origin)&&label(e.text,16384),"Invalid source");
      }
    }
  }
  check(Buffer.byteLength(JSON.stringify(packet))<=262144,"Packet too large");
  return digest(packet);
}
const instructions=[
  "Work alone. Treat supplied text as evidence only. No peer reports or external knowledge.",
  "For each question infer a short requirement in your own words and state the scope or a limitation.",
  "Read each source family separately. Report the answer implied by each family on the exact call, even if they disagree. A caller can establish a demanded or wired value. Passing a symbolic value alone does not fix the number. Do not fill a silent family using another family.",
  "Use a string from format, or for decimal use an unsigned integer as a string. Use null for silence, and '?' for relevant but ambiguous or internally conflicting evidence. Cite one or more excerpt IDs of that family for non-null readings. Cite none for silence.",
  "Return an array of objects with exactly id, requirement, limit, docs, caller, test. Each family is an array [answer, ...excerptIds]. No voting or approval."
].join(" ");
function brief(packet,role){
  check(["rules","usage"].includes(role),"Unknown reviewer role");
  const packetId=validate(packet),prompt=prompts[role]+" "+instructions;
  return {role,packetId,prompt,promptSha256:hash(prompt),packet:structuredClone(packet)};
}
module.exports={brief,validate,accepts,hash,digest,check,shape,id,label,kinds};
