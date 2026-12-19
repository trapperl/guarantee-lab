"use strict";
// Host transcriptions of the submitted algorithms. No reviewer code is run.
// Use mathematical arithmetic for the bounded index calculations here.
const assert=require("node:assert/strict");
const {document,evaluateOutput}=require("../propose");
const encode=message=>JSON.stringify(document(message));
const backwards=([xs,k])=>{
  for(let i=xs.length-1;i>=0;i--)if(xs[i]===k)return i;
  return null;
};
const step=([n,u,c])=>{
  while(u-->0)n=n===0?c-1:n-1;
  return n;
};
const slash=([s])=>encode(s).replaceAll("/","\\/");
const controls=([s])=>encode(s);
const strategies={
  rules:{
    first:backwards,
    runStart:([xs,k])=>{
      let last=null;
      for(const [i,x] of xs.entries())if(x===k)last=i;
      return last;
    },
    cyclic:step,
    nonwrap:([x,y,c])=>y<=x?x-y:c-(y-x),
    ordered:([s])=>{
      const {version,error_count,diagnostics}=document(s);
      return JSON.stringify({error_count,version,diagnostics});
    },
    literalSlash:slash,longControl:controls
  },
  usage:{
    first:backwards,
    runStart:([xs,k])=>{
      const mid=Math.floor(xs.length/2);
      if(xs[mid]===k)return mid;
      const i=xs.indexOf(k);
      return i===-1?null:i;
    },
    cyclic:step,
    nonwrap:([n,u,c])=>(n+c-u)%c,
    ordered:([s])=>JSON.stringify(document(s),(_,v)=>v&&typeof v==="object"&&!Array.isArray(v)?
      Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v),
    literalSlash:slash,longControl:controls
  }
};
function exercise(data,pair){
  return pair.reviews.flatMap(({role,findings})=>findings.map(({args,key,output})=>{
    const run=strategies[role][key];
    assert.deepEqual(run(args),output,"Submitted witness differs from strategy");
    const inputs=new Map(data.rows.map(r=>[JSON.stringify(r.args),r.args]));
    inputs.set(JSON.stringify(args),args);
    let excluded=0;
    for(const probe of inputs.values()){
      const r=evaluateOutput(data.subject,probe,run(probe));
      assert.ok(r.valid&&r.intended,"Replacement conflicts with baseline or caller");
      if(!r.accepts[key])excluded++;
    }
    return {role,key,checked:inputs.size,excluded};
  }));
}
module.exports={exercise};
