"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const {spawnSync} = require("node:child_process");
const {join} = require("node:path");
const {preview, render} = require("./daily.js");

function cli(...args) {
  const run = spawnSync(process.execPath, [join(__dirname, "daily.js"), ...args], {
    cwd:join(__dirname, "examples"), encoding:"utf8"
  });
  assert.equal(run.stderr, "");
  return run;
}

test("the equality bug points to the failing decision and a later repair cannot hide it", () => {
  const {status, stdout} = cli("reorder.txt", "reorder-buggy.js", "reorder-fixed.js");
  assert.equal(status, 1);
  assert.match(stdout, /PREVIEW/);
  assert.match(stdout, /BLOCK reorder-buggy\.js — 256 differing pairs/);
  assert.match(stdout, /reorder\(0, 0\) expected 1 \(requirement line 2\), got 0 \(return line 5\)/);
  assert.match(stdout, /condition on line 2 was false/);
  assert.match(stdout, /MATCH reorder-fixed\.js — 0 differing pairs/);
});

test("JSON includes the shared reference and a match remains a preview", () => {
  const {status, stdout} = cli("--json", "reorder.txt", "reorder-fixed.js");
  assert.equal(status, 0);
  const report = JSON.parse(stdout);
  assert.equal(report.preview, true);
  assert.equal(report.nativeProof, "not-run");
  assert.equal(report.verdict, "match");
  assert.equal(report.reference.meta.inputs, 65536);
  assert.match(report.reference.rattle, /stock ≤ threshold → result ≡ 1/);
  assert.equal(report.results[0].rattleSha256, report.reference.meta.rattleSha256);
});

test("unsupported sources cause exit 2 and leave later results available", () => {
  const {status, stdout} = cli("reorder.txt", "reorder.txt", "reorder-fixed.js", "--json");
  assert.equal(status, 2);
  const report = JSON.parse(stdout);
  assert.equal(report.verdict, "unassessed");
  assert.deepEqual(report.results.map(r => r.verdict), ["unassessed", "match"]);
  assert.match(report.results[0].reason, /Supported source extensions/);
});

test("ambiguous rules stop before any source is read", () => {
  const reads = [];
  const report = preview(["rules.txt", "source.py"], file => {
    reads.push(file);
    return "Function keep(n, limit).\nWhen n is at most limit, return n.\nWhen n is at least limit, return 0.";
  });
  assert.deepEqual(reads, ["rules.txt"]);
  assert.equal(report.verdict, "unassessed");
  assert.match(render(report), /Overlaps line 2/);
});

test("a broader Rattle scope needs review even when every required return matches", () => {
  const files = {
    "rule.txt": "Function keep(n, limit).\nRequire n is at least 1.\nReturn n.",
    "keep.rt": "#[total] pub fn keep(n: u8, limit: u8) -> u8 ensures { result ≡ n } { n }"
  };
  const report = preview(Object.keys(files), file => files[file]);
  assert.equal(report.verdict, "review");
  assert.equal(report.results[0].counts.scopeAdded, 256);
  assert.match(render(report), /keep\(0, 0\) outside the required scope/);
});

test("one scoped requirement checks Python, TypeScript and a self-consistent but wrong Rattle contract", () => {
  const files = {
    "rule.txt": "Function keep(n, limit).\nRequire n is equal to 7 and limit is equal to 7.\nReturn n.",
    "keep.py": "def keep(n, limit):\n    return 0\n",
    "keep.ts": "function keep(n: number, limit: number): number { return n; }",
    "keep.rt": "#[total] pub fn keep(n: u8, limit: u8) -> u8 requires { n ≡ 7 × limit ≡ 7 } ensures { result ≡ 0 } { 0 }"
  };
  const reads = [];
  const report = preview(Object.keys(files), file => {
    reads.push(file);
    return files[file];
  });
  assert.deepEqual(reads, Object.keys(files));
  const [py, ts, rt] = report.results;
  assert.deepEqual(py.first, {args:[7,7], expected:7, actual:0, requirementLine:3, sourceLine:2});
  assert.equal(ts.verdict, "match");
  assert.equal(rt.local.pass, true);
  assert.equal(rt.verdict, "block");
  assert.match(render(report), /keep\(7, 7\) expected 7 \(requirement line 3\), returned 0/);
  for (const result of report.results) {
    assert.equal(result.inputs, 1);
    assert.equal(result.rattleSha256, report.reference.meta.rattleSha256);
  }
});
