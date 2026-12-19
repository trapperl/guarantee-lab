"use strict";

// Offline demo for two trusted historical revisions only. The VM links the
// functions into a single scope. It provides no isolation for untrusted code.
const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { stripTypeScriptTypes } = require("node:module");
const { runInNewContext } = require("node:vm");
const hashes = require("../../historical/source-hashes.json");
const regression = require("../../historical/cases.json").find(c => c.id === "date-overlap");

const endpoints = [0, 1, 9, 10, 34, 35, 99, 100, 120, 150, 180, 255];

function readRevision(root, revision) {
  const files = {};
  const texts = ["toDate", "areIntervalsOverlapping"].map(name => {
    const file = "src/" + name + "/index.ts";
    const key = revision + "/" + file;
    if (!Object.hasOwn(hashes, key)) throw Error("Missing source pin: " + key);
    const bytes = fs.readFileSync(path.join(root, key));
    const digest = createHash("sha256").update(bytes).digest("hex");
    if (digest !== hashes[key]) throw Error("Source mismatch: " + key);
    files[file] = digest;
    return bytes.toString("utf8");
  });
  const sortLines = texts[1].split("\n").flatMap((line, i) =>
    line.includes(".sort(") ? [{ line: i + 1, text: line.trim() }] : []);
  return { texts, source: { revision, files, sortLines } };
}

function link(texts) {
  const code = texts.map(text => stripTypeScriptTypes(text)
    .replace(/^import .*$/gm, "")
    .replace("export function", "function")).join("\n");
  return runInNewContext(code + "\nareIntervalsOverlapping", {}, {
    timeout: 2000, codeGeneration: { strings: false, wasm: false }
  });
}

function evaluate(fn, left, right, inclusive) {
  const result = fn(left, right, { inclusive });
  if (typeof result !== "boolean") throw TypeError("Expected a date-fns boolean");
  return Number(result);
}

function replay(cacheRoot, oracle) {
  if (typeof oracle !== "function") throw TypeError("Expected an oracle function");
  const parent = readRevision(cacheRoot, regression.parent);
  const fix = readRevision(cacheRoot, regression.fix);
  // Verify all four files before compiling or running either snapshot.
  const beforeFn = link(parent.texts);
  const afterFn = link(fix.texts);
  const iso = minute => new Date(minute * 60000).toISOString();
  const intervals = [];
  for (const start of endpoints) for (const end of endpoints) {
    if (start <= end) intervals.push({ start, end, dates: { start: iso(start), end: iso(end) } });
  }
  function compare(inclusive) {
    const counts = { inputs: 0, beforeMismatches: 0, afterMismatches: 0, first: null };
    for (const left of intervals) for (const right of intervals) {
      const args = [left.start, left.end, right.start, right.end, Number(inclusive)];
      const expected = oracle(args.slice());
      if (expected !== 0 && expected !== 1) throw TypeError("Oracle must return the number 0 or 1");
      const before = evaluate(beforeFn, left.dates, right.dates, inclusive);
      const after = evaluate(afterFn, left.dates, right.dates, inclusive);
      counts.inputs++;
      if (before !== expected) counts.beforeMismatches++;
      if (after !== expected) counts.afterMismatches++;
      if (before !== expected || after !== expected) {
        counts.first ??= { args, expected, before, after };
      }
    }
    return counts;
  }
  const strict = compare(false);
  const inclusive = compare(true);
  return {
    project: regression.project, endpoints: endpoints.slice(),
    inputs: strict.inputs + inclusive.inputs,
    beforeMismatches: strict.beforeMismatches + inclusive.beforeMismatches,
    afterMismatches: strict.afterMismatches + inclusive.afterMismatches,
    first: strict.first ?? inclusive.first,
    modes: { strict, inclusive },
    sources: { before: parent.source, after: fix.source }
  };
}

module.exports = { replay };
