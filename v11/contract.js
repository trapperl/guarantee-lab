"use strict";

const {parse} = require("../v07/parse");
const {orders} = require("../v07/orders");
const {items} = require("../v09/items");

function program(source, name) {
  if (typeof source !== "string" || typeof name !== "string" || !/^[a-z][a-z0-9_]*$/.test(name)) {
    throw new SyntaxError("Expected source text and a lowercase helper name.");
  }
  const {functions, warnings} = items(source);
  // Only explicit free items in this source are in scope. A skipped literal
  // or macro is not a declaration. Reject unreliable item boundaries.
  const problem = warnings.find(w => !/^Skipped (?:a macro\.|function-like text inside a literal\.)/.test(w.message));
  if (problem) throw new SyntaxError(`Line ${problem.line}: ${problem.message}`);
  const matches = functions.filter(f => f.context === "free" && (f.name === name || f.name === "r#" + name));
  if (matches.length !== 1) throw new SyntaxError(`Expected one free ${name} item, found ${matches.length}.`);
  const fn = matches[0];
  if (fn.public || fn.uncertain || !fn.total || fn.unconfined || !fn.body ||
      fn.returnType !== "u8" || !/^fn\b/.test(fn.signature) ||
      fn.clauses.some(c => c.name === "io" || !["requires","ensures"].includes(c.kind))) {
    throw new SyntaxError("Expected a private #[total] u8 helper with an ordinary body and scalar clauses.");
  }
  // Locate the signature without matching 'fn' in a line comment. Preserve
  // every source character and insert only the visibility expected by v07.
  const at = fn.source.replace(/\/\/[^\r\n]*/g, s => " ".repeat(s.length)).search(/\bfn\b/);
  if (at < 0 || !fn.source.startsWith(fn.signature, at)) throw new SyntaxError("Uncertain signature.");
  const p = parse(fn.source.slice(0, at) + "pub " + fn.source.slice(at));
  if (p.fn !== name || p.params.length > 4) throw new SyntaxError("Expected the named helper with 1–4 inputs.");
  return p;
}

// Project an input/output order class onto just its inputs. Representatives
// can shift when the output occupies a rank between inputs, so key by order.
function inputOrder(args, constants) {
  const values = args.concat(constants);
  let key = "";
  for (const x of args) for (const y of values) key += x < y ? "<" : x === y ? "=" : ">";
  return key;
}

function inspectContract(source, name) {
  try {
    const p = program(source, name), arity = p.params.length;
    const groups = new Map(), witnesses = {};
    let classes = 0, pairs = 0, inputs = 0, excluded = 0, unsound = 0, ambiguous = 0;
    for (const {args, weight} of orders(arity + 1, p.constants)) {
      if (!Number.isSafeInteger(weight) || weight <= 0) throw new RangeError("Invalid class weight.");
      classes++;
      pairs += weight;
      const result = args.pop(), actual = p.run(args);
      // Exactly one output per input is the actual return, so its class
      // weight counts inputs directly, including excluded inputs.
      if (result === actual) inputs += weight;
      const failed = p.pre.find(c => !c.test(args));
      if (failed) {
        if (result === actual) {
          excluded += weight;
          witnesses.excluded ??= {args, actual, clause:failed.label};
        }
        continue;
      }
      const key = inputOrder(args, p.constants);
      if (!groups.has(key)) groups.set(key, {inputs:0, pairs:0, allowed:0});
      const group = groups.get(key);
      group.pairs += weight;
      const rejected = p.post.find(c => !c.test(args, result));
      if (!rejected) group.allowed += weight;
      if (result === actual) {
        group.inputs += weight;
        if (rejected) {
          unsound += weight;
          witnesses.unsound ??= {args, actual, clause:rejected.label};
        }
      } else if (!rejected) {
        group.witness ??= {args, actual, alternative:result};
      }
    }
    if (inputs !== 256 ** arity || pairs !== inputs * 256) throw new RangeError("Incomplete coverage.");
    // v07 compares result only for equality with inputs or literals. Every
    // projected class has the same distinct named values up to renaming and
    // the same number of unnamed bytes, all indistinguishable to the post.
    // Thus the number of permitted bytes is uniform within the class.
    for (const group of groups.values()) {
      if (group.pairs !== 256 * group.inputs) throw new RangeError("Incomplete output coverage.");
      if (group.allowed > group.inputs) {
        ambiguous += group.inputs;
        witnesses.ambiguous ??= group.witness;
      }
    }
    const status = excluded || unsound || ambiguous ? "gap" : "exact";
    return {status, name, params:p.params, classes, inputs, pairs, admitted:inputs-excluded,
      excluded, unsound, ambiguous, witnesses};
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof RangeError) {
      return {status:"unsupported", reason:error.message};
    }
    throw error;
  }
}

module.exports = {inspectContract};
