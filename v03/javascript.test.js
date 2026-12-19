'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { readJavaScript } = require('./javascript.js');
const parse = (source, lang = 'js') => readJavaScript(source, 'pick', ['a', 'b'], lang);
const body = text => parse(`function pick(a,b) { ${text} }`);

test('reads exported TypeScript and reports the executed return line', () => {
  const pick = parse([
    '// A heading', 'export function pick(a: number, b: number): number {',
    '  if (a <= b) {', '    return a;', '  } else {', '    return b;', '  }', '}',
  ].join('\r\n'), 'ts');
  assert.deepEqual(pick(255, 255), { value: 255, line: 4 });
  assert.deepEqual(pick(255, 0), { value: 0, line: 6 });
});

test('supports nested early returns and byte-valued ternaries', () => {
  const pick = body([
    'if (a === b) { return 0; }',
    'if (a > b) { if (b >= 1) { return 1; } return 2; }',
    '/* next\nline */ return (a !== 0) ? (a < 2 ? a : b) : 255;',
  ].join('\n'));
  assert.deepEqual(pick(0, 0), { value: 0, line: 1 });
  assert.deepEqual(pick(9, 1), { value: 1, line: 2 });
  assert.deepEqual(pick(9, 0), { value: 2, line: 2 });
  assert.deepEqual(pick(1, 9), { value: 1, line: 4 });
  assert.deepEqual(pick(2, 9), { value: 9, line: 4 });
  assert.deepEqual(pick(0, 9), { value: 255, line: 4 });
});

test('requires one matching function and restricts annotations to TypeScript number', () => {
  const src = 'function pick(a, b) { return a; }';
  assert.equal(parse(src, 'ts')(3, 4).value, 3);
  assert.throws(() => readJavaScript(src, 'other', ['a', 'b'], 'js'));
  assert.throws(() => readJavaScript(src, 'pick', ['b', 'a'], 'js'));
  assert.throws(() => readJavaScript(src, 'pick', ['a', 'a'], 'js'));
  assert.throws(() => parse(src, 'jsx'));
  assert.throws(() => parse('function pick(a:number, b){return b;}'));
  assert.throws(() => parse('function pick(a:string, b){return b;}', 'ts'));
  assert.throws(() => parse(src + src));
});

test('rejects unsupported syntax on every path, including line breaks after return', () => {
  for (const text of [
    'return a', 'return a; return b;', 'return 256;', 'return 01;', 'return a < b;',
    'if (a) { return b; } return a;', 'if (a < b) return a; else return b;',
    'if (a < b) { return b; }', 'return (a < b) < 3 ? a : b;',
    'return a == b ? a : b;', 'return a + b;', 'return x;', 'return a.value;',
    'if (0 === 1) { return unknown(); } return a;', 'return a; /*',
    'return\nb;', 'return /*\r*/ b;', 'return // comment\u2028b;',
  ]) assert.throws(() => body(text), Error, text);
});

test('rejects non-byte inputs and enforces source, token, and depth limits', () => {
  const pick = body('return a;');
  for (const invalid of [NaN, 0.5, -1, 256, '1', true, null, undefined, {}]) {
    assert.throws(() => pick(0, invalid), /unsigned bytes/);
    assert.throws(() => pick(invalid, 0), /unsigned bytes/);
  }
  assert.throws(() => parse(' '.repeat(65537)), /65536/);
  assert.throws(() => parse(';'.repeat(4097)), /4096/);
  assert.throws(() => body('return ' + '('.repeat(70) + 'a' + ')'.repeat(70) + ';'), /nesting/);
});
