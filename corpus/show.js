"use strict";
const assert = require("node:assert/strict");
const cases = require("./development.json");
const {policyFor, selfContract} = require("./model.js");
const {verifyFiles} = require("./integrity.js");

function show(id, index, part) {
  verifyFiles();
  const c = cases.find(r => r.id === id);
  const y = Number(index);
  assert.ok(c && /^[0-9]+$/.test(index) && y < c.y.length &&
    ["before","after","policy"].includes(part), "Expected a public case, y index and before, after or policy");
  if (part === "policy") return JSON.stringify(policyFor(c.oracle[y], y), null, 2) + "\n";
  return selfContract(c[part], c.x.length, y).source;
}

try {
  assert.equal(process.argv.length, 5, "Usage: node corpus/show.js CASE Y PART");
  process.stdout.write(show(...process.argv.slice(2)));
} catch (error) {
  console.error(error.message);
  process.exitCode = 2;
}
