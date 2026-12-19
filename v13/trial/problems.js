"use strict";
const assert=require("node:assert/strict");
const v12=require("../../v12/trial/replay");
const projects=require("../../v12/trial/projects.json");
const plans=require("../../v12/trial/plans.json");
const obs=require("../../v12/trial/observations.json"),proofs=require("../../v12/trial/proofs.json");
const diagnostics=require("./diagnostics.json"),messages=require("./messages.json");
const {evaluateOutput,digest,propose}=require("../propose");

function search(){
  const p=projects.find(p=>p.id==="search"),plan=plans.search;
  const {receipt}=v12.packet(p,plan,obs.records,proofs.records);
  assert.equal(digest(receipt),require("../../v12/trial/pins.json").receipts.search);
  const decode=s=>s==="None"?null:Number(s.match(/^Some\((\d+)\)$/)[1]);
  const subject={kind:"search",name:"find",params:["items","key"],sourceSha256:plan.sourceSha256,
    requirement:"Return any position containing the key, or None if absent. Unsorted slices and repeated keys are legal. The public documentation promises a position.",intent:"any"};
  const rows=receipt.probes.map(({input,original})=>({args:JSON.parse(input),original:decode(original)}));
  const variants=receipt.runs.map(({outputs},i)=>({id:i===0?"adjacent":"inverted",outputs:outputs.map(decode)}));
  for(const [i,row] of rows.entries())for(const o of [row.original,...variants.map(v=>v.outputs[i])]){
    const allowed=receipt.probes[i].policy.allowed;
    assert.equal(evaluateOutput(subject,row.args,o).valid,allowed.includes(o===null?"None":"Some("+o+")"));
  }
  return {subject,rows,variants};
}
function ring(){
  const subject={kind:"ring",name:"position",params:["next","unread","capacity"],
    sourceSha256:require("./ring.json").sha256,
    requirement:"Given next < capacity and 0 < unread ≤ capacity, return an index below capacity. The consumer reads the oldest unread slot and decrements unread. The slots immediately precede the next write position, wrapping at capacity.",intent:"fifo"};
  // Independent finite transcription of the three proof targets. Check this
  // against the actual native artifacts and the cursor walk during replay.
  const rows=[],equivalent=[],cursor=[];
  for(let c=1;c<=8;c++)for(let x=0;x<c;x++)for(let y=1;y<=c;y++){
    rows.push({args:[x,y,c],original:x>=y?x-y:c-(y-x)});
    equivalent.push(x<y?x+(c-y):x-y);
    cursor.push(x);
  }
  return {subject,rows,variants:[{id:"equivalent",outputs:equivalent},{id:"cursor",outputs:cursor}]};
}
function json(){
  const subject={kind:"json",name:"json_build_error",params:["text"],sourceSha256:require("./render.json").sha256,
    requirement:"Return a single valid version 1 JSON document for a build error. Preserve all decoded fields of the reference document and exact message text. The PR documents no field ordering or escaping style. This is our semantic interpretation of the public diagnostic format.",intent:"any"};
  const [base,...others]=diagnostics.records;
  assert.equal(base.id,"original");
  assert.equal(base.outputs.length,messages.length);
  const rows=messages.map((x,i)=>({args:[x],original:base.outputs[i]}));
  const variants=others.map(({id,outputs})=>({id,outputs}));
  return {subject,rows,variants};
}
function problems(){return [search(),ring(),json()];}
function buildPlans(){
  return problems().map(data=>propose(data,digest(data)));
}
module.exports={problems,buildPlans};
