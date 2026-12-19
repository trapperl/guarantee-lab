"use strict";

const {parse} = require("../v07/parse");
const {orders} = require("../v07/orders");

const unsupported = reason => ({status:"unsupported", reason});
const admits = (p,args) => p.pre.every(c => c.test(args));
const permits = (p,args,result) => p.post.every(c => c.test(args,result));

function program(fn) {
  // An item's own source omits its enclosing impl, trait or extern block.
  if (!fn || fn.uncertain || fn.context !== "free" || fn.method || !fn.total ||
      !fn.public || !fn.body || fn.returnType !== "u8") {
    throw new SyntaxError("Expected an unambiguous public total u8 function with a body.");
  }
  if (fn.unconfined || !Array.isArray(fn.clauses) ||
      fn.clauses.some(c => !c || c.name === "io" || !["requires","ensures"].includes(c.kind))) {
    throw new SyntaxError("Effects and special clauses are outside the scalar model.");
  }
  const p = parse(fn.source);
  if (p.fn !== fn.name) throw new SyntaxError("Function name disagrees with source.");
  return p;
}

function earlier(args,other) {
  for (let i=0; i<args.length; i++) if (args[i] !== other[i]) return args[i] < other[i];
  return false;
}

// Compare actual returns on the same nonempty input domain. Each body only
// selects an input or literal. With both sets of literals fixed, order and
// equality determine the branches, return equality and contract tests.
function compareScalar(beforeFn,afterFn) {
  try {
    const before = program(beforeFn), after = program(afterFn);
    if (before.fn !== after.fn || before.params.join() !== after.params.join()) {
      return unsupported("Expected the same function name and ordered u8 parameters.");
    }
    const arity = before.params.length;
    let classes=0, covered=0, admitted=false, witness;
    for (const {args,weight} of orders(arity,[...before.constants,...after.constants])) {
      if (!Number.isSafeInteger(weight) || weight <= 0) return unsupported("Invalid order class weight.");
      classes++;
      covered += weight;
      const inScope = admits(before,args);
      if (inScope !== admits(after,args)) return unsupported("Preconditions admit different inputs.");
      if (!inScope) continue;
      admitted = true;
      const base = before.run(args), head = after.run(args);
      if (base !== head && (!witness || earlier(args,witness.args))) {
        witness = {args,base,head,baseAllowed:permits(before,args,base),headAllowed:permits(after,args,head)};
      }
    }
    if (covered !== 256 ** arity) return unsupported("Incomplete order class coverage.");
    if (!admitted) return unsupported("Preconditions exclude every input.");
    return witness ? {status:"changed",classes,witness} : {status:"equal",classes};
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof RangeError) return unsupported(error.message);
    throw error;
  }
}

module.exports = {compareScalar};
