"use strict";
const {propose,evaluateOutput,check,shape,label,digest,document}=require("./propose");
const {brief}=require("./brief");

function verifyPair(plan,pair){
  shape(pair,["planId","reviews"]);
  check(plan.planId===pair.planId,"Review belongs to another plan");
  check(Array.isArray(pair.reviews)&&pair.reviews.length===2,"Two separate reviewers required");
  const identities=new Set(),byKey=new Map(plan.proposals.map(p=>[p.key,[]]));
  for(const role of ["rules","usage"]){
    const r=pair.reviews.find(r=>r?.role===role);
    shape(r,["role","agent","promptSha256","findings"]);
    check(typeof r.agent==="string"&&/^[a-z0-9][a-z0-9_.-]{0,127}$/i.test(r.agent)&&
      !identities.has(r.agent.toLowerCase()),"Expected distinct host identities");
    identities.add(r.agent.toLowerCase());
    check(r.promptSha256===brief(plan,role).promptSha256,"Wrong reviewer prompt");
    check(Array.isArray(r.findings)&&r.findings.length===byKey.size,"Every amendment requires a finding");
    const seen=new Set();
    for(const f of r.findings){
      shape(f,["key","implementation","args","output","reason"]);
      check(byKey.has(f.key)&&!seen.has(f.key)&&label(f.implementation)&&label(f.reason),
        "Invalid or duplicate challenge");
      seen.add(f.key);
      const {valid,intended,accepts}=evaluateOutput(plan.subject,f.args,f.output);
      const accepted=accepts[f.key];
      const outcome=!valid?"invalid-original":intended===null?"intent-unknown":
        !intended?"caller-conflict":accepted?"preserved":"good-output-excluded";
      byKey.get(f.key).push({role,agent:r.agent,args:f.args,output:f.output,valid,intended,accepted,outcome});
    }
  }
  return byKey;
}

// Challenge the rule even when both agents give the same harmless answer.
// Enumerate admissible outputs for bounded numeric calls. For JSON, try
// independent serializations as well as the recorded documents.
function* experiments(data){
  const {subject:{kind},rows,variants}=data;
  if(kind==="json"){
    for(const [i,{args,original}] of rows.entries()){
      for(const output of new Set([original,...variants.map(v=>v.outputs[i])])) yield {args,output};
    }
    for(const message of ["","/","\b\f","a\n\t\r","α/β"]){
      const doc=document(message),ref=JSON.stringify(doc);
      const reverse=Object.fromEntries(Object.entries(doc).reverse());
      const forms=[ref,JSON.stringify(reverse),JSON.stringify(doc,null,1),ref.replaceAll("/","\\/"),
        ref.replaceAll("\\b","\\u0008").replaceAll("\\f","\\u000c"),
        ref.replaceAll("\\t","\\u0009").replaceAll("\\n","\\u000a").replaceAll("\\r","\\u000d")];
      for(const output of new Set(forms)) yield {args:[message],output};
    }
    return;
  }
  const extras={search:[[[],1],[[0,0],0],[[0,1,0],0],[[1,2,2],2]],
    ring:[[0,1,2],[1,1,2],[0,2,2],[255,256,256]],choice:[[0,1],[1,0],[0,0],[255,0]]}[kind];
  const seen=new Set();
  for(const args of [...extras,...rows.map(r=>r.args)]){
    const id=JSON.stringify(args);
    if(seen.has(id))continue;
    seen.add(id);
    if(kind==="choice"){
      for(const output of new Set(args))yield {args,output};
    }else if(kind==="search"){
      const [xs,key]=args;
      if(!xs.includes(key))yield {args,output:null};
      for(const [i,x] of xs.entries())if(x===key)yield {args,output:i};
    }else for(let output=0;output<args[2];output++)yield {args,output};
  }
}
function sweep(data,proposals){
  const stats=new Map(proposals.map(({key})=>[key,{
    validPairs:0,excludedGood:0,retainedWrong:0,unknown:0,
    goodWitness:null,remainingWitness:null,unknownWitness:null
  }]));
  for(const probe of experiments(data)){
    const {valid,intended,accepts}=evaluateOutput(data.subject,probe.args,probe.output);
    if(!valid)continue;
    for(const [key,s] of stats){
      s.validPairs++;
      if(!accepts[key]&&intended===true){s.excludedGood++;s.goodWitness??=probe;}
      if(accepts[key]&&intended===false){s.retainedWrong++;s.remainingWitness??=probe;}
      if(!accepts[key]&&intended===null){s.unknown++;s.unknownWitness??=probe;}
    }
  }
  return stats;
}
function assess(data,pin,pair){
  const plan=propose(data,pin);
  check(plan.status==="review-required","No amendment can be assessed");
  const findings=verifyPair(plan,pair),stats=sweep(data,plan.proposals);
  const results=plan.proposals.map(({key})=>{
    const reviews=findings.get(key),probe=stats.get(key);
    const agentWitness=reviews.find(r=>r.outcome==="good-output-excluded");
    const residual=reviews.find(r=>r.valid&&r.intended===false&&r.accepted);
    const status=agentWitness||probe.excludedGood?"overconstrained":
      probe.unknown||reviews.some(r=>r.intended===null)?"intent-unresolved":
      probe.retainedWrong||residual?"incomplete":
      reviews.some(r=>!r.valid||!r.intended)?"review-inconclusive":"candidate";
    return {key,status,reviews,probe};
  });
  return {planId:plan.planId,reviewSha256:digest(pair),results,autoApply:false,releaseAuthorized:false,
    scope:"Witnesses and finite checks under the supplied caller policy. No automatic specification change."};
}
module.exports={assess,verifyPair,sweep};
