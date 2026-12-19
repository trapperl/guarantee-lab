"use strict";
const fs = require("node:fs");
const assert = require("node:assert/strict");
const {verifyFiles, checkedJSON, digest} = require("./integrity.js");
const {predict, grade, summarize, question} = require("./model.js");
const protocol = require("./protocol.json");

// The examiner gets the unlabeled exam. The scorer gets only the key and
// the frozen response file. Neither step needs the other's private input.
function examine(exam, seal) {
  assert.equal(exam.edition, seal.edition);
  assert.equal(exam.pairs.length, seal.cases);
  assert.equal(new Set(exam.pairs.map(q => q.id)).size, seal.cases);
  return {
    edition:seal.edition,
    examSha256:seal.examSha256,
    predictions:exam.pairs.map(predict)
  };
}

function checkKey(key, seal) {
  assert.equal(key.edition, seal.edition);
  assert.equal(key.examSha256, seal.examSha256);
  assert.equal(key.pairs.length, seal.cases);
  const pairs = key.pairs.map(({id, record, buggyIndex}) => question(record, id, buggyIndex));
  const expected = JSON.stringify({edition:seal.edition, pairs}) + "\n";
  assert.equal(digest(expected), seal.examSha256, "Key does not reconstruct this exam");
  const projects = new Map();
  for (const {record,buggyIndex} of key.pairs) {
    assert.ok([0,1].includes(buggyIndex));
    assert.ok(!protocol.development.additionalProjects.includes(record.project));
    projects.set(record.project, (projects.get(record.project) || 0) + 1);
  }
  assert.equal(projects.size, seal.projects);
  for (const count of projects.values()) assert.equal(count, seal.cases / seal.projects);
  for (const f of [p => p.id, p => p.record.id, p => p.record.revisions.fixed]) {
    assert.equal(new Set(key.pairs.map(f)).size, seal.cases);
  }
}

function score(key, response, seal) {
  checkKey(key, seal);
  assert.equal(response.edition, seal.edition);
  assert.equal(response.examSha256, seal.examSha256);
  assert.ok(Array.isArray(response.predictions));
  const expected = new Set(key.pairs.map(p => p.id));
  const submitted = new Map();
  for (const {id,answers} of response.predictions) {
    assert.ok(expected.has(id) && !submitted.has(id), "Unknown or duplicate prediction ID");
    submitted.set(id, answers);
  }
  const results = key.pairs.map(({id, record, buggyIndex}) => {
    const answers = submitted.get(id);
    if (!Array.isArray(answers) || answers.length !== 2) {
      return {passed:false, issues:["unassessed"]};
    }
    return grade(record, buggyIndex, answers);
  });
  // Publish aggregate outcomes only. Never print the key or any case IDs.
  return {edition:seal.edition, split:"blind", projects:seal.projects,
    examSha256:seal.examSha256, ...summarize(results),
    nativeProof:"not-run", upstreamJavaTests:"not-run"};
}

function main(args) {
  const seal = verifyFiles();
  if (args.length === 2 && args[0] === "predict") {
    return examine(checkedJSON(args[1], seal.examSha256), seal);
  }
  if (args.length === 3 && args[0] === "score") {
    const key = checkedJSON(args[1], seal.keySha256);
    const result = score(key, JSON.parse(fs.readFileSync(args[2],"utf8")), seal);
    if (result.failed) process.exitCode = 1;
    return result;
  }
  throw Error("Use predict QUESTIONS or score KEY PREDICTIONS");
}

if (require.main === module) {
  try { console.log(JSON.stringify(main(process.argv.slice(2)), null, 2)); }
  catch (error) { console.error("No score. " + error.message); process.exitCode = 2; }
}
module.exports = {examine, score};
