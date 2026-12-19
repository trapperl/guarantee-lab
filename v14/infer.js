"use strict";
const {brief,validate,accepts,digest,check,shape,label,kinds}=require("./brief");
const roles=["rules","usage"];
const concrete=v=>v!==null&&v!=="?";
const unique=values=>[...new Set(values)];
const actions={
  conflict:"Resolve the incompatible source requirements for this call and repeat both reviews.",
  disagreement:"Resolve the different readings of the same evidence. Neither reviewer breaks the tie.",
  ambiguous:"Clarify the cited uncertainty before proposing this result.",
  insufficient:"Supply evidence for this call from the missing or silent source families.",
  unchecked:"Supply a pinned independent observation or source check for this call.",
  supported:"Test the scoped requirement against the implementation and permissible alternatives."
};

function readCell(packet,q,kind,cell){
  check(Array.isArray(cell)&&cell.length>=1,"Missing reading");
  const [value,...refs]=cell;
  check(value===null||value==="?"||accepts(q,value),"Invalid answer for "+q.id);
  check((value===null)===(refs.length===0)&&unique(refs).length===refs.length,"Incorrect citations");
  const citations=refs.map(id=>{
    const source=packet.sources.find(s=>s.id===id&&s.kind===kind);
    check(source,"Unknown or wrong-family citation");
    return {id,origin:source.origin};
  });
  return {kind,value,citations};
}

function reviewers(packet,pair,pin){
  check(validate(packet)===pin,"Packet pin mismatch");
  shape(pair,["packetId","reviews"]);
  check(pair.packetId===pin,"Stale reviews");
  check(Array.isArray(pair.reviews)&&pair.reviews.length===2,"Two reviewers required");
  const identities=new Set();
  return roles.map(role=>{
    const r=pair.reviews.find(r=>r?.role===role);
    shape(r,["role","agent","promptSha256","findings"]);
    check(typeof r.agent==="string"&&/^[a-z0-9][a-z0-9_.-]{0,127}$/i.test(r.agent)&&
      !identities.has(r.agent.toLowerCase()),"Distinct host identities required");
    identities.add(r.agent.toLowerCase());
    check(r.promptSha256===brief(packet,role).promptSha256,"Wrong reviewer prompt");
    check(Array.isArray(r.findings)&&r.findings.length===packet.questions.length,"Incomplete findings");
    return packet.questions.map(q=>{
      const f=r.findings.find(f=>f?.id===q.id);
      shape(f,["id","requirement","limit",...kinds]);
      check(label(f.requirement)&&label(f.limit),"Missing requirement or scope");
      const readings=kinds.map(k=>readCell(packet,q,k,f[k]));
      return {role,agent:r.agent,requirement:f.requirement,limit:f.limit,readings};
    });
  });
}

// Controls come from a separate trusted process. Bind its complete output,
// including absent and inconclusive checks, to the exact source snapshot.
function readControls(packet,pin,receipt,controlPin){
  const map=new Map(packet.questions.map(q=>[q.id,[]]));
  if(receipt===undefined&&controlPin===undefined)return map;
  shape(receipt,["packetId","checks"]);
  check(receipt.packetId===pin&&digest(receipt)===controlPin,"Stale or unpinned checks");
  check(Array.isArray(receipt.checks)&&receipt.checks.length<=256,"Invalid checks");
  for(const row of receipt.checks){
    shape(row,["id","kind","reading","method"]);
    const q=packet.questions.find(q=>q.id===row.id);
    check(q&&kinds.includes(row.kind)&&label(row.method),"Invalid control");
    const cell=readCell(packet,q,row.kind,row.reading);
    check(!map.get(q.id).some(v=>v.kind===cell.kind),"Duplicate control");
    map.get(q.id).push({...cell,method:row.method});
  }
  return map;
}
function opposites(rows){
  for(const a of rows)for(const b of rows){
    if(a.kind!==b.kind&&concrete(a.value)&&concrete(b.value)&&a.value!==b.value)return [a,b];
  }
  return null;
}
function decide(packet,q,reviews,controls){
  const readings=reviews.flatMap(r=>r.readings),all=[...readings,...controls];
  const independent=opposites(controls);
  const conflicts=reviews.filter(r=>opposites(r.readings)).map(r=>r.role);
  const witness=independent||opposites(reviews[0].readings)||opposites(reviews[1].readings);
  const values=unique(all.map(r=>r.value).filter(concrete));
  const missing=kinds.filter(k=>!packet.sources.some(s=>s.kind===k));
  const agreed=kinds.filter(k=>reviews.every(r=>r.readings.some(x=>x.kind===k&&concrete(x.value))));
  const mismatch=kinds.some(k=>unique(all.filter(r=>r.kind===k).map(r=>r.value)).length>1);
  let status;
  if(witness)status="conflict";
  else if(values.length>1)status="disagreement";
  else if(all.some(r=>r.value==="?"))status="ambiguous";
  else if(mismatch)status="disagreement";
  else if(missing.length||agreed.length<2)status="insufficient";
  else if(!controls.some(r=>concrete(r.value)))status="unchecked";
  else status="supported";
  // The only consumable predicate is an exact answer to this question.
  // Reviewer prose is retained as untrusted evidence, never a new rule.
  const predicate=status==="supported"?{question:q.question,equals:values[0]}:null;
  return {id:q.id,question:q.question,status,withheld:predicate===null,predicate,
    conflicts,independentConflict:!!independent,witness,missing,reviews,controls,action:actions[status]};
}

function infer(packet,pin,pair,receipt,controlPin){
  const [a,b]=reviewers(packet,pair,pin);
  const checks=readControls(packet,pin,receipt,controlPin);
  const results=packet.questions.map((q,i)=>decide(packet,q,[a[i],b[i]],checks.get(q.id)));
  return {version:"0.14.0",subject:packet.subject,revision:packet.revision,packetId:pin,
    reviewsSha256:digest(pair),controlSha256:controlPin??null,
    withheld:results.filter(r=>r.withheld).map(r=>r.id),results,
    scope:"Evidence for the exact questions only. No implementation proof or release authority.",
    releaseAuthorized:false,autoApply:false};
}
module.exports={infer};
