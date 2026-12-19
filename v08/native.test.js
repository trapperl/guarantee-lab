"use strict";
const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {spawnSync} = require("node:child_process");
const {cases, hash} = require("./cases");
const {main, artifacts, judge} = require("./native");
const {check} = require("./check-report");
const saved = require("./results.json");

const programs = cases();
const bad = programs.find(p=>p.name==="gl_invalid").record;
const good = programs.find(p=>p.name==="gl_swap_generated").record;
const marker = {bytes:4,sha256:hash("test")};
const compiled = {rti:marker, rto:marker, contracts:marker};
const complete = {...compiled, theorem:marker, typing:marker};
const failure = {code:1, log:"`swap_changes` has goals that its tactic doesn't prove\ngoal returns, line 10 : invalid_right"};
const ok = {code:0, log:""};

test("a plan cannot assert that any proof ran",()=>{
  const report=main(["plan"]);
  assert.equal(report.status,"not-run");
  assert.equal(report.releaseAuthorized,false);
  assert.equal(report.targets.length,8);
  assert.equal(new Set(report.targets.map(t=>t.name)).size,8);
  assert.ok(report.targets.every(t=>t.native==="not-run"));
  assert.equal(report.targets.filter(t=>t.preview==="match").length,5);
  assert.deepEqual(report.targets.filter(t=>t.expectedNative==="open-goal").map(t=>t.name),["gl_invalid"]);
  assert.equal(report.targets.find(t=>t.name==="gl_gap").extraChoices,5657856);
  assert.equal(report.targets.find(t=>t.name==="gl_agreement").wrongReturn,5657856);
  assert.equal(bad.wrongReturn,65280);
});

test("the pinned inputs include generated rules, hand-written sources and actual proof modules",()=>{
  for (const p of programs) {
    assert.equal(p.record.sha256.source,hash(p.source));
    assert.equal(p.record.sha256.build,hash(p.build));
    assert.equal(p.record.sha256.proof,hash(p.proof));
    assert.match(p.proof,/auto as default_tactic/);
    assert.match(p.build,/proved = True, proves_on_build = True, sliced = False/);
    assert.doesNotMatch(p.build,/unproved|axioms/);
  }
  for (const model of ["overlap","swap"]) {
    const manual=programs.find(p=>p.name==="gl_"+model).record;
    const generated=programs.find(p=>p.name==="gl_"+model+"_generated").record;
    assert.equal(hash(fs.readFileSync(path.join(__dirname,"generated",model+".rt"))),generated.sha256.source);
    assert.equal(manual.sha256.comparison,generated.sha256.source);
    assert.equal(generated.sha256.comparison,manual.sha256.source);
    assert.notEqual(manual.sha256.source,generated.sha256.source);
  }
});

test("successful exit alone cannot stand in for proof, type checking and compilation",()=>{
  assert.equal(judge(good,ok,complete).native,"proved");
  for (const key of Object.keys(complete)) {
    const outputs={...complete};
    delete outputs[key];
    const r=judge(good,ok,outputs);
    assert.equal(r.native,"missing-evidence");
    assert.equal(r.asExpected,false);
  }
  assert.equal(judge(bad,ok,complete).asExpected,false);
  assert.equal(judge(good,failure,compiled).asExpected,false);
});

test("only the expected open goal can confirm the negative control",()=>{
  assert.equal(judge(bad,failure,compiled).asExpected,true);
  for (const [result, outputs] of [
    [{code:1,log:"cannot download dependency"},compiled],
    [{code:1,log:"compiler error\ngoal returns, line 10"},compiled],
    [{code:1,log:failure.log.replace("swap_changes","unrelated")},compiled],
    [{code:1,log:failure.log.split("\n")[0]},compiled],
    [{code:1,log:failure.log.split("\n").reverse().join("\n")},compiled],
    [{code:1,log:failure.log.replace("\n","\nERROR: another dependency failed\n")},compiled],
    [{...failure,code:37},compiled],
    [failure,{}],[failure,{rti:marker,rto:marker}],[failure,complete]
  ]) assert.equal(judge(bad,result,outputs).asExpected,false);
});

test("skip zero-byte files and symlinked artifacts",t=>{
  const parent=fs.existsSync(os.tmpdir()) ? os.tmpdir() : __dirname;
  const dir=fs.mkdtempSync(path.join(parent,"native-output-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const stem=path.join(dir,"gl");
  fs.writeFileSync(stem+".rti","test");
  fs.writeFileSync(stem+".rto","");
  fs.symlinkSync(stem+".rti",stem+".typing");
  assert.deepEqual(artifacts(stem),{rti:marker});
});

test("missing compiler returns an unassessed report and nonzero exit",()=>{
  const r=spawnSync(process.execPath,["native.js","verify",__dirname],{cwd:__dirname,encoding:"utf8"});
  assert.ifError(r.error);
  assert.equal(r.status,2);
  const report=JSON.parse(r.stdout);
  assert.equal(report.status,"unavailable");
  assert.match(report.reason,/Missing build\/rattle/);
  assert.ok(report.targets.every(t=>t.native==="not-run"));
  assert.equal(report.releaseAuthorized,false);
});

test("the native record matches the current sources, controls and compiler pin",()=>{
  assert.equal(check(saved),8);
  assert.equal(saved.targets.filter(t=>t.native==="proved" && t.preview==="match").length,5);
  assert.deepEqual(saved.targets.filter(t=>t.native==="proved" && t.preview==="block")
    .map(t=>t.name),["gl_gap","gl_agreement"]);
  assert.equal(saved.targets.at(-1).goals.length,2);
});

test("a modified input, missing artifact, duplicate case or wrong goal invalidates the record",()=>{
  for (const change of [
    r=>{r.toolchain.compilerSha256="a".repeat(64);},
    r=>{r.releaseAuthorized=true;},
    r=>{r.targets[0].sha256.source=hash("different");},
    r=>{r.targets[1].outputs.typing.bytes=0;},
    r=>{delete r.targets[2].outputs.theorem;},
    r=>{r.targets[3].preview="match";},
    r=>{r.targets[4]=r.targets[3];},
    r=>{r.targets[5].native="not-run";},
    r=>{r.targets.at(-1).goals.pop();},
    r=>{r.targets.at(-1).goals[0]="goal unrelated, line 10 : irrelevant";},
    r=>{r.targets.pop();}
  ]) {
    const copy=structuredClone(saved);
    change(copy);
    assert.throws(()=>check(copy));
  }
});
