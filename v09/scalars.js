"use strict";

// Contract semantics only. The function body never enters this evaluator.
// Integers in formulas are mathematical naturals. Bounds apply to variables,
// including result, not to intermediate arithmetic or numeric literals.
const widths = new Map([["u8",8], ["u16",16], ["u32",32], ["u64",64], ["usize",32]]);
const bool = {type:"bool", size:2n};
function domain(name) {
  if (name === "bool") return bool;
  if (!widths.has(name)) fail(`unsupported scalar type ${name}`);
  // Without a target, sample usize only within u32. Never exhaust usize.
  return {type:"nat", name, size:1n << BigInt(widths.get(name))};
}
function fail(reason) {
  throw new SyntaxError(reason);
}

function signature({name, signature, returnType}) {
  if (typeof signature !== "string" || signature.length > 4096) fail("missing or oversized signature");
  const match = /^\s*(?:pub(?:\s*\(\s*(?:crate|super)\s*\))?\s+)?(?:const\s+)?(?:unsafe\s+)?fn\s+([a-zA-Z_]\w*)\s*\(([^()]*)\)\s*->\s*(\w+)\s*$/.exec(signature);
  if (!match || match[1] !== name || match[3] !== returnType) fail("expected a plain scalar function signature");
  const params = new Map();
  const fields = match[2].trim().split(",");
  if (fields[fields.length-1] === "") fields.pop();
  for (const field of fields) {
    const param = /^\s*([a-zA-Z_]\w*)\s*:\s*(\w+)\s*$/.exec(field);
    if (!param) fail("expected named scalar parameters");
    const [, id, type] = param;
    if (params.has(id) || ["result","true","false","_"].includes(id)) fail(`ambiguous parameter ${id}`);
    if (params.size >= 12) fail("more than 12 parameters");
    params.set(id, {index:params.size, cuts:new Set(), ...domain(type)});
  }
  return {params, output:domain(returnType)};
}

// [precedence, operand type, result type, operation]. Equality accepts
// matching scalar types. Do not coerce booleans to propositions.
const ops = new Map([
  ["→", [1,"prop","prop",(a,b) => !a || b]],
  ["⊎", [2,"prop","prop",(a,b) => a || b]],
  ["×", [3,"prop","prop",(a,b) => a && b]],
  ["≡", [4,"same","prop",(a,b) => a === b]],
  ["<", [4,"nat","prop",(a,b) => a < b]],
  ["≤", [4,"nat","prop",(a,b) => a <= b]],
  ["+", [5,"nat","nat",(a,b) => a + b]],
  ["∸", [5,"nat","nat",(a,b) => a > b ? a - b : 0n]],
  ["*", [6,"nat","nat",(a,b) => a * b]]
]);
const constants = new Map([
  ["true", ["bool",true]], ["false", ["bool",false]],
  ["⊤", ["prop",true]], ["⊥", ["prop",false]]
]);

function compile(fn) {
  if (!fn || fn.uncertain) fail("missing or ambiguous function");
  const {params, output} = signature(fn);
  if (!Array.isArray(fn.clauses) || fn.clauses.length > 64) fail("expected up to 64 clauses");
  const pre = [], post = [], literals = new Set(), hints = [];
  const labels = new Set();
  function number(value) {
    literals.add(value);
    return {type:"nat", get:() => value, literal:value};
  }
  let cost = 0;
  for (const clause of fn.clauses) {
    if (!clause) fail("missing clause");
    const {kind, name, line, text} = clause;
    const error = why => fail(`${name || kind}${line ? " (line " + line + ")" : ""}: ${why}`);
    if (kind !== "requires" && kind !== "ensures") error(`unsupported clause kind ${kind}`);
    if (kind === "requires" && post.length) error("requires after ensures");
    if (name && labels.has(name)) error("duplicate clause label");
    if (name) labels.add(name);
    if (name === "io") error("unsupported I/O contract");
    if (typeof text !== "string" || text.length > 4096) error("missing or oversized clause");
    const tokens = text.match(/[a-zA-Z_]\w*|0x[\da-fA-F]+|\d+|[^\s]/gu) || [];
    cost += tokens.length;
    if (tokens.length > 256 || cost > 1024) error("contract token limit reached");
    let at = 0;
    function atom(depth) {
      const token = tokens[at++];
      if (token === "(") {
        const term = expression(1, depth+1);
        if (tokens[at++] !== ")") error("expected )");
        return term;
      }
      if (token === "result") {
        if (kind !== "ensures") error("result outside ensures");
        return {type:output.type, get:(_,r) => r, result:true};
      }
      if (params.has(token)) {
        const {type,index,cuts} = params.get(token);
        return {type, get:args => args[index], cuts};
      }
      if (constants.has(token)) {
        const [type,value] = constants.get(token);
        return {type, get:() => value};
      }
      if (/^\d/.test(token)) {
        if (token.length > 24) error("literal exceeds 24 digits");
        return number(BigInt(token));
      }
      error(token ? `unsupported term ${token}` : "expected an operand");
    }
    function expression(min, depth) {
      if (depth > 32) error("clause nesting limit reached");
      let term = atom(depth);
      while (ops.get(tokens[at])?.[0] >= min) {
        const op = tokens[at++];
        const [prec, input, type, apply] = ops.get(op);
        const left = term, right = expression(op === "→" ? prec : prec+1, depth+1);
        if (left.type !== right.type || (input === "same" ? left.type === "prop" : left.type !== input)) {
          error(`invalid operand types for ${op}`);
        }
        if (type === "nat" && left.literal !== undefined && right.literal !== undefined) {
          term = number(apply(left.literal, right.literal));
          continue;
        }
        // Result-independent sides of comparisons are useful *candidates*
        // for wide outputs. Every candidate still passes through every clause.
        if (prec === 4) {
          if (right.literal !== undefined) left.cuts?.add(right.literal);
          if (left.literal !== undefined) right.cuts?.add(left.literal);
          if (Boolean(left.result) !== Boolean(right.result)) hints.push((left.result ? right : left).get);
        }
        term = {type, result:left.result || right.result, get:(args,r) => apply(left.get(args,r), right.get(args,r))};
      }
      return term;
    }
    const formula = expression(1, 0);
    if (at !== tokens.length) error(`unsupported or trailing token ${tokens[at]}`);
    if (formula.type !== "prop") error("expected a proposition");
    const list = kind === "ensures" ? post : pre;
    list.push({name:name || `${kind}#${list.length+1}`, test:formula.get});
  }
  if (!post.length) fail("no ensures clause");
  return {params, output, pre, post, literals, hints, cost};
}

// Start with zero and this variable's own cut points, even if all inputs
// fit: output search may still run out of budget.
function values({type,size,cuts}, full, seeds = []) {
  if (type === "bool") return [false,true];
  const set = new Set([0n]);
  function add(n) {
    if (typeof n === "bigint") {
      for (const v of [n, n-1n, n+1n]) if (v >= 0n && v < size) set.add(v);
    }
  }
  // Prefer small boundary examples even when a larger requires bound
  // appears before the first conditional postcondition.
  if (cuts) [...cuts].sort((a,b)=>a<b ? -1 : a>b ? 1 : 0).forEach(add);
  if (full) {
    for (let i = 1n; i < size; i++) set.add(i);
  } else {
    add(1n);
    add(size-1n);
    for (const n of seeds) add(n);
  }
  return [...set];
}

function* tuples(domains, exhaustive, limit) {
  if (!exhaustive) {
    const base = domains.map(d => d[0]);
    yield base;
    for (let i = 0; i < domains.length; i++) {
      for (const v of domains[i].slice(1)) yield base.map((n,j) => i === j ? v : n);
    }
    // Also vary every coordinate together before the capped product.
    const span = Math.max(...domains.map(d => d.length));
    for (let i = 0; i < span; i++) {
      yield domains.map(d => d[i % d.length]);
      yield domains.map((d,j) => d[(i+j) % d.length]);
    }
  }
  const count = domains.reduce((n,d) => Math.min(limit, n*d.length), 1);
  for (let i = 0; i < count; i++) {
    let index = i;
    yield domains.map(d => {
      const val = d[index % d.length];
      index = Math.floor(index/d.length);
      return val;
    });
  }
}

function json(value) {
  return typeof value !== "bigint" ? value :
    value <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(value) : String(value);
}

function read(value, domain, field) {
  if (domain.type === "bool") {
    if (typeof value !== "boolean") fail(`${field} must be a boolean`);
    return value;
  }
  if (!Number.isSafeInteger(value) && !(typeof value === "string" && /^(0|[1-9]\d{0,19})$/.test(value))) {
    fail(`${field} must be a safe integer or unsigned decimal string`);
  }
  const n = BigInt(value);
  if (n < 0n || n >= domain.size) {
    const limit = domain.name === "usize" ? "usize (limited to u32)" : domain.name;
    fail(`${field} outside supported range for ${limit}`);
  }
  return n;
}

// Explicit cases share the same parser, scalar domains, and test closures
// as the search. An excluded input never receives a vacuous passing result.
function checkCase(fn, args, results) {
  try {
    const {params, output, pre, post} = compile(fn);
    if (!Array.isArray(args) || args.length !== params.size) fail(`expected ${params.size} arguments`);
    if (!Array.isArray(results) || !results.length || results.length > 8) fail("expected 1 to 8 candidate results");
    const input = [...params].map(([name,d],i) => read(args[i], d, name));
    const candidates = Array.from(results, (r,i) => read(r, output, `results[${i}]`));
    const failedNames = (clauses, r) => clauses.filter(c => !c.test(input,r)).map(c => c.name);
    const excludedBy = failedNames(pre);
    if (excludedBy.length) return {status:"excluded", args:input.map(json), excludedBy};
    return {status:"included", args:input.map(json), results:candidates.map(r => {
      const failed = failedNames(post,r);
      return {value:json(r), allowed:failed.length === 0, failed};
    })};
  } catch (e) {
    if (!(e instanceof SyntaxError)) throw e;
    return {status:"unknown", reason:e.message};
  }
}

function probe(fn) {
  let model;
  try {
    model = compile(fn);
  } catch (e) {
    if (!(e instanceof SyntaxError)) throw e;
    return {status:"unknown", reason:e.message, checked:0, inputsChecked:0, exhaustive:false};
  }

  const {params, output, pre, post, literals, hints, cost} = model;
  const parameters = [...params.keys()], inputs = [...params.values()];
  let checked = 0, inputsChecked = 0;
  const answer = (status, extra) => ({status, parameters, checked, inputsChecked, exhaustive:false, ...extra});

  // Cap precondition work independently of postcondition evaluations.
  const budget = Math.min(131072, Math.floor(8000000 / cost));
  const inputSize = inputs.reduce((n,d) => n*d.size, 1n);
  const fullInputs = inputSize <= BigInt(Math.min(budget,65536));
  const domains = inputs.map(d => values(d,fullInputs,literals));
  const valid = [];
  const seen = new Set();
  for (const args of tuples(domains, fullInputs, fullInputs ? Number(inputSize) : 1024)) {
    if (!fullInputs) {
      const key = args.join(",");
      if (seen.has(key)) continue;
      if (seen.size >= Math.min(4096,budget)) break;
      seen.add(key);
    }
    inputsChecked++;
    if (pre.every(c => c.test(args))) valid.push(args);
  }
  if (!valid.length) return fullInputs ? answer("empty", {exhaustive:true}) :
    answer("unknown", {reason:"no sampled input satisfied requires"});

  const outputs = output.size * BigInt(valid.length) <= BigInt(budget) ? values(output,true) : null;
  let impossible, ambiguous;
  for (const args of valid) {
    const candidates = outputs || values(output,false, [...hints.map(get => get(args)), ...args, ...literals]);
    const allowed = [];
    for (const r of candidates) {
      if (checked >= budget) return answer("unknown", {reason:"output search budget reached"});
      checked++;
      if (post.every(c => c.test(args,r))) allowed.push(r);
      if (allowed.length === 2) {
        ambiguous ??= {args:args.map(json), allowed:allowed.map(json)};
        // Only a complete return domain can establish a contradiction.
        // Continue across other inputs when we have that domain available.
        if (!outputs) return answer("witness",ambiguous);
        break;
      }
    }
    if (outputs && !allowed.length && !impossible) impossible = args;
  }
  if (ambiguous) return answer("witness", {...ambiguous, ...(impossible ? {impossible:impossible.map(json)} : {})});
  if (impossible) return answer("contradiction", {args:impossible.map(json), exhaustive:fullInputs});
  return fullInputs && outputs ? answer("unique", {exhaustive:true}) :
    answer("unknown", {reason:"bounded search did not find two allowed outputs"});
}

module.exports = {probe, checkCase};
