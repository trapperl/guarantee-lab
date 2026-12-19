'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { evaluate } = require('./json.js');

const all = { valid: true, compact: true, ordered: true, shortEscapes: true, canonical: true };
const none = { valid: false, compact: false, ordered: false, shortEscapes: false, canonical: false };
const alternate = { ...all, canonical: false };

test('canonical diagnostics preserve nested punctuation, spaces and control characters', () => {
  const controls = String.fromCharCode(...Array.from({ length: 32 }, (_, i) => i));
  const doc = { version: 1, notes: [{ text: 'a "quoted" \\u000a, { x: [] } 🙂' + controls }, true, false, null] };
  const serialized = JSON.stringify(doc);
  assert.deepEqual(evaluate(doc, serialized), all);
  for (const padded of [' ' + serialized, serialized + '\n', JSON.stringify(doc, null, 2)]) {
    assert.deepEqual(evaluate(doc, padded), { ...alternate, compact: false });
  }
});

test('compare decoded keys in source order recursively, including numeric keys', () => {
  const doc = [{ 1: 'one', 2: 'two', ['__proto__']: null }];
  assert.deepEqual(evaluate(doc, '[{"2":"two","1":"one","__proto__":null}]'), { ...alternate, ordered: false });
  assert.deepEqual(evaluate(doc, '[{"\\u0031":"one","2":"two","__proto__":null}]'), alternate);
  for (const raw of ['{"a":2,"a":1}', '{"a":1,"\\u0061":1}', '{"toString":1}']) {
    assert.deepEqual(evaluate([{ a: 1 }], '[' + raw + ']'), none);
  }
});

test('distinguish escaped backslashes from Unicode escapes in keys and values', () => {
  for (const hex of ['09', '0a', '0A', '0d', '0D']) {
    const value = String.fromCharCode(parseInt(hex, 16));
    const long = '\\u00' + hex;
    const noShort = { ...alternate, shortEscapes: false };
    assert.deepEqual(evaluate({ [value]: 1 }, '{"' + long + '":1}'), noShort);
    assert.deepEqual(evaluate(['\\' + value], '["\\\\' + long + '"]'), noShort);
    assert.deepEqual(evaluate(long, JSON.stringify(long)), all);
  }
  assert.deepEqual(evaluate(['\b\f/A'], '["\\u0008\\u000c\\/\\u0041"]'), alternate);
});

test('exact integers permit equivalent decimal and exponent spellings', () => {
  for (const token of ['1.00', '10e-1', '0.01E+02', '10000.000e-4']) {
    assert.deepEqual(evaluate(1, token), alternate);
  }
  assert.deepEqual(evaluate(0, '-0'), alternate);
  for (const token of ['1.00000000000000001', '0.99999999999999999', '1e-9999', '-1e-400', '9007199254740991.1']) {
    assert.deepEqual(evaluate(Number(token), token), none);
  }
});

test('reject malformed input, wrong shapes, trailing text and excessive size or depth', () => {
  for (const raw of [null, '', '[[', '[1,]', '[1] {}', '[1]x', '[]', '[1,1]', '["1"]', '{"0":1}', '[01]', '[1e999]']) {
    assert.deepEqual(evaluate([1], raw), none);
  }
  assert.deepEqual(evaluate('\n', '"\n"'), none);
  assert.deepEqual(evaluate(1, ' '.repeat(1_048_576) + '1'), none);
  const deep = '['.repeat(129) + '1' + ']'.repeat(129);
  assert.deepEqual(evaluate(JSON.parse(deep), deep), none);
});
