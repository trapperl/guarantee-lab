"use strict";

// Greedy coverage over measured observations, with deterministic tie breaks.
// Only independently specified policy violations become regression checks.
// A choice between valid answers remains a question for the caller.
function checks(report) {
  const byInput=new Map(),todo=new Set(),questions=[];
  for(const r of report.results){
    let question;
    for(const o of r.observations){
      if(o.outcome==="policy-violation"){
        if(!byInput.has(o.input)) byInput.set(o.input,{input:o.input,policy:o.policy,ids:[]});
        byInput.get(o.input).ids.push(r.id);
        todo.add(r.id);
      } else if(["permitted-difference","unresolved-difference"].includes(o.outcome)){
        if(!question||o.input.length<question.input.length) question=o;
      }
    }
    if(question) questions.push({id:r.id,...question});
  }
  const candidates=[...byInput.values()].sort((a,b)=>a.input.length-b.input.length);
  const tests=[];
  while(todo.size){
    let best,ids=[];
    for(const row of candidates){
      const next=row.ids.filter(id=>todo.has(id));
      if(next.length>ids.length) { best=row;ids=next; }
    }
    if(!best) throw Error("Missing violation witness");
    tests.push({input:best.input,policy:best.policy,newlyCovered:ids});
    for(const id of ids) todo.delete(id);
  }
  return {tests,questions};
}
module.exports={checks};
