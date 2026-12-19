#!/usr/bin/env node
"use strict";
const {serve} = require("../v03/mcp.js");
const {generate} = require("./rules.js");
const {analyze, inspect, metadata} = require("./analyze.js");

const text = {type:"string", minLength:1, maxLength:16384};
const source = {...text, description:"One inline comparison-only Rattle function."};
const args = {
  type:"array", minItems:1, maxItems:5,
  items:{type:"integer", minimum:0, maximum:255},
  description:"One byte per parameter, in declaration order."
};
function tool(name, description, properties, required = Object.keys(properties)) {
  return {
    name, description,
    annotations:{readOnlyHint:true, destructiveHint:false, idempotentHint:true, openWorldHint:false},
    inputSchema:{type:"object", properties, required, additionalProperties:false}
  };
}
const tools = [
  tool("generate_rattle", "Preview Rattle source from controlled English. Use one sentence per line, e.g. Function keep(x). followed by Return x.",
    {requirements:text}),
  tool("audit_rattle", "Preview a contract and implementation audit. Optionally compare with an inline Rattle reference. A match cannot authorize release.",
    {source, against:{...text, description:"Reference with the same function name and ordered parameters."}}, ["source"]),
  tool("inspect_rattle", "Preview the permitted returns, actual result and branch trace for one input, or the preconditions excluding it.",
    {source,args})
];

// Check the advertised argument schemas before invoking a parser. The parser
// additionally checks syntax and inspect checks the function's exact arity.
function validate({properties, required}, input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw Error("Expected an argument object");
  for (const key of required) {
    if (!Object.hasOwn(input,key)) throw Error("Missing argument " + key);
  }
  for (const key of Object.keys(input)) {
    if (!Object.hasOwn(properties,key)) throw Error("Unexpected argument " + key);
    const rule = properties[key], value = input[key];
    if (rule.type === "string") {
      if (typeof value !== "string" || value.length < rule.minLength || value.length > rule.maxLength)
        throw Error(`Expected ${key} to be inline text of 1 to ${rule.maxLength} characters`);
    } else if (!Array.isArray(value) || value.length < rule.minItems || value.length > rule.maxItems ||
        !Array.from(value).every(n => Number.isInteger(n) && n >= rule.items.minimum && n <= rule.items.maximum)) {
      throw Error("Expected args to contain one to five integers from 0 to 255");
    }
  }
}

function call(name, input) {
  const spec = tools.find(t => t.name === name);
  if (!spec) throw Error("Unknown tool");
  validate(spec.inputSchema, input);
  switch (name) {
    case "generate_rattle": return {...metadata, source:generate(input.requirements)};
    case "audit_rattle": return analyze(input.source, Object.hasOwn(input,"against") ? input.against : undefined);
    case "inspect_rattle": return inspect(input.source, input.args);
  }
}

// The transport needs a session interface. All three calls are stateless.
function openSession() {
  return {version:"0.7.0", tools, call};
}

if (require.main === module) serve({createSession:openSession}).catch(() => {
  console.error("MCP server stopped unexpectedly");
  process.exitCode = 1;
});
module.exports = {openSession};
