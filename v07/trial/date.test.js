"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { replay } = require("./date.js");

test("replay requires an oracle function", () => {
  assert.throws(() => replay(".", null), /Expected an oracle function/);
});

test("a digest mismatch stops replay before any oracle call", t => {
  const read = t.mock.method(fs, "readFileSync", () => Buffer.from("changed source"));
  const oracle = t.mock.fn();
  assert.throws(() => replay(".", oracle), /Source mismatch:/);
  assert.equal(read.mock.callCount(), 1);
  assert.equal(oracle.mock.callCount(), 0);
});

// Opt in only with a trusted local copy of the four pinned sources.
const root = process.env.GUARANTEE_PUBLIC_CACHE;
const options = { skip: root ? false : "Set GUARANTEE_PUBLIC_CACHE to run the historical replay" };

test("both date-fns revisions run over the same ordered minute grid", options, () => {
  const inputs = new Set();
  const result = replay(root, args => {
    assert.equal(args.length, 5);
    assert.ok(args.every(x => Number.isInteger(x) && x >= 0 && x <= 255));
    const [a, b, c, d, flag] = args;
    assert.ok(a <= b && c <= d && (flag === 0 || flag === 1));
    inputs.add(args.join(","));
    return Number(flag ? a <= d && c <= b : a < d && c < b);
  });
  assert.equal(inputs.size, 12168);
  assert.equal(result.inputs, inputs.size);
  assert.equal(result.beforeMismatches, 4038);
  assert.equal(result.afterMismatches, 0);
  assert.deepEqual(result.modes, {
    strict: {
      inputs: 6084, beforeMismatches: 1869, afterMismatches: 0,
      first: { args: [0, 9, 1, 9, 0], expected: 1, before: 0, after: 1 }
    },
    inclusive: {
      inputs: 6084, beforeMismatches: 2169, afterMismatches: 0,
      first: { args: [0, 1, 1, 9, 1], expected: 1, before: 0, after: 1 }
    }
  });
  assert.deepEqual(result.first, result.modes.strict.first);
  for (const source of Object.values(result.sources)) {
    assert.deepEqual(source.sortLines.map(s => s.line), [74, 78]);
    assert.equal(Object.keys(source.files).length, 2);
  }
});

test("the adapter rejects nonbinary oracle responses without coercion", options, () => {
  for (const invalid of [true, "0", null, undefined, 2, 256, -1, 0.5, NaN, {}]) {
    assert.throws(() => replay(root, () => invalid), /Oracle must return the number 0 or 1/);
  }
});
