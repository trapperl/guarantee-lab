#!/usr/bin/env node
// Compare an independently reviewed decision table with a candidate Rattle fragment.
// The evaluator has no network access requirements or package dependencies.
"use strict";
const fs = require("node:fs");
const {analyze} = require("./engine.js");

const comparisons = new Map([
  ["<", (x,y)=>x<y], ["<=",(x,y)=>x<=y], ["==",(x,y)=>x===y],
  ["!=", (x,y)=>x!==y], [">",(x,y)=>x>y], [">=",(x,y)=>x>=y]
]);

function requireThat(test, msg) {
  if (!test) throw new Error(msg);
}
function keysAre(obj, keys) {
  return obj && typeof obj === "object" && !Array.isArray(obj)
      && Object.keys(obj).length===keys.length && keys.every(k=>Object.hasOwn(obj,k));
}
function compile(policy) {
  requireThat(keysAre(policy,["version","id","function","parameters","rows"]) && policy.version===1,
              "Expected a version 1 policy with id, function, parameters and rows.");
  requireThat(typeof policy.id==="string" && policy.id.length>0,"Missing policy identifier.");
  const params=policy.parameters;
  const validName=k=>typeof k==="string" && /^[a-z][a-z0-9_]*$/.test(k);
  requireThat(validName(policy.function) && Array.isArray(params) && params.length===2 &&
              params.every(validName) && params[0]!==params[1],"Expected a function and two distinct parameter names.");
  function value(k) {
    if (k===params[0]) return (a,b)=>a;
    if (k===params[1]) return (a,b)=>b;
    requireThat(Number.isInteger(k)&&k>=0&&k<=255,"Unknown parameter or invalid byte literal.");
    return ()=>k;
  }
  requireThat(Array.isArray(policy.rows) && policy.rows.length>0 && policy.rows.length<=64,
              "Expected 1 to 64 rows.");
  const rows=policy.rows.map((r,i)=>{
    const excluded=keysAre(r,["when","exclude"]) && r.exclude===true;
    requireThat(excluded || (keysAre(r,["when","allow"]) && Array.isArray(r.allow) &&
                r.allow.length>=1 && r.allow.length<=256),"Invalid outputs at row "+(i+1));
    requireThat(Array.isArray(r.when) && r.when.length<=16,"Invalid conditions at row "+(i+1));
    const tests=r.when.map(t=>{
      requireThat(Array.isArray(t)&&t.length===3&&comparisons.has(t[1]),"Invalid condition at row "+(i+1));
      const l=value(t[0]),op=comparisons.get(t[1]),rhs=value(t[2]);
      return (a,b)=>op(l(a,b),rhs(a,b));
    });
    const resolve=excluded ? null : r.allow.map(value);
    return {matches:(a,b)=>tests.every(t=>t(a,b)),resolve};
  });
  const coverage=rows.map(()=>0);
  const table=new Array(65536);
  let included=0;
  for(let a=0;a<256;a++) for(let b=0;b<256;b++){
    let index=-1;
    for(let i=0;i<rows.length;i++) if(rows[i].matches(a,b)){
      requireThat(index<0,"Overlapping policy rows at ("+a+", "+b+").");
      index=i;
    }
    requireThat(index>=0,"No policy row covers ("+a+", "+b+").");
    coverage[index]++;
    const resolve=rows[index].resolve;
    table[a*256+b]=resolve ? [...new Set(resolve.map(f=>f(a,b)))].sort((x,y)=>x-y) : null;
    if(resolve) included++;
  }
  requireThat(included>0,"Policy excludes the entire domain.");
  requireThat(coverage.every(c=>c>0),"Unreachable policy row "+(coverage.indexOf(0)+1)+".");
  return {table,coverage,included};
}

function compare(policy,source) {
  const reference=compile(policy);
  const candidate=analyze(source);
  const s=candidate.summary;
  requireThat(policy.function===s.function && policy.parameters.every((k,i)=>k===s.parameters[i]),
              "Function or ordered parameters differ from policy.");
  const counts={scopeLost:0,scopeAdded:0,extraChoices:0,missingChoices:0,bodyOutsidePolicy:0};
  const witnesses={};
  let differences=0;
  for(let i=0;i<65536;i++) {
    const wanted=reference.table[i], a=i>>8, b=i&255;
    const got=candidate.inspect(a,b);
    let different=false;
    function mark(key, output) {
      different=true;
      counts[key]++;
      witnesses[key]??={expected:wanted,candidate:got,...(output===undefined?{}:{output})};
    }
    if (wanted===null) {
      if(!got.excluded) mark("scopeAdded");
    } else if(got.excluded) {
      mark("scopeLost");
    } else {
      const allowed=new Set(wanted);
      const missing=wanted.find(x=>!got.permitted.some(([lo,hi])=>lo<=x&&x<=hi));
      if(missing!==undefined) mark("missingChoices",missing);
      outer: for(const [lo,hi] of got.permitted) for(let x=lo;x<=hi;x++) {
        if(!allowed.has(x)) {mark("extraChoices",x); break outer;}
      }
      if(!allowed.has(got.returned)) mark("bodyOutsidePolicy",got.returned);
    }
    if(different) differences++;
  }
  const hard=s.violations>0 || s.inputs===0 || counts.bodyOutsidePolicy>0 || counts.extraChoices>0 || counts.scopeLost>0;
  const verdict=hard?"block":differences?"review":"match";
  return {format:"guarantee-lab-comparison/1",verdict,policyId:policy.id,policyInputs:reference.included,
          rowCoverage:reference.coverage,differingPairs:differences,counts,witnesses,local:s};
}

function main(args) {
  try {
    requireThat(args.length===2,"Usage: node compare.js policy.json candidate.rt");
    const policy=JSON.parse(fs.readFileSync(args[0],"utf8"));
    const source=fs.readFileSync(args[1],"utf8");
    const result=compare(policy,source);
    console.log(JSON.stringify({...result,policy,source},null,2));
    process.exitCode=result.verdict==="match"?0:1;
  } catch(error) {
    console.log(JSON.stringify({verdict:"unassessed",reason:error.message,nativeProof:"not-run"},null,2));
    process.exitCode=2;
  }
}
if (require.main===module) main(process.argv.slice(2));
module.exports={compile,compare};
