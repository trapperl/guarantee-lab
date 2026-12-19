'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { analyze } = require('./analyze');

// The handwritten functions describe concrete byte behavior. They do not use
// the parser, the class generator, or any of the analyzer's own predicates.
function compareAll(arity, candidate, reference, spec) {
  const counts = {
    ambiguous: 0, unconstrained: 0, contradiction: 0, violations: 0,
    scopeLost: 0, scopeAdded: 0, extraChoices: 0, missingExpected: 0, wrongReturn: 0
  };
  const first = {};
  const guards = Object.entries(spec.guards);
  const activity = Object.fromEntries(guards.map(([label]) => [label, 0]));
  let inputs = 0, referenceInputs = 0, addedResults = 0;
  const covered = 256 ** arity;
  for (let code = 0; code < covered; ++code) {
    const x = arity === 1 ? code : code >> 8;
    const y = arity === 1 ? undefined : code & 255;
    const included = spec.includes(x, y);
    const expected = spec.reference(x, y);
    const wanted = expected !== undefined;
    const both = included && wanted;
    const actual = included ? spec.body(x, y) : undefined;
    const allowed = [];
    if (included) {
      ++inputs;
      for (const [label, guard] of guards) if (guard(x, y)) ++activity[label];
      for (let r = 0; r < 256; ++r) if (spec.permits(x, y, r)) allowed.push(r);
    }
    if (wanted) ++referenceInputs;
    const extras = both ? allowed.filter(r => r !== expected) : [];
    addedResults += extras.length;
    const events = {
      ambiguous: allowed.length > 1,
      unconstrained: allowed.length === 256,
      contradiction: included && !allowed.length,
      violations: included && !allowed.includes(actual),
      scopeLost: wanted && !included,
      scopeAdded: included && !wanted,
      extraChoices: extras.length > 0,
      missingExpected: both && !allowed.includes(expected),
      wrongReturn: both && actual !== expected
    };
    for (const kind in events) {
      if (!events[kind]) continue;
      if (++counts[kind] === 1) {
        // Increasing base-256 codes put the lexicographically first witness first.
        first[kind] = {
          args: arity === 1 ? [x] : [x, y], included, actual, expected,
          allowedCount: included ? allowed.length : undefined,
          sample: included ? allowed.slice(0, 3) : undefined, alternative: extras[0]
        };
      }
    }
  }
  const got = analyze(candidate, reference);
  assert.equal(got.covered, covered);
  assert.equal(got.inputs, inputs);
  assert.equal(got.excluded, covered - inputs);
  assert.equal(got.referenceInputs, referenceInputs);
  assert.equal(got.addedResults, addedResults);
  assert.deepEqual(got.counts, counts);
  assert.deepEqual(Object.fromEntries(got.activity.map(c => [c.label, c.inputs])), activity);
  assert.deepEqual(Object.keys(got.witnesses).sort(), Object.keys(first).sort());
  for (const [kind, witness] of Object.entries(first)) {
    for (const field of Object.keys(witness)) {
      assert.deepEqual(got.witnesses[kind][field], witness[field], kind + '.' + field);
    }
  }
  assert.deepEqual(got.questions.map(q => q.args), first.ambiguous ? [first.ambiguous.args] : []);
  return got;
}

test('one byte: distinct alternatives, collisions, free results and nested implications', () => {
  const candidate = `#[total] pub fn choose(x: u8) -> u8
    requires positive { 0 < x }
    ensures options { x < 8 → result ≡ x ⊎ 4 ≡ result }
    ensures force { 5 ≤ x × x ≤ 8 → result ≡ 9 }
    ensures except { x ≡ 255 → result ≡ x → result ≡ 0 }
    ensures dormant { x ≡ 0 → result ≡ 0 }
    { if x == 8 { 9 } else { x } }`;
  const reference = `#[total] pub fn choose(x: u8) -> u8
    requires { x < 13 ⊎ 13 < x }
    ensures { result ≡ x }
    { x }`;
  const got = compareAll(1, candidate, reference, {
    includes: x => x !== 0,
    reference: x => x === 13 ? undefined : x,
    body: x => x === 8 ? 9 : x,
    permits(x, _, r) {
      if (x < 5) return r === x || r === 4;
      if (x < 8) return false;
      if (x === 8) return r === 9;
      return x !== 255 || r !== 255;
    },
    guards: {
      options: x => x < 8, force: x => x >= 5 && x <= 8,
      except: x => x === 255, dormant: x => x === 0
    }
  });
  assert.deepEqual(got.emptyClauses.map(c => c.label), ['dormant']);
  assert.deepEqual(got.witnesses.ambiguous.args, [1]);
  assert.equal(got.verdict, 'block');
});

test('two bytes: tied arguments, compound guards, reference-only bounds and changes in scope', () => {
  const candidate = `#[total] pub fn pick(a: u8, b: u8) -> u8
    requires { 0 < a ⊎ b ≤ 1 }
    ensures selection { a < b ⊎ b < a → result ≡ a ⊎ result ≡ b }
    ensures prefer { a < 4 × a < b ⊎ b ≡ 255 → result ≡ b }
    ensures tie { a ≡ b → result ≡ 0 ⊎ result ≡ a }
    {
      let lo = if a <= b { a } else { b };
      if a == b || b == 255 && a != 0 { b } else { lo }
    }`;
  const reference = `#[total] pub fn pick(a: u8, b: u8) -> u8
    requires { a ≤ 253 × 1 ≤ b }
    ensures { a ≤ b × result ≡ b ⊎ b < a × result ≡ a }
    { if a < b { b } else { a } }`;
  const prefer = (a, b) => (a < 4 && b > a) || b === 255;
  compareAll(2, candidate, reference, {
    includes: (a, b) => !(a === 0 && b > 1),
    reference: (a, b) => a >= 254 || b === 0 ? undefined : Math.max(a, b),
    body: (a, b) => b === 255 && a > 0 ? 255 : Math.min(a, b),
    permits(a, b, r) {
      if (prefer(a, b)) return r === b;
      return r === a || r === (a === b ? 0 : b);
    },
    guards: { selection: (a, b) => a !== b, prefer, tie: (a, b) => a === b }
  });
});

test('five bytes: weakly increasing tuples and more than 2^40 additional results', () => {
  const header = '#[total] pub fn tail(a: u8, b: u8, c: u8, d: u8, e: u8) -> u8';
  const candidate = header + `
    requires { a ≤ b × b ≤ c × c ≤ d × d ≤ e }
    ensures flat { a ≡ e → result ≡ a }
    { e }`;
  const reference = header + ' ensures { result ≡ a } { a }';
  const got = analyze(candidate, reference);
  // Adding offsets 0..4 maps each weakly increasing tuple to a five-element
  // subset of 0..259. Exactly 256 tuples have identical endpoints.
  const included = 260 * 259 * 258 * 257 * 256 / 120;
  const free = included - 256;
  assert.equal(got.referenceInputs, 256 ** 5);
  assert.equal(got.inputs, included);
  assert.equal(got.inScopeClasses, 16);
  assert.equal(got.activity[0].inputs, 256);
  assert.equal(got.addedResults, free * 255);
  assert.deepEqual(got.counts, {
    ambiguous: free, unconstrained: free, contradiction: 0, violations: 0,
    scopeLost: 256 ** 5 - included, scopeAdded: 0, extraChoices: free,
    missingExpected: 0, wrongReturn: free
  });
  assert.deepEqual(got.witnesses.scopeLost.args, [0, 0, 0, 1, 0]);
  assert.deepEqual(got.witnesses.wrongReturn.args, [0, 0, 0, 0, 1]);
});
