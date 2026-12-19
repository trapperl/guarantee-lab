"use strict";
const {parse}=require("./parse.js");
const {orders}=require("./orders.js");
const {digest}=require("../v03/spec.js");

const metadata={format:"guarantee-lab-rattle/0.7",preview:true,releaseAuthorized:false,nativeProof:"not-run"};
const included=(p,args)=>p.pre.every(c=>c.test(args));
const permits=(p,args,v)=>p.post.every(c=>c.test(args,v));
const location=({label,line})=>({label,line});
const earlier=(a,b)=>a.some((v,i)=>v<b[i] && a.slice(0,i).every((x,j)=>x===b[j]));

// Every postcondition can only test result for equality to a literal or
// parameter. All unnamed bytes have the same truth value for the contract.
function allowedCount(p,args) {
  const named=new Set([...args,...p.constants]);
  let count=0;
  for(const x of named) if(permits(p,args,x)) count++;
  let other=0;
  while(named.has(other)) other++;
  if(other<256 && permits(p,args,other)) count+=256-named.size;
  return count;
}

function detail(p,args) {
  if(!Array.isArray(args) || args.length!==p.params.length ||
      !Array.from(args).every(x=>Number.isInteger(x) && x>=0 && x<256))
    throw Error("Expected "+p.params.length+" unsigned byte arguments");
  const excludedBy=p.pre.filter(c=>!c.test(args)).map(location);
  if(excludedBy.length) return {args,included:false,excludedBy};
  const allowed=[];
  for(let i=0;i<256;i++) if(permits(p,args,i)) allowed.push(i);
  const trace=[],actual=p.run(args,trace);
  return {args,included:true,actual,allowed,
    active:p.post.filter(c=>!c.active || c.active(args)).map(location),
    failed:p.post.filter(c=>!c.test(args,actual)).map(location),trace};
}
function inspect(source,args) {
  const p=parse(source);
  return {...metadata,fn:p.fn,params:p.params,sourceId:digest(source),...detail(p,args)};
}

function analyze(source,against) {
  const p=parse(source),ref=against===undefined ? null : parse(against);
  if(ref && (p.fn!==ref.fn || p.params.join()!==ref.params.join()))
    throw Error("Reference and candidate need the same function name and ordered parameters");
  const constants=[...new Set([...p.constants,...(ref?.constants??[])])].sort((a,b)=>a-b);
  const counts={ambiguous:0,unconstrained:0,contradiction:0,violations:0};
  if(ref) Object.assign(counts,{scopeLost:0,scopeAdded:0,extraChoices:0,missingExpected:0,wrongReturn:0});
  const first={},activity=p.post.map(c=>({...location(c),inputs:0}));
  const seenReferenceClauses=new Set();
  let classes=0,covered=0,inputs=0,referenceInputs=0,addedResults=0,inScopeClasses=0;
  function mark(kind,args,weight) {
    counts[kind]+=weight;
    if(!first[kind] || earlier(args,first[kind])) first[kind]=args;
  }
  for (const {args,weight} of orders(p.params.length,constants)) {
    if (!Number.isSafeInteger(weight) || weight<=0) throw Error("Invalid class weight");
    classes++; covered+=weight;
    const inside=included(p,args), wanted=ref && included(ref,args);
    let expected;
    if(wanted) {
      referenceInputs+=weight;
      for(const c of ref.post) if(!c.active || c.active(args)) seenReferenceClauses.add(c);
      expected=ref.run(args);
      if(allowedCount(ref,args)!==1 || !permits(ref,args,expected))
        throw Error("The reference must uniquely specify and satisfy its result at ("+args.join(", ")+")");
      if(!inside) mark("scopeLost",args,weight);
    } else if(ref && inside) mark("scopeAdded",args,weight);
    if(!inside) continue;
    inScopeClasses++; inputs+=weight;
    for (const [j,c] of p.post.entries()) {
      if(!c.active || c.active(args)) activity[j].inputs+=weight;
    }
    const count=allowedCount(p,args);
    if(count>1) mark("ambiguous",args,weight);
    if(count===256) mark("unconstrained",args,weight);
    if(!count) mark("contradiction",args,weight);
    const actual=p.run(args);
    if(!permits(p,args,actual)) mark("violations",args,weight);
    if(wanted) {
      const contains=permits(p,args,expected);
      if(!contains) mark("missingExpected",args,weight);
      const extra=count-Number(contains);
      if(extra) {
        mark("extraChoices",args,weight);
        addedResults+=weight*extra;
      }
      if(actual!==expected) mark("wrongReturn",args,weight);
    }
  }
  if(covered!==256**p.params.length) throw Error("Incomplete coverage");
  if(ref && !referenceInputs) throw Error("Reference excludes every input");
  if(ref && seenReferenceClauses.size!==ref.post.length) {
    const unused=ref.post.find(c=>!seenReferenceClauses.has(c));
    throw Error("Unreachable reference promise "+unused.label+" at line "+unused.line);
  }
  const witnesses={};
  for(const [kind,args] of Object.entries(first)) {
    const {allowed,...details}=detail(p,args);
    const w=witnesses[kind]=details;
    if(allowed) {
      w.allowedCount=allowed.length;
      w.sample=allowed.slice(0,3);
    }
    if(ref && included(ref,args)) {
      w.expected=ref.run(args);
      w.referenceClauses=ref.post.filter(c=>!c.active || c.active(args)).map(location);
      if(allowed) w.alternative=allowed.find(x=>x!==w.expected);
    }
  }
  const emptyClauses=activity.filter(c=>!c.inputs);
  const hard=!inputs || counts.contradiction || counts.violations || counts.scopeLost ||
    counts.extraChoices || counts.missingExpected || counts.wrongReturn;
  const verdict=hard ? "block" : counts.ambiguous || counts.scopeAdded || emptyClauses.length ? "review" : "match";
  const questions=[];
  if(first.ambiguous) {
    const args=first.ambiguous;
    questions.push({args,prompt:"What should "+p.fn+"("+args.join(", ")+") return, or should this input be excluded?"});
  }
  return {...metadata,fn:p.fn,params:p.params,sourceId:digest(source),verdict,
    ...(ref ? {referenceId:digest(against),referenceInputs,addedResults} : {}),
    classes,inScopeClasses,covered,inputs,excluded:covered-inputs,counts,activity,emptyClauses,witnesses,questions};
}
module.exports={analyze,inspect,metadata};
