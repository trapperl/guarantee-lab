"use strict";
const {validate,check,accepts}=require("../v15/brief");
const {edit}=require("../v14/edit");
const {controls}=require("./checks");

// A test of the evidence gate, never a proposed change to a project.
// Eligibility is decided on the original packet, before scoring any edit.
// No trial identifiers, answer key or reviewer output enter selection.
function mutations(packet,pin){
  check(validate(packet)===pin,"Packet pin mismatch");
  const {checks}=controls(packet),[q]=packet.questions;
  const mutations=[],skipped=[];
  for(const [i,source] of packet.sources.entries()){
    const r=checks[i],value=r.values[0];
    const skip=reason=>skipped.push({source:source.id,reason});
    if(r.state!=="asserts"){skip("No concrete reading");continue;}
    const other=checks.find(t=>t.source!==source.id&&t.state==="asserts"&&t.values[0]===value);
    if(!other){skip("No corroborating excerpt");continue;}
    // Only a unique, whole literal can be edited. No partial numeric or
    // identifier substitutions and no ambiguity about the selected site.
    const tokens=source.text.match(/-?\d+|[A-Za-z_]\w*/g)??[];
    if(!tokens.includes(value)||source.text.split(value).length!==2){
      skip("No unique verbatim literal");continue;
    }
    const next=q.format==="decimal"?(BigInt(value)+1n).toString():
      q.format.find(v=>v!==value&&(/^-?\d+$/.test(value)?/^-?\d+$/:/^[A-Za-z_]\w*$/).test(v));
    if(!accepts(q,next)){skip("No alternative literal");continue;}
    const change={source:source.id,before:value,after:next};
    mutations.push({change,...edit(packet,pin,change)});
  }
  return {basePacketId:pin,mutations,skipped};
}
module.exports={mutations};

if(require.main===module){
  try{
    const args=process.argv.slice(2);
    check(args.length===2,"Expected PACKET PIN");
    const {readRecord}=require("../v10/pair");
    require("../v14/cli").print(mutations(readRecord(args[0]),args[1]));
  }catch(e){
    console.error(e instanceof SyntaxError?"Invalid JSON input":e.message.slice(0,280));
    process.exitCode=2;
  }
}
