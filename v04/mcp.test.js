"use strict";
const {test} = require("node:test");
const assert = require("node:assert/strict");
const {spawnSync} = require("node:child_process");
const path = require("node:path");
const {openSession} = require("./mcp.js");
const {challengeFor} = require("./intent.js");
const {author,challenger} = require("../v03/trial/review.json");

test("stdio advertises v0.4 and only the draft tools", () => {
  const requests = [
    {id:1,method:"initialize",params:{protocolVersion:"2025-11-25",capabilities:{},clientInfo:{name:"test",version:"1"}}},
    {method:"notifications/initialized"},
    {id:2,method:"tools/list"}
  ];
  const input = requests.map(r => JSON.stringify({jsonrpc:"2.0",...r})+"\n").join("");
  const child = spawnSync(process.execPath,[path.join(__dirname,"mcp.js")],{env:{},input,encoding:"utf8"});
  assert.equal(child.status,0,child.stderr);
  const [init,list] = child.stdout.trim().split("\n").map(line => JSON.parse(line).result);
  assert.equal(init.serverInfo.version,"0.4.0");
  assert.deepEqual(list.tools.map(t => t.name),["propose_spec","inspect_input","check_source","challenge_intent"]);
  const inquiry = list.tools.at(-1);
  assert.equal(inquiry.annotations.readOnlyHint,true);
  assert.equal(inquiry.inputSchema.additionalProperties,false);
  assert.deepEqual(Object.keys(inquiry.inputSchema.properties),["specIds"]);
});

test("proposals preserve the v0.3 draft, add a neutral question and stay unapproved", () => {
  const s = openSession({});
  const input = structuredClone(author);
  const {intentChallenge,...draft} = s.call("propose_spec",input);
  assert.deepEqual(draft,require("../v03/agent.js").createSession().call("propose_spec",author));
  assert.deepEqual(intentChallenge,challengeFor([author]));
  assert.equal(intentChallenge.status,"question");
  const question = intentChallenge.question;
  assert.deepEqual(Object.keys(question).sort(),["args","id","prompt"]);
  assert.match(question.prompt,/what should the function return\?$/i);

  input.intent = "New wording";
  input.assumptions.length = 0;
  draft.examples[0].args[0] = 37;
  const {specId} = draft;
  assert.deepEqual(s.call("challenge_intent",{specIds:[specId]}),intentChallenge);
  assert.equal(s.call("inspect_input",{specId,args:[32,32]}).expected,32);
  const check = s.call("check_source",{specId,language:"js",
    source:"function fulfill(requested, stock) { return requested <= stock ? requested : 0; }"});
  assert.equal(check.format,"guarantee-lab-check/0.4");
  assert.equal(check.status,"draft");
  assert.equal(check.verdict,"match");
});

test("inquiries preserve the supplied order and allow repeated IDs", () => {
  const s = openSession({});
  const a = s.call("propose_spec",author).specId;
  const b = s.call("propose_spec",challenger).specId;
  assert.notEqual(a,b);
  assert.deepEqual(s.call("challenge_intent",{specIds:[b,a]}),challengeFor([challenger,author]));
  assert.deepEqual(s.call("challenge_intent",{specIds:[a,a]}),challengeFor([author,author]));
});

test("inquiries cannot mix different briefs or signatures", () => {
  const s = openSession({});
  const specId = s.call("propose_spec",author).specId;
  for (const other of [{...author,intent:"A different brief."},
                       {...author,requirements:author.requirements.replace("fulfill(","reserve(")}]) {
    const id = s.call("propose_spec",other).specId;
    assert.throws(() => s.call("challenge_intent",{specIds:[specId,id]}));
  }
});

test("only session identifiers can be supplied, never answers, approvals or version overrides", () => {
  const s = openSession({});
  const {specId} = s.call("propose_spec",author);
  const specIds = [specId];
  for (const args of [null,{},[],{specId},{specIds:specId},{specIds:[]},{specIds:[3]},
                      {specIds:[specId,specId,specId]},{specIds:[specId,"0".repeat(64)]},
                      {specIds,answer:0},{specIds,answers:[]},{specIds,owner:"me"},{specIds,approve:true}])
    assert.throws(() => s.call("challenge_intent",args));
  assert.throws(() => openSession({}).call("challenge_intent",{specIds}),/Unknown specId/);
  for (const name of ["answer_intent","approve","get_spec"]) assert.throws(() => s.call(name,{}));
  assert.throws(() => s.call("propose_spec",{...author,ownerAnswer:0}),/fields/);
  for (const extra of [{status:"host-pinned"},{version:"0.3.0"},{format:"guarantee-lab-check/0.3"}])
    assert.throws(() => s.call("check_source",{specId,language:"js",source:"unused",...extra}),/fields/);
});

test("partial settings, including a legacy review pair, never open a draft session", () => {
  const file = path.resolve(__dirname,"../v03/trial/review.json");
  const id = "0".repeat(64);
  for (const env of [
    {GUARANTEE_OWNER_FILE:""}, {GUARANTEE_REVIEW_FILE:""}, {GUARANTEE_REVIEW_ID:""},
    {GUARANTEE_REVIEW_FILE:file,GUARANTEE_REVIEW_ID:id},
    {GUARANTEE_OWNER_FILE:file,GUARANTEE_REVIEW_ID:id},
    {GUARANTEE_OWNER_FILE:file,GUARANTEE_REVIEW_FILE:file},
    {GUARANTEE_REVIEW_FILE:file,GUARANTEE_REVIEW_ID:id,GUARANTEE_OWNER_FILE:""}
  ]) assert.throws(() => openSession(env),/required|incomplete/i);
});
