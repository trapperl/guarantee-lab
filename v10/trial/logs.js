'use strict';

const revisions = [
  '3237c1496bb7566637d2bacf51c67d8c984d4e56',
  'e1228fad8c3689700d1053976915e9854cc70b55',
  '28d630d37168ee4c0d138de995e2e62544b3719d',
];
const probe = '//compiler/syntax/expand:agent_probes';
const checks = ['expansion::rs_text::check_comments', 'expansion::splice::eager::check_joining'];

function requireEvidence(ok, message) {
  if (!ok) throw new Error(message);
}

function parseLog(kind, text) {
  requireEvidence(kind === 'probe' || kind === 'native', 'Unknown trial kind');
  requireEvidence(typeof text === 'string', 'Expected a text job log');
  const [start, finish] = kind === 'probe' ? ['PROBE', 'MATCH'] : ['BEGIN', 'PASS'];
  const results = [];
  let run, firstNames;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/^\uFEFF?(?:\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z )?/, '').trim();
    if (!line) continue;
    if (/^(?:PROBE|MATCH|BEGIN|PASS|INCOMPLETE)\b/.test(line)) {
      const sha = revisions[results.length];
      requireEvidence(sha && line === `${run ? finish : start} ${sha}`, 'Unexpected trial marker: ' + line);
      if (run) {
        const {result, names} = verify(kind, sha, run);
        if (!firstNames) firstNames = names;
        requireEvidence(names.every(name => firstNames.includes(name)), 'Runtime test names changed');
        results.push(result);
        run = undefined;
      } else {
        run = [];
      }
      continue;
    }
    requireEvidence(!/^(?:##\[error\]|error\b|fail(?:ed)?\b)|\b[1-9]\d* failed\b|Build did NOT complete|Process completed with exit code [1-9]/i.test(line),
      'Trial failure: ' + line);
    if (run) run.push(line);
    else requireEvidence(!/^(?:=+ Test output for |ok\s|\d+ passed|\/\/|Executed \d|INFO: Build completed)/.test(line),
      'Unscoped trial evidence: ' + line);
  }
  requireEvidence(!run && results.length === revisions.length, 'Missing or unfinished trial revision');
  return results;
}

function verify(kind, sha, run) {
  const runtime = kind === 'probe' ? probe : '//compiler/syntax/expand/tests:expansion_tests_run';
  const theory = kind === 'probe' ? [] : [
    '//compiler/syntax/expand:expansion_test',
    '//compiler/syntax/expand/tests:expansion_tests_test',
  ];
  const targets = [runtime, ...theory];
  const expected = kind === 'probe' ? 2 : 31;
  const outputs = new Set(), passed = new Set(), names = new Set();
  let current, counted = false, executed = false, built = false;
  const aggregate = kind === 'probe'
    ? 'Executed 1 out of 1 test: 1 test passes.'
    : 'Executed 3 out of 3 tests: 3 tests pass.';
  const check = (ok, message) => requireEvidence(ok, sha + ': ' + message);

  for (const line of run) {
    const header = line.match(/^=+ Test output for (\S+):$/);
    const test = line.match(/^ok\s+(\S+)$/);
    if (header) {
      current = header[1];
      check(targets.includes(current) && !outputs.has(current), 'Unexpected or duplicate test output');
      outputs.add(current);
    } else if (/^=+$/.test(line)) {
      current = undefined;
    } else if (test) {
      const name = test[1];
      check(current === runtime && !counted && !names.has(name), 'Unexpected or duplicate runtime test');
      check(kind !== 'probe' || checks.includes(name), 'Unknown probe');
      names.add(name);
    } else if (/^\d+ passed/.test(line)) {
      check(current === runtime && !counted && names.size === expected &&
        line === expected + ' passed, 0 failed', 'Wrong runtime test count or failures');
      counted = true;
    } else if (line.startsWith('//')) {
      const row = line.match(/^(\S+)\s+PASSED in \d+(?:\.\d+)?s$/);
      check(row && targets.includes(row[1]) && !passed.has(row[1]), 'Unexpected Bazel target result');
      passed.add(row[1]);
    } else if (line.startsWith('Executed ')) {
      check(!executed && line === aggregate, 'Missing or failed Bazel tests');
      executed = true;
    } else if (line.startsWith('INFO: Build completed')) {
      check(!built && line.startsWith('INFO: Build completed successfully,'), 'Unexpected build result');
      built = true;
    }
  }
  check(counted && executed && built && outputs.size === targets.length && passed.size === targets.length,
    'Incomplete Bazel evidence');
  return {result: {sha, tests: names.size, theorems: passed.size - 1}, names: [...names]};
}

module.exports = { parseLog };
