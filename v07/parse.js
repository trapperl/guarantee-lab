"use strict";

// Compile a single, comparison-only function to closures. Source is never
// evaluated as JavaScript. Even unreachable branches must parse completely.
const reserved = new Set((
  "fn pub impl static unsafe struct trait as use mut ref self enum true false " +
  "if else while loop for match return let continue break in where const mod move crate type async await " +
  "dyn super result requires ensures total u8 specs types ghost extern abstract become box do final " +
  "macro override priv try typeof unsized virtual yield"
).split(" "));
const compare = new Map([
  ["<", (a,b) => a < b], ["≤", (a,b) => a <= b], ["≡", (a,b) => a === b],
  [">", (a,b) => a > b], [">=", (a,b) => a >= b], ["<=", (a,b) => a <= b],
  ["==", (a,b) => a === b], ["!=", (a,b) => a !== b]
]);
const contractOps = new Map([["×",3], ["⊎",2], ["→",1]]);
const bodyOps = new Map([["&&",3], ["||",2]]);
const isByte = n => Number.isInteger(n) && n >= 0 && n <= 255;

function fail(line, message) {
  throw Object.assign(new SyntaxError(`Line ${line}: ${message}`), {line});
}

function tokenize(source) {
  if (typeof source !== "string" || source.length > 16384) fail(1, "Expected up to 16,384 characters of source.");
  const tokens = [];
  const re = /[ \t]+|\r\n?|\n|\/\/[^\r\n\u2028\u2029]*|[A-Za-z_][A-Za-z_0-9]*|[0-9]+|->|<=|>=|==|!=|&&|\|\||[#\[\]():,;{}=<>≡≤→×⊎]/y;
  let line = 1;
  while (re.lastIndex < source.length) {
    const i = re.lastIndex;
    const word = re.exec(source)?.[0];
    if (!word) fail(line, `Unsupported character ${JSON.stringify(source[i])}.`);
    if (word[0] === "\r" || word[0] === "\n") line++;
    else if (!/^[ \t/]/.test(word)) {
      if (tokens.length >= 4096) fail(line, "At most 4,096 tokens are supported.");
      tokens.push({word, line});
    }
  }
  tokens.push({word:"", line});
  return tokens;
}

function parse(source) {
  const tokens = tokenize(source);
  let at = 0;
  const peek = () => tokens[at].word;
  const line = () => tokens[at].line;
  const error = message => fail(line(), message);
  const take = () => tokens[at++].word;
  function expect(word) {
    if (peek() !== word) error(`Expected ${word}, found ${peek() || "end of file"}.`);
    take();
  }
  function name() {
    if (!/^[a-z][a-z0-9_]*$/.test(peek()) || reserved.has(peek())) {
      error("Expected a non-reserved lowercase identifier.");
    }
    return take();
  }
  for (const word of ["#", "[", "total", "]", "pub", "fn"]) expect(word);
  const fn = name(), params = [], inputs = new Map(), constants = new Set();
  expect("(");
  for (;;) {
    if (params.length >= 5) error("At most five u8 parameters are supported.");
    if (inputs.has(peek()) || peek() === fn) error("Parameters must be distinct and cannot shadow the function.");
    const param = name(), index = params.length;
    expect(":");
    expect("u8");
    inputs.set(param, args => args[index]);
    params.push(param);
    if (peek() !== ",") break;
    take();
  }
  expect(")");
  expect("->");
  expect("u8");

  function operand(scope, resultOK) {
    const word = peek();
    if (word === "result") {
      if (!resultOK) error("result is only allowed in ensures.");
      take();
      return {get:(_, result) => result, usesResult:true};
    }
    if (scope.has(word)) return {get:scope.get(take())};
    if (!/^[0-9]+$/.test(word)) error(`Expected an in-scope name or u8 literal, found ${word || "end of file"}.`);
    const value = Number(word);
    if (!isByte(value) || String(value) !== word) error("Use a decimal literal from 0 to 255 without leading zeros.");
    take();
    constants.add(value);
    return {get:() => value};
  }

  // Precedence climbing. Comparisons bind first, then conjunction, disjunction,
  // and finally right-associative implication. A chain of input-only guards
  // is active when all hold. Stop at the first result-dependent guard.
  function formula(scope, mode, depth = 0, min = 1) {
    if (depth > 32) error("Conditions may nest at most 32 levels deep.");
    const body = mode === "body", ops = body ? bodyOps : contractOps;
    let expr;
    if (peek() === "(") {
      take();
      expr = formula(scope, mode, depth+1);
      expect(")");
    } else {
      const a = operand(scope, mode === "ensures");
      const op = peek(), opLine = line();
      if (body ? !["<","<=",">",">=","==","!="].includes(op) : !["<","≤","≡"].includes(op)) {
        error(body ? "Expected a code comparison." : "Use <, ≤ or ≡ in a contract.");
      }
      take();
      const b = operand(scope, mode === "ensures");
      const usesResult = a.usesResult || b.usesResult;
      if (usesResult && (op !== "≡" || (a.usesResult && b.usesResult))) {
        fail(opLine, "Compare result only by ≡ to an input or a u8 literal.");
      }
      const cmp = compare.get(op);
      expr = {usesResult, test:(args,r,env) => cmp(a.get(args,r,env), b.get(args,r,env))};
    }
    while (ops.get(peek()) >= min) {
      const op = take(), precedence = ops.get(op), left = expr;
      const right = formula(scope, mode, depth+1, op === "→" ? precedence : precedence+1);
      const l = left.test, r = right.test;
      const test = precedence === 3 ? (a,b,e) => l(a,b,e) && r(a,b,e)
                 : precedence === 2 ? (a,b,e) => l(a,b,e) || r(a,b,e)
                 : (a,b,e) => !l(a,b,e) || r(a,b,e);
      expr = {test, usesResult:left.usesResult || right.usesResult};
      if (op === "→" && !left.usesResult) {
        expr.active = args => l(args) && (!right.active || right.active(args));
      }
    }
    return expr;
  }

  const pre = [], post = [], labels = new Set();
  while (peek() === "requires" || peek() === "ensures") {
    if (labels.size >= 64) error("At most 64 clauses are supported.");
    if (post.length && peek() === "requires") error("Place requires before ensures.");
    const start = line(), kind = take(), clauses = kind === "ensures" ? post : pre;
    if (labels.has(peek())) error(`Duplicate clause label ${peek()}.`);
    const label = peek() === "{" ? `${kind}#${clauses.length+1}` : name();
    labels.add(label);
    expect("{");
    const {test, active} = formula(inputs, kind);
    expect("}");
    const clause = {label, line:start, test};
    if (active) clause.active = active;
    clauses.push(clause);
  }

  // Each block has a lexical scope. Slots can be reused by disjoint branches.
  // Propagating tail through the chosen branch suppresses intermediate returns.
  function block(parent, depth, tail) {
    expect("{");
    const scope = new Map(parent), bindings = [];
    while (peek() === "let") {
      take();
      if (scope.has(peek()) || peek() === fn) error(`Binding would shadow ${peek()}.`);
      const id = name(), slot = scope.size - inputs.size;
      expect("=");
      const init = expression(scope, depth, false);
      expect(";");
      scope.set(id, (_,r,env) => env[slot]);
      bindings.push({slot, init});
    }
    const value = expression(scope, depth, tail);
    expect("}");
    if (!bindings.length) return value;
    return (args,env,trace) => {
      for (const {slot,init} of bindings) env[slot] = init(args,env,trace);
      return value(args,env,trace);
    };
  }
  function expression(scope, depth, tail) {
    const start = line();
    if (peek() === "if") {
      if (depth >= 32) error("Branches may nest at most 32 levels deep.");
      take();
      const {test} = formula(scope, "body");
      const yes = block(scope, depth+1, tail);
      expect("else");
      const no = peek() === "if" ? expression(scope, depth+1, tail) : block(scope, depth+1, tail);
      return (args,env,trace) => {
        const taken = test(args, undefined, env);
        trace?.push({kind:"branch", line:start, taken});
        return (taken ? yes : no)(args,env,trace);
      };
    }
    const {get} = operand(scope, false);
    return (args,env,trace) => {
      const value = get(args, undefined, env);
      if (tail) trace?.push({kind:"return", line:start, value});
      return value;
    };
  }
  const body = block(inputs, 0, true);
  if (peek()) error("Unexpected trailing text. Supply exactly one function.");
  function run(args, trace) {
    if ((!Array.isArray(args) && !ArrayBuffer.isView(args)) || args.length !== inputs.size) {
      throw new TypeError(`Expected ${inputs.size} u8 arguments.`);
    }
    for (let i=0; i<inputs.size; i++) if (!isByte(args[i])) throw new RangeError("Expected u8 arguments.");
    if (trace !== undefined && !Array.isArray(trace)) throw new TypeError("Expected a trace array.");
    return body(args, [], trace);
  }
  return {fn, params, constants:[...constants].sort((a,b) => a-b), pre, post, run};
}

module.exports = {parse};
