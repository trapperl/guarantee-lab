"use strict";

// Source inventory only. The compiler's parser/{items,signatures,types}.rt
// defines the header shapes. Never expand a macro or interpret a clause here.
const clauses = new Set(["requires", "ensures", "ghost", "always", "canceled",
  "panics_only_if", "spec", "total_if"]);
const modifiers = new Set(["final", "const", "async", "unsafe", "safe", "asm", "default"]);
const close = new Map([["(", ")"], ["[", "]"], ["{", "}"]]);
const identifier = /^(?:r#)?[_\p{XID_Start}][_\p{XID_Continue}]*$/u;

// Recognize likely AnTT regions so comments such as "{- } -}" and "-- }"
// there cannot terminate a clause. A Rust-style body can start with "{-x}".
function anttStart(t) {
  let i = t.length - 1;
  if (t[i]?.quoted && t[i-1]?.word === "for") return true;
  if (t[i]?.word === ":" || t[i]?.word === "=") i--;
  if (t[i]?.id && !clauses.has(t[i].word)) i--;
  if (t[i]?.word === "*") i--;
  return clauses.has(t[i]?.word);
}

function lex(source, warn, note) {
  const tokens = [], stack = [];
  const pattern = /\s+|\/\/[^\r\n]*|\/\*|[bc]?r#*"|[bc]?"|b?'(?:\\(?:x[\da-fA-F]{2}|u\{[\da-fA-F_]+\}|.)|[^\\'\r\n])'|(?:r#)?[_\p{XID_Start}][_\p{XID_Continue}]*|->|::|./uy;
  let at = 0, line = 1;
  while (at < source.length) {
    const start = at, first = line, antt = stack.at(-1)?.antt;
    pattern.lastIndex = at;
    const word = pattern.exec(source)[0];
    at += word.length;
    let skip = false, quoted = false;
    if (/^\s/.test(word) || word.startsWith("//")) skip = true;
    else if (antt && source.startsWith("--", start) && /[\s(){}.;,@]/.test(source[start-1])) {
      skip = true;
      while (at < source.length && !/[\r\n]/.test(source[at])) at++;
    } else if (word === "/*" || (antt && source.startsWith("{-", start))) {
      skip = true;
      const open = source.slice(start, start+2), end = open === "/*" ? "*/" : "-}";
      let depth = 1;
      at = start+2;
      while (at < source.length && depth) {
        if (source.startsWith(open, at)) { depth++; at += 2; }
        else if (source.startsWith(end, at)) { depth--; at += 2; }
        else at++;
      }
      if (depth) warn(first, "Unclosed block comment. Later items may be missing.");
    } else if (word.endsWith('"') || (antt && word === "«")) {
      quoted = true;
      const raw = word.includes("r"), end = word === "«" ? "»" : '"';
      if (raw) {
        const fence = '"' + word.slice(word.indexOf("r")+1, -1);
        const pos = source.indexOf(fence, at);
        if (pos === -1) warn(first, "Unclosed raw string. Later items may be missing.");
        at = pos === -1 ? source.length : pos + fence.length;
      } else {
        while (at < source.length && source[at] !== end) {
          at += source[at] === "\\" && at+1 < source.length ? 2 : 1;
        }
        if (at < source.length) at++;
        else warn(first, "Unclosed quoted text. Later items may be missing.");
      }
      if (/\bfn\s+(?:r#)?[_\p{XID_Start}]/u.test(source.slice(start, at))) {
        note(first, "Skipped function-like text inside a literal.");
      }
    }
    for (let p = start; p < at; p++) {
      if (source[p] === "\n" || source[p] === "\r" && source[p+1] !== "\n") line++;
    }
    if (skip) continue;
    const token = {word, start, end:at, line:first, quoted, id:identifier.test(word)};
    if (close.has(word)) {
      token.antt = antt || (word === "{" && anttStart(tokens));
      stack.push(token);
    } else if (word === ")" || word === "}" || word === "]") {
      if (close.get(stack.at(-1)?.word) === word) stack.pop().mate = tokens.length;
      else warn(first, "Unexpected " + word + ". Item boundaries may be unreliable.");
    }
    tokens.push(token);
  }
  for (const token of stack) warn(token.line, "Unclosed " + token.word + ". Later items may be missing.");
  return tokens;
}

function items(source,{offsets=false}={}) {
  const functions = [], warnings = [];
  const warn = (line, message) => warnings.push({line, message});
  const errors = [];
  const t = lex(source, (line, message) => { errors.push(line); warn(line, message); }, warn);
  errors.sort((a,b) => a-b);
  let errorIndex = 0;
  const word = i => t[i]?.word;
  const span = (a, b) => b > a ? source.slice(t[a].start, t[b-1].end) : "";
  const after = i => close.has(word(i)) ? (t[i].mate ?? t.length) + 1 : i + 1;
  const clauseAt = i => clauses.has(word(i)) || word(i) === "for" && t[i+1]?.quoted;
  const namedFn = i => word(i) === "fn" && t[i+1]?.id;

  // Skip a generic parameter/argument list, including Fn(...) bounds, arrows
  // and braced constants. Comparisons inside a clause or body never get here.
  function generics(i, end) {
    let depth = 1, j = i+1;
    for (; j < end; j = after(j)) {
      if (word(j) === "<") depth++;
      if (word(j) === ">" && --depth === 0) return j+1;
      if (word(j) === ";" || namedFn(j)) break;
    }
    warn(t[i].line, "Could not delimit generic parameters or arguments.");
    // Do not rescan the same suffix once for every unmatched '<'.
    return Math.min(j, end);
  }

  function readFunction(start, sig, fn, visibility, total, unconfined, scope) {
    const name = word(fn+1), end = scope.end;
    const before = warnings.length;
    function problem(message) { warn(t[fn].line, name + " — " + message); }
    let i = fn+2;
    if (word(i) === "<") i = generics(i, end);
    if (word(i) !== "(" || t[i].mate === undefined) {
      problem("Could not locate the parameter list. Function omitted.");
      return i;
    }
    i = after(i);
    const arrow = word(i) === "->";
    if (arrow) i++;
    const typeStart = i;
    let typeEnd;
    while (i < end && word(i) !== "{" && word(i) !== ";") {
      if (namedFn(i) || word(i) === "pub" || word(i) === "#") break;
      if (word(i) === "where" || word(i) === "logic" && t[i+1]?.id) typeEnd ??= i;
      if (clauseAt(i) && word(i-1) !== "::" && word(i-1) !== "->") break;
      i = word(i) === "<" ? generics(i, end) : after(i);
    }
    if (i > end) {
      problem("Incomplete signature. Function omitted.");
      return end;
    }
    const returnType = arrow ? span(typeStart, typeEnd ?? i) : "";
    if (arrow && !returnType || !arrow && (typeEnd ?? i) > typeStart) {
      problem("Unrecognized signature. Check its clauses manually.");
    }
    const signature = span(sig, i), found = [], counts = new Map();
    while (i < end && clauseAt(i)) {
      const line = t[i].line;
      let kind = word(i++), label = "";
      if (word(i) === "*") { kind += "*"; i++; }
      if (t[i]?.id || kind === "for" && t[i]?.quoted) {
        label = span(i, i+1);
        i++;
      }
      if (kind === "ghost" && word(i) === ":") i++;
      if (word(i) !== "{" || t[i].mate === undefined) {
        warn(line, name + " — Incomplete " + kind + " clause. Function omitted.");
        return i;
      }
      const n = (counts.get(kind) || 0) + 1;
      counts.set(kind, n);
      const text = source.slice(t[i].end, t[t[i].mate].start).trim();
      if (!text) warn(line, name + " — Empty " + kind + " clause.");
      found.push({kind, name:label || kind + "#" + n, line, text});
      i = after(i);
    }
    if (i >= end || (word(i) !== ";" && (word(i) !== "{" || t[i].mate === undefined))) {
      problem("Could not locate the body or declaration terminator. Function omitted.");
      return Math.min(i, end);
    }
    const next = after(i);
    if (word(next) === "{" || clauseAt(next) && word(next) !== "ghost") {
      problem("Unexpected block after the apparent body. Check the clause boundaries.");
    }
    const context = scope.context;
    while (errors[errorIndex] < t[start].line) errorIndex++;
    const uncertain = warnings.length > before || errors[errorIndex] <= t[next-1].line;
    functions.push({
      ...(offsets ? {startOffset:t[start].start,endOffset:t[next-1].end} : {}),
      name, line:t[fn].line, startLine:t[start].line, endLine:t[next-1].line,
      public:!!visibility, visibility, context, traitPublic:scope.traitPublic,
      method:context === "impl" || context === "trait", total, unconfined, signature, returnType, uncertain,
      clauses:found, body:word(i) === ";" ? "" : span(i, next), source:span(start, next)
    });
    return next;
  }

  // Only modules, traits, impls and extern blocks contain items we inventory.
  // Keep a stack to support deeply nested files without recursive descent.
  const scopes = [{context:"free", end:t.length, traitPublic:false}];
  for (let i = 0; i < t.length;) {
    const scope = scopes.at(-1);
    if (i === scope.end) { scopes.pop(); i++; continue; }
    const start = i;
    let total = false, unconfined = false;
    while (word(i) === "#" && word(i+1) === "[") {
      if (word(i+2) === "total" && word(i+3) === "]") total = true;
      if (word(i+2) === "unconfined" && word(i+3) === "]") unconfined = true;
      i = after(i+1);
    }
    const sig = i;
    if (word(i) === "pub") {
      i++;
      if (word(i) === "(") i = after(i);
    }
    const visibility = span(sig, Math.min(i, t.length));
    while (modifiers.has(word(i))) i++;
    let key = word(i);
    if (key === "extern") {
      i += t[i+1]?.quoted ? 2 : 1;
      if (word(i) === "fn") key = "fn";
    }
    if (i >= scope.end) {
      warn(t[start].line, "Incomplete item header.");
      i = scope.end;
      continue;
    }
    if (key === "fn" && namedFn(i)) {
      i = readFunction(start, sig, i, visibility, total, unconfined, scope);
    } else if (["mod", "trait", "impl", "extern"].includes(key)) {
      if (key !== "extern") i++;
      while (i < scope.end && word(i) !== "{" && word(i) !== ";" && !namedFn(i)) {
        i = word(i) === "<" ? generics(i, scope.end) : after(i);
      }
      if (word(i) === "{" && t[i].mate !== undefined) {
        scopes.push({context:key === "mod" ? "free" : key, end:t[i].mate,
          traitPublic:key === "trait" && !!visibility});
        i++;
      } else if (word(i) === ";") i++;
      else warn(t[start].line, "Could not delimit " + key + " item.");
    } else if (word(i) === "!" && (close.has(word(i+1)) || word(i-1) === "macro_rules")) {
      // Inner attributes (#![...]) aren't macros.
      if (word(i-1) !== "#") warn(t[i].line, "Skipped a macro. Generated items are not inventoried.");
      i = after(i + (word(i-1) === "macro_rules" ? 2 : 1));
    } else {
      if (key === "fn" && word(i+1) !== "(") warn(t[i].line, "Unrecognized fn syntax.");
      if (key === "{" && t[i].mate !== undefined) {
        for (let p = i+1; p < t[i].mate; p++) {
          if (namedFn(p)) {
            warn(t[p].line, "Skipped function-like text inside an unrecognized block.");
            break;
          }
        }
      }
      i = after(i);
    }
  }
  warnings.sort((a,b) => a.line - b.line);
  return {functions, warnings};
}

module.exports = {items,lex};
