"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),os=require("node:os");
const {spawnSync}=require("node:child_process");
const {compare}=require("./review");
const {openSession}=require("./mcp");
const {createDispatcher}=require("../v03/mcp");
const {brief,roles,phases,checkPair,readRecord}=require("./pair");
const base=path.join(__dirname,"examples/base"),head=path.join(__dirname,"examples/head");
const example=path.join(__dirname,"examples/pair.json");

function snapshots(t,left,right) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"gl-pair-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return [left,right].map((data,i)=>{
    const folder=path.join(dir,String(i));
    fs.mkdirSync(folder);
    for(const [file,source] of Object.entries(data)) fs.writeFileSync(path.join(folder,file),source);
    return folder;
  });
}
const pick="#[total] pub fn pick(x:u8)->u8 ";
test("a change under the same promise produces a runnable witness, never clearance",()=>{
  const {report:r,detail}=compare(base,head);
  assert.equal(r.releaseAuthorized,false);
  assert.equal(r.nativeProof,"not-run");
  assert.equal(r.coverage.witnesses,1);
  const [c]=r.changes;
  assert.deepEqual(c.different,["body"]);
  assert.deepEqual(c.model.witness,{args:[0,1],base:0,head:1,baseAllowed:true,headAllowed:true});
  assert.equal(detail(c.id).sourceData.base[0].name,"choose");
  assert.throws(()=>detail("../file"));
  assert.notEqual(compare(head,base).report.reviewId,r.reviewId);
  assert.equal(compare(base,base).report.nextAction,"no_source_delta");
});
test("contract edits and removed or added source remain visible even with identical returns",t=>{
  const roots=snapshots(t,{"a.rt":pick+"ensures { result ≡ x } { x }","b.rt":pick+"{ x }"},
    {"a.rt":pick+"{ x }","c.rt":pick+"{ x }"});
  const {report:r}=compare(...roots);
  assert.deepEqual(r.changes.map(c=>c.status),["modified","removed","added"]);
  assert.deepEqual(r.changes[0].different,["contract"]);
  assert.equal(r.changes[0].model.status,"equal");
  assert.ok(r.changes[0].actions.includes("compare_promises"));
  assert.equal(r.incomplete,true);
});
test("do not pair ambiguous names or lose file-only edits",t=>{
  const roots=snapshots(t,{"x.rt":pick+"{ x }","y.rt":"const N:u8=2;"},
    {"x.rt":pick+"{ 1 }\n"+pick+"{ 2 }","y.rt":"const N:u8=1;"});
  const r=compare(...roots).report;
  assert.equal(r.changes[0].status,"ambiguous");
  assert.equal(r.coverage.filesWithoutItemDelta,1);
  assert.equal(r.coverage.modeled,0);
  assert.equal(r.incomplete,true);
});
test("warnings block modeling and a pair, even if a different file is clean",t=>{
  const roots=snapshots(t,{"x.rt":pick+"{ x }"},{"x.rt":pick+"{ 1 }"});
  fs.symlinkSync("x.rt",path.join(roots[1],"alias.rt"));
  const r=compare(...roots).report;
  assert.equal(r.nextAction,"repair_inventory");
  assert.equal(r.coverage.modeled,0);
  assert.throws(()=>checkPair(r,readRecord(example)),/inventory/);
});
test("actual example passes intake only and always requires independent replay",()=>{
  const r=compare(base,head).report,record=readRecord(example);
  const result=checkPair(r,record);
  assert.equal(result.nextAction,"replay_both_and_controls");
  assert.equal(result.queue.length,2);
  assert.equal(result.releaseAuthorized,false);
  record.reviewers[1].predict.category="unknown";
  assert.equal(checkPair(r,record).nextAction,"resolve_by_replay");
  record.reviewers[1].predict={...record.reviewers[0].predict,head:"42"};
  assert.equal(checkPair(r,record).nextAction,"resolve_by_replay");
});
test("reject role reuse, stale bindings, votes, missing work and recycled challenges",()=>{
  const r=compare(base,head).report;
  for(const mutate of [
    (a,b,x)=>x.reviewers.pop(), (a,b)=>b.agent=a.agent.toUpperCase(),
    (a,b)=>b.role=a.role, (a,b)=>b.promptDigests=a.promptDigests,
    (a,b)=>b.draft.probe=a.draft.probe+" ", (a,b)=>a.approve=true,
    (a,b)=>b.challenge.probe=a.challenge.probe, (a,b)=>a.challenge.probe=b.predict.probe,
    (a,b)=>delete a.predict.limitation, (a,b,x)=>x.baseSnapshot=r.snapshots.head,
    (a,b,x)=>x.reviewId="x",(a,b)=>b.challenge.challenge="  "
  ]) {
    const x=readRecord(example);
    mutate(...x.reviewers,x);
    assert.throws(()=>checkPair(r,x));
  }
  assert.equal(new Set(roles.flatMap(role=>phases.map(p=>brief(role,p).sha256))).size,6);
});
test("draft transport cannot see the head or change phase, predictions cannot see checker answers",t=>{
  const [a,b]=snapshots(t,{"x.rt":pick+"{ x }"},{"x.rt":pick+"{ 97 }"});
  assert.throws(()=>openSession("usage","draft",a,b));
  assert.throws(()=>openSession("judge","draft",a));
  const draft=openSession("usage","draft",a), pair=openSession("contract","predict",a,b);
  assert.deepEqual(Object.keys(draft.call("review_brief",{}).snapshots),["base"]);
  assert.throws(()=>draft.call("list_changes",{}));
  assert.throws(()=>draft.call("list_items",{root:b}));
  assert.throws(()=>draft.call("list_items",{offset:-1}));
  assert.throws(()=>draft.call("list_items",{limit:51}));
  const id=pair.call("list_items",{offset:1,limit:1}).items[0].id;
  assert.throws(()=>draft.call("read_item",{id}));
  assert.throws(()=>pair.call("read_item",{id:"../../secret"}));
  fs.writeFileSync(path.join(b,"x.rt"),"edited");
  assert.match(pair.call("read_item",{id}).sourceData,/97/);
  const [change]=pair.call("list_changes",{}).items;
  assert.equal(change.model,undefined);
  assert.equal(pair.call("review_brief",{}).releaseAuthorized,false);
  const dispatch=createDispatcher(draft);
  const send=(method,params,id)=>dispatch({jsonrpc:"2.0",id,method,params});
  assert.equal(send("initialize",{clientInfo:{name:"test",version:"1"},capabilities:{},protocolVersion:"2025-06-18"},1).result.serverInfo.version,"0.10.0");
  send("notifications/initialized",{});
  assert.equal(send("tools/list",{},2).result.tools.length,4);
});
test("a modeled change cannot hide a changed constant in the same file",t=>{
  const roots=snapshots(t,{"x.rt":"const N:u8=1;"+pick+"{ x }"},{"x.rt":"const N:u8=2;"+pick+"{ 2 }"});
  const r=compare(...roots).report;
  assert.equal(r.coverage.modeled,1);
  assert.equal(r.coverage.contextChanges,1);
  assert.equal(r.incomplete,true);
  const session=openSession("usage","predict",...roots);
  const file=session.call("list_files",{}).items[1];
  assert.equal(file.contextChanged,true);
  assert.match(session.call("read_item",{id:file.id}).sourceData,/const N:u8=2/);
});
test("unsupported comparisons count against the check budget",t=>{
  const source=n=>Array.from({length:501},(_,i)=>"fn f"+i+"() -> u8 { "+n+" }").join("\n");
  const roots=snapshots(t,{"x.rt":source(0)},{"x.rt":source(1)});
  const r=compare(...roots).report;
  assert.equal(r.coverage.modeled,0);
  assert.match(r.changes.at(-1).model.reason,/budget/);
});
test("CLI has distinct source-delta, unchanged and invalid outcomes",()=>{
  const run=(...args)=>spawnSync(process.execPath,[path.join(__dirname,"review.js"),...args],{encoding:"utf8"});
  const trial=run(base,head,"--pair",example,"--json");
  assert.equal(trial.status,1);
  assert.equal(JSON.parse(trial.stdout).nextAction,"replay_both_and_controls");
  assert.equal(run(head,base,"--pair",example).status,2);
  assert.equal(run(head,head).status,0);
  assert.equal(run(base,head,"--approve").status,2);
});
