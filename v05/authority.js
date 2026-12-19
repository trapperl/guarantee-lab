"use strict";
const {compile} = require("../compare.js");
const {digest} = require("../v03/spec.js");

function subject(plan) {
  return digest(JSON.stringify([plan.intent,plan.function,plan.parameters,plan.expectedInputs,plan.probes]));
}

const byte = n => Number.isInteger(n) && n >= 0 && n <= 255;
const name = s => typeof s === "string" && /^[a-z][a-z0-9_]*$/.test(s);
const fields = (obj,keys) => obj && typeof obj === "object" && !Array.isArray(obj)
  && Object.keys(obj).length === keys.length && keys.every(k => Object.hasOwn(obj,k));

function resolve(plan,authority) {
  const {parameters:p,expectedInputs,probes} = plan;
  if (!name(plan.function) || !Array.isArray(p) || p.length !== 2 ||
      !name(p[0]) || !name(p[1]) || p[0] === p[1]) throw Error("Invalid plan signature");
  if (!Number.isInteger(expectedInputs) || expectedInputs < 1 || expectedInputs > 65536) {
    throw Error("Invalid plan scope size");
  }
  if (!fields(authority,["subject","delegation","policy","examples"]) ||
      !Array.isArray(authority.examples) || !Array.isArray(probes)) throw Error("Invalid authority or probes");
  if (authority.subject !== subject(plan)) throw Error("Authority subject differs from plan");
  const {delegation,policy,examples} = authority;
  if (delegation !== "review" && delegation !== "exact-policy") throw Error("Invalid delegation");
  if (delegation === "exact-policy" && policy === null) throw Error("Exact delegation requires a policy");

  // Only an explicit exclusion has value null. Missing keys stay unknown.
  const facts = new Map();
  let included = 0;
  function record(i,expected) {
    if (facts.has(i)) {
      if (facts.get(i) !== expected) throw Error(`Conflicting authority at (${i >> 8}, ${i & 255})`);
      return;
    }
    facts.set(i,expected);
    if (expected !== null) included++;
  }
  for (const entries of [probes,examples]) for (const item of entries) {
    if (!fields(item,["args","expected"]) || !Array.isArray(item.args) || item.args.length !== 2 ||
        !byte(item.args[0]) || !byte(item.args[1]) || !(item.expected === null || byte(item.expected))) {
      throw Error("Invalid authority example or probe");
    }
    record((item.args[0] << 8) | item.args[1],item.expected);
  }
  if (included > expectedInputs || facts.size - included > 65536 - expectedInputs) {
    throw Error("Examples contradict plan scope size");
  }
  if (policy !== null) {
    const reference = compile(policy);
    if (policy.function !== plan.function || policy.parameters.some((k,j) => k !== p[j])) {
      throw Error("Policy signature differs from plan");
    }
    if (reference.included !== expectedInputs) throw Error("Policy scope size differs from plan");
    for (const [i,choices] of reference.table.entries()) {
      if (choices !== null && choices.length !== 1) throw Error("Policy must be single-valued");
      record(i,choices === null ? null : choices[0]);
    }
  }
  return facts;
}
module.exports = {subject,resolve};
