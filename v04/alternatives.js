"use strict";
const {createHash} = require("node:crypto");
const {parseRequirements, negate} = require("../v03/requirements.js");

const size = 256 * 256;
const comparison = {
  "<": (x,y) => x < y, "<=": (x,y) => x <= y, "==": (x,y) => x === y,
  ">": (x,y) => x > y, ">=": (x,y) => x >= y, "!=": (x,y) => x !== y
};
const reverse = {"<":">", "<=":">=", ">":"<", ">=":"<="};
const scopeEdits = {"<":["<="], "<=":["<"], ">":[">="], ">=":[">"], "==":["<=",">="], "!=":["=="]};

// All tables use row-major byte pairs. Hashes only locate buckets. Exact byte
// comparison is required to combine labels, including across different drafts.
function alternatives(proposals) {
  if (!Array.isArray(proposals) || !proposals.length) throw Error("Expected at least one proposal");
  const results = [], buckets = new Map();
  function add(values, label) {
    if (!values.some(v => v !== -1)) return;
    const bytes = Buffer.from(values.buffer);
    const key = createHash("sha256").update(bytes).digest("hex");
    const bucket = buckets.get(key) ?? [];
    const same = bucket.find(c => bytes.equals(Buffer.from(c.values.buffer)));
    if (same) {
      same.labels.push(label);
      return;
    }
    const candidate = {values, labels:[label]};
    results.push(candidate);
    bucket.push(candidate);
    buckets.set(key, bucket);
  }
  // Finish naming every original before considering any competing reading.
  const originals = proposals.map(({s}, k) => {
    const values = new Int16Array(size).fill(-1);
    for (const i of s.indices) values[i] = s.expected[i];
    add(values, "draft " + (k+1));
    return values;
  });
  proposals.forEach(({s,draft}, k) => {
    challenge(parseRequirements(draft.requirements), s, originals[k],
      (values, label) => add(values, `draft ${k+1}: ${label}`));
  });
  return results;
}

function challenge({parameters, rules, scope}, s, original, add) {
  const [a,b] = parameters;
  const get = (x,i) => typeof x === "number" ? x : x === a ? i >> 8 : i & 255;
  const holds = ([l,op,r],i) => comparison[op](get(l,i),get(r,i));
  const ruleIndex = new Map(rules.map((r,j) => [r.line,j]));
  const owner = new Int8Array(size).fill(-1);
  for (const i of s.indices) owner[i] = ruleIndex.get(s.ruleLine(i));
  function change(label, indices, valueAt) {
    const values = original.slice();
    for (const i of indices) values[i] = valueAt(i);
    add(values, label);
  }
  // The generated reference tries guards in order, with the last return as
  // fallback. This also defines a hypothetical result on newly included pairs.
  function decide(list,i) {
    const match = list.find(r => !r.test || holds(r.test,i)) ?? list.at(-1);
    return get(match.value,i);
  }
  const swapped = new Int16Array(size);
  for (let i=0; i<size; i++) swapped[i] = original[((i & 255) << 8) | (i >> 8)];
  add(swapped, `swap parameters ${a} and ${b}, including scope`);
  for (const [j,rule] of rules.entries()) {
    const {line,test,value} = rule;
    const region = s.indices.filter(i => owner[i] === j);
    for (const replacement of [...parameters,0,1,255]) {
      if (replacement !== value) change(`line ${line} returns ${replacement}`, region, i => get(replacement,i));
    }
    if (!test || rules.length === 1) continue;
    const [left,op,right] = test;
    const ties = s.indices.filter(i => get(left,i) === get(right,i));
    // At a three-way boundary, equality can reasonably follow either adjacent
    // rule. Use the neighboring rule's expression evaluated at the tie itself.
    const targets = new Set();
    for (const i of ties) {
      if (owner[i] !== j) {
        targets.add(j);
        continue;
      }
      function neighbor(k) {
        if (owner[k] >= 0 && owner[k] !== j) targets.add(owner[k]);
      }
      if (left === a || right === a) {
        if ((i >> 8) > 0) neighbor(i-256);
        if ((i >> 8) < 255) neighbor(i+256);
      }
      if (left === b || right === b) {
        if ((i & 255) > 0) neighbor(i-1);
        if ((i & 255) < 255) neighbor(i+1);
      }
    }
    for (const k of targets) {
      change(`line ${line} equality (${left} == ${right}) uses line ${rules[k].line}`,
        ties, i => get(rules[k].value,i));
    }
    const rest = rules.filter(r => r !== rule);
    const edits = [["reverse condition", negate(test)]];
    if (reverse[op]) edits.push(["reverse order", [left,reverse[op],right]]);
    for (const [kind,guard] of edits) {
      change(`line ${line} ${kind}, try ${guard.join(" ")} first`, s.indices,
        i => holds(guard,i) ? get(value,i) : decide(rest,i));
    }
  }

  if (s.indices.length === size) {
    const values = original.slice();
    for (let v=0; v<256; v++) values[257*v] = -1;
    add(values, `exclude equality (${a} == ${b}) from scope`);
  }
  if (!scope.length) return;
  const full = original.slice();
  for (let i=0; i<size; i++) if (full[i] === -1) full[i] = decide(rules,i);
  const note = rules.at(-1).test ? " (last rule as fallback)" : "";
  add(full, "remove all scope restrictions" + note);
  function revise(k, label, replacement) {
    const revised = scope.slice();
    revised[k] = replacement;
    const values = full.slice();
    for (let i=0; i<size; i++) {
      for (const clause of revised) {
        if (!clause) continue;
        const {tests,join} = clause;
        const first = holds(tests[0],i);
        const ok = join === "and" ? first && holds(tests[1],i)
          : join === "or" ? first || holds(tests[1],i) : first;
        if (!ok) { values[i] = -1; break; }
      }
    }
    add(values, label + note);
  }
  for (const [k,{tests,join,line}] of scope.entries()) {
    revise(k, `remove scope line ${line}`, null);
    if (join) {
      const other = join === "and" ? "or" : "and";
      revise(k, `scope line ${line} uses ${other}`, {tests,join:other});
    }
    for (const [n,[left,op,right]] of tests.entries()) {
      for (const other of scopeEdits[op]) {
        const next = tests.slice();
        next[n] = [left,other,right];
        revise(k, `scope line ${line} uses ${next[n].join(" ")}`, {tests:next,join});
      }
    }
  }
}

module.exports = {alternatives};
