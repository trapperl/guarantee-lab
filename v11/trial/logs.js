'use strict';

// Check consistency of a transcript or its evidence lines. This cannot establish
// which worker produced the transcript, or whether it omitted other output.
const {createHash} = require('node:crypto');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {stripVTControlCharacters} = require('node:util');
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const read = file => readFileSync(join(__dirname, file));

// In probes.sh execution order. render.js hashes source before appending tests.
const base = [
  '56f9f5260a77c9c8f5c7e0ad6a8bedffed8b48b21f4f4c4814271b38202ad3f9',
  '6d02b963e8759d0dcb311e4877b8fceabca25bc72fc99c408d66dcaa6c148d2f',
];
const sources = {
  repair: [
    '8fb4f9a6f315b155549f08f7b764f10f76f462d737354fca4fe0190c514a74fd',
    '8bd61ce85099e2fa2d8f92ace6bb95c57fd9b3f4529a706ef471ea498e59d174',
  ],
  base,
  upstream21: ['8aa2fe8471533f421a84ff4ef6319e839b5fe5f9a8f7b1fcf7bfd9f62dc97a09', base[1]],
  upstream22: [base[0], '795b90bd143c806c1ecc99d48c2d1590489fa638811033de6d56fbdd8f78c166'],
  shared: [
    'a0dd5f2c0b4d2ea6feee82e329537886fa9e20fc91f64e9239529fdd1e56a45d',
    'd9dd5687be1960179e2d7a60798915947eaae4fce06cd8421cd2bf50d7ef1f43',
  ],
  rules: [
    'fd3e71fbdc90fdb44d40d3b9eb26f662b3effb15991ecee7d75437545fb941e9',
    '41836a09c3cb9acb379153699205c80421cbc96809a761f8f4d6a7040f108ff2',
  ],
  usage: [
    'fbbf48521e84ab2810755c05d974c669d6f6da795fedd1a2e86bbdf26567d9a8',
    'a45480bc8f471bec9ddc76bcb2d69d9e5a015f4e64da9751dc286104c314f46b',
  ],
};
const tableSha256 = 'a06e89a70e9edf0001523b9906ffe3dfc5c29c458b2a559c74ab41a0ac4f4305';
const repairSha256 = 'ab1e199ba21858f61c64135a2728967e10fd1c20e3e2d6818dc9ee024b381f67';
const contrastSha256 = 'f778f41e56c46ee39a586c2b9ca4454c878c4ced026b49b82c8a558645ec9124';
// JSON.stringify of the sorted 31 runtime names shared by all v10/trial/native.txt runs.
const nativeNames = 'd79f0a86636de704e50fe74839d15aed0cc7bcff3f803bc4f7c0194180eda187';
const expand = '//compiler/syntax/expand';

function check(ok, message) {
  if (!ok) throw new Error(message);
}

function evidence(text) {
  check(typeof text === 'string', 'Expected a text job log');
  const lines = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = stripVTControlCharacters(raw).trim().replace(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z\s+/, '');
    if (!line) continue;
    if (!/^\d+ passed, 0 failed$/.test(line)) {
      check(!/^(?:##\[error\]|error\b|fatal\b)|\b(?:fail(?:ed|ures?)?|incomplete|aborted|cancelled|timed out|panicked)\b|Build did NOT complete|exit code [1-9]/i.test(line),
        'Trial failure: ' + line);
    }
    // Keep all protocol records, including malformed or out-of-scope records.
    if (/^(?:BEGIN|PASS|SOURCE|CASES|PROVING|PROVED|ok\b|\d+ passed|=+|\/\/|Executed|INFO: Build completed)/.test(line))
      lines.push(line);
  }
  return lines;
}

function expect(lines, wanted) {
  const actual = lines.shift();
  check(actual === wanted, 'Expected ' + wanted + ', got ' + (actual || 'end of log'));
}

function bazel(lines, runtime, theory, count, namesHash) {
  const targets = [runtime, ...theory];
  const outputs = new Set(targets);
  while (outputs.size) {
    const header = /^=+ Test output for (\S+):$/.exec(lines.shift());
    check(header && outputs.delete(header[1]), 'Missing, duplicate or unexpected Bazel output');
    if (header[1] === runtime) {
      const names = [];
      for (let i = 0; i < count; i++) {
        const row = /^ok\s+(\S+)$/.exec(lines.shift());
        check(row, 'Missing or malformed runtime test');
        names.push(row[1]);
      }
      check(sha256(JSON.stringify(names.sort())) === namesHash, 'Runtime test names changed');
      expect(lines, count + ' passed, 0 failed');
    }
    check(/^=+$/.test(lines.shift()), 'Missing end of Bazel output');
  }

  // Bazel writes the build summary and the test results to different streams.
  const pending = new Set(targets);
  const aggregate = theory.length ? 'Executed 3 out of 3 tests: 3 tests pass.'
    : 'Executed 1 out of 1 test: 1 test passes.';
  let built = false, executed = false;
  while (pending.size || !built || !executed) {
    const line = lines.shift();
    if (!built && /^INFO: Build completed successfully, \d+ total actions?$/.test(line)) {
      built = true;
    } else if (!executed && !pending.size && line === aggregate) {
      executed = true;
    } else {
      const row = /^(\S+)\s+PASSED in \d+(?:\.\d+)?s$/.exec(line);
      check(row && pending.delete(row[1]), 'Missing or unexpected Bazel result: ' + (line || 'end of log'));
    }
  }
}

function verifyProbes(text) {
  const lines = evidence(text);
  const table = JSON.parse(read('table.json'));
  check(sha256(JSON.stringify(table)) === tableSha256, 'Trial table changed');
  const names = [
    ...table.comments.map((_, i) => 'expansion::rs_text::gl_comments_' + i),
    ...table.literals.map((_, i) => 'expansion::splice::eager::gl_literals_' + i),
    'expansion::splice::eager::gl_string_context',
  ];
  const namesHash = sha256(JSON.stringify(names.sort()));
  const variants = Object.keys(sources);
  for (const variant of variants) {
    const [literals, comments] = sources[variant];
    expect(lines, 'BEGIN ' + variant);
    expect(lines, 'SOURCE ' + variant + ' literals ' + literals);
    expect(lines, 'SOURCE ' + variant + ' comments ' + comments);
    expect(lines, 'CASES ' + tableSha256 + ' ' + names.length);
    bazel(lines, expand + ':repair_probes', [], names.length, namesHash);
    expect(lines, 'PASS ' + variant);
  }
  check(!lines.length, 'Unexpected trailing probe evidence');
  return {tableSha256, variants, testsPerVariant: names.length, tests: names.length * variants.length};
}

function verifyProof(text, kind) {
  check(kind === 'repair' || kind === 'contrast', 'Unknown proof kind');
  const lines = evidence(text);
  const digest = kind === 'repair' ? repairSha256 : contrastSha256;
  const file = kind === 'repair' ? 'repair.patch' : 'contrast.sha256';
  check(sha256(read(file)) === digest, 'Proof input changed: ' + file);
  expect(lines, 'PROVING ' + digest);
  const theory = [expand + ':expansion_test', expand + '/tests:expansion_tests_test'];
  bazel(lines, expand + '/tests:expansion_tests_run', theory, 31, nativeNames);
  expect(lines, 'PROVED ' + digest);
  check(!lines.length, 'Unexpected trailing proof evidence');
  return {kind, sha256: digest, tests: 31, theorems: theory.length};
}

module.exports = {verifyProbes, verifyProof};
