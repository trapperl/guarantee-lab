"use strict";
const {test} = require("node:test");
const assert = require("node:assert/strict");
const {question, selfContract, grade, predict, summarize, policyFor} = require("./model.js");
const {verifyFiles, digest, checkedJSON} = require("./integrity.js");
const {examine, score} = require("./blind.js");
const {validate} = require("./run.js");
const {compare} = require("../compare.js");

const toy = {id:"toy", project:"Example", revisions:{fixed:"v2"}, outputs:["zero","one"],
  before:"0", after:"x", oracle:[[0,1]], witness:[1,0,0,1]};

test("public manifest, pinned checker and data are intact", () => {
  verifyFiles();
  validate();
  assert.throws(() => checkedJSON(__filename,"0".repeat(64)), /commitment/);
});

test("a self-consistent wrong claim is blocked only by the separate table", () => {
  const {source} = selfContract(toy.before, 2, 0);
  const r = compare(policyFor(toy.oracle[0],0), source);
  assert.ok(r.local.pass);
  assert.equal(r.counts.bodyOutsidePolicy,1);
  assert.equal(r.verdict,"block");
  assert.equal(compare(policyFor([0,0],0), source).verdict,"match");
});

test("all slices matter, including a failure in the last one", () => {
  const record = {...toy, oracle:[[0,0],[0,1]], after:"if y == 0 { 0 } else { x }", witness:[1,1,0,1]};
  const out = predict(question(record, "a", 1));
  const result = grade(record,1,out.answers);
  assert.ok(result.passed);
  assert.equal(result.controls,3);
  assert.equal(result.before.outside,1);
});

test("wrong witness, no control, unsupported expressions and inconsistent results count as failures", () => {
  const valid = predict(question(toy,"q",0)).answers;
  const wrong = grade({...toy, witness:[0,0,0,1]},0,valid);
  const invalid = predict(question({...toy,after:"x + 0"},"q",0)).answers;
  const missing = grade(toy,0,invalid);
  const noControl = grade(toy,0,[{verdict:"block",outside:2,values:[[1,0]]},valid[1]]);
  const inconsistent = grade(toy,0,[{...valid[0],outside:0},valid[1]]);
  const total = summarize([wrong,missing,noControl,inconsistent]);
  assert.equal(total.failed,4);
  assert.equal(total.counts.unassessed,2);
  assert.equal(total.counts.wrongWitness,1);
  assert.equal(total.counts.noControl,1);
});

function fixture() {
  const edition = "test";
  const pairs = [0,1].map(buggyIndex => ({
    id:"opaque"+buggyIndex, buggyIndex, record:{...toy,id:"toy"+buggyIndex,revisions:{fixed:"r"+buggyIndex}}
  }));
  const exam = {edition,pairs:pairs.map(p => question(p.record,p.id,p.buggyIndex))};
  const examSha256 = digest(JSON.stringify(exam)+"\n");
  const seal = {edition,examSha256,cases:2,projects:1};
  return {key:{edition,examSha256,pairs}, response:examine(exam,seal), seal};
}

test("toy exam scores either order and gives no credit to blanket decisions", () => {
  const {key,response,seal} = fixture();
  response.predictions.reverse();
  assert.equal(score(key,response,seal).passed,2);
  for (const verdict of ["match","block"]) {
    const copy = structuredClone(response);
    for (const {answers} of copy.predictions) for (const a of answers) a.verdict = verdict;
    const result = score(key,copy,seal);
    assert.equal(result.passed,0);
    assert.equal(result.counts[verdict === "match" ? "miss" : "falseBlock"],2);
  }
});

test("missing answers stay in denominator, duplicate IDs and mixed editions fail closed", () => {
  const {key,response,seal} = fixture();
  response.predictions.pop();
  const result = score(key,response,seal);
  assert.equal(result.count,2);
  assert.equal(result.passed,1);
  assert.equal(result.counts.unassessed,1);
  assert.ok(!JSON.stringify(result).includes("opaque"));
  assert.throws(() => score(key,{...response,examSha256:"different"},seal));
  response.predictions.push(response.predictions[0]);
  assert.throws(() => score(key,response,seal), /duplicate/);
  response.predictions.pop();
  response.predictions[0].id = "extra";
  assert.throws(() => score(key,response,seal), /Unknown/);
  key.pairs[0].buggyIndex = 1;
  assert.throws(() => score(key,response,seal), /reconstruct/);
});
