'use strict';

const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const test = require('node:test');
const { assess } = require('./assess');

const sha = text => createHash('sha256').update(text).digest('hex');
const pin = receipt => sha(JSON.stringify(receipt));

function fixture() {
  const plan = {
    planId: sha('test plan'),
    sourceSha256: sha('original'),
    mutants: ['m1', 'm2', 'm3'].map(id => ({ id, sha256: sha(id), operator: 'swap', line: 10 }))
  };
  const receipt = {
    planId: plan.planId,
    probes: [
      { input: 'x', original: 'A', policy: { expected: 'A', source: 'rule 1' } },
      { input: 'x ', original: '', policy: null }
    ],
    runs: plan.mutants.map(({ id, sha256 }) => ({ id, sha256, status: 'executed', outputs: ['A', ''] }))
  };
  return { plan, receipt };
}

test('runs join by id in plan order, outputs by probe order, with exact string comparisons', () => {
  const { plan, receipt } = fixture();
  receipt.runs[0].outputs = ['A ', 'alt'];
  receipt.runs[1].outputs[1] = ' ';
  receipt.runs.reverse();
  const before = JSON.stringify({ plan, receipt });
  const report = assess(plan, receipt, pin(receipt));
  assert.equal(JSON.stringify({ plan, receipt }), before);
  assert.deepEqual(Object.keys(report).sort(),
    ['baselineConflicts', 'planId', 'receiptSha256', 'results', 'sourceSha256']);
  assert.equal(report.receiptSha256, pin(receipt));
  assert.deepEqual(report.results.map(r => [r.id, r.outcome]), [
    ['m1', 'policy-violation'], ['m2', 'unresolved-difference'], ['m3', 'no-difference-observed']
  ]);
  assert.deepEqual(report.results[0].observations, [
    { input: 'x', original: 'A', actual: 'A ', policy: { expected: 'A', source: 'rule 1' },
      outcome: 'policy-violation' },
    { input: 'x ', original: '', actual: 'alt', policy: null, outcome: 'unresolved-difference' }
  ]);
  assert.ok(report.results.every(r => r.action.length > 0));
  receipt.probes[0].policy.source = 'later edit';
  assert.equal(report.results[0].observations[0].policy.source, 'rule 1');
});

test('conflicting baseline cannot convict a mutant for matching, fixing or differing on that input', () => {
  const { plan, receipt } = fixture();
  receipt.probes[0].policy.expected = 'B';
  receipt.runs[1].outputs[0] = 'B';
  receipt.runs[2].outputs[0] = 'C';
  const report = assess(plan, receipt, pin(receipt));
  assert.deepEqual(report.baselineConflicts, [receipt.probes[0]]);
  assert.ok(report.results.every(r => r.outcome === 'baseline-conflict'));
  receipt.probes[1].policy = { expected: '', source: 'rule 2' };
  receipt.runs[1].outputs[1] = 'D';
  const mixed = assess(plan, receipt, pin(receipt)).results[1];
  assert.equal(mixed.outcome, 'policy-violation');
  assert.deepEqual(mixed.observations.map(o => o.outcome), ['baseline-conflict', 'policy-violation']);
});

test('nonexecution stays unassessed, with distinct causes and follow-up', () => {
  const { plan, receipt } = fixture();
  const statuses = ['invalid', 'timeout', 'not-run'];
  receipt.runs.forEach((run, i) => Object.assign(run, { status: statuses[i], outputs: [] }));
  receipt.probes[0].policy.expected = 'B';
  const report = assess(plan, receipt, pin(receipt));
  assert.equal(report.baselineConflicts.length, 1);
  assert.deepEqual(report.results.map(r => r.status), statuses);
  assert.ok(report.results.every(r => r.outcome === 'unassessed' && r.observations.length === 0));
  assert.equal(new Set(report.results.map(r => r.action)).size, 3);
});

test('requires an external pin over the exact serialized receipt', () => {
  const { plan, receipt } = fixture();
  const originalPin = pin(receipt);
  assert.throws(() => assess(plan, receipt), /pin/);
  receipt.runs.reverse();
  assert.throws(() => assess(plan, receipt, originalPin), /pin/);
  receipt.runs.reverse();
  receipt.probes[0].policy.source = 'different policy';
  assert.throws(() => assess(plan, receipt, originalPin), /pin/);
});

test('rejects malformed evidence even with a matching pin', () => {
  const bad = [
    r => { r.planId = 'other'; },
    r => { r.verdict = 'pass'; },
    r => { r.probes = []; },
    r => { r.probes[0].input = 1; },
    r => { r.probes[0].original = null; },
    r => { r.probes[0].killed = true; },
    r => { delete r.probes[0].policy; },
    r => { r.probes[0].policy.expected = false; },
    r => { r.probes[0].policy.source = '  '; },
    r => { r.probes[0].policy.confirmed = true; },
    r => { r.probes[1].input = 'x'; },
    r => { r.runs.pop(); },
    r => { r.runs[1] = r.runs[0]; },
    r => { r.runs[0].id = 'unknown'; },
    r => { r.runs[0].sha256 = r.runs[1].sha256; },
    r => { r.runs[0].outcome = 'equivalent'; },
    r => { r.runs[0].status = 'killed'; },
    r => { r.runs[0].status = 'not-run'; },
    r => { r.runs[0].status = 'invalid'; },
    r => { r.runs[0].status = 'timeout'; },
    r => { r.runs[0].outputs.pop(); },
    r => { r.runs[0].outputs.push('extra'); },
    r => { r.runs[0].outputs[0] = 0; },
    r => { delete r.runs[0].outputs[0]; },
    r => { r.runs[0].outputs.verdict = 'pass'; },
    r => { Object.defineProperty(r, 'hidden', { value: true }); }
  ];
  for (const edit of bad) {
    const { plan, receipt } = fixture();
    edit(receipt);
    assert.throws(() => assess(plan, receipt, pin(receipt)), TypeError, String(edit));
  }
});

test('does not invoke receipt accessors or serialization hooks', () => {
  const { plan, receipt } = fixture();
  const trusted = pin(receipt);
  Object.defineProperty(receipt.probes[0], 'input', { get: () => assert.fail('invoked accessor') });
  assert.throws(() => assess(plan, receipt, trusted), /probe requires/);
  receipt.toJSON = () => assert.fail('invoked toJSON');
  assert.throws(() => assess(plan, receipt, trusted), /receipt requires/);
});

test('requires valid source and mutant hashes and unique plan ids', () => {
  const { plan, receipt } = fixture();
  const trusted = pin(receipt);
  assert.throws(() => assess({ ...plan, sourceSha256: 'short' }, receipt, trusted), /sourceSha256/);
  plan.mutants[1].id = 'm1';
  assert.throws(() => assess(plan, receipt, trusted), /Duplicate planned/);
  plan.mutants[0].sha256 = '';
  assert.throws(() => assess(plan, receipt, trusted), /Invalid mutant/);
});

test('set-valued policies separate permitted changes from violations and baseline conflicts', () => {
  const { plan, receipt } = fixture();
  receipt.probes[0].policy = { allowed: ['A', 'B'], source: 'either matching index' };
  receipt.runs[0].outputs[0] = 'B';
  receipt.runs[1].outputs[0] = 'C';
  const get = () => assess(plan, receipt, pin(receipt)).results.map(r => r.outcome);
  assert.deepEqual(get(), ['permitted-difference', 'policy-violation', 'no-difference-observed']);
  receipt.probes[0].original = 'none';
  assert.ok(get().every(kind => kind === 'baseline-conflict'));
  for (const allowed of [[], ['A', 'A'], ['A', 0], 'A', null]) {
    receipt.probes[0].policy.allowed = allowed;
    assert.throws(get);
  }
  receipt.probes[0].policy = { allowed: ['A'], expected: 'A', source: 'contradictory shape' };
  assert.throws(get);
});

test('suggestions do not turn uncertainty, missing runs or conflicting baselines into an oracle', () => {
  const { checks } = require('./checks');
  const { plan, receipt } = fixture();
  receipt.probes[0].original = 'conflict';
  receipt.runs[1].outputs[1] = 'choice';
  Object.assign(receipt.runs[2], { status: 'timeout', outputs: [] });
  const { tests, questions } = checks(assess(plan, receipt, pin(receipt)));
  assert.deepEqual(tests, []);
  assert.deepEqual(questions.map(q => q.outcome), ['unresolved-difference']);
});
