"use strict";
const {generate}=require("../v12/generate");
const {assess}=require("../v12/assess");
const {target}=require("./clauses");
const {check,domain,digest}=require("./propose");

// Import only complete v0.12 measurements with an independently pinned
// interpretation of the old policy on each input. Never infer owner intent.
function fromReceipt(source,name,receipt,pin){
  const old=generate(source,name),report=assess(old,receipt,pin);
  check(!old.truncated&&old.mutants.length>0&&report.results.every(r=>r.status==="executed"),
    "Need a complete nonempty default plan");
  check(!report.baselineConflicts.length&&receipt.probes.every(p=>p.policy!==null),
    "Missing policy or conflicting baseline");
  const allowed=receipt.probes.map(({policy})=>policy.allowed??[policy.expected]);
  if(allowed.every(a=>a.length===1))return {status:"abstain",reason:"No observed choice under the original policy",
    sourceSha256:old.sourceSha256,planId:old.planId,autoApply:false,releaseAuthorized:false};
  const f=target(source,name),sig=f.signature.replace(/\s+/g,"");
  const index=/\(([a-z]\w*):&\[u32\],([a-z]\w*):u32\)->Option<usize>$/.exec(sig);
  const choice=/\(([a-z]\w*):u8,([a-z]\w*):u8\)->u8$/.exec(sig);
  check(index||choice,"Unsupported receipt signature");
  const kind=index?"search":"choice",params=(index||choice).slice(1);
  const subject={kind,name,params,sourceSha256:old.sourceSha256,
    requirement:index?"Permit any matching index and require None on absence.":"Permit either of the two inputs.",
    intent:"unknown"};
  function decode(s){
    if(index&&s==="None")return null;
    const m=(index?/^Some\((0|[1-9]\d*)\)$/:/^(0|[1-9]\d*)$/).exec(s);
    check(m&&Number.isSafeInteger(Number(m[1])),"Bad result encoding");
    return Number(m[1]);
  }
  const rows=receipt.probes.map(({input,original},i)=>{
    const args=JSON.parse(input);
    check(domain(kind,args),"Out of domain");
    const [a,b]=args;
    const actual=allowed[i].map(decode);
    const expected=index?a.flatMap((n,k)=>n===b?[k]:[]):[...new Set(args)];
    if(!expected.length)expected.push(null);
    check(actual.length===expected.length&&expected.every(v=>actual.includes(v)),
      "Input policy differs from the supported contract");
    return {args,original:decode(original)};
  });
  const variants=report.results.map(r=>({id:"m"+r.id,outputs:r.observations.map(o=>decode(o.actual))}));
  const evidence={subject,rows,variants};
  return {status:"imported",evidence,evidenceSha256:digest(evidence),autoApply:false,releaseAuthorized:false};
}
module.exports={fromReceipt};
