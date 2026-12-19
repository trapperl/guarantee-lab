"use strict";

const assert = require("node:assert/strict");
const {parse} = require("../engine.js");
const {compare} = require("../compare.js");

// Neither the filename, the identity of the project, nor the witness is an input.
function question(record, id, buggyIndex) {
  const candidates = [record.before, record.after];
  if (buggyIndex === 1) candidates.reverse();
  return {id, candidates, outcomes:record.outputs.length, oracle:record.oracle};
}

function checkGrid({oracle, outcomes}) {
  assert.ok(Number.isInteger(outcomes) && outcomes >= 2 && outcomes <= 16);
  assert.ok(Array.isArray(oracle) && oracle.length >= 1 && oracle.length <= 6);
  const width = oracle[0].length;
  assert.ok(width >= 2 && width <= 14);
  for (const row of oracle) {
    assert.ok(Array.isArray(row) && row.length === width);
    assert.ok(row.every(v => Number.isInteger(v) && v >= 0 && v < outcomes));
  }
}

// The claim deliberately repeats the candidate's behavior, even when it is
// wrong. Only the domain size and row number are supplied to this function.
function selfContract(body, width, y) {
  assert.equal(typeof body, "string");
  const header = "#[total]\npub fn decision(x: u8, y: u8) -> u8\n" +
    `    requires domain { (x < ${width}) × (y ≡ ${y}) }\n`;
  const tail = `{\n    ${body}\n}\n`;
  const model = parse(header + "    ensures range { result ≤ 255 }\n" + tail);
  const values = Array.from({length:width}, (_, x) => model.run(x, y));
  const claims = values.map((v, x) => `    ensures row${x} { x ≡ ${x} → result ≡ ${v} }\n`);
  return {source:header + claims.join("") + tail, values};
}

function policyFor(row, y) {
  return {
    version:1, id:"slice-" + y, function:"decision", parameters:["x", "y"],
    rows:[
      {when:[["y", "!=", y]], exclude:true},
      {when:[["y", "==", y], ["x", ">=", row.length]], exclude:true},
      ...row.map((v, x) => ({when:[["y", "==", y], ["x", "==", x]], allow:[v]}))
    ]
  };
}

function evaluate(body, grid) {
  try {
    checkGrid(grid);
    const values = [];
    let verdict = "match", outside = 0;
    for (const [y, row] of grid.oracle.entries()) {
      const slice = selfContract(body, row.length, y);
      assert.ok(slice.values.every(v => v < grid.outcomes), "Unmapped outcome");
      const r = compare(policyFor(row, y), slice.source);
      assert.ok(r.local.pass && r.local.unique === row.length, "Invalid self-contract");
      assert.equal(r.policyInputs, row.length);
      assert.equal(r.counts.scopeLost + r.counts.scopeAdded, 0);
      assert.ok(["block", "match", "review"].includes(r.verdict));
      if (r.verdict === "review" || verdict === "match") verdict = r.verdict;
      outside += r.counts.bodyOutsidePolicy;
      values.push(slice.values);
    }
    return {verdict, outside, values};
  } catch (error) {
    return {verdict:"unassessed", reason:error.message};
  }
}

function predict(q) {
  assert.ok(Array.isArray(q.candidates) && q.candidates.length === 2);
  const grid = {oracle:q.oracle, outcomes:q.outcomes};
  return {id:q.id, answers:q.candidates.map(body => evaluate(body, grid))};
}

// This check uses the separate labels. It does not execute the candidate again.
function grade(record, buggyIndex, answers) {
  const grid = {oracle:record.oracle, outcomes:record.outputs.length};
  checkGrid(grid);
  assert.ok([0,1].includes(buggyIndex) && Array.isArray(answers) && answers.length === 2);
  const before = answers[buggyIndex], after = answers[1 - buggyIndex];
  const inputs = grid.oracle.length * grid.oracle[0].length;
  const result = {id:record.id, inputs, passed:false, issues:[]};
  const issues = result.issues;
  function inspect(a) {
    if (!a || !["match", "block", "review"].includes(a.verdict)) return false;
    if (!Array.isArray(a.values) || a.values.length !== grid.oracle.length) return false;
    let n = 0;
    for (const [y, row] of a.values.entries()) {
      if (!Array.isArray(row) || row.length !== grid.oracle[y].length) return false;
      for (const [x,v] of row.entries()) {
        if (!Number.isInteger(v) || v < 0 || v >= grid.outcomes) return false;
        if (v !== grid.oracle[y][x]) n++;
      }
    }
    return n === a.outside && a.verdict !== "review";
  }
  const left = inspect(before), right = inspect(after);
  if (!left || !right) issues.push("unassessed");
  if (left && (before.verdict !== "block" || !before.outside)) issues.push("miss");
  if (right && after.verdict === "block") issues.push("falseBlock");
  if (right && after.outside) issues.push("incorrectFix");
  if (left && right) {
    const [x,y,b,f] = record.witness;
    if (b === f || grid.oracle[y]?.[x] !== f || before.values[y]?.[x] !== b ||
        after.values[y]?.[x] !== f) issues.push("wrongWitness");
    result.controls = grid.oracle.reduce((sum,row,y) => sum +
      row.filter((v,x) => before.values[y][x] === v && after.values[y][x] === v).length, 0);
    if (!result.controls) issues.push("noControl");
  }
  for (const [k,v] of [["before",before], ["after",after]]) {
    if (v) result[k] = {verdict:v.verdict, outside:v.outside, reason:v.reason};
  }
  result.passed = issues.length === 0;
  return result;
}

function summarize(results) {
  const passed = results.filter(r => r.passed).length;
  const counts = {};
  for (const key of ["miss","falseBlock","unassessed","wrongWitness","incorrectFix","noControl"]) {
    counts[key] = results.filter(r => r.issues.includes(key)).length;
  }
  return {count:results.length, passed, failed:results.length-passed, counts};
}
module.exports = {question, checkGrid, selfContract, policyFor, predict, grade, summarize};
