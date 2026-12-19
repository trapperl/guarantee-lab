"use strict";

// The reader sees only a source family and a complete, scoped excerpt.
// It never sees the question, answer choices, project or reviewers.
const unknown=reason=>({state:"unknown",values:[],reason});
const fact=(s,reason)=>({state:"asserts",values:[s],reason});
const relay=reason=>({state:"forwards",values:[],reason});
const open=reason=>({state:"uncertain",values:[],reason});
const unsupported=()=>unknown("Outside the recognized statement grammar.");
const wordNumbers=new Map([["zero","0"],["one","1"],["two","2"],["three","3"],["four","4"],
  ["five","5"],["six","6"],["seven","7"],["eight","8"],["nine","9"],["ten","10"]]);

// Keep decimal digits as strings. In particular there is no Number round trip.
function atom(raw,prose=false){
  const s=raw.trim();
  if(prose&&wordNumbers.has(s.toLowerCase()))return wordNumbers.get(s.toLowerCase());
  if(prose&&/^(?:a )?NUL(?: terminator| byte)?$/.test(s))return "0";
  if(/^-?(?:0|[1-9]\d{0,77})$/.test(s)&&s!=="-0")return s;
  if(/^0x[0-9a-fA-F]{1,64}$/.test(s))return String(BigInt(s));
  if(/^(true|false)$/.test(s))return s;
  const variant=/^(?:[A-Z]\w*::)*([A-Z]\w*)$/.exec(s);
  return variant?.[1]??null;
}

// A call expression is opaque. This accepts a small set of expression
// shapes and rejects control flow, assignments, macros and extra statements.
function expression(s){
  if(!/^[a-zA-Z_]\w*(?:\.[a-zA-Z_]\w*)*(?:\([\w.&,: ()\[\]]*\)(?:\.await)?)?$/.test(s)||
     /\b(?:if|else|match|return|while|loop|break|unsafe|as|let)\b|&&|\.\.|\)\s*\.(?!await$)/.test(s))return false;
  const stack=[];
  for(const c of s){
    if(c==="("||c==="[")stack.push(c==="("?")":"]");
    if((c===")"||c==="]")&&stack.pop()!==c)return false;
    if(c===","&&!stack.length)return false;
  }
  return !stack.length;
}
function docs(text){
  const s=text.replace(/^\s*\/\/[!/]?\s?/gm,"").trim().replace(/\s+/g," ").replace(/`/g,"");
  // Do not extract an affirmative claim out of a negative or modal clause.
  if(/\b(?:never|not|no|cannot|without|except|unless|instead|formerly|previously|was|used to|is false|untrue|incorrect|wrong|n't)\b|[?!'’]/i.test(s))return unsupported();
  if(/\b(?:may|might|can|could|should|either|occasionally|typically|sometimes|usually|possibly|optionally|discretion)\b/i.test(s))
    return open("The clause contains explicit possibility or discretion.");
  const verb=/\b(?:returns?|yields?|reports?|exits?|gives?|produces?|fails? with)\b/ig;
  const hits=[...s.matchAll(verb)];
  if(hits.length!==1||/[;.]\s+[A-Z]/.test(s))return unsupported();
  const prefix=s.slice(0,hits[0].index),tail=s.slice(hits[0].index+hits[0][0].length).trim().replace(/[.]$/,"");
  if(prefix.trim()&&!/^(?:(?:the|an?) )?[a-z_]\w*(?:\(\))?(?: (?:at|on|for|when) [\w ]+)?$/i.test(prefix.trim()))return unsupported();
  if(/[\n;!?=]/.test(tail))return unsupported();
  const terms=tail.split(/\s+as\s+/i);
  if(terms.length>2||terms.length===2&&(!/^reports?$/i.test(hits[0][0])||
     /[\d:]/.test(terms[0])||/\b(?:and|or)\b/i.test(terms[0])))return unsupported();
  const answer=terms.at(-1);
  const value=atom(answer,true);
  if(value!==null)return fact(value,"Read the explicit result after “"+hits[0][0]+"”.");
  if(/\s+or\s+/i.test(answer)&&answer.split(/\s+or\s+/i).every(x=>atom(x,true)!==null))
    return open("The clause lists alternative results.");
  return unsupported();
}
function output(raw,rule){
  // A named error pattern constrains the error code, not a success value.
  const wrap=/^(Err|Ok|Some)\(([^()]*)\)$/.exec(raw);
  const value=atom(wrap?wrap[2]:raw);
  if(value===null)return unsupported();
  const result=fact(value,rule+(wrap?" Extract the "+wrap[1]+" payload.":""));
  if(wrap)result.carrier=wrap[1];
  return result;
}
function assertion(s){
  let m=/^assert_eq!\(([^"{};]+),\s*((?:(?:Some|Ok|Err)\()?[\w:\-]+\)?)(?:,\s*"(?:[^"\\]|\\.)*")?,?\);$/.exec(s);
  if(m&&expression(m[1]))return output(m[2],"Read the right side of assert_eq!.");
  m=/^assert!\(([^;{}=]+?)\s*==\s*([\w:()\-]+)\);$/.exec(s);
  if(m&&expression(m[1]))return output(m[2],"Read the required equality.");
  m=/^match\s+([^{}]+?)\s*\{\s*((?:Err|Ok|Some)\([^()]+\)|None)\s*=>\s*\{\s*\},\s*_\s*=>\s*return\s+[1-9]\d*\s*,?\s*\}$/.exec(s);
  if(m&&expression(m[1]))return output(m[2],"Only this pattern avoids the failing return.");
  m=/^if\s+([^{}]+?)\s*\{\s*return\s+[1-9]\d*;\s*\}$/.exec(s);
  if(m){
    const parts=m[1].split("||").map(part=>/^([^!=]+?)\s*!=\s*([\w:()\-]+)$/.exec(part.trim()));
    if(parts.every(p=>p&&expression(p[1])&&p[2]===parts[0][2]))
      return output(parts[0][2],"Any mismatch triggers the failing return.");
  }
  return null;
}
function code(kind,s){
  if(/[\r\n]/.test(s))return unsupported();
  const asserted=assertion(s);
  if(asserted)return asserted;
  if(kind!=="caller")return unsupported();
  let m=/^if let (Err|Ok|Some)\(([a-z]\w*)\) = (.+?) \{ return \1\(([\w:\-]+)\); \}$/.exec(s);
  if(m&&expression(m[3])){
    if(!/^(true|false)$/.test(m[2])&&m[2]===m[4])
      return relay("The returned binding is the one captured by the pattern.");
    return output(m[1]+"("+m[4]+")","Read the selected branch's return.");
  }
  m=/^(Err|Ok|Some)\(([\w:]+)\)\s*=>\s*((?:Err|Ok|Some)\([\w:\-]+\)),?$/.exec(s);
  if(m){
    if(/^[a-z]\w*$/.test(m[2])&&!/^(true|false)$/.test(m[2])&&m[3]===m[1]+"("+m[2]+")")
      return relay("The match arm passes its binding through unchanged.");
    return output(m[3],"Read the output of the selected match arm.");
  }
  m=/^return\s+([^;]+);$/.exec(s);
  if(m){
    const v=output(m[1],"Read the literal return.");
    if(v.state!=="unknown")return v;
    if(/^(?:[a-z_]\w*\.)*[a-z_]\w*\((?:&?[a-z_]\w*)?\)(?:\.await)?$/.test(m[1])&&
       !/\b(?:true|false)\b/.test(m[1]))
      return relay("The call result is returned directly without fixing the answer.");
  }
  return unsupported();
}
function extract(kind,text){
  if(typeof text!=="string"||!text.trim()||text.length>1024||
     /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/.test(text))
    return unsupported();
  if(kind==="docs")return docs(text);
  if(kind==="caller"||kind==="test")return code(kind,text.trim());
  return unsupported();
}
module.exports={extract};
