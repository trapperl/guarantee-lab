/* Guarantee Lab 0.1. A finite interpreter for the published fragment in README.md.
   Source text is parsed as data. There is no eval, shell execution or Rattle runtime. */
"use strict";
const Guarantee = (() => {
  const bit = Array.from({length:256}, (_,i) => 1n << BigInt(i));
  const all = (1n << 256n) - 1n;
  const lt = bit.map(b => b-1n), le = bit.map(b => (b << 1n)-1n);
  const yesNo = (l, op, r) => {
    switch (op) {
      case "≡": case "==": return l === r;
      case "!=": return l !== r;
      case "<": return l < r;
      case "≤": case "<=": return l <= r;
      case ">": return l > r;
      case ">=": return l >= r;
      default: throw Error("Unknown comparison");
    }
  };
  // For each input, represent every legal return as a 256-bit set.
  // Position i is set iff returning i satisfies the expression.
  function relation(left, op, right) {
    if (left === "result" && right === "result") return () => op === "<" ? 0n : all;
    if (left === "result") {
      const mask = {"<":lt,"≤":le,"≡":bit}[op];
      return (a,b) => mask[right(a,b)];
    }
    if (right === "result") {
      if (op === "≡") return (a,b) => bit[left(a,b)];
      const excluded = op === "<" ? le : lt;
      return (a,b) => all ^ excluded[left(a,b)];
    }
    return (a,b) => yesNo(left(a,b),op,right(a,b)) ? all : 0n;
  }
  const reserved = new Set(("fn pub impl static unsafe struct trait as use mut ref self enum true false "+
    "if else while loop for match return let continue break in where const mod move crate type async await "+
    "dyn super result requires ensures total u8 specs types ghost").split(" "));
  function parse(src) {
    if (typeof src !== "string" || src.length > 16384) throw Error("Expected source of at most 16,384 characters.");
    const parts = [], re = /[ \t\n\r]+|[a-zA-Z_][a-zA-Z_0-9]*|[0-9]+|->|<=|>=|==|!=|[#!\[\]():,{}<>≡≤→×⊎]/gy;
    const fail = (i, msg) => {throw new Error("Line " + src.slice(0,i).split("\n").length + " · " + msg);};
    for (let i=0; i<src.length;) {
      re.lastIndex=i;
      const m=re.exec(src);
      if (!m) fail(i,"Unsupported character "+JSON.stringify(src[i])+".");
      if (!/^\s/.test(m[0])) parts.push({s:m[0],i});
      i=re.lastIndex;
    }
    let at=0;
    const peek=()=>parts[at]?.s, err=msg=>fail(parts[at]?.i ?? src.length,msg);
    const take=()=>parts[at++]?.s;
    function expect(s) {
      if (peek()!==s) err("Expected "+s+", found "+(peek()??"end of file")+".");
      return take();
    }
    function name() {
      if (!/^[a-z][a-z0-9_]*$/.test(peek()||"") || reserved.has(peek())) err("Expected a simple, non-reserved lowercase identifier.");
      return take();
    }
    for (const s of ["#","[","total","]","pub","fn"]) expect(s);
    const fn=name(); expect("(");
    const x=name(); expect(":"); expect("u8"); expect(",");
    const y=name(); if(x===y) err("Parameters must be distinct.");
    expect(":"); expect("u8"); expect(")"); expect("->"); expect("u8");
    function operand(resultOK) {
      const s=peek();
      if(s===x) {take(); return (a,b)=>a;}
      if(s===y) {take(); return (a,b)=>b;}
      if(resultOK && s==="result") return take();
      if(/^(0|[1-9][0-9]{0,2})$/.test(s||"") && Number(s)<256) {take();return ()=>Number(s);}
      err("Expected "+x+", "+y+(resultOK?", result":"")+" or a literal from 0 to 255.");
    }
    function atom(resultOK) {
      const wrap=peek()==="("; if(wrap) take();
      const l=operand(resultOK);
      if (!["<","≤","≡"].includes(peek())) err("Use <, ≤ or ≡ in a contract.");
      const op=take(), r=operand(resultOK);
      if(wrap) expect(")");
      return relation(l,op,r);
    }
    const clauses=[], pre=[], names=new Set();
    while (peek()==="requires"||peek()==="ensures") {
      if (names.size>=16) err("At most 16 clauses are supported.");
      const kind=take(), post=kind==="ensures";
      if(!post && clauses.length) err("Place requires before ensures.");
      const label=peek()==="{" ? "value" : name();
      const id=kind+" "+label;
      if(names.has(id)) err("Duplicate clause "+id+". Give each clause a distinct name.");
      names.add(id); expect("{");
      const left=atom(post);
      let mask=left, guard=null;
      if(["→","×","⊎"].includes(peek())) {
        const op=take(), right=atom(post);
        if(op==="→") { guard=left; mask=(a,b)=>(all ^ left(a,b)) | right(a,b); }
        if(op==="×") mask=(a,b)=>left(a,b) & right(a,b);
        if(op==="⊎") mask=(a,b)=>left(a,b) | right(a,b);
      }
      expect("}");
      (post?clauses:pre).push({label,mask,guard});
    }
    if (!clauses.length) err("Add at least one ensures clause.");
    function body(depth) {
      if(depth>8) err("Branches may nest at most eight levels deep.");
      expect("{");
      let get;
      if(peek()==="if"){
        take();
        const l=operand(false);
        if(!["==","!=","<","<=",">",">="].includes(peek())) err("Expected a code comparison, such as <=.");
        const op=take(), r=operand(false), yes=body(depth+1);
        expect("else"); const no=body(depth+1);
        get=(a,b)=>yesNo(l(a,b),op,r(a,b))?yes(a,b):no(a,b);
      } else get=operand(false);
      expect("}");
      return get;
    }
    const run=body(0);
    if(peek()!==undefined) err("Unexpected trailing text. Supply exactly one function.");
    const domain=(a,b)=>pre.every(c=>c.mask(a,b)===all);
    return {fn,params:[x,y],run,domain,clauses,pre};
  }
  function ranges(m) {
    const out=[];
    for(let i=0;i<256;i++) if(m & bit[i]) {
      let j=i;
      while(j<255 && (m & bit[j+1])) j++;
      out.push([i,j]); i=j;
    }
    return out;
  }
  function maskAt(p,a,b) {
    if (!p.domain(a,b)) return null;
    let mask=all;
    for(const c of p.clauses) mask &= c.mask(a,b);
    return mask;
  }
  function inspect(p,a,b) {
    if(![a,b].every(i=>Number.isInteger(i)&&i>=0&&i<=255)) throw Error("Inputs must be integers from 0 to 255.");
    const mask=maskAt(p,a,b);
    if(mask===null) return {args:[a,b],excluded:true};
    const returned=p.run(a,b);
    const failed=p.clauses.filter(c=>!(bit[returned]&c.mask(a,b))).map(c=>c.label);
    return {args:[a,b],returned,permitted:ranges(mask),failed};
  }
  function sweep(p,base) {
    if(base && (p.fn!==base.fn || p.params.join()!==base.params.join())) throw Error("Baseline function and parameter names must match in order.");
    const grid=new Uint8Array(65536), witnesses={};
    const rows=p.clauses.map(c=>({name:c.label,violations:0,active:0}));
    let inputs=0, ambiguous=0, impossible=0, violations=0, changed=0;
    for(let a=0;a<256;a++) for(let b=0;b<256;b++) {
      const i=(a<<8)+b, included=p.domain(a,b);
      let m=included?all:null;
      if(included) {
        inputs++;
        const actual=bit[p.run(a,b)];
        for(let j=0;j<p.clauses.length;j++){
          const c=p.clauses[j], clause=c.mask(a,b);
          m &= clause;
          if(!c.guard || c.guard(a,b)!==0n) rows[j].active++;
          if(!(clause&actual)) rows[j].violations++;
        }
        if(m===0n) {impossible++; grid[i]=3; witnesses.impossible??=inspect(p,a,b);}
        else if((m & (m-1n))!==0n) {ambiguous++;grid[i]=2;witnesses.ambiguous??=inspect(p,a,b);}
        else grid[i]=1;
        if(!(m & actual)) {violations++;if(m!==0n)grid[i]=4;witnesses.violation??=inspect(p,a,b);}
      } else witnesses.excluded??=inspect(p,a,b);
      if(base && maskAt(base,a,b)!==m){
        changed++;
        witnesses.changed??={before:inspect(base,a,b),after:inspect(p,a,b)};
      }
    }
    const issues=[];
    if(!inputs) issues.push("empty-domain");
    if(impossible) issues.push("contradiction");
    if(violations) issues.push("code-violation");
    if(ambiguous) issues.push("multiple-outputs");
    if(changed) issues.push("policy-change");
    const summary={engine:"Guarantee Lab 0.1",scope:"local two-u8 model",nativeProof:"not-run",
      function:p.fn,parameters:p.params,inputs,excluded:65536-inputs,triples:inputs*256,
      unique:inputs-ambiguous-impossible,ambiguous,impossible,violations,changed:base?changed:null,
      clauses:rows,witnesses,issues,pass:issues.length===0};
    return {summary,grid,inspect:(a,b)=>inspect(p,a,b)};
  }
  function analyze(source,baseline=null) {
    const p=parse(source), base=baseline===null?null:parse(baseline);
    if(base && !sweep(base,null).summary.pass) throw Error("A baseline must pass the deterministic policy check by itself.");
    return sweep(p,base);
  }
  return {analyze,parse,inspect};
})();
if (typeof module!=="undefined" && module.exports) module.exports=Guarantee;
