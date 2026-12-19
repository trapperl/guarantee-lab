#!/usr/bin/env node
"use strict";

const {createSession} = require("../v03/agent.js");
const {serve} = require("../v03/mcp.js");

const pins = ["GUARANTEE_REVIEW_FILE", "GUARANTEE_REVIEW_ID", "GUARANTEE_OWNER_FILE"];
const inquiry = {
  name:"challenge_intent",
  description:"Get a neutral question for the owner about one or two drafts of the same brief. Supply specIds in order. Ask the owner outside this server. This tool accepts no answers and grants no approval.",
  annotations:{readOnlyHint:true, destructiveHint:false, openWorldHint:false},
  inputSchema:{
    type:"object", additionalProperties:false, required:["specIds"],
    properties:{specIds:{
      type:"array", minItems:1, maxItems:2, items:{type:"string",pattern:"^[0-9a-f]{64}$"}
    }}
  }
};

function openSession(env = process.env) {
  if (pins.some(key => Object.hasOwn(env,key))) {
    const lock = require("./gate.js").locked(env);
    if (!lock || !pins.every(key => Object.hasOwn(env,key) && typeof env[key] === "string" && env[key].trim()))
      throw Error("Incomplete host settings");
    return wrap(createSession({lock}),true);
  }
  return wrap(createSession(),false);
}

function wrap(session,pinned) {
  const drafts = new Map();
  function challenge(input) {
    if (!input || typeof input !== "object" || Array.isArray(input) ||
        !Object.hasOwn(input,"specIds") || Object.keys(input).length !== 1 ||
        !Array.isArray(input.specIds) || input.specIds.length < 1 || input.specIds.length > 2)
      throw Error("Supply only specIds, an array of one or two draft identifiers");
    const inputs = Array.from(input.specIds,id => {
      if (typeof id !== "string" || !drafts.has(id)) throw Error("Unknown specId in this session");
      return drafts.get(id);
    });
    return require("./intent.js").challengeFor(inputs);
  }
  function call(name,input) {
    if (!pinned && name === "challenge_intent") return challenge(input);
    const result = session.call(name,input);
    if (name === "check_source") return {...result,format:"guarantee-lab-check/0.4"};
    if (name !== "propose_spec") return result;
    // Keep the submitted wording and examples independent of the returned draft.
    const draft = structuredClone(input);
    const intentChallenge = require("./intent.js").challengeFor([draft]);
    drafts.set(result.specId,draft);
    return {...result,intentChallenge};
  }
  return {version:"0.4.0",tools:pinned ? session.tools : [...session.tools,inquiry],call};
}

if (require.main === module) serve({createSession:openSession}).catch(() => {
  console.error("Guarantee Lab MCP server failed to start or stopped unexpectedly");
  process.exitCode = 1;
});
module.exports = {openSession};
