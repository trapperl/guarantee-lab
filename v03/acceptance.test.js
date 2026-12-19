"use strict";

const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {spawnSync} = require("node:child_process");
const {compile, compare} = require("../compare.js");
const {analyze} = require("../engine.js");

// Exercise the public command as a child process. Keep fixtures out of the project.
function invoke(spec, python, exit = 0) {
  const root = fs.existsSync(os.tmpdir()) ? os.tmpdir() : process.cwd();
  const dir = fs.mkdtempSync(path.join(root, "guarantee-acceptance-"));
  try {
    fs.writeFileSync(path.join(dir, "rule.txt"), spec.trim() + "\n");
    const args = [path.join(__dirname, "cli.js")];
    if (python === null) {
      args.push("spec", "rule.txt");
    } else {
      fs.writeFileSync(path.join(dir, "function.py"), python.trim() + "\n");
      args.push("check", "rule.txt", "function.py");
    }
    const run = spawnSync(process.execPath, args, {cwd:dir, encoding:"utf8", timeout:60000});
    assert.ifError(run.error);
    assert.equal(run.status, exit, [spec, python, run.stderr, run.stdout.slice(0,600)].join("\n"));
    const result = JSON.parse(run.stdout);
    if (exit === 2) {
      assert.equal(result.verdict, "unassessed");
      assert.equal(typeof result.reason, "string");
      assert.ok(result.reason.trim().length > 0);
    } else if (python !== null) {
      assert.equal(result.verdict, exit === 0 ? "match" : "block");
    }
    return result;
  } finally {
    fs.rmSync(dir, {recursive:true, force:true});
  }
}

function agrees(result, count) {
  assert.equal(result.inputs, count);
  assert.equal(result.differences, 0);
  assert.equal(result.first, null);
}

const release = `Function release(stock, minimum).
When stock is at least minimum, return 255.
Otherwise, return 0.`;

test("the inclusive boundary matters on exactly the 256 equal pairs", () => {
  const candidate = `def release(stock, minimum):
    if stock > minimum:
        return 255
    else:
        return 0`;
  const result = invoke(release, candidate, 1);
  assert.equal(result.inputs, 65536);
  assert.equal(result.differences, 256);
  assert.deepEqual(result.first.args, [0,0]);
  assert.equal(result.first.expected, 255);
  assert.equal(result.first.actual, 0);
  agrees(invoke(release, candidate.replace(" > ", " >= ")), 65536);
});

test("a three-way partition agrees with an independently computed byte table", () => {
  const out = invoke(`Function direction(old, next).
When old is less than next, return 2.
When old is greater than next, return 1.
When old is equal to next, return 0.`, null);
  assert.equal(out.inputs, 65536);
  assert.equal(out.policy.version, 1);
  assert.equal(out.policy.function, "direction");
  assert.deepEqual(out.policy.parameters, ["old", "next"]);
  const {table} = compile(out.policy);
  for (let a=0; a<256; a++) for (let b=0; b<256; b++) {
    const expected = [1,0,2][Math.sign(b-a)+1];
    const values = table[256*a+b];
    if (!values || values.length !== 1 || values[0] !== expected) {
      assert.fail("Incorrect decision at (" + a + ", " + b + ")");
    }
  }
  const replay = compare(out.policy, out.rattle);
  assert.equal(replay.verdict, "match");
  assert.equal(replay.differingPairs, 0);
});

test("overlapping sides of an or requirement count once, then a second requirement narrows scope", () => {
  const spec = `Function border(row, column).
Require row is equal to 0 or column is equal to 255.
Require row is less than 8.
Return column.`;
  const out = invoke(spec, null);
  assert.equal(out.inputs, 263); // 256 cells in row zero and 7 more in the last column
  const table = compile(out.policy).table;
  assert.deepEqual(table[255], [255]);
  assert.deepEqual(table[7*256+255], [255]);
  assert.equal(table[7*256+254], null);
  assert.equal(table[8*256+255], null);
  assert.equal(compare(out.policy, out.rattle).verdict, "match");
  agrees(invoke(spec, "def border(row, column):\n    return column"), 263);
});

test("only included inputs can be witnesses, even at the top byte", () => {
  const spec = `Function sample(level, lane).
Require level is at least 254 and lane is at most 1.
Return lane.`;
  const candidate = `def sample(level, lane):
    if level < 254:
        return 99
    else:
        if level == 255:
            return 0
        else:
            return lane`;
  const result = invoke(spec, candidate, 1);
  assert.equal(result.inputs, 4);
  assert.equal(result.differences, 1);
  assert.deepEqual(result.first.args, [255,1]);
  assert.equal(result.first.expected, 1);
  assert.equal(result.first.actual, 0);
  agrees(invoke(spec, candidate.replace("return 0", "return lane")), 4);
});

test("a rule may return an operand, even when that operand equals zero", () => {
  const spec = `Function replace(value, fallback).
When value is not equal to 0, return value.
Otherwise, return fallback.`;
  const candidate = `def replace(value, fallback):
    if value == 0:
        return fallback
    else:
        return value`;
  agrees(invoke(spec, candidate), 65536);
});

test("the original comparator catches a coordinated change to both rule and body", () => {
  const approved = invoke(release, null);
  const changed = invoke(release.replace("at least","greater than"), null);
  assert.equal(analyze(changed.rattle).summary.pass, true);
  const diff = compare(approved.policy, changed.rattle);
  assert.equal(diff.verdict, "block");
  assert.equal(diff.differingPairs, 256);
  assert.equal(diff.counts.bodyOutsidePolicy, 256);
  assert.equal(diff.counts.extraChoices, 256);
  assert.equal(diff.counts.missingChoices, 256);
});

test("a hole, a contradictory overlap and an empty scope cannot earn a verdict", () => {
  for (const rules of [
    "When a is less than b, return a.\nWhen a is greater than b, return b.",
    "When a is at most b, return 7.\nWhen a is at least b, return 8.",
    "Require a is less than 0.\nReturn b."
  ]) invoke("Function choose(a, b).\n" + rules, null, 2);
});

test("requirement grammar rejects ambiguous prose, bad byte values and out-of-order defaults", () => {
  for (const rules of [
    "Return the better one.",
    "Return other.",
    "Return 256.",
    "Return -1.",
    "Otherwise, return b.\nWhen a is equal to 0, return a.",
    "When a is less than b or a is equal to b, return a.\nOtherwise, return b."
  ]) invoke("Function choose(a, b).\n" + rules, null, 2);
});

test("Python with an incompatible signature or unsupported expression is unassessed", () => {
  for (const candidate of [
    "def other(stock, minimum):\n    return 0",
    "def release(minimum, stock):\n    return 0",
    "def release(stock, minimum):\n    return max(stock, minimum)",
    "def release(stock, minimum):\n    return unknown"
  ]) invoke(release, candidate, 2);
});

test("ambiguous policy cannot pass by agreeing with just its first rule", () => {
  const spec = `Function fixed(a, b).
When a is at most b, return 0.
When a is at least b, return 0.`;
  invoke(spec, "def fixed(a, b):\n    return 0", 2);
});
