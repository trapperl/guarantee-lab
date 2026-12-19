'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parseLog } = require('./logs');

const revisions = [
  '3237c1496bb7566637d2bacf51c67d8c984d4e56',
  'e1228fad8c3689700d1053976915e9854cc70b55',
  '28d630d37168ee4c0d138de995e2e62544b3719d',
];
const probe = '//compiler/syntax/expand:agent_probes';
const comments = 'ok      expansion::rs_text::check_comments';
const joining = 'ok      expansion::splice::eager::check_joining';
const built = 'INFO: Build completed successfully, 10 total actions';
const summary = 'Executed 1 out of 1 test: 1 test passes.';
const output = target => '==================== Test output for ' + target + ':';
const passed = target => target + '          PASSED in 0.1s';
const end = '='.repeat(80);

const probeRuns = revisions.map((sha, i) => [
  'PROBE ' + sha,
  'INFO: Analyzed target ' + probe,
  output(probe), comments, joining, '2 passed, 0 failed', end,
  'INFO: 10 processes: 9 action cache hit, 2 internal, 9 processwrapper-sandbox.',
  ...(i ? [passed(probe), summary, built] : [built, passed(probe), summary]),
  'MATCH ' + sha,
].join('\n'));
const probes = probeRuns.join('\n');

test('count both probes per revision with raw or normalized GitHub logs', () => {
  const timestamped = '\uFEFF' + probes.split('\n').map(l => '2026-12-19T05:10:27.0000000Z ' + l).join('\r\n');
  for (const log of [probes, timestamped]) {
    assert.deepEqual(parseLog('probe', log), revisions.map(sha => ({ sha, tests: 2, theorems: 0 })));
  }
});

test('require exactly three complete runs in pinned order', () => {
  const [a, b, c] = probeRuns;
  for (const log of [
    '', [a, c].join('\n'), [c, b, a].join('\n'), [a, b, b].join('\n'),
    [a, b, c, a].join('\n'), probes.replaceAll(revisions[0], '0'.repeat(40)),
    probes.replace('MATCH ' + revisions[1], 'MATCH ' + revisions[0]),
    probes.slice(0, probes.lastIndexOf('MATCH')), probes + '\nINCOMPLETE ' + revisions[2],
    probes + '\n##[error]Process completed with exit code 1.',
  ]) assert.throws(() => parseLog('probe', log));
  assert.throws(() => parseLog('native', probes));
  assert.throws(() => parseLog('other', probes));
});

test('reject incomplete and contradictory probe evidence even with MATCH markers', () => {
  for (const evidence of [output(probe), comments, joining, '2 passed, 0 failed', passed(probe), built, summary]) {
    assert.throws(() => parseLog('probe', probes.replace(evidence, '')));
    assert.throws(() => parseLog('probe', probes.replace(evidence, evidence + '\n' + evidence)));
  }
  for (const [from, to] of [
    [joining, comments], [comments, 'ok      unrelated'], ['2 passed', '0 passed'],
    ['0 failed', '1 failed'], ['PASSED', 'FAILED'], ['PASSED', '(cached) PASSED'],
    [summary, 'Executed 0 out of 1 test: 1 test passes.'],
    [summary, summary + '\nERROR: Build did NOT complete successfully'],
    [summary, summary + '\n' + passed('//wrong:target')],
  ]) assert.throws(() => parseLog('probe', probes.replace(from, to)));
});

const runtime = '//compiler/syntax/expand/tests:expansion_tests_run';
const expansion = '//compiler/syntax/expand:expansion_test';
const expansionTests = '//compiler/syntax/expand/tests:expansion_tests_test';
const native = revisions.map(sha => [
  'BEGIN ' + sha,
  output(expansionTests), end,
  output(runtime),
  ...Array.from({ length: 31 }, (_, i) => 'ok      expansion_tests::case_' + i),
  '31 passed, 0 failed', end,
  output(expansion), end,
  built, passed(expansion), passed(runtime), passed(expansionTests),
  'Executed 3 out of 3 tests: 3 tests pass.',
  'PASS ' + sha,
].join('\n')).join('\n');

test('count native runtime and theorem targets separately', () => {
  assert.deepEqual(parseLog('native', native), revisions.map(sha => ({ sha, tests: 31, theorems: 2 })));
  for (const target of [expansion, expansionTests, runtime]) {
    assert.throws(() => parseLog('native', native.replace(output(target), '')));
    assert.throws(() => parseLog('native', native.replace(passed(target), '')));
  }
  for (const [from, to] of [
    [passed(expansionTests), passed(expansion)], ['case_1\n', 'case_2\n'], ['case_1\n', 'other_test\n'],
    ['31 passed', '0 passed'], ['3 tests pass.', '2 tests pass, 1 fails.'],
    ['PASS ', 'INCOMPLETE '], ['PASSED', 'TIMEOUT'],
  ]) assert.throws(() => parseLog('native', native.replace(from, to)));
});
