"use strict";
const {test} = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const {spawnSync} = require("node:child_process");
const {audit,locked,gate} = require("./review.js");
const {createSession} = require("./agent.js");
const {read} = require("./cli.js");
const fixture = require("./trial/review.json");
const trial = file => path.join(__dirname,"trial",file);
const file = trial("review.json");
const pin = "9f4be2df8d66fcc941e7aabf69e3332d463a499f01b46359b995ebc9ae84747d";

test("a separate challenger covers the mutants and the pinned check reproduces the repair", () => {
  const {report} = audit(fixture);
  assert.equal(report.status,"ready-for-review");
  assert.equal(report.reviewId,pin);
  assert.equal(report.challenge.killed,9);
  assert.equal(report.challenge.survivors.length,0);
  const before = gate(file,pin,trial("candidate.ts"));
  const after = gate(file,pin,trial("fixed.ts"));
  assert.equal(before.specId,after.specId);
  assert.equal(before.verdict,"block");
  assert.equal(before.differences,255);
  assert.deepEqual(before.first.args,[1,1]);
  assert.deepEqual(before.first.branches,[{line:2,taken:false}]);
  assert.equal(after.verdict,"match");
  assert.equal(after.inputs,65536);
});

test("a self-consistent weakened rule and matching code still lose to the challenger", () => {
  const b = structuredClone(fixture);
  b.author.requirements = b.author.requirements.replace("at most","less than");
  b.author.examples = [];
  const {call} = createSession();
  const {specId} = call("propose_spec",b.author);
  const result = call("check_source",{specId,language:"ts",source:read(trial("candidate.ts"))});
  assert.equal(result.verdict,"match");
  assert.equal(result.status,"draft");
  const {report} = audit(b);
  assert.equal(report.status,"blocked");
  assert.equal(report.disagreements.returns,255);
  assert.equal(report.reviewId,undefined);
  assert.deepEqual(report.disagreements.first.args,[1,1]);
});

test("narrowing scope cannot hide equality failures", () => {
  const b = structuredClone(fixture);
  b.author.requirements = b.author.requirements.replace("When ","Require requested is not equal to stock.\nWhen ");
  b.author.examples = [];
  const {report} = audit(b);
  assert.equal(report.disagreements.scope,256);
  assert.equal(report.status,"blocked");
});

test("shared misunderstandings can fail host examples even if both models agree", () => {
  const b = structuredClone(fixture);
  b.author.requirements = b.author.requirements.replace("at most","less than");
  b.challenger.requirements = b.challenger.requirements.replace("at least","greater than");
  for (const d of [b.author,b.challenger]) {
    d.examples=d.examples.map(e => e.args[0]===e.args[1]?{...e,expected:0}:e);
  }
  const {report} = audit(b);
  assert.equal(report.disagreements.returns,0);
  assert.deepEqual(report.hostConflicts,[{args:[32,32],expected:32}]);
  assert.equal(report.status,"blocked");
});

test("a weak challenge or incomplete pin cannot enable a reviewed check", () => {
  const b = structuredClone(fixture);
  b.challenger.examples=[{args:[0,0],expected:0}];
  const {report} = audit(b);
  assert.ok(report.challenge.survivors.length);
  assert.equal(report.status,"blocked");
  assert.throws(() => locked(file,undefined),/required/);
  assert.throws(() => locked(file,"a".repeat(64)),/pin/);
  b.challenger.intent += " Changed.";
  assert.throws(() => audit(b),/brief/);
});

test("the host-controlled MCP session offers no drafting or approval tool", () => {
  const messages = [
    {id:1,method:"initialize",params:{protocolVersion:"2025-11-25",capabilities:{},clientInfo:{name:"test",version:"1"}}},
    {method:"notifications/initialized"},
    {id:2,method:"tools/list"},
    {id:3,method:"tools/call",params:{name:"propose_spec",arguments:fixture.author}},
    {id:4,method:"tools/call",params:{name:"get_spec",arguments:{}}},
    {id:5,method:"tools/call",params:{name:"check_source",arguments:{
      specId:"4fea7de5bb43326683512e03eaa972e66ea98bbd9733430aeb3b2b0b54b8c250",
      language:"ts",source:read(trial("fixed.ts"))}}}
  ];
  const p = spawnSync(process.execPath,[path.join(__dirname,"mcp.js")],{
    env:{...process.env,GUARANTEE_REVIEW_FILE:file,GUARANTEE_REVIEW_ID:pin},encoding:"utf8",timeout:30000,
    input:messages.map(m => JSON.stringify({jsonrpc:"2.0",...m})).join("\n")+"\n"
  });
  assert.equal(p.status,0,p.stderr);
  const [,list,denied,get,check] = p.stdout.trim().split("\n").map(line=>JSON.parse(line));
  assert.deepEqual(list.result.tools.map(t=>t.name),["get_spec","inspect_input","check_source"]);
  assert.equal(denied.error.code,-32602);
  assert.equal(get.result.structuredContent.reviewId,pin);
  assert.equal(check.result.structuredContent.status,"host-pinned");
  assert.equal(check.result.structuredContent.verdict,"match");
});

test("copying the author response supplies no independent challenges", () => {
  const b = structuredClone(fixture);
  b.challenger = structuredClone(b.author);
  const {report} = audit(b);
  assert.equal(report.challenge.newProbes,0);
  assert.equal(report.status,"blocked");
  assert.equal(report.reviewId,undefined);
});
