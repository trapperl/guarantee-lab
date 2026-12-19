"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const os=require("node:os");
const {spawnSync}=require("node:child_process");
const {generate}=require("../v12/generate");
const {digest}=require("./propose");
const {run}=require("./cli");

const source="fn choose(a: u8, b: u8) -> u8\n    ensures either { (result ≡ a) ⊎ (result ≡ b) }\n{ if a < b { a } else { b } }\n";
function fixture(t){
  const dir=fs.mkdtempSync(path.join(fs.existsSync(os.tmpdir())?os.tmpdir():__dirname,"v13-cli-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const file=path.join(dir,"choose.rt");
  fs.writeFileSync(file,source);
  function write(name,data){
    const dest=path.join(dir,name+".json");
    fs.writeFileSync(dest,JSON.stringify(data));
    return dest;
  }
  const {planId,mutants}=generate(source,"choose");
  const receipt={planId,probes:[
    {input:"[4,9]",original:"4",policy:{allowed:["4","9"],source:"either"}},
    {input:"[7,7]",original:"7",policy:{expected:"7",source:"either"}}
  ],runs:mutants.map(({id,sha256,before,start})=>({id,sha256,status:"executed",
    // Replacing either operand of the comparison or its true branch selects 9.
    outputs:[before==="a"||start===source.indexOf("b { a }")?"9":"4","7"]}))};
  function load(value=receipt,pin=digest(value)){
    return run(["import",file,"choose",write("receipt",value),pin]);
  }
  function review(data){
    const args=[write("evidence",data),digest(data)];
    const plan=run(["propose",...args]);
    const reviews=["rules","usage"].map((role,i)=>{
      const {promptSha256}=run(["brief",...args,role]);
      return {role,agent:"agent"+i,promptSha256,findings:[{key:"min",implementation:"pick smaller",
        args:i?[6,1]:[2,8],output:i?1:2,reason:"The implementation returns the smaller input."}]};
    });
    const pair={planId:plan.planId,reviews};
    args.push(write("pair",pair));
    return {plan,pair,args,preview:["preview",...args,file,"min"]};
  }
  return {dir,file,receipt,load,review,write};
}

test("import preserves scalar observations and cannot infer caller intent",t=>{
  const {load,receipt,review}=fixture(t);
  const result=load(),data=result.evidence;
  assert.equal(result.status,"imported");
  assert.equal(result.evidenceSha256,digest(data));
  assert.equal(data.subject.kind,"choice");
  assert.equal(data.subject.intent,"unknown");
  assert.deepEqual(data.rows,[{args:[4,9],original:4},{args:[7,7],original:7}]);
  assert.deepEqual(data.variants,receipt.runs.map(r=>({id:"m"+r.id,outputs:r.outputs.map(Number)})));
  const {plan,args,preview}=review(data);
  assert.deepEqual(plan.proposals.map(p=>p.key),["min"]);
  assert.ok(plan.proposals[0].excludes.some(e=>e.original===4&&e.output===9));
  assert.equal(run(["assess",...args]).results[0].status,"intent-unresolved");
  assert.throws(()=>run(preview),/Not a surviving candidate/);
});

test("import rejects stale, incomplete, malformed and inconsistent receipts",t=>{
  const {load,receipt}=fixture(t);
  const pin=digest(receipt);
  for(const [change,reason] of [
    [r=>r.runs[0].sha256=digest("other"),/sha256/],
    [r=>r.runs.pop(),/Missing run/],
    [r=>Object.assign(r.runs[0],{status:"timeout",outputs:[]}),/complete/],
    [r=>r.probes[0].policy=null,/Missing policy/],
    [r=>r.probes[0].original="3",/conflicting baseline/],
    [r=>r.probes[0].policy.allowed=["4","8"],/policy differs/],
    [r=>r.probes[0].input="[4,256]",/domain/],
    [r=>r.runs[0].outputs[0]="09",/encoding/]
  ]){
    const changed=structuredClone(receipt);
    change(changed);
    assert.throws(()=>load(changed),reason);
  }
  receipt.runs[0].outputs[0]="4";
  assert.throws(()=>load(receipt,pin),/pin mismatch/);
  receipt.probes[0].policy={expected:"4",source:"exact"};
  assert.equal(load().status,"abstain");
});

test("a pinned caller requirement permits only an additive preview on the reviewed source",t=>{
  const {file,dir,load,review,write}=fixture(t);
  const {evidence}=load();
  Object.assign(evidence.subject,{intent:"min",requirement:"Return the smaller input."});
  const {plan,pair,args,preview}=review(evidence);
  const report=run(["assess",...args]);
  assert.equal(report.results[0].status,"candidate");
  assert.equal(report.autoApply,false);
  assert.equal(report.releaseAuthorized,false);
  const result=spawnSync(process.execPath,[require.resolve("./cli"),...preview],{cwd:dir,encoding:"utf8"});
  assert.equal(result.status,0,result.stderr);
  const clause=plan.proposals[0].ensures;
  assert.match(clause,/^ensures gl_min /);
  assert.equal(result.stdout,source.replace("{ if", "    "+clause+"\n{ if"));
  assert.equal(fs.readFileSync(file,"utf8"),source);
  assert.throws(()=>run([...preview.slice(0,-1),"max"]),/Not a surviving candidate/);
  fs.writeFileSync(file,source+"\n");
  assert.throws(()=>run(preview),/Stale original source/);
  write("pair",{...pair,planId:digest("other")});
  assert.throws(()=>run(preview),/another plan/);
  evidence.subject.intent="any";
  write("evidence",evidence);
  assert.throws(()=>run(preview),/pin mismatch/);
});
