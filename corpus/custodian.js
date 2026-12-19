"use strict";

// Separate administrative checks. The audit and policy-writing exercise
// never run candidate expressions or ask the checker for a verdict.
const assert = require("node:assert/strict");
const {verifyFiles, checkedJSON, digest} = require("./integrity.js");
const {question,checkGrid} = require("./model.js");
const {score} = require("./blind.js");
const dev = require("./development.json");
const previous = require("../historical/cases.json");
const policyEdition = "guarantee-lab-policy/1";
const policyID = id => digest(policyEdition + "/" + id).slice(0,32);

function audit(key, seal) {
  assert.equal(key.edition, seal.edition);
  assert.equal(key.examSha256, seal.examSha256);
  assert.equal(key.pairs.length, seal.cases);
  const reconstructed = key.pairs.map(({id,record,buggyIndex}) => question(record,id,buggyIndex));
  const payload = JSON.stringify({edition:seal.edition,pairs:reconstructed}) + "\n";
  assert.equal(digest(payload), seal.examSha256, "Question file differs from the key");
  const records = key.pairs.map(p => p.record);
  const all = [...previous,...dev,...records];
  const distinct = fn => new Set(all.map(fn)).size === all.length;
  assert.ok(distinct(r => r.id), "Repeated case");
  assert.ok(distinct(r => r.fix ?? r.revisions.fixed), "Repeated fix");
  assert.ok(distinct(r => r.project + "/" + r.test), "Repeated trigger");
  const publicProjects = new Set([...previous, ...dev].map(r => r.project));
  const projects = new Set(records.map(r => r.project));
  assert.equal(projects.size,seal.projects);
  for (const p of projects) {
    assert.ok(!publicProjects.has(p), "Project crosses the split");
    assert.equal(records.filter(r => r.project === p).length, seal.cases / seal.projects);
  }
  assert.equal(new Set(key.pairs.map(p => p.id)).size, seal.cases);
  for (const {record:r,buggyIndex} of key.pairs) {
    assert.ok([0,1].includes(buggyIndex));
    assert.ok(r.x.length === r.oracle[0].length && r.y.length === r.oracle.length);
    checkGrid({oracle:r.oracle, outcomes:r.outputs.length});
  }
  // Syntactic duplicates only. Distinct code can have the same behavior.
  const pattern = r => JSON.stringify([[r.before,r.after].sort(),r.oracle]);
  const seen = new Set(dev.map(pattern));
  return {cases:all.length, projects:publicProjects.size + projects.size, repeatedFixes:0,
    repeatedTriggers:0, sharedProjects:0, developmentPatterns:seen.size,
    heldOutPatterns:new Set(records.map(pattern)).size,
    sharedPatterns:records.filter(r => seen.has(pattern(r))).length};
}

function policies(key, submission) {
  assert.equal(submission.edition,policyEdition);
  assert.ok(Array.isArray(submission.answers));
  const expected = new Map(key.pairs.map(p => [policyID(p.id),p.record]));
  assert.equal(expected.size,key.pairs.length);
  let passed = 0, assessed = 0;
  const received = new Set();
  for (const {id,oracle} of submission.answers) {
    assert.ok(expected.has(id) && !received.has(id), "Unknown or duplicate task ID");
    received.add(id);
    const r = expected.get(id);
    try { checkGrid({oracle,outcomes:r.outputs.length}); }
    catch { continue; }
    if (oracle.length !== r.y.length || oracle[0].length !== r.x.length) continue;
    assessed++;
    if (oracle.every((row,y) => row.every((v,x) => r.oracle[y][x] === v))) passed++;
  }
  return {edition:policyEdition, count:expected.size, passed,
    incorrect:assessed-passed, unassessed:expected.size-assessed};
}

function main([action,keyPath,submissionPath,receipt,...extra]) {
  const seal = verifyFiles();
  assert.ok(extra.length === 0);
  if (action === "audit" && keyPath && !submissionPath) {
    return audit(checkedJSON(keyPath,seal.keySha256),seal);
  }
  assert.ok(["score","policies"].includes(action) && /^[0-9a-f]{64}$/.test(receipt),
    "Expected score or policies, key file, submission file and prior SHA-256 receipt");
  // Check the examiner's saved output against the independently recorded hash
  // before opening the key. This cannot authenticate who made the submission.
  const submitted = checkedJSON(submissionPath,receipt);
  const key = checkedJSON(keyPath,seal.keySha256);
  audit(key,seal);
  const result = action === "score" ? score(key,submitted,seal) : policies(key,submitted);
  if (result.passed !== result.count) process.exitCode = 1;
  return {...result,submissionSha256:receipt};
}
if (require.main === module) {
  try { console.log(JSON.stringify(main(process.argv.slice(2)),null,2)); }
  catch { console.error("Invalid input or failed integrity check. No score."); process.exitCode=2; }
}
module.exports = {audit,policies,policyID,policyEdition};
