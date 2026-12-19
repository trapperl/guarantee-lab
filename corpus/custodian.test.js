"use strict";
const {test} = require("node:test");
const assert = require("node:assert/strict");
const {audit, policies, policyID, policyEdition} = require("./custodian.js");
const {question} = require("./model.js");
const {digest} = require("./integrity.js");

function fixture() {
  const record = {id:"toy1", project:"Toy", test:"class::test", revisions:{fixed:"abc"},
    before:"1", after:"0", outputs:["A","B"], x:["a","b"], y:["c"], oracle:[[0,0]]};
  const q = question(record,"item",0);
  const exam = {edition:"toy",pairs:[q]};
  const seal = {edition:"toy", cases:1, projects:1, examSha256:digest(JSON.stringify(exam)+"\n")};
  const key = {edition:"toy",examSha256:seal.examSha256,pairs:[{id:q.id,record,buggyIndex:0}]};
  return {record,key,seal};
}

test("custody audit checks both cohorts without parsing candidate expressions", () => {
  const {record,key,seal} = fixture();
  assert.equal(audit(key,seal).sharedProjects,0);
  for (const p of ["python/cpython","Lang"]) {
    record.project = p;
    assert.throws(() => audit(key,seal),/crosses/);
  }
  record.project = "Toy";
  record.revisions.fixed = require("../historical/cases.json")[0].fix;
  assert.throws(() => audit(key,seal),/Repeated fix/);
});

test("the optional policy exercise requires every row, with no partial credit", () => {
  const {key} = fixture();
  const id = policyID("item");
  assert.notEqual(id,"item");
  const score = answers => policies(key,{edition:policyEdition,answers});
  assert.equal(score([{id,oracle:[[0,0]]}]).passed,1);
  assert.equal(score([{id,oracle:[[0,1]]}]).incorrect,1);
  assert.equal(score([{id,oracle:[[0]]}]).unassessed,1);
  assert.equal(score([{id,oracle:[[2,0]]}]).unassessed,1);
  assert.equal(score([]).unassessed,1);
  assert.throws(() => score([{id},{id}]),/duplicate/);
  assert.throws(() => score([{id:"other"}]),/Unknown/);
});
