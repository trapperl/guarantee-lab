"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const {spawnSync} = require("node:child_process");
const {read} = require("../v03/cli.js");
const {locked,check} = require("./gate.js");
const {openSession} = require("./mcp.js");
const {main} = require("./cli.js");
const example = require("./trial/audit.json");
const trial = file => path.resolve(__dirname,"../v03/trial",file);
const env = {
  GUARANTEE_REVIEW_FILE:trial("review.json"),
  GUARANTEE_OWNER_FILE:path.resolve(__dirname,"trial/simulated-owner.json"),
  GUARANTEE_REVIEW_ID:"08dcc3c7376cf104ae63b5441c8506556c5ed884bedf5a839b35e97dc5f42130"
};

test("the public example replays from an unanswered question to its saved v0.4 report",async()=>{
  const pending=await main(["ask",env.GUARANTEE_REVIEW_FILE]);
  assert.equal(pending.status,"question");
  assert.deepEqual(pending.transcript.answers,[]);
  assert.deepEqual(await main(["audit",env.GUARANTEE_REVIEW_FILE,env.GUARANTEE_OWNER_FILE]),example);
  assert.equal(example.reviewId,env.GUARANTEE_REVIEW_ID);
});

test("a v0.3 pin and a changed pin cannot enable v0.4",()=>{
  const legacy=require("../v03/trial/audit.json").reviewId;
  for (const id of [legacy,"a".repeat(64)])
    assert.throws(()=>locked({...env,GUARANTEE_REVIEW_ID:id}),/pin/);
  assert.throws(()=>check(trial("candidate.ts"),{}),/required/);
});

test("the host checks the exact source with the verified transcript",()=>{
  const rejected = check(trial("candidate.ts"),env);
  assert.equal(rejected.verdict,"block");
  assert.equal(rejected.differences,255);
  const result = check(trial("fixed.ts"),env);
  assert.equal(result.reviewId,rejected.reviewId);
  assert.notEqual(result.sourceSha256,rejected.sourceSha256);
  assert.equal(result.verdict,"match");
  assert.equal(result.inputs,65536);
});

test("locked MCP offers no proposal, answer, or approval tool and omits the owner's replies",()=>{
  const agent=openSession(env);
  assert.deepEqual(agent.tools.map(t=>t.name),["get_spec","inspect_input","check_source"]);
  for(const name of ["challenge_intent","propose_spec","approve","answer"]) assert.throws(()=>agent.call(name,{}));
  const spec=agent.call("get_spec",{});
  assert.equal(spec.reviewId,env.GUARANTEE_REVIEW_ID);
  assert.ok(!Object.hasOwn(spec,"answers"));
  const result=agent.call("check_source",{specId:spec.specId,language:"ts",source:read(trial("fixed.ts"))});
  assert.equal(result.status,"host-pinned");
  assert.equal(result.format,"guarantee-lab-check/0.4");
  assert.equal(result.verdict,"match");
});

test("CLI fails closed when the interview is missing",()=>{
  const result=spawnSync(process.execPath,[path.join(__dirname,"cli.js"),"check",trial("fixed.ts")],
    {env:{...env,GUARANTEE_OWNER_FILE:""},encoding:"utf8"});
  assert.equal(result.status,2);
  assert.equal(JSON.parse(result.stdout).verdict,"unassessed");
});
