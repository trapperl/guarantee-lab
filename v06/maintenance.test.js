"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const {execFileSync}=require("node:child_process");
const fs=require("node:fs"),path=require("node:path"),os=require("node:os");
const {id}=require("../v05/protocol.js");
const {compare}=require("./changes.js");
const {maintenance}=require("./maintenance.js");
const ledger=require("./lab/ledger.json");

test("protect the reviewer itself and separate changes to submitted products",t=>{
  const cwd=fs.mkdtempSync(path.join(os.tmpdir(),"gl-maintenance-"));
  t.after(()=>fs.rmSync(cwd,{recursive:true,force:true}));
  const dir=path.join(cwd,".git");
  const git=(...args)=>execFileSync("git",["-c","user.name=Test","-c","user.email=test@example.invalid",...args],
    {cwd,encoding:"utf8",env:{PATH:process.env.PATH,GIT_CONFIG_GLOBAL:"/dev/null",GIT_CONFIG_NOSYSTEM:"1"}}).trim();
  function commit(files) {
    for(const file of files) fs.writeFileSync(path.join(cwd,file),file+"\n");
    git("add","--",...files);
    git("commit","-qm","test");
    return git("rev-parse","HEAD");
  }
  git("init","--quiet","--template=");
  fs.mkdirSync(path.join(cwd,"submissions"));
  const base=commit(["gate.js"]),head=commit(["review.js"]);
  const old={...require("./lab/baseline.json"),build:base};
  const next={...require("./lab/revision.json"),build:head};
  const decision={proposer:"writer",reviewer:"other",ledgerId:id(ledger),
    changeId:compare(old,next).changeId,explanations:[]};
  const env={GUARANTEE_BASELINE_ID:id(old),GUARANTEE_CANDIDATE_ID:id(next),
    GUARANTEE_DECISION_ID:id(decision),GUARANTEE_PROPOSER:"writer",GUARANTEE_REVIEWER:"other",
    GUARANTEE_LEDGER_ID:id(ledger)};
  const check=(from,to,settings=env)=>maintenance(dir,from,to,old,next,decision,ledger,settings);
  const report=check(base,head);
  assert.equal(report.status,"review-recorded");
  assert.equal(report.releaseAuthorized,false);
  assert.throws(()=>check(base,head,{}),/pin/);
  const late=commit(["later.js"]);
  assert.throws(()=>check(base,late),/exact base and head/);
  const submission=commit(["submissions/reorder.ts"]);
  assert.throws(()=>check(late,submission),/product check/);
  assert.throws(()=>check(base,submission),/Separate maintenance/);
});

test("only sufficient standing evidence singles out a shared draft",async()=>{
  const audit=await require("./lab/evidence.js").run();
  assert.deepEqual(audit,require("./lab/evidence.json"));
  assert.deepEqual(audit.map(x=>x.remaining),[1,1,10]);
  assert.ok(audit.every(x=>!x.releaseAuthorized));
});
