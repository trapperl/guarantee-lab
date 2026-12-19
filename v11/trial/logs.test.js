'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {createHash} = require('node:crypto');
const {verifyProbes, verifyProof} = require('./logs');
const read = file => readFileSync(join(__dirname, file), 'utf8');
const probe = read('probe.txt');
const timestamp = text => '\uFEFF' + text.trim().split(/\r?\n/)
  .map(line => '2026-12-19T05:34:16.3835751Z ' + line).join('\r\n');

// Synthetic envelopes for parser tests only. Preserve v10's actual names,
// target labels and Bazel output, varying the order of the summary lines.
function fixture(kind, index = 0) {
  const file = kind === 'repair' ? 'repair.patch' : 'contrast.sha256';
  const digest = createHash('sha256').update(read(file)).digest('hex');
  const runs = read('../../v10/trial/native.txt').match(/^BEGIN [^\n]*\n[\s\S]*?^PASS [^\n]*/gm);
  return runs[index].replace(/^BEGIN .*/m, 'PROVING ' + digest).replace(/^PASS .*/m, 'PROVED ' + digest);
}

function rejectEdit(verify, input, pattern, replacement = '') {
  const edited = input.replace(pattern, replacement);
  assert.notEqual(input, edited, 'No fixture match for ' + pattern);
  assert.throws(() => verify(edited), 'Accepted edit to ' + pattern);
}

test('all seven pinned probe runs including timestamped job output', () => {
  const summary = verifyProbes(probe);
  assert.deepEqual(summary.variants, ['repair', 'base', 'upstream21', 'upstream22', 'shared', 'rules', 'usage']);
  assert.equal(summary.testsPerVariant, 41);
  assert.equal(summary.tests, 287);
  assert.deepEqual(verifyProbes(timestamp(probe)), summary);
});

test('every probe source pin, table pin and variant boundary matters', () => {
  const pins = probe.match(/^(?:SOURCE|CASES) .*/gm);
  assert.equal(pins.length, 21);
  for (const pin of new Set(pins)) rejectEdit(verifyProbes, probe, pin, pin.replace(/[0-9a-f]{64}/, '0'.repeat(64)));
  for (const pattern of [/BEGIN base[\s\S]*?PASS base/, /^PASS usage/m, /^SOURCE shared .*/m, /CASES .* 41/])
    rejectEdit(verifyProbes, probe, pattern);
  rejectEdit(verifyProbes, probe, 'BEGIN upstream21', 'BEGIN upstream22');
  rejectEdit(verifyProbes, probe, 'PASS repair', 'PASS repair\nPASS repair');
});

test('probe tests, counts and target outputs cannot be substituted', () => {
  for (const [before, after] of [
    ['gl_comments_0', 'gl_comments_1'], ['gl_literals_1', 'gl_literals_99'],
    ['gl_string_context', 'other'], ['41 passed', '40 passed'],
    ['0 failed', '1 failed'], ['PASSED in', '(cached) PASSED in'],
    [':repair_probes:', ':another:'], ['Executed 1', 'Executed 0'],
    [/^INFO: Build completed.*/m, ''], [/^=+$/m, ''],
  ]) rejectEdit(verifyProbes, probe, before, after);
});

test('proof and contrast have different pins but identical native coverage', () => {
  for (const kind of ['repair', 'contrast']) {
    const text = fixture(kind);
    const result = verifyProof(text, kind);
    assert.deepEqual(result, {kind, sha256: text.split(/\s+/)[1], tests: 31, theorems: 2});
    assert.deepEqual(verifyProof(timestamp(fixture(kind, 2)), kind), result);
    assert.throws(() => verifyProof(text, kind === 'repair' ? 'contrast' : 'repair'));
    assert.throws(() => verifyProof(text, 'other'));
  }
});

test('proofs need matching markers, both theorem targets and every native name', () => {
  const verify = text => verifyProof(text, 'repair');
  const input = fixture('repair');
  for (const [before, after] of [
    [/^PROVING .*/m, ''], [/^PROVED .*/m, 'PROVED ' + '0'.repeat(64)],
    ['the_others_are_found', 'different_test'], ['each_word_is_a_name', 'other_texts_change_nothing'],
    ['31 passed', '30 passed'], ['expansion_tests_test:', 'expansion_tests_run:'],
    [/^\/\/.*:expansion_test\s+PASSED .*/m, ''], [/^Executed .*/m, ''],
    [/^INFO: Build completed.*/m, 'INFO: Build completed successfully, nonsense'],
    [/^=+ Test output for .*:expansion_test:$/m, '$&\nok misplaced'],
  ]) rejectEdit(verify, input, before, after);
  assert.throws(() => verify(input + '\n' + input));
  assert.throws(() => verify(probe));
  assert.throws(() => verifyProbes(input));
});

test('failures and extra evidence before or after a complete run invalidate it', () => {
  for (const [verify, input] of [[verifyProbes, probe], [s => verifyProof(s, 'repair'), fixture('repair')]]) {
    for (const failure of ['##[error]Cancelled', 'ERROR: bad', 'Build did NOT complete successfully',
      'INCOMPLETE repair', 'Process completed with exit code 1.', 'file.rt: FAILED', 'ok extra',
      '//compiler/unexpected PASSED in 0.1s', '31 passed, 0 failed']) {
      assert.throws(() => verify(timestamp(failure + '\n' + input)));
      assert.throws(() => verify(input + '\n' + failure));
    }
    assert.throws(() => verify(''));
    assert.throws(() => verify(null));
  }
});
test('the recorded negative control fails the scanner test despite both passing theorem targets',()=>{
  const fs=require('node:fs'),path=require('node:path');
  const read=name=>fs.readFileSync(path.join(__dirname,name+'.txt'),'utf8');
  const {contrast,isolated}=require('./controls');
  const result=contrast(read("contrast"));
  assert.equal(result.job,"failure");
  assert.equal(result.theorems,2);
  assert.equal(result.passed,30);
  assert.deepEqual(result.failed,["expansion_tests::characters::the_others_are_found"]);
  assert.throws(()=>verifyProof(read("contrast"),"contrast"));
  assert.throws(()=>contrast(read("contrast").replace("FAILED","PASSED")));
  const rows=isolated(read("isolated"),read("probe"));
  assert.deepEqual(rows.map(t=>t.passed),[31,30,31,31,31,31]);
  assert.throws(()=>isolated(read("isolated").replace("comments 3","comments 0"),read("probe")));
  assert.throws(()=>isolated(read("isolated"),""));
});
test('offline replay keeps upstream failures, independent checks and unresolved policy distinct',()=>{
  const {replay}=require('./replay');
  const result=replay();
  assert.equal(result.releaseAuthorized,false);
  assert.equal(result.proof.tests,31);
  assert.equal(result.proof.theorems,2);
  assert.equal(result.negativeControl.passed,30);
  assert.equal(result.upstreamDifferences.length,1);
  assert.equal(result.upstreamDifferences[0].upstream,null);
  assert.equal(result.result.status,"work_remaining");
  assert.equal(result.result.counts.caughtAfter,6);
  assert.deepEqual(result.originalSuite.map(r=>r.sha).sort(),result.result.changes.map(r=>r.sha).sort());
});
