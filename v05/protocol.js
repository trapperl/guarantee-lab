"use strict";
const {digest} = require("../v03/spec.js");
const {first,second,roles} = require("./prompts.js");

const format = "guarantee-lab-run/0.5";
const id = value => digest(JSON.stringify(value));
const pair = a => Array.isArray(a) && a.length===2;
const byte = n => Number.isInteger(n) && n>=0 && n<256;
const name = s => typeof s==="string" && /^[a-z][a-z0-9_]*$/.test(s);
const label = s => typeof s==="string" && /^[a-z0-9][a-z0-9_.:-]{0,127}$/.test(s);
const text = s => typeof s==="string" && !!s.trim() && s.length<=16384;

function fields(obj,keys) {
  if (!obj || typeof obj!=="object" || Array.isArray(obj) ||
      Object.keys(obj).length!==keys.length || keys.some(k=>!Object.hasOwn(obj,k)))
    throw Error("Expected exactly these fields " + keys.join(", "));
}
function samples(list) {
  if (!Array.isArray(list) || !list.length || list.length>32) throw Error("Expected 1 to 32 cases");
  for (const x of list) {
    fields(x,["args","expected"]);
    if (!pair(x.args) || !x.args.every(byte) || !(x.expected===null || byte(x.expected)))
      throw Error("Invalid byte pair or result");
  }
}
function validatePlan(plan) {
  fields(plan,["runId","intent","function","parameters","expectedInputs","probes"]);
  if (!label(plan.runId) || !text(plan.intent) || !name(plan.function) ||
      !pair(plan.parameters) || !plan.parameters.every(name) || plan.parameters[0]===plan.parameters[1] ||
      !Number.isInteger(plan.expectedInputs) || plan.expectedInputs<1 || plan.expectedInputs>65536)
    throw Error("Invalid run plan");
  samples(plan.probes);
}
function identities(agents) {
  if (!pair(agents) || agents.some(a=>!label(a?.agentId) || !label(a?.contextId)) ||
      agents[0].agentId===agents[1].agentId || agents[0].contextId===agents[1].contextId)
    throw Error("Two distinct host agents in separate contexts are mandatory");
}
function validateDraft(draft) {
  fields(draft,["requirements","assumptions","examples"]);
  if (!text(draft.requirements) || !Array.isArray(draft.assumptions) ||
      draft.assumptions.length>12 || draft.assumptions.some(a=>!text(a) || a.length>512))
    throw Error("Invalid rule or assumptions");
  samples(draft.examples);
}
function validateReview(review) {
  fields(review,["checks","concerns"]);
  samples(review.checks);
  if (!Array.isArray(review.concerns) || review.concerns.some(c=>!text(c)))
    throw Error("Invalid concerns");
}

function freezeDraft(plan,agent,i,draft) {
  validateDraft(draft);
  const role=roles[i], prompt=digest(first(plan,role));
  const {agentId,contextId}=agent;
  const commitment=id([format,id(plan),role,agentId,contextId,prompt,draft]);
  return {role,agentId,contextId,prompt,draft,commitment};
}
const barrierFor = agents => id(agents.map(a=>a.commitment));
function cross(plan,agents,i,review) {
  validateReview(review);
  const role=roles[i], other=agents[1-i];
  const prompt=digest(second(plan,role,other.draft));
  return {role,peer:other.commitment,prompt,review};
}

// Trusted host API. Supply newly isolated adapters, never adapter descriptions
// from a submission. The durable checkpoint must finish before either reveal.
async function collect(input,adapters,checkpoint) {
  const plan=structuredClone(input);
  validatePlan(plan);
  identities(adapters);
  if (adapters.some(a=>typeof a.ask!=="function") || adapters[0].ask===adapters[1].ask ||
      typeof checkpoint!=="function") throw Error("Separate agent channels and a host checkpoint are required");
  const channels=adapters.map(a=>({agentId:a.agentId,contextId:a.contextId,ask:a.ask.bind(a)}));
  const agents=await Promise.all(channels.map(async (a,i)=>{
    const draft=structuredClone(await a.ask(first(plan,roles[i])));
    return freezeDraft(plan,a,i,draft);
  }));
  const frozen={format,plan,agents,barrier:barrierFor(agents)};
  await checkpoint(structuredClone(frozen));
  const reviews=await Promise.all(channels.map(async (a,i)=>{
    const review=structuredClone(await a.ask(second(plan,roles[i],agents[1-i].draft)));
    return cross(plan,agents,i,review);
  }));
  return {...frozen,reviews};
}

// Reconstruct each receipt instead of trusting assertions about prompt
// diversity or ordering. The host pin is checked separately by the release job.
function replay(run) {
  fields(run,["format","plan","agents","barrier","reviews"]);
  const {plan,agents,reviews}=run;
  validatePlan(plan);
  identities(agents);
  if (run.format!==format || !pair(reviews)) throw Error("Expected a v0.5 run with two reviews");
  for (const [i,a] of agents.entries()) {
    const expected=freezeDraft(plan,a,i,a.draft);
    fields(a,Object.keys(expected));
    if (a.role!==expected.role || a.prompt!==expected.prompt || a.commitment!==expected.commitment)
      throw Error("Wrong method, prompt or draft commitment");
  }
  if (run.barrier!==barrierFor(agents)) throw Error("Both drafts must be committed before cross review");
  for (const [i,r] of reviews.entries()) {
    const expected=cross(plan,agents,i,r.review);
    fields(r,Object.keys(expected));
    if (r.role!==expected.role || r.prompt!==expected.prompt || r.peer!==expected.peer)
      throw Error("Review does not target the frozen peer with its assigned prompt");
  }
  const [author,challenger]=agents.map(a=>({intent:plan.intent,...a.draft}));
  return {intent:plan.intent,expectedInputs:plan.expectedInputs,probes:plan.probes,author,challenger};
}

module.exports={collect,replay,id};
