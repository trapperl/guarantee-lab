"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const {spawnSync}=require("node:child_process");
const path=require("node:path");
const {main,render}=require("./rattle.js");
const {analyze}=require("./analyze.js");
const {read}=require("../v03/cli.js");
const load=name=>read(path.join(__dirname,name));
function cli(...args) {
  const r=spawnSync(process.execPath,["rattle.js",...args],{cwd:__dirname,encoding:"utf8",timeout:30000});
  assert.ifError(r.error);
  return {code:r.status,text:r.stdout,err:r.stderr};
}
const rule="examples/overlap/rules.txt", good="overlap/src/lib.rt", gap="examples/overlap/gap.rt";
const bug="examples/overlap/bug.rt", agreement="examples/overlap/agreement.rt";
const ties=2*256*257*258/6-256;

test("the five-input reference is fixed before reading any candidate",()=>{
  const reads=[];
  const result=main(["check","--against",rule,good],file=>{reads.push(file);return load(file);});
  assert.deepEqual(reads,[rule,good]);
  const [r]=result.results;
  assert.equal(r.inputs,2*(256*257/2)**2);
  assert.equal(r.covered,256**5);
  assert.equal(r.classes,2163);
  assert.equal(r.inScopeClasses,206);
  assert.equal(result.verdict,"match");
  assert.equal(result.releaseAuthorized,false);
  assert.equal(r.nativeProof,"not-run");
  assert.equal(r.addedResults,0);
  assert.throws(()=>main(["check","--against",gap,good],f=>{
    if(f!==gap) assert.fail("opened a candidate without a usable reference");
    return load(f);
  }),/incomplete/);
});

test("a gap in the contract is visible even when the code gets every answer right",()=>{
  const result=analyze(load(gap),load(good));
  assert.equal(result.counts.unconstrained,ties);
  assert.equal(result.counts.violations,0);
  assert.equal(result.counts.wrongReturn,0);
  assert.equal(result.addedResults,ties*255);
  assert.equal(result.verdict,"block");
  const preview=cli("check",gap);
  assert.equal(preview.code,1);
  assert.match(preview.text,/REVIEW.*gap\.rt/);
  assert.match(preview.text,/What should overlaps\(0, 0, 0, 0, 0\) return/);
});

test("a wrong body and a self-consistent wrong contract get different diagnoses",()=>{
  const r=cli("check","--against",rule,bug,agreement,good,"--json");
  assert.equal(r.code,1);
  const {results}=JSON.parse(r.text);
  assert.deepEqual(results.map(x=>x.verdict),["block","block","match"]);
  assert.equal(results[0].counts.violations,ties);
  assert.equal(results[0].counts.extraChoices,0);
  assert.deepEqual(results[0].witnesses.violations.failed,[{label:"strictno",line:7}]);
  assert.equal(results[1].counts.violations,0);
  assert.equal(results[1].counts.wrongReturn,ties);
  assert.equal(analyze(load(agreement)).verdict,"match");
  assert.equal(results[1].addedResults,ties);
});

test("an exact call separates exclusion from a wrong answer",()=>{
  const bad=cli("inspect",bug,"9","11","11","13","0");
  assert.equal(bad.code,1);
  assert.match(bad.text,/returned 1.*expects 0.*line 7.*line 12/);
  const ok=cli("inspect",good,"9","11","11","13","1","--json");
  assert.equal(ok.code,0);
  assert.deepEqual(JSON.parse(ok.text).allowed,[1]);
  const excluded=cli("inspect",good,"9","7","11","13","1");
  assert.equal(excluded.code,1);
  assert.match(excluded.text,/excluded by first \(line 3\)/);
  assert.equal(cli("inspect",good,"9","7","11","13","256").code,2);
});

test("incomplete English and unsupported source fail without losing later results",()=>{
  const incomplete=cli("generate","examples/swap/incomplete.txt","--json");
  assert.equal(incomplete.code,2);
  assert.match(JSON.parse(incomplete.text).reason,/length=1, left=0, right=0/);
  const batch=cli("check",rule,good,"--json");
  assert.equal(batch.code,2);
  assert.deepEqual(JSON.parse(batch.text).results.map(x=>x.verdict),["unassessed","match"]);
  const raw=cli("generate",rule);
  assert.equal(raw.code,0);
  assert.equal(analyze(raw.text,load(good)).verdict,"match");
});

test("empty scope, absent guarantees and stale signatures cannot become matches",()=>{
  const head="#[total] pub fn a(x:u8) -> u8 ";
  const empty=analyze(head+"requires { x < 0 } ensures { result ≡ x } { x }");
  assert.equal(empty.verdict,"block");
  assert.match(render({results:[empty]}),/Every input is excluded/);
  const none=analyze(head+"{ x }");
  assert.equal(none.verdict,"review");
  assert.equal(none.counts.unconstrained,256);
  assert.throws(()=>analyze(load(good),load("swap/src/lib.rt")),/ordered parameters/);
});

test("nested and combined guards flag the same unreachable promise, including in a reference",()=>{
  const head="#[total] pub fn f(x:u8) -> u8 ensures base { result ≡ x } ";
  const good=head+"{ x }";
  for(const guard of ["x < 10 → 20 < x", "(x < 10 × 20 < x)"]) {
    const src=head+"ensures impossible { "+guard+" → result ≡ 0 } { x }";
    const report=analyze(src);
    assert.equal(report.verdict,"review");
    assert.deepEqual(report.emptyClauses,[{label:"impossible",line:1,inputs:0}]);
    assert.throws(()=>analyze(good,src),/Unreachable reference promise impossible/);
  }
});

test("three-input swap witnesses name both the guarantee and the path through a let",()=>{
  const r=analyze(load("examples/swap/bug.rt"),load("swap/src/lib.rt"));
  assert.equal(r.inputs,256**3);
  assert.equal(r.counts.wrongReturn,2*255*256/2);
  assert.deepEqual(r.witnesses.violations.args,[1,0,1]);
  assert.deepEqual(r.witnesses.violations.failed,[{label:"invalid_right",line:5}]);
  assert.deepEqual(r.witnesses.violations.trace.map(t=>t.line),[9,10,10]);
});
