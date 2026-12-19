"use strict";
const {isDeepStrictEqual}=require("node:util");
const {validate,check}=require("../brief");
const originals=require("./originals.json");

// Trusted trial adapter. Parse the relevant parts of a reviewed fixture
// and require the surrounding text to stay fixed. Unknown syntax is never
// automatically interpreted as the absence of a constraint.
const fact=(value,reason)=>({state:"asserts",values:[String(value)],reason});
const other=(state,reason)=>({state,values:[],reason});
const relay=reason=>other("forwards",reason);
const silent=reason=>other("silent",reason);
const uncertain=reason=>other("uncertain",reason);
function field(regex,src,base){
  const m=regex.exec(src),orig=regex.exec(base);
  if(!m||!orig||src.replace(regex,"#")!==base.replace(regex,"#"))return null;
  return m;
}

function join(id,{D1,C1,T1},base){
  const cap=id==="capacity";
  const rule=field(/A full set rejects a new task with ([^\n]+)/,D1,base.D1);
  const use=field(/JoinSet::new\(\);(?:\n    assert_eq!\(tasks\.capacity\(\), (\d+)\);)?/,C1,base.C1);
  if(!rule||!use||T1!==base.T1)return;
  const code=/^`(-\d+)`\.(?: A full set must return exactly `(-\d+)` on the same spawn\.)?$/.exec(rule[1]);
  const choice=/^either `-\d+` or `-\d+` at the driver's discretion\.$/.test(rule[1]);
  if(!code&&!choice)return;
  const doc=cap?fact(/owns up to (\d+) tasks/.exec(D1)[1],"Read the maximum ownership bound."):
    choice?uncertain("The driver can select either code."):
    code[2]&&code[1]!==code[2]?{state:"conflict",values:code.slice(1),reason:"The two mandatory codes differ."}:
    fact(code[1],"Read the mandatory full-set rejection code.");
  const caller=cap?(use[1]?fact(use[1],"The caller asserts capacity directly."):
    silent("Two spawns do not fix the maximum.")):relay("Both error branches propagate e without fixing its value.");
  const test=cap?fact(/while i < (\d+)/.exec(T1)[1],"The loop fills the set, then len must equal capacity."):
    fact(/Err\((-\d+)\) =>/.exec(T1)[1],"Read the required failure after the loop.");
  return {D1:doc,C1:caller,T1:test};
}

function bytes(id,{D1,C1,T1},base){
  const cancel=field(/returns `-61`\.( Cancellation can consume or send a prefix\.)?/,D1,base.D1);
  const assertion=field(/capture\.data\[2\] != (\d+)/,T1,base.T1);
  if(!cancel||!assertion||C1!==base.C1)return;
  if(id==="cancel")return {
    D1:cancel[1]?uncertain("A prefix is permitted without a fixed length."):silent("No cancellation rule."),
    C1:silent("The conversion has no cancellation observation."),
    T1:silent("The capture only tests completed writes.")
  };
  if(!D1.includes("for little-endian.")||!C1.includes("write_u32_le(value.to_bits())"))return;
  const word=Number(/capture\.write_u32_le\((0x[0-9a-f]+)\)/.exec(T1)[1]);
  return {D1:fact(word&255,"The low byte comes first in little-endian order."),
    C1:relay("Forwards a bit pattern to the method without inspecting the output."),
    T1:fact(assertion[1],"Index 2 is the first byte after the preceding i16.")};
}

function literal(id,{D1,C1,T1},base){
  const row=field(/\| `255`, .+$/,D1,base.D1);
  if(!row||C1!==base.C1||T1!==base.T1)return;
  const accept=row[0].includes("in binary, octal, decimal or hexadecimal.");
  const reject=row[0].includes("in octal, decimal or hexadecimal. A binary argument must be rejected.");
  if(accept===reject||!C1.includes("Constant::Number(number(first)?)")||
     !T1.includes("These must not error")||!T1.includes("below!(a_"+id+","))return;
  // Do not silently swallow a second, unrecognized clause in the table row.
  if(row[0].replace(", `0b11111111`","").replace("in binary, ","in ")
    .replace(" A binary argument must be rejected.","")!==
    base.D1.split("\n").at(-1).replace(", `0b11111111`","").replace("in binary, ","in "))return;
  return {D1:fact(id==="binary"&&reject?"reject":"accept","Read the stated policy for this radix."),
    C1:relay("The caller delegates acceptance to number and propagates failure."),
    T1:fact("accept","The selected literal is in the group that must not emit a diagnostic.")};
}

function ring(id,{D1,C1,T1},base){
  const call=field(/TryRecvError::Lagged\((\w+)\)\) => Poll::Ready\(Err\(RecvError::Lagged\((\w+)\)\)\)/,C1,base.C1);
  if(!call||D1!==base.D1||T1!==base.T1||!D1.includes("oldest retained value"))return;
  const cap=Number(/Storage::<u32, (\d+)>/.exec(T1)[1]),sent=Number(/while i < (\d+)/.exec(T1)[1]);
  if(id==="skipped"){
    const fixed=/^\d+$/.test(call[2]);
    if(!fixed&&call[1]!==call[2])return;
    return {D1:fact(sent-cap,"Unconsumed sends beyond capacity are skipped."),
      C1:fixed?fact(call[2],"The wrapper replaces the count with a literal."):relay("The wrapper returns the captured count unchanged."),
      T1:fact(/Err\(RecvError::Lagged\((\d+)\)/.exec(T1)[1],"Read the expected lag report.")};
  }
  return {D1:fact(sent-cap,"The oldest retained item follows the overwritten prefix."),
    C1:silent("The poll wrapper sets no position for the next try_recv."),
    T1:fact(/slow\.try_recv\(\) \{ Ok\((\d+)\)/.exec(T1)[1],"Read the first slow recovery assertion.")};
}

function controls(packet){
  const packetId=validate(packet),checks=[];
  const key=Object.keys(originals).find(k=>originals[k].revision===packet.revision);
  const base=originals[key];
  const metadata=p=>({...p,sources:p.sources.map(({text,...rest})=>rest)});
  check(base&&isDeepStrictEqual(metadata(packet),metadata(base)),"Unsupported trial packet");
  const texts=p=>Object.fromEntries(p.sources.map(s=>[s.id,s.text]));
  for(const {id} of packet.questions){
    const parsed=({10:join,16:bytes,117:literal,ring})[key](id,texts(packet),texts(base));
    for(const {id:source} of packet.sources)checks.push({id,source,...(parsed?.[source]??
      other("unknown","Unrecognized trial evidence. Recheck the source manually."))});
  }
  return {packetId,checks};
}
module.exports={controls};
