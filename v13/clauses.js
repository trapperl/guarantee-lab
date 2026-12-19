"use strict";
const {items}=require("../v09/items");
const {hash}=require("../v12/generate");

function target(source,name){
  if(typeof source!=="string"||Buffer.byteLength(source)>524288||source.includes("\0"))
    throw Error("Expected bounded Rattle source");
  const inv=items(source,{offsets:true}),matches=inv.functions.filter(f=>f.name===name||f.name==="r#"+name);
  const f=matches[0];
  if(inv.warnings.length||matches.length!==1||f.name!==name||f.uncertain||f.context!=="free"||
     f.unconfined||!f.body) throw Error("Expected one unambiguous free function");
  return f;
}

// These are additional conjuncts. Nothing here can add a precondition,
// replace an old clause, or edit an implementation.
function clause(kind,params,key){
  const [a,b,c]=params;
  if(kind==="search"){
    const test=key==="first"?"j < i":key==="runStart"?"j < i → i ≤ j + 1":null;
    if(test) return "ensures gl_"+key+" { (i j : ℕ) → result ≡ Some i → "+test+
      " → item_at "+a+".now j ≢ Some "+b+" }";
  }
  if(kind==="ring"){
    const low=b+" ≤ "+a+" → result + "+b+" ≡ "+a;
    const high=a+" < "+b+" → result + "+b+" ≡ "+a+" + "+c;
    if(key==="cyclic") return "ensures gl_cyclic { ("+low+") × ("+high+") }";
    if(key==="nonwrap") return "ensures gl_nonwrap { "+low+" }";
  }
  if(kind==="choice"&&["min","max"].includes(key)){
    const [x,y]=key==="min"?[a,b]:[b,a];
    return "ensures gl_"+key+" { (("+x+" ≤ "+y+") → (result ≡ "+a+")) × (("+y+" < "+x+") → (result ≡ "+b+")) }";
  }
  throw Error("Unsupported clause");
}
function insert(source,subject,key){
  const {sourceSha256,name,kind,params}=subject;
  if(hash(source)!==sourceSha256) throw Error("Stale original source");
  const f=target(source,name);
  if(!Array.isArray(params)||!params.every(p=>typeof p==="string"&&/^[a-z][a-z0-9_]*$/.test(p)&&!["i","j","result"].includes(p)))
    throw Error("Unsupported parameter names");
  const sig=f.signature.replace(/\s+/g,"");
  const args={search:["&[u32]","u32"],ring:["usize","usize","usize"],choice:["u8","u8"]}[kind];
  const output={search:"Option<usize>",ring:"usize",choice:"u8"}[kind];
  if(!args||params.length!==args.length||!sig.endsWith("fn"+name+"("+params.map((p,i)=>p+":"+args[i]).join(",")+")->"+output)||
     !f.clauses.some(c=>c.kind==="ensures")||f.clauses.some(c=>c.name==="gl_"+key))
    throw Error("Incompatible contract or parameter binding");
  const at=f.endOffset-f.body.length;
  const changed=source.slice(0,at)+"    "+clause(kind,params,key)+"\n"+source.slice(at);
  const after=target(changed,name);
  if(after.body!==f.body||after.signature!==f.signature||after.clauses.length!==f.clauses.length+1||
    after.clauses.at(-1).name!=="gl_"+key) throw Error("Failed to preserve the original");
  return changed;
}
module.exports={target,insert,clause};
