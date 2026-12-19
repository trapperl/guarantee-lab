'use strict';

const { createHash } = require('node:crypto');
const { types } = require('node:util');

function check(condition, message) {
  if (!condition) throw new TypeError(message);
}

// The pin covers plain JSON data. Reject holes, hidden fields and hooks that
// could make serialization disagree with the values used for assessment.
function dataField(object, key) {
  const d = Object.getOwnPropertyDescriptor(object, key);
  return d && d.enumerable && Object.hasOwn(d, 'value');
}

function record(value, fields, path, exact = true) {
  check(value !== null && typeof value === 'object' && !types.isProxy(value) &&
    [Object.prototype, null].includes(Object.getPrototypeOf(value)) &&
    fields.every(key => dataField(value, key)) &&
    (!exact || Reflect.ownKeys(value).length === fields.length),
  `${path} requires ${exact ? 'exactly ' : ''}${fields.join(', ')}`);
}

function list(value, path) {
  check(!types.isProxy(value) && Array.isArray(value) &&
    Object.getPrototypeOf(value) === Array.prototype &&
    Reflect.ownKeys(value).length === value.length + 1, `${path} must be an array`);
  for (let i = 0; i < value.length; i++) {
    check(dataField(value, i), `${path}[${i}] must be a data field`);
  }
}

const digest = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const label = value => typeof value === 'string' && value.trim().length > 0;
const statuses = new Set(['executed', 'invalid', 'timeout', 'not-run']);

function validate(plan, receipt) {
  // The caller supplies the trusted plan. Generator metadata is never graded.
  record(plan, ['sourceSha256', 'planId', 'mutants'], 'plan', false);
  check(digest(plan.sourceSha256) && label(plan.planId), 'Invalid sourceSha256 or planId');
  list(plan.mutants, 'plan.mutants');
  const planned = new Map();
  for (const mutant of plan.mutants) {
    record(mutant, ['id', 'sha256', 'operator'], 'mutant', false);
    check(label(mutant.id) && label(mutant.operator) && digest(mutant.sha256), 'Invalid mutant');
    check(!planned.has(mutant.id), 'Duplicate planned mutant id');
    planned.set(mutant.id, mutant.sha256);
  }

  record(receipt, ['planId', 'probes', 'runs'], 'receipt');
  check(receipt.planId === plan.planId, 'Receipt planId mismatch');
  list(receipt.probes, 'probes');
  check(receipt.probes.length > 0, 'At least one probe is required');
  const inputs = new Set();
  for (const probe of receipt.probes) {
    record(probe, ['input', 'original', 'policy'], 'probe');
    check(typeof probe.input === 'string' && typeof probe.original === 'string',
      'Probe input and original must be strings');
    check(!inputs.has(probe.input), 'Duplicate probe input');
    inputs.add(probe.input);
    if (probe.policy !== null) {
      const multiple = !types.isProxy(probe.policy) && Object.hasOwn(probe.policy, 'allowed');
      record(probe.policy, [multiple ? 'allowed' : 'expected', 'source'], 'policy');
      check(label(probe.policy.source), 'Policy requires a nonempty source');
      if (multiple) {
        const { allowed } = probe.policy;
        list(allowed, 'policy.allowed');
        check(allowed.length > 0 && allowed.length <= 128 &&
          allowed.every(v => typeof v === 'string') && new Set(allowed).size === allowed.length,
        'Expected a nonempty set of at most 128 distinct strings');
      } else check(typeof probe.policy.expected === 'string', 'Policy requires an expected string');
    }
  }

  list(receipt.runs, 'runs');
  const runs = new Map();
  for (const run of receipt.runs) {
    record(run, ['id', 'sha256', 'status', 'outputs'], 'run');
    check(planned.has(run.id) && planned.get(run.id) === run.sha256, 'Unknown mutant id or sha256');
    check(!runs.has(run.id), 'Duplicate run id');
    check(statuses.has(run.status), 'Unknown run status');
    list(run.outputs, 'outputs');
    const required = run.status === 'executed' ? inputs.size : 0;
    check(run.outputs.length === required && run.outputs.every(x => typeof x === 'string'),
      `${run.id} requires ${required} string outputs`);
    runs.set(run.id, run);
  }
  check(runs.size === planned.size, 'Missing run. Use not-run with empty outputs.');
  return runs;
}

const actions = {
  invalid: 'Inspect the invalid mutant and record the diagnostic before retrying.',
  timeout: 'Investigate the timeout and rerun under a documented limit.',
  'not-run': 'Run the planned mutant on every probe and record the outputs.',
  'baseline-conflict': 'Reconcile the original output with the cited policy and rerun the probe.',
  'policy-violation': 'Reproduce the violation and add a regression test tied to the cited policy.',
  'unresolved-difference': 'Ask the policy owner which outputs are allowed on the differing input.',
  'permitted-difference': 'Check whether callers rely on a stronger rule than the cited policy.',
  'no-difference-observed': 'Try a new probe that exercises the changed operation.'
};

const permits = (policy, value) => Object.hasOwn(policy, 'allowed') ?
  policy.allowed.includes(value) : value === policy.expected;
const conflicts = probe => probe.policy !== null && !permits(probe.policy, probe.original);

function observe(probe, actual) {
  const { input, original, policy } = probe;
  let outcome = 'no-difference-observed';
  if (conflicts(probe)) outcome = 'baseline-conflict';
  else if (actual !== original) outcome = policy === null ? 'unresolved-difference' :
    permits(policy, actual) ? 'permitted-difference' : 'policy-violation';
  return { input, original, actual, policy: policy && { ...policy }, outcome };
}

// A pin from an independent record binds the receipt, not its truth. This
// function never runs code, authenticates a policy source or authorizes release.
function assess(plan, receipt, pin) {
  const runs = validate(plan, receipt);
  const receiptSha256 = createHash('sha256').update(JSON.stringify(receipt)).digest('hex');
  check(pin === receiptSha256, 'Receipt SHA-256 pin mismatch');
  const baselineConflicts = receipt.probes.filter(conflicts)
    .map(({ input, original, policy }) => ({ input, original, policy: { ...policy } }));
  const results = plan.mutants.map(({ id, sha256, operator }) => {
    const { status, outputs } = runs.get(id);
    const observations = outputs.map((actual, i) => observe(receipt.probes[i], actual));
    const seen = new Set(observations.map(o => o.outcome));
    // A conflict on one input must not erase evidence on other inputs.
    const outcome = ['policy-violation', 'baseline-conflict', 'unresolved-difference', 'permitted-difference',
      'no-difference-observed'].find(kind => seen.has(kind)) || 'unassessed';
    const action = actions[outcome === 'unassessed' ? status : outcome];
    return { id, sha256, operator, status, outcome, observations, action };
  });
  return { sourceSha256: plan.sourceSha256, planId: plan.planId, receiptSha256, baselineConflicts, results };
}

module.exports = { assess };
