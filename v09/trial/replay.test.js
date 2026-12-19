"use strict";
const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {replay} = require("./replay");
const {variants} = require("./native");
const {scan} = require("../audit");
const manifest = require("./projects.json");
const proof = require("./proofs.json");
const saved = require("./results.json");
const pin = require("../../v08/upstream.json");

test("the native evidence covers three versions with the same original promises",()=>{
  assert.equal(proof.status,"reproduced");
  assert.equal(proof.releaseAuthorized,false);
  assert.equal(proof.toolchain.revision,pin.revision);
  assert.equal(proof.toolchain.compilerSha256,pin.compilerSha256);
  assert.equal(proof.toolchain.bazel,pin.bazel);
  const [original,clamp,zero]=proof.targets;
  assert.equal(proof.repo,manifest[0].repo);
  assert.equal(proof.revision,manifest[0].rev);
  assert.equal(original.sourceSha256,manifest[0].files["src/lib.rt"]);
  assert.equal(original.bodySha256,clamp.bodySha256);
  assert.notEqual(original.bodySha256,zero.bodySha256);
  assert.deepEqual(proof.targets.map(t=>t.observation),[null,1440,0]);
  for (const t of proof.targets) {
    assert.equal(t.originalContract,original.originalContract);
    assert.equal(t.native,"proved");
    assert.equal(t.bazelExit,0);
    assert.deepEqual(t.goals,[]);
    for(const ext of ["rti","rto","contracts","theorem","typing"]) {
      assert.ok(t.outputs[ext].bytes>0);
      assert.match(t.outputs[ext].sha256,/^[\da-f]{64}$/);
    }
  }
  assert.throws(()=>variants(Buffer.from("unexpected")),/Unexpected cellindex/);
});

test("the public scanner report distinguishes a witness, a question and an unresolved function",()=>{
  const [cell,expr,automata]=saved.projects;
  assert.equal(saved.nativeProof,"not-run");
  assert.deepEqual(cell.edge.args,proof.args);
  assert.equal(cell.edge.multipleAllowed,true);
  assert.equal(cell.inside.multipleAllowed,false);
  assert.deepEqual(cell.edge.results.filter(t=>t.allowed).map(t=>t.value),proof.targets.slice(1).map(t=>t.observation));
  assert.deepEqual(expr.publicReport.findings.map(f=>[f.rule,f.fn,f.line]),[["missing-postcondition","parse",9]]);
  assert.deepEqual(expr.allFunctions.exhaustive.map(f=>[f.fn,f.checked]),[["mod_rm",16384]]);
  assert.equal(automata.publicReport.verdict,"unassessed");
  assert.equal(automata.publicReport.findings.length,0);
  assert.equal(automata.publicReport.coverage.unresolved,1);
});

test("a self-consistent wrong result still needs an independent example",()=>{
  const session=scan(path.join(__dirname,"../../v07/examples"));
  const id=session.locate("overlap/agreement.rt",2);
  assert.deepEqual(session.detail(id).findings,[]);
  assert.deepEqual(session.evaluate(id,[9,11,11,13,0],[0,1]).results.map(t=>t.allowed),[false,true]);
});

const root=process.env.GUARANTEE_RATTLE_CACHE;
test("the ten pinned sources reproduce the report and every native input hash",
  {skip:root?false:"Set GUARANTEE_RATTLE_CACHE to include public project snapshots"},()=>{
    assert.deepEqual(JSON.parse(JSON.stringify(replay(root))),saved);
    const inputs=variants(fs.readFileSync(path.join(root,"cellindex/src/lib.rt")));
    for(const [i,p] of inputs.entries()) {
      for(const [k,v] of Object.entries(p.record)) assert.deepEqual(v,proof.targets[i][k]);
    }
  });
