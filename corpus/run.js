"use strict";
const assert = require("node:assert/strict");
const {verifyFiles} = require("./integrity.js");
const protocol = require("./protocol.json");
const data = require("./development.json");
const previous = require("../historical/cases.json");
const historical = require("../historical/run.js");
const {question, predict, grade, summarize} = require("./model.js");

function validate() {
  assert.equal(previous.length, protocol.development.previousCases);
  assert.equal(data.length, protocol.development.additionalCases);
  const projects = [...new Set(data.map(c => c.project))].sort();
  assert.deepEqual(projects, [...protocol.development.additionalProjects].sort());
  const all = [...previous, ...data];
  assert.equal(new Set(all.map(c => c.id)).size, all.length);
  assert.equal(new Set(all.map(c => c.project)).size, 17);
  assert.equal(new Set(all.map(c => c.fix ?? c.revisions.fixed)).size, all.length);
  assert.equal(new Set(all.map(c => c.project + "/" + c.test)).size, all.length);
  for (const r of data) {
    assert.equal(r.id, r.project + "-" + r.bug);
    assert.match(r.triggerBlob, /^[0-9a-f]{40}$/);
    assert.notEqual(r.revisions.buggy, r.revisions.fixed);
    assert.equal(r.y.length, r.oracle.length);
    assert.equal(r.x.length, r.oracle[0].length);
  }
}

function run(only) {
  verifyFiles();
  validate();
  const first = previous.filter(r => only === undefined || only === r.id);
  const next = data.filter(r => only === undefined || only === r.id);
  assert.ok(first.length + next.length, "Unknown case ID");
  const legacy = first.length ? historical.run(first) : null;
  const results = next.map(record => {
    try {
      const response = predict(question(record, record.id, 0));
      return grade(record, 0, response.answers);
    } catch (error) {
      return {id:record.id, passed:false, issues:["unassessed"], reason:error.message};
    }
  });
  const added = summarize(results);
  const passed = added.passed + (legacy?.reproduced ?? 0);
  const cases = first.length + next.length;
  return {
    edition:protocol.edition, split:"development", unit:"modeled regression pair",
    nativeProof:"not-run", upstreamJavaTests:"not-run", blind:"not-run",
    previous:legacy,
    additional:{...added, projects:new Set(next.map(r => r.project)).size,
      inputs:next.reduce((n,r) => n + r.x.length * r.y.length, 0), results},
    total:{cases, projects:new Set([...first,...next].map(r => r.project)).size,
      passed, failed:cases - passed}
  };
}

if (require.main === module) {
  try {
    assert.ok(process.argv.length <= 3, "Usage: node corpus/run.js [case-id]");
    const report = run(process.argv[2]);
    console.log(JSON.stringify(report, null, 2));
    if (report.total.failed) process.exitCode = 1;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 2;
  }
}
module.exports = {validate, run};
