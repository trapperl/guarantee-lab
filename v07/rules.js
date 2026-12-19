"use strict";
const {parse} = require("./parse");
const {orders} = require("./orders");

function fail(line, message) {
  throw Object.assign(new Error(`Requirement line ${line}: ${message}`), {line});
}

// Keep the English predicate independent of both compiled forms. Contracts
// have no negation, so build each guard's complement alongside the guard.
function atom(text, line, operand) {
  const parts = /^(\w+) is ([a-z ]+) (\w+)$/.exec(text);
  if (!parts) fail(line, `Expected a comparison, got "${text}".`);
  const [, a, relation, b] = parts;
  const left = operand(a, line), right = operand(b, line);
  const eq = `${a} ≡ ${b}`, ne = `(${a} < ${b} ⊎ ${b} < ${a})`;
  function comparison(op, yes, no, compare) {
    return {body:`${a} ${op} ${b}`, yes, no, test:args => compare(left(args), right(args))};
  }
  switch (relation) {
    case "below":
    case "less than": return comparison("<", `${a} < ${b}`, `${b} ≤ ${a}`, (x,y) => x < y);
    case "above":
    case "greater than": return comparison(">", `${b} < ${a}`, `${a} ≤ ${b}`, (x,y) => x > y);
    case "at most": return comparison("<=", `${a} ≤ ${b}`, `${b} < ${a}`, (x,y) => x <= y);
    case "at least": return comparison(">=", `${b} ≤ ${a}`, `${a} < ${b}`, (x,y) => x >= y);
    case "equal to": return comparison("==", eq, ne, (x,y) => x === y);
    case "not equal to": return comparison("!=", ne, eq, (x,y) => x !== y);
    default: fail(line, `Unknown comparison "${relation}".`);
  }
}

function combine(terms, all) {
  if (terms.length === 1) return terms[0];
  const join = (key, op) => "(" + terms.map(t => t[key]).join(` ${op} `) + ")";
  return {
    body:join("body", all ? "&&" : "||"),
    yes:join("yes", all ? "×" : "⊎"),
    no:join("no", all ? "⊎" : "×"),
    test:args => all ? terms.every(t => t.test(args)) : terms.some(t => t.test(args))
  };
}

function generate(text) {
  if (typeof text !== "string" || text.length > 16384) fail(1, "Expected at most 16,384 characters.");
  const rows = text.split(/\r\n?|\n/).map((s,i) => ({
    line:i+1, text:s.trim().replace(/[ \t]+/g, " ")
  })).filter(row => row.text);
  const header = rows.shift();
  const signature = /^Function (\w+)\((\w+(?:, ?\w+)*)\)\.$/.exec(header?.text);
  const pair = /^The (\w+) function takes (\w+) and (\w+)\.$/.exec(header?.text);
  if (!signature && !pair) fail(header?.line ?? 1, "Start with Function name(a, b).");
  const fn = (signature || pair)[1];
  const params = signature ? signature[2].split(/, ?/) : pair.slice(2);
  if (params.length > 5) fail(header.line, "Use one to five inputs.");

  const constants = new Set(), scope = [], rules = [];
  function operand(word, line) {
    const index = params.indexOf(word);
    if (index >= 0) return args => args[index];
    const value = Number(word);
    if (!/^(0|[1-9][0-9]{0,2})$/.test(word) || value > 255)
      fail(line, `Expected an input or a byte from 0 to 255, got "${word}".`);
    constants.add(value);
    return () => value;
  }
  // Each atom repeats its subject. "and" binds more tightly than "or".
  function condition(s, line) {
    return combine(s.split(/ or (?=\w+ is )/).map(group =>
      combine(group.split(/ and (?=\w+ is )/).map(t => atom(t, line, operand)), true)
    ), false);
  }
  for (const {line, text:s} of rows) {
    let m;
    if (rules.length && !rules.at(-1).guard) fail(line, "Nothing may follow a default return.");
    if ((m = /^Require (.+)\.$/.exec(s))) {
      if (rules.length) fail(line, "Put requirements before all return rules.");
      scope.push({line, ...condition(m[1], line)});
    } else if ((m = /^When (.+), return (\w+)\.$/.exec(s))) {
      rules.push({line, guard:condition(m[1], line), word:m[2], value:operand(m[2], line)});
    } else if ((m = /^(Otherwise, return|Return) (\w+)\.$/.exec(s))) {
      if (!rules.length && m[1] !== "Return") fail(line, "Otherwise needs a preceding When.");
      if (rules.length && m[1] === "Return") fail(line, "Use Otherwise after When.");
      rules.push({line, word:m[2], value:operand(m[2], line)});
    } else fail(line, `Unsupported sentence "${s}".`);
  }
  if (!rules.length) fail(rows.at(-1)?.line ?? header.line, "Specify at least one return rule.");

  const code = [], origins = [];
  function emit(s, line) { code.push(s); origins.push(line); }
  emit("#[total]", header.line);
  emit(`pub fn ${fn}(${params.map(p => p + ": u8").join(", ")}) -> u8`, header.line);
  for (const s of scope) emit(`    requires scope_${s.line} { ${s.yes} }`, s.line);
  const complements = [];
  for (const r of rules) {
    const guard = r.guard ? r.guard.yes : complements.join(" × ");
    emit(`    ensures rule_${r.line} { ${guard ? guard + " → " : ""}result ≡ ${r.word} }`, r.line);
    if (r.guard) complements.push(r.guard.no);
  }
  emit("{", header.line);
  for (const [i,r] of rules.entries()) {
    // The last explicit rule is valid as a tail only if coverage is proven below.
    const branch = i < rules.length-1 ? `if ${r.guard.body} ` : "";
    emit(rules.length === 1 ? `    ${r.word}` :
      `    ${i ? "else " : ""}${branch}{ ${r.word} }`, r.line);
  }
  emit("}", rules.at(-1).line);
  const source = code.join("\n") + "\n";
  let program;
  try { program = parse(source); }
  catch (e) { fail(origins[e.line-1] ?? header.line, e.message.replace(/^Line \d+: /, "")); }

  // Include literals from both sides so even an emission error cannot hide
  // an order class. Equalities, comparisons and selected operands are stable
  // within each class, so one representative suffices.
  const show = args => params.map((p,i) => `${p}=${args[i]}`).join(", ");
  let first, gap, closest, prefix = -1;
  for (const {args} of orders(params.length, [...constants, ...program.constants])) {
    let excluded = -1;
    for (const [i,s] of scope.entries()) {
      const ok = s.test(args);
      if (ok !== program.pre[i].test(args)) fail(s.line, `Scope mismatch at ${show(args)}.`);
      if (!ok && excluded < 0) excluded = i;
    }
    if (excluded >= 0) {
      if (excluded > prefix) { prefix = excluded; closest = args; }
      continue;
    }
    let match;
    for (const [i,r] of rules.entries()) {
      const active = r.guard ? r.guard.test(args) : !match;
      if (active !== (program.post[i].active?.(args) ?? true))
        fail(r.line, `Guard mismatch at ${show(args)}.`);
      if (!active) continue;
      if (match) fail(r.line, `Overlap with line ${match.line} at ${show(args)}.`);
      match = r;
    }
    if (!match) { gap ??= args; continue; }
    first ??= {args, line:match.line};
    match.live = true;
    const actual = program.run(args);
    if (actual !== match.value(args) || !program.post.every(c => c.test(args, actual)))
      fail(match.line, `Generated result disagrees with the rule at ${show(args)}.`);
  }
  if (gap) fail(rules.at(-1).line, `Gap in the rules. What should ${fn} return for ${show(gap)}?`);
  if (!first) fail(scope[prefix].line, `Empty scope. No input satisfies the requirements through this line. ${show(closest)} fails here.`);
  const dead = rules.find(r => !r.live);
  if (dead) fail(dead.line, `Dead rule. No in-scope input matches it. For example, ${show(first.args)} selects line ${first.line}.`);
  return source;
}

module.exports = {generate};
