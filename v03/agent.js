"use strict";
// Tools operate on inline text only. The client model translates the original
// wording. The server checks the translation, stores it and evaluates candidates.
const {generate,digest} = require("./spec.js");
const {checkSource} = require("./source.js");

const text = {type:"string",minLength:1,maxLength:16384};
const byte = {type:"integer",minimum:0,maximum:255};
const args = {type:"array",minItems:2,maxItems:2,items:byte};
const specId = {type:"string",pattern:"^[0-9a-f]{64}$"};
const object = (properties,required=Object.keys(properties)) =>
  ({type:"object",properties,required,additionalProperties:false});
const tools = [
  {
    name:"propose_spec",
    description:"Translate the user's intent BEFORE inspecting code. Supply the original wording, explicit assumptions and a controlled-English draft. Resolve ambiguity with the owner. Returns a reviewable policy, Rattle reference, examples and immutable specId. No source accepted.",
    inputSchema:object({
      intent:{...text,description:"Original requirement, verbatim."},
      requirements:{...text,description:[
        "One sentence per line. Function choose(a, b). Optional Require a is at most b.",
        "Then disjoint rules like When a is less than b, return a. Otherwise, return b.",
        "Or just Return a. Use lowercase non-reserved names and byte literals. Comparisons use is followed by",
        "less than, greater than, at most, at least, equal to or not equal to.",
        "A scope sentence may combine two comparisons using AND or OR in lowercase. Full scope is 0 through 255 for each input."
      ].join(" ")},
      assumptions:{type:"array",maxItems:12,items:{...text,maxLength:512},description:"State assumptions and encodings. Use [] if none."},
      examples:{type:"array",maxItems:32,items:object({args,expected:{anyOf:[byte,{type:"null"}]}}),
        description:"Independently supplied examples. null means excluded. A conflict rejects the proposal."}
    },["intent","requirements","assumptions"])
  },
  {
    name:"inspect_input",
    description:"Review one pair under an existing specId. Returns scope, intended result, and the requirement line. Use this to confirm boundary decisions before writing code.",
    inputSchema:object({specId,args})
  },
  {
    name:"check_source",
    description:"Check inline source against an existing specId over all included byte pairs. Supply exactly one matching two-parameter function. Use Python if/return, braced JS or TS if/return or ternaries, or a local Rattle fragment. Fix the source on block and retry with the SAME specId. Report unassessed as unsupported.",
    inputSchema:object({specId,language:{type:"string",enum:["py","js","ts","rt"]},
      source:{...text,description:"Source text only. No file paths, imports, calls or side effects."}})
  }
];

function requireThat(ok,message) { if (!ok) throw Error(message); }
function shape(value,schema) {
  requireThat(value && typeof value === "object" && !Array.isArray(value) &&
    schema.required.every(k => Object.hasOwn(value,k)) &&
    Object.keys(value).every(k => Object.hasOwn(schema.properties,k)),"Invalid or missing argument fields");
}
const validText = (v,limit=16384) => typeof v==="string" && v.length<=limit && !!v.trim();
const isByte = n => Number.isInteger(n) && n>=0 && n<=255;

function inspect(s,pair) {
  requireThat(Array.isArray(pair) && pair.length===2 && pair.every(isByte),"Expected two byte inputs");
  const i = 256*pair[0]+pair[1];
  const requirementLine = s.ruleLine(i);
  return {args:pair,included:requirementLine !== null,expected:requirementLine === null ? null : s.expected[i],
    requirementLine};
}

function propose(input) {
  shape(input,tools[0].inputSchema);
  const {intent,requirements,assumptions,examples=[]}=input;
  requireThat(validText(intent) && validText(requirements),"Supply the original intent and controlled requirements");
  requireThat(Array.isArray(assumptions) && assumptions.length<=12 &&
    assumptions.every(a => validText(a,512)),"Expected an explicit assumptions array");
  requireThat(Array.isArray(examples) && examples.length<=32,"At most 32 independent examples");
  const s = generate(requirements);
  const checked = examples.map(example => {
    shape(example,tools[0].inputSchema.properties.examples.items);
    requireThat(example.expected===null || isByte(example.expected),"Invalid expected outcome");
    const result = inspect(s,example.args);
    requireThat(result.expected===example.expected,
      `Example at (${example.args.join(", ")}) requires ${example.expected}, draft gives ${result.expected}`);
    return {args:example.args,expected:example.expected};
  });
  const draft = {intent,requirements,assumptions,examples:checked};
  // Pin both the translation and the review context. The client cannot submit
  // a fresh policy as part of check_source, or label its own checks as approved.
  const id = digest(JSON.stringify([draft,s.meta.policySha256,s.meta.rattleSha256]));
  return {s,draft,id};
}

function createSession(options={}) {
  if (Object.keys(options).some(key => key!=="lock")) throw Error("Unknown session option");
  const {lock}=options;
  const registry = new Map();
  if (lock) registry.set(lock.id,lock.s);
  const available = lock ? [
    {name:"get_spec",description:"Get the host-pinned spec and its identifier. Use that specId to check the implementation.",inputSchema:object({})},
    ...tools.slice(1)
  ] : tools;
  function call(name,input) {
    const tool = available.find(t => t.name===name);
    requireThat(tool,"Unknown or unavailable Guarantee Lab tool");
    shape(input,tool.inputSchema);
    if (name === "get_spec") {
      return {specId:lock.id,reviewId:lock.reviewId,status:"host-pinned",intent:lock.draft.intent,
        requirements:lock.draft.requirements,assumptions:lock.draft.assumptions,
        ...lock.s.meta,policy:lock.s.policy,rattle:lock.s.rattle};
    }
    if (name === "propose_spec") {
      const {s,draft,id} = propose(input);
      if (!registry.has(id) && registry.size>=16) throw Error("Session full. Start a new session to propose more specs");
      registry.set(id,s);
      const examples = new Map();
      for (const i of s.indices) {
        const line = s.ruleLine(i);
        const prior = examples.get(line);
        if (!prior || (prior.expected===0 && s.expected[i]!==0)) examples.set(line,inspect(s,[i>>8,i&255]));
      }
      return {specId:id,status:"draft",...draft,...s.meta,policy:s.policy,rattle:s.rattle,
        samplePerRule:[...examples.values()]};
    }
    const s = registry.get(input.specId);
    requireThat(s,"Unknown specId. Retrieve or propose the spec in this session");
    const identity = {specId:input.specId,status:lock?"host-pinned":"draft",reviewId:lock?.reviewId};
    if (name === "inspect_input") return {...identity,...inspect(s,input.args)};
    requireThat(validText(input.source) && ["py","js","ts","rt"].includes(input.language),
      "Expected inline source and py, js, ts or rt");
    const result = checkSource(s,input.source,input.language);
    return {...identity,...result};
  }
  return {tools:available,call};
}
function openSession() {
  const file = process.env.GUARANTEE_REVIEW_FILE, id = process.env.GUARANTEE_REVIEW_ID;
  if (file===undefined && id===undefined) return createSession();
  return createSession({lock:require("./review.js").locked(file,id)});
}
module.exports = {createSession,openSession,propose};
