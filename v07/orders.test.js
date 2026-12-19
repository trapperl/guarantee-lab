'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { orders } = require('./orders');

const bytes = Array.from({ length: 256 }, (_, i) => i);
const compare = (a, b) => a < b ? '<' : a === b ? '=' : '>';

function profiles(constants) {
  return bytes.map(x => constants.map(c => compare(x, c)).join(''));
}

function signature(args, profile) {
  let key = args.map(x => profile[x]).join('|') + '/';
  for (let i = 0; i < args.length; ++i) {
    for (let j = 0; j < i; ++j) key += compare(args[i], args[j]);
  }
  return key;
}

for (const arity of [1, 2]) {
  test(`exhaustive u8 comparison outcomes for arity ${arity}`, () => {
    for (const constants of [[], [0], [255], [128, 128], [252, 1, 3, 255, 0, 1, 254], [7, 200, 9, 80]]) {
      const profile = profiles(constants);
      const expected = new Map();
      // Ascending base-256 codes visit tuples in lexicographic order.
      for (let code = 0; code < 256 ** arity; ++code) {
        const args = arity === 1 ? [code] : [code >> 8, code & 255];
        const key = signature(args, profile);
        if (!expected.has(key)) expected.set(key, { args, weight: 0 });
        ++expected.get(key).weight;
      }
      for (const row of orders(arity, constants)) {
        const key = signature(row.args, profile);
        assert.deepEqual(row, expected.get(key));
        expected.delete(key);
      }
      assert.equal(expected.size, 0);
    }
  });
}

// Count strictly increasing lists matching the comparison results of the
// distinct values. Each concrete byte is either skipped or appended once.
function expectedWeight(values, profile) {
  const ways = Array(values.length + 1).fill(0);
  ways[0] = 1;
  for (const x of bytes) {
    for (let j = values.length; j > 0; --j) {
      if (profile[x] === profile[values[j - 1]]) ways[j] += ways[j - 1];
    }
  }
  return ways[values.length];
}

for (const arity of [3, 4, 5]) {
  test(`complete, disjoint classes with exact weights for arity ${arity}`, () => {
    for (const constants of [[], [0, 2, 255, 2], [128, 3]]) {
      const profile = profiles(constants);
      const seen = new Set();
      const weights = new Map();
      let total = 0;
      for (const { args, weight } of orders(arity, constants)) {
        assert.equal(args.length, arity);
        assert.ok(args.every(x => Number.isInteger(x) && x >= 0 && x < 256));
        const key = signature(args, profile);
        assert.ok(!seen.has(key));
        seen.add(key);

        const values = [...new Set(args)].sort((a, b) => a - b);
        let smallest = 0;
        for (const x of values) {
          while (smallest < 256 && profile[smallest] !== profile[x]) ++smallest;
          assert.equal(x, smallest++);
        }
        const pattern = values.map(x => profile[x]).join('|');
        if (!weights.has(pattern)) weights.set(pattern, expectedWeight(values, profile));
        assert.equal(weight, weights.get(pattern));
        total += weight;
      }
      assert.equal(total, 256 ** arity);
      if (!constants.length) assert.equal(seen.size, [13, 75, 541][arity - 3]);
      assert.throws(() => orders(arity, constants, seen.size - 1).next(), /budget/);
      assert.equal([...orders(arity, constants, seen.size)].length, seen.size);
    }
  });
}

test('unsorted duplicate constants and ties in a gap of width two', () => {
  const constants = Object.freeze([255, 8, 5, 8, 5]);
  const rows = [...orders(3, constants)];
  assert.deepEqual(rows, [...orders(3, [5, 8, 255])]);
  const byArgs = new Map(rows.map(({ args, weight }) => [args.join(','), weight]));
  assert.equal(byArgs.get('6,6,6'), 2);
  assert.equal(byArgs.get('7,6,7'), 1);
  assert.equal(byArgs.get('8,6,5'), 2);
  assert.equal(byArgs.get('6,0,9'), 2 * 5 * 246);
});

test('all bytes named gives singleton classes and rejects excess before yielding', () => {
  assert.deepEqual([...orders(1, bytes, 256)], bytes.map(x => ({ args: [x], weight: 1 })));
  assert.throws(() => orders(1, bytes, 255).next(), /budget/);
  assert.throws(() => orders(5, bytes).next(), /1099511627776.*250000/);
});

test('rejects invalid arities, constant lists, constants and budgets', () => {
  for (const bad of [0, -1, 6, 1.5, NaN, Infinity, '1', null, undefined]) {
    assert.throws(() => orders(bad, []).next(), /arity/);
  }
  for (const bad of [undefined, null, {}, '01', new Uint8Array(1), Array(1), [-1], [256],
    [null], [NaN], [Infinity], [1.25], [true], ['1'], [0, undefined]]) {
    assert.throws(() => orders(1, bad).next(), /constants/);
  }
  for (const bad of [0, -1, NaN, Infinity, 1.5, '1', null, 2 ** 53]) {
    assert.throws(() => orders(1, [], bad).next(), /max/);
  }
});
