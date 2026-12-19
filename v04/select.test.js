"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {select} = require("./select.js");

const pack = (a, b) => 256 * a + b;
const candidate = (labels = [], value = 0) =>
  ({labels, values: new Int16Array(65536).fill(value)});

function questions(...columns) {
  const rows = columns[0][1].map((_, i) => candidate(["rule " + i]));
  for (const [index, outcomes] of columns) {
    assert.equal(outcomes.length, rows.length);
    rows.forEach((r, i) => { r.values[index] = outcomes[i]; });
  }
  return rows;
}

function warehouse(label, rule) {
  const row = candidate([label]);
  for (let stock = 0; stock < 256; stock++) {
    for (let order = 0; order < 256; order++) {
      row.values[pack(stock, order)] = rule(stock, order);
    }
  }
  return row;
}

test("empty, singleton and duplicate behaviors need no question", () => {
  const row = candidate(["original"], -1);
  assert.equal(select([]), null);
  assert.equal(select([row]), null);
  assert.equal(select([row, row, candidate(["same behavior"], -1)]), null);
});

test("a useful warehouse question distinguishes four policies with two units and an order for three", () => {
  const rows = [
    warehouse("whole order", (stock, order) => order <= stock ? order : 0),
    warehouse("partial shipment", Math.min),
    warehouse("one unit per customer", (stock, order) => Math.min(stock, order, 1)),
    warehouse("shortages excluded", (stock, order) => order <= stock ? order : -1)
  ];
  const chosen = select(rows);
  assert.equal(chosen, pack(2, 3));
  assert.deepEqual(rows.map(r => r.values[chosen]), [0, 2, 1, -1]);
  assert.equal(select(rows.slice(0, 2)), pack(1, 2));
  assert.equal(select([rows[0], rows[3]]), pack(0, 1));
});

test("an exclusion differs from zero and 255, including at the final input", () => {
  assert.equal(select(questions([0, [0, 255, 0]], [65535, [-1, 0, 255]])), 65535);
  assert.equal(select(questions([0, [-1, 0]])), 0);
});

test("separating more pairs outranks minimizing the largest remaining bucket", () => {
  // 4+4 separates 16 pairs. 5+1+1+1 separates 18 despite the larger worst case.
  const rows = questions([0, [0, 0, 0, 0, 1, 1, 1, 1]], [42, [0, 0, 0, 0, 0, 1, 2, 3]]);
  // Make each row distinct with extra singletons that separate just seven pairs.
  rows.forEach((r, j) => { r.values[100 + j] = 1; });
  assert.equal(select(rows), 42);
});

test("equal pair counts favor the smaller worst case, independent of labels and order", () => {
  // 4+1+1 and 3+3 both separate nine pairs.
  const rows = questions([0, [1, 1, 1, 1, 2, 3]], [65535, [0, 0, 1, 1, 0, 1]]);
  rows.forEach((r, j) => { r.values[100 + j] = 1; });
  const copy = rows.map(r => r.values.slice());
  const reordered = [rows[3], rows[1], rows[5], rows[0], rows[4], rows[2]];
  reordered[0].labels = new Array(200).fill("same label");
  for (const trial of [rows, reordered, rows.slice().reverse(), rows]) {
    assert.equal(select(trial), 65535);
  }
  rows.forEach((r, j) => assert.deepEqual(r.values, copy[j]));
});

test("ties favor the smallest maximum, then the smallest sum, then the packed index", () => {
  const pick = (...inputs) => select(questions(...inputs.map(i => [i, [1, 2]])));
  assert.equal(pick(pack(0, 5), pack(4, 4)), pack(4, 4));
  assert.equal(pick(pack(1, 5), pack(5, 0)), pack(5, 0));
  assert.equal(pick(pack(2, 1), pack(1, 2)), pack(1, 2));
});

test("malformed behavior rows and unknown outcomes fail explicitly", () => {
  assert.throws(() => select(null), TypeError);
  assert.throws(() => select([candidate(), {values: new Uint16Array(65536)}]), TypeError);
  assert.throws(() => select([candidate(), {values: new Int16Array(2)}]), TypeError);
  for (const invalid of [-2, 256]) {
    const rows = questions([0, [0, 1]], [65535, [invalid, 0]]);
    assert.throws(() => select(rows), RangeError);
  }
});
