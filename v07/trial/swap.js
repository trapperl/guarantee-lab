"use strict";

// Offline replay of Ramda's array helper at two trusted historical revisions.
// The VM supplies the helper's scope. It cannot isolate untrusted code.
const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { runInNewContext } = require("node:vm");
const hashes = require("../../historical/source-hashes.json");
const regression = require("../../historical/cases.json").find(c => c.id === "ramda-swap");
const values = [...Array(17).keys(), 32, 63, 127, 128, 254, 255];

function readRevision(root, revision) {
  const file = "source/swap.js";
  const key = revision + "/" + file;
  if (!Object.hasOwn(hashes, key)) throw Error("Missing source pin: " + key);
  const bytes = fs.readFileSync(path.join(root, key));
  const digest = createHash("sha256").update(bytes).digest("hex");
  if (digest !== hashes[key]) throw Error("Source mismatch: " + key);
  const text = bytes.toString("utf8");
  const start = text.indexOf("var swapList =");
  const end = text.indexOf("var swapString =", start);
  if (start < 0 || end <= start) throw Error("Cannot locate swapList: " + key);
  const boundsLines = text.split("\n").flatMap((line, i) =>
    /positiveIndex[AB] >=? length/.test(line) ? [{ line: i + 1, text: line.trim() }] : []);
  return {
    code: text.slice(start, end),
    source: { revision, files: { [file]: digest }, boundsLines }
  };
}

function link(code) {
  return runInNewContext(code + "\nswapList", {}, {
    timeout: 2000, codeGeneration: { strings: false, wasm: false }
  });
}

function changed(swapList, list, left, right) {
  const result = swapList(left, right, list.slice());
  if (!Array.isArray(result)) throw TypeError("Expected a Ramda array");
  return Number(result.length !== list.length || list.some((value, i) => result[i] !== value));
}

function replay(cacheRoot, oracle) {
  if (typeof oracle !== "function") throw TypeError("Expected an oracle function");
  const parent = readRevision(cacheRoot, regression.parent);
  const fix = readRevision(cacheRoot, regression.fix);
  // Verify both complete source files before running either extracted helper.
  const beforeFn = link(parent.code);
  const afterFn = link(fix.code);
  const report = {
    project: regression.project, values: values.slice(), inputs: 0,
    beforeMismatches: 0, afterMismatches: 0, first: null,
    sources: { before: parent.source, after: fix.source }
  };
  for (const length of values) {
    const list = Array.from({ length }, (_, i) => i);
    for (const left of values) for (const right of values) {
      const args = [length, left, right];
      const expected = oracle(args.slice());
      if (expected !== 0 && expected !== 1) throw TypeError("Oracle must return the number 0 or 1");
      const before = changed(beforeFn, list, left, right);
      const after = changed(afterFn, list, left, right);
      report.inputs++;
      if (before !== expected) report.beforeMismatches++;
      if (after !== expected) report.afterMismatches++;
      if (before !== expected || after !== expected) {
        report.first ??= { args, expected, before, after };
      }
    }
  }
  return report;
}

module.exports = { replay };
