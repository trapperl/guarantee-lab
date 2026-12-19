"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const {scalar}=require("./scalar");
const {hash,generate}=require("./generate");

const example=fs.readFileSync(path.join(__dirname,"examples/limit.rt"),"utf8");
const pair=require("./examples/limit-pair.json");
const run=text=>scalar(text,"limit",{...pair,sourceSha256:hash(text)});

test("the example exposes an allowed difference even with agreement",()=>{
  const result=scalar(example,"limit",pair);
  assert.equal(result.status,"changed");
  assert.equal(result.nativeProof,"not-run");
  assert.equal(result.releaseAuthorized,false);
  assert.equal(result.agreement,true);
  assert.deepEqual(result.plan,generate(example,"limit"));
  assert.deepEqual(result.results.map(r=>r.id),result.plan.mutants.map(m=>m.id));
  assert.deepEqual(result.counts,{changed:4,equal:1,unsupported:0});
  assert.deepEqual(result.results[0].witness,
    {args:[0,1],base:0,head:1,baseAllowed:true,headAllowed:true});
  assert.equal(result.results.find(r=>r.operator==="boundary").status,"equal");
  assert.ok(result.results.every(r=>r.classes===3));
});

test("distinguishing inputs obey requires and expose the stronger postcondition",()=>{
  const report=run(`#[total]
    pub fn limit(x: u8, y: u8) -> u8
    requires { (0 < x) × (1 < y) }
    ensures { (x ≤ y → result ≡ x) × (y < x → result ≡ y) }
    { if x < y { x } else { y } }`);
  assert.deepEqual(report.results[0].witness,
    {args:[1,2],base:1,head:2,baseAllowed:true,headAllowed:false});
});

test("selects only the named function and limits equality to the model",()=>{
  const report=run("fn unrelated() {}\n#[total] pub fn limit(x: u8) -> u8 { if x < 1 { x } else { x } }");
  assert.equal(report.status,"equal");
  assert.deepEqual(report.counts,{changed:0,equal:1,unsupported:0});
  assert.equal(report.releaseAuthorized,false);
  assert.equal(report.nativeProof,"not-run");
  assert.equal(report.results[0].witness,undefined);
});

test("a generated operation outside the grammar keeps the other witnesses visible",()=>{
  const report=run("#[total] pub fn limit(x: u8, y: u8) -> u8 { if x < 1 { 0 } else { 2 } }");
  assert.equal(report.status,"unsupported");
  assert.deepEqual(report.counts,{changed:2,equal:0,unsupported:1});
  const clamp=report.results.find(r=>r.operator==="clamp-bound");
  assert.equal(clamp.status,"unsupported");
  assert.ok(clamp.reason);
  assert.equal(clamp.witness,undefined);
  assert.ok(report.results.find(r=>r.status==="changed").witness);
});

test("out-of-scope signatures, arithmetic and empty domains stay unsupported",()=>{
  for(const text of [
    example.replace("pub fn","fn"),
    example.replace("#[total]",""),
    example.replaceAll("u8","u16"),
    example.replace("{ value }","{ value + 1 }"),
    example.replace("ensures","requires { value < 0 } ensures")
  ]) {
    const report=run(text);
    assert.equal(report.status,"unsupported");
    assert.ok(report.results.length>0);
    assert.ok(report.results.every(r=>r.status==="unsupported"&&r.reason&&!r.witness));
  }
});

test("empty or truncated plans cannot give aggregate equality",()=>{
  const empty=run("#[total] pub fn limit(x: u8) -> u8 { x }");
  assert.equal(empty.status,"unsupported");
  assert.deepEqual(empty.results,[]);
  const guard=Array(18).fill("x < 1").join(" || ");
  const partial=run(`#[total] pub fn limit(x: u8) -> u8 { if ${guard} { x } else { x } }`);
  assert.equal(partial.plan.truncated,true);
  assert.equal(partial.status,"unsupported");
  assert.equal(partial.counts.equal,partial.plan.limit);
});

test("requires current reviews and leaves generation independent of agreement",()=>{
  assert.throws(()=>scalar(example+"\n","limit",pair),/Stale review/);
  assert.throws(()=>scalar(example,"limit",{...pair,reviews:[]}),/Two reviewers/);
  const changed=structuredClone(pair);
  changed.reviews[0].consistent="no";
  const result=scalar(example,"limit",changed);
  assert.equal(result.agreement,false);
  assert.deepEqual(result.results,scalar(example,"limit",pair).results);
});
