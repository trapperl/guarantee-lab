"use strict";
const {createHash}=require("node:crypto");
const {items,lex}=require("../v09/items");
const hash=s=>createHash("sha256").update(s).digest("hex");
const version="0.12.0";
const nameRE=/^[a-zA-Z_][a-zA-Z0-9_]*$/;
const primitive=/^(?:i8|i16|i32|i64|i128|isize|u8|u16|u32|u64|u128|usize|bool)$/;

function tokens(source){
  const fail=(_,msg)=>{throw Error(msg);};
  return lex(source,fail,fail);
}
function parameters(fn) {
  const args=new Map();
  const match=/\(([^()]*)\)/.exec(fn.signature);
  if(match) for(const arg of match[1].split(",")) {
    const m=/^\s*(\w+)\s*:\s*(\w+)\s*$/.exec(arg);
    if(m&&primitive.test(m[2])) args.set(m[1],m[2]);
  }
  return args;
}

// All change sites are token ranges inside a single implementation body.
// No project scripts, condition evaluation or review text enter generation.
function sites(fn) {
  const t=tokens(fn.body), out=[];
  const w=i=>t[i]?.word;
  const start=fn.endOffset-fn.body.length;
  const params=parameters(fn),used=new Set(t.filter(x=>x.id).map(x=>x.word));
  // Bound the work before enumerating parameter substitutions. The output
  // budget by itself does not constrain the number of candidate sites.
  if(params.size>64||t.length>32768) throw Error("Function exceeds the mutation work budget");
  function emit(operator,i,j,after) {
    const from=t[i].start,to=t[j].end;
    if(out.length>=8192||to-from>4096||after.length>4096)
      throw Error("Edits exceed the mutation work budget");
    out.push({operator,start:start+from,end:start+to,before:fn.body.slice(from,to),after});
  }
  const adj=(i,j)=>t[i]?.end===t[j]?.start;
  const pairs={"==":"!=","!=":"==","&&":"||","||":"&&","<=":"<",">=":">"};
  const simple=word=>nameRE.test(word||"")||/^\d$/.test(word||"");
  for(let i=1;i<t.length-1;i++) {
    const a=w(i),b=w(i+1),prev=w(i-1),op=a+b;
    if(t[i].quoted) continue;
    // Inner items, macros, attributes, and ghost statements may have
    // unrelated grammars. Never treat them as ordinary expressions.
    if(a==="fn"||a==="unsafe"||a==="asm"||a==="ghost"||a==="#") throw Error("Nested or special body");
    if(a==="!"&&t[i-1].id&&["(","{","["].includes(b)&&!["if","return","else"].includes(prev)){
      if(!t[i+1].mate) throw Error("Unclosed macro");
      i=t[i+1].mate;
      continue;
    }
    // Leave loop controls and progress arithmetic alone.
    if(a==="while"||a==="for"){
      while(i<t.length-1&&w(i)!=="{") i++;
      continue;
    }
    if(Object.hasOwn(pairs,op)&&adj(i,i+1)){
      const operator=op==="&&"||op==="||"?"connective":op.endsWith("=")&&"<>".includes(a)?"boundary":"equality";
      if(operator!=="connective"||simple(prev)||prev===")"||prev==="]") emit(operator,i,i+1,pairs[op]);
      i++;
      continue;
    }
    if((a==="<"||a===">")&&simple(prev)&&simple(b)&&w(i-2)!==":"&&
       !(a==="<"&&w(i+2)===">")&&
       !(w(i+2)==="("&&b[0]===b[0].toUpperCase())) {
      emit("boundary",i,i,a+"=");
      // A common mix-up is to clamp a bound with an unused witness.
      // Use only a named, same-typed integer in a simple comparison.
      if(params.has(prev)&&params.get(prev)!=="bool"&&w(i-2)!==".") {
        for(const [other,type] of params) if(type===params.get(prev)&&!used.has(other))
          emit("clamp-bound",i-1,i-1,prev+(a==="<"?".max(":".min(")+other+")");
      }
    }
    if(a==="!"&&t[i+1]?.id) emit("negation",i,i,"");
    if(a==="true"||a==="false") emit("boolean",i,i,a==="true"?"false":"true");
    if(["is_some","is_none","is_ok","is_err"].includes(a)&&prev==="."&&b==="("&&w(i+2)===")")
      emit("presence",i,i,({is_some:"is_none",is_none:"is_some",is_ok:"is_err",is_err:"is_ok"})[a]);
    if(params.has(a)&&![".",":","let","mut"].includes(prev)&&![":","("].includes(b)){
      for(const [other,type] of params) if(type===params.get(a)&&other!==a)
        emit("parameter",i,i,other);
    }
    // A second matching neighbour is a valid implementation of some search
    // contracts. Check for an exact indexed-match idiom before proposing it.
    if(a==="if"&&t[i+1]?.id&&w(i+2)==="["&&t[i+3]?.id&&w(i+4)==="]"&&
        w(i+5)==="="&&w(i+6)==="="&&t[i+7]?.id&&w(i+8)==="{"&&w(i+9)==="return"&&
        w(i+10)==="Some"&&w(i+11)==="("&&w(i+12)===w(i+3)&&w(i+13)===")"&&w(i+14)===";"&&
        !fn.body.slice(t[i+9].start,t[i+14].end).includes("/")) {
      const array=w(i+1),index=w(i+3),key=w(i+7);
      emit("adjacent-match",i+9,i+14,
        "if "+index+" + 1 < "+array+".len() && "+array+"["+index+" + 1] == "+key+
        " { return Some("+index+" + 1); } return Some("+index+");");
    }
  }
  return out;
}
function generate(source,name,options={}) {
  if(typeof source!=="string"||Buffer.byteLength(source)>524288||source.includes("\0")||
      typeof name!=="string"||!nameRE.test(name)) throw Error("Expected bounded Rattle source and one function name");
  const {limit=32}=options;
  if(Object.keys(options).some(k=>k!=="limit")||!Number.isSafeInteger(limit)||limit<1||limit>128)
    throw Error("Only a limit from 1 to 128 is accepted");
  const inventory=items(source,{offsets:true});
  const found=inventory.functions.filter(f=>[name,"r#"+name].includes(f.name));
  const fn=found[0];
  if(inventory.warnings.length||found.length!==1||fn.uncertain||!fn.body||fn.unconfined||
      !["free","impl"].includes(fn.context)) throw Error("Expected one unambiguous ordinary implementation");
  const sourceSha256=hash(source),bodyStart=fn.endOffset-fn.body.length;
  const headerSha256=hash(source.slice(fn.startOffset,bodyStart));
  const all=sites(fn);
  const families=new Map();
  for(const edit of all){
    if(!families.has(edit.operator)) families.set(edit.operator,[]);
    families.get(edit.operator).push(edit);
  }
  // Round-robin so a long sequence of similar operations cannot consume the
  // entire budget before the other families have even been tried.
  const mutants=[],seen=new Set();
  for(let k=0;mutants.length<limit;k++) {
    let any=false;
    for(const family of families.values()){
      if(k>=family.length||mutants.length===limit) continue;
      any=true;
      const edit=family[k];
      const changed=source.slice(0,edit.start)+edit.after+source.slice(edit.end);
      const sha256=hash(changed);
      if(sha256===sourceSha256||seen.has(sha256)) continue;
      seen.add(sha256);
      const id=hash(JSON.stringify([version,sourceSha256,name,sha256])).slice(0,24);
      mutants.push({id,...edit,line:source.slice(0,edit.start).split(/\r\n?|\n/).length,sha256});
    }
    if(!any) break;
  }
  const plan={version,name,sourceSha256,headerSha256,mutants,limit,proposals:all.length,
    truncated:all.length>limit,releaseAuthorized:false};
  return {...plan,planId:hash(JSON.stringify(plan))};
}
function materialize(source,plan,id) {
  const trusted=generate(source,plan.name,{limit:plan.limit});
  const m=trusted.mutants.find(x=>x.id===id);
  if(!m||plan.planId!==trusted.planId) throw Error("Unknown mutation or stale source");
  return source.slice(0,m.start)+m.after+source.slice(m.end);
}
module.exports={generate,materialize,hash};
