"use strict";
const {hash}=require("../v12/generate");
const {clause}=require("./clauses");
const {evaluate}=require("./json");
const digest=x=>hash(JSON.stringify(x));
const isHash=s=>typeof s==="string"&&/^[a-f0-9]{64}$/.test(s);
const label=s=>typeof s==="string"&&s.trim()!==""&&s.length<=4096;
const ident=s=>typeof s==="string"&&/^[a-z][a-zA-Z0-9_]{0,63}$/.test(s);
function check(ok,msg){if(!ok)throw Error(msg);}
function shape(obj,names){
  check(obj&&typeof obj==="object"&&!Array.isArray(obj)&&Object.keys(obj).length===names.length&&
    names.every(n=>Object.hasOwn(obj,n)),"Expected only "+names.join(", "));
}
const templates={
  search:{
    first:"Return the first matching index.",
    runStart:"A matching index must be the start of a contiguous run of matches."
  },
  ring:{
    cyclic:"The result advanced by unread slots must reach next, wrapping at capacity.",
    nonwrap:"When unread is at most next, the result plus unread must equal next."
  },
  json:{
    ordered:"Keep the reference order of fields within every object.",
    literalSlash:"Write each slash as a literal / in the JSON text.",
    longControl:"Encode backspace and form feed with Unicode escapes.",
    compact:"Omit all insignificant whitespace.",
    shortEscapes:"Use short escapes for newline, carriage return and tab.",
    canonical:"Emit exactly the bytes of JSON.stringify on the reference document."
  },
  choice:{min:"Select the smaller input.",max:"Select the larger input."}
};
const policies={search:["any","first","unknown"],ring:["any","fifo","unknown"],
  json:["any","unknown"],choice:["any","min","max","unknown"]};
const natural=(n,max)=>Number.isSafeInteger(n)&&n>=0&&n<=max;
function domain(kind,args){
  if(!Array.isArray(args))return false;
  const [x,y,z]=args;
  switch(kind){
  case "search": return args.length===2&&Array.isArray(x)&&x.length<=128&&
    x.every(n=>natural(n,4294967295))&&natural(y,4294967295);
  case "ring": return args.length===3&&natural(z,256)&&natural(x,z-1)&&natural(y,z)&&y>0;
  case "choice": return args.length===2&&natural(x,255)&&natural(y,255);
  case "json": return args.length===1&&typeof x==="string"&&x.length<=4096&&x.isWellFormed();
  default:return false;
  }
}
// The caller's FIFO requirement is checked with a backwards cursor walk.
// The candidate equations below use a different calculation.
function walk(next,unread,capacity){
  let at=next;
  for(let k=0;k<unread;k++)at=at===0?capacity-1:at-1;
  return at;
}
function document(message){
  return {version:1,error_count:1,diagnostics:[{severity:"error",kind:"build",message,location:null,macro_expansion:[]}]};
}
// "valid" checks the old contract. "intended" is a separate host-supplied
// interpretation. No vote or generated rule can change either one.
function evaluateOutput(subject,args,value){
  const {kind,intent}=subject;
  check(domain(kind,args),"Probe outside the supported input domain");
  const [x,y,z]=args;
  let valid,properties;
  if(kind==="search"){
    valid=value===null?!x.includes(y):natural(value,x.length-1)&&x[value]===y;
    properties={first:value===null||x.indexOf(y)===value,
      runStart:value===null||value===0||x[value-1]!==y};
  }else if(kind==="ring"){
    valid=natural(value,z-1);
    properties=valid?{cyclic:value+y===(y<=x?x:x+z),nonwrap:y>x||value+y===x}:{};
  }else if(kind==="choice"){
    valid=value===x||value===y;
    properties={min:value===Math.min(x,y),max:value===Math.max(x,y)};
  }else{
    const data=evaluate(document(x),value);
    valid=data.valid;
    // Mask escaped backslashes before identifying real JSON escapes.
    const encoded=valid?value.replaceAll("\\\\",""):"";
    properties={...data,literalSlash:!/(?:\\\/|\\u002[fF])/.test(encoded),longControl:!(/\\[bf]/.test(encoded))};
  }
  const intended=!valid?false:intent==="unknown"?null:intent==="any"?true:
    intent==="fifo"?value===walk(x,y,z):properties[intent];
  const accepts={};
  for(const key of Object.keys(templates[kind]))accepts[key]=valid&&properties[key]===true;
  return {valid,intended,accepts};
}
function validate(data){
  shape(data,["subject","rows","variants"]);
  const {subject:s,rows,variants}=data;
  shape(s,["name","params","kind","sourceSha256","requirement","intent"]);
  check(ident(s.name)&&label(s.requirement)&&isHash(s.sourceSha256)&&Object.hasOwn(policies,s.kind)&&
    policies[s.kind].includes(s.intent),"Unsupported subject or requirement");
  check(Array.isArray(s.params)&&s.params.length===({search:2,ring:3,json:1,choice:2})[s.kind]&&
    s.params.every(p=>ident(p)&&!["i","j","result"].includes(p))&&
    new Set(s.params).size===s.params.length,"Invalid parameters");
  check(Array.isArray(rows)&&rows.length>0&&rows.length<=4096&&Array.isArray(variants)&&
    variants.length<=64&&variants.length*rows.length<=65536,"Evidence outside limits");
  const seen=new Set();
  for(const row of rows){
    shape(row,["args","original"]);
    check(domain(s.kind,row.args)&&!seen.has(digest(row.args)),"Invalid or repeated input");
    seen.add(digest(row.args));
  }
  const ids=new Set();
  for(const v of variants){
    shape(v,["id","outputs"]);
    check(ident(v.id)&&!ids.has(v.id)&&Array.isArray(v.outputs)&&v.outputs.length===rows.length,
      "Missing or duplicate alternative data");
    ids.add(v.id);
  }
}
function propose(data,pin){
  validate(data);
  check(isHash(pin)&&digest(data)===pin,"Evidence pin mismatch");
  const {subject,rows,variants}=data;
  const original=rows.map(r=>evaluateOutput(subject,r.args,r.original));
  const conflict=original.findIndex(o=>!o.valid||o.intended===false);
  const alternatives=variants.map(v=>{
    const results=v.outputs.map((o,i)=>evaluateOutput(subject,rows[i].args,o));
    return {...v,results,invalid:results.filter(r=>!r.valid).length};
  });
  const eligible=alternatives.filter(v=>!v.invalid);
  const proposals=[],discarded=[];
  for(const [key,description] of Object.entries(templates[subject.kind])){
    const fails=original.findIndex(o=>!o.accepts[key]);
    if(conflict!==-1||fails!==-1){
      discarded.push({key,reason:"baseline-conflict",row:conflict!==-1?conflict:fails});
      continue;
    }
    const excludes=[];
    for(const v of eligible){
      const changed=v.results.flatMap((r,i)=>r.accepts[key]?[]:[i]);
      if(!changed.length)continue;
      const i=changed[0];
      excludes.push({id:v.id,count:changed.length,args:rows[i].args,output:v.outputs[i],original:rows[i].original});
    }
    if(!excludes.length){discarded.push({key,reason:"no-discriminating-evidence"});continue;}
    const ensures=subject.kind==="json"?null:clause(subject.kind,subject.params,key);
    proposals.push({key,description,ensures,excludes});
  }
  const plan={version:"0.13.0",subject,evidenceSha256:pin,inputs:rows.length,
    status:conflict!==-1?"baseline-conflict":proposals.length?"review-required":"abstain",
    invalidAlternatives:alternatives.filter(v=>v.invalid).map(v=>({id:v.id,invalidRows:v.invalid})),
    proposals,discarded,releaseAuthorized:false,autoApply:false};
  return {...plan,planId:digest(plan)};
}
module.exports={propose,evaluateOutput,document,digest,check,shape,label,ident,domain};
