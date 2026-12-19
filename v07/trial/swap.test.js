"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { replay } = require("./swap.js");

test("Ramda replay requires an oracle function", () => {
  assert.throws(() => replay(".", null), /Expected an oracle function/);
});

test("a mismatched Ramda digest stops replay before any oracle call", t => {
  const read = t.mock.method(fs, "readFileSync", () => Buffer.from("changed source"));
  const oracle = t.mock.fn();
  assert.throws(() => replay(".", oracle), /Source mismatch:/);
  assert.equal(read.mock.callCount(), 1);
  assert.equal(oracle.mock.callCount(), 0);
});

// Use the same opt-in source cache as the other historical replay.
const root = process.env.GUARANTEE_PUBLIC_CACHE;
const options = { skip: root ? false : "Set GUARANTEE_PUBLIC_CACHE to run the historical replay" };

test("the three Ramda arguments vary independently on the full grid", options, () => {
  const values = new Set([...Array(17).keys(), 32, 63, 127, 128, 254, 255]);
  const seen = new Set();
  const result = replay(root, args => {
    assert.equal(args.length, 3);
    assert.ok(args.every(x => values.has(x)));
    seen.add(args.join(","));
    const [length, left, right] = args;
    return Number(left < length && right < length && left !== right);
  });
  assert.equal(seen.size, values.size ** 3);
  assert.equal(result.inputs, 12167);
  assert.equal(result.beforeMismatches, 506);
  assert.equal(result.afterMismatches, 0);
  assert.deepEqual(result.first, { args: [1, 0, 1], expected: 0, before: 1, after: 0 });
  for (const source of Object.values(result.sources)) {
    assert.deepEqual(source.boundsLines.map(s => s.line), [30, 31]);
    assert.match(source.files["source/swap.js"], /^[0-9a-f]{64}$/);
  }
});

test("both Ramda snapshots can disagree with the supplied oracle", options, () => {
  const result = replay(root, () => 0);
  assert.equal(result.beforeMismatches, 4048);
  assert.equal(result.afterMismatches, 3542);
});

test("Ramda replay rejects nonbinary responses without coercion", options, () => {
  for (const invalid of [true, "0", null, undefined, 2, 256, -1, 0.5, NaN, {}]) {
    assert.throws(() => replay(root, () => invalid), /Oracle must return the number 0 or 1/);
  }
});
