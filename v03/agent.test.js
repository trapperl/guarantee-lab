"use strict";
const {test} = require("node:test");
const assert = require("node:assert/strict");
const {spawnSync} = require("node:child_process");
const path = require("node:path");
const {createSession} = require("./agent.js");

const input = {
  intent:"Return the smaller of two quantities, each at most 10.",
  requirements:[
    "Function minimum(left, right).",
    "Require left is at most 10 and right is at most 10.",
    "When left is at most right, return left.",
    "Otherwise, return right."
  ].join("\n"),
  assumptions:[],
  examples:[{args:[5,0],expected:0},{args:[10,11],expected:null}]
};
const candidate = "function minimum(left,right) { return left < right ? left : right; }";

test("draft scopes are explicit and a caller cannot replace the policy during a check", () => {
  const {call} = createSession();
  const {specId,status} = call("propose_spec",input);
  assert.equal(status,"draft");
  assert.equal(call("inspect_input",{specId,args:[10,10]}).expected,10);
  assert.equal(call("inspect_input",{specId,args:[11,10]}).included,false);
  const matched = call("check_source",{specId,source:candidate,language:"js"});
  assert.equal(matched.status,"draft");
  assert.equal(matched.verdict,"match");
  assert.throws(() => call("check_source",{specId,language:"js",source:candidate,policy:{}}));
  assert.throws(() => createSession().call("inspect_input",{specId,args:[0,0]}));
});

test("contradictory examples, extras and unsupported drafts cannot be checked", () => {
  const {call} = createSession();
  assert.throws(() => call("propose_spec",{...input,examples:[{args:[3,5],expected:5}]}),/Example/);
  assert.throws(() => call("propose_spec",{...input,source:candidate}));
  assert.throws(() => call("propose_spec",{...input,requirements:"Pick something reasonable"}));
  assert.throws(() => call("propose_spec",{...input,assumptions:null}));
  assert.throws(() => call("inspect_input",{specId:"unknown",args:[1,1]}));
});

test("real stdio session supports discovery, diagnosis and repair under one spec ID", () => {
  const {specId} = createSession().call("propose_spec",input);
  const messages = [
    {id:0,method:"initialize",params:{protocolVersion:"2025-11-25",capabilities:{},clientInfo:{name:"test",version:"1"}}},
    {method:"notifications/initialized"},
    {id:1,method:"tools/list"}
  ];
  function send(id,name,args) {
    messages.push({id,method:"tools/call",params:{name,arguments:args}});
  }
  send(2,"propose_spec",input);
  send(3,"inspect_input",{specId,args:[7,3]});
  send(4,"check_source",{specId,language:"js",source:candidate.replace(" < "," > ")});
  send(5,"check_source",{specId,language:"js",source:candidate});
  send(6,"check_source",{specId,language:"js",source:"use.someLibrary()"});
  const env = {...process.env};
  delete env.GUARANTEE_REVIEW_FILE;
  delete env.GUARANTEE_REVIEW_ID;
  const response = spawnSync(process.execPath,[path.join(__dirname,"mcp.js")],{
    input:messages.map(m => JSON.stringify({jsonrpc:"2.0",...m})).join("\n")+"\n",
    encoding:"utf8",timeout:30000,env
  });
  assert.equal(response.status,0,response.stderr);
  const replies = response.stdout.trim().split("\n").map(s => JSON.parse(s));
  assert.deepEqual(replies.map(r => r.id),[0,1,2,3,4,5,6]);
  assert.deepEqual(replies[1].result.tools.map(t => t.name),["propose_spec","inspect_input","check_source"]);
  const [draft,probe,bad,fixed,unsupported] = replies.slice(2).map(r => {
    const data = r.result.structuredContent;
    assert.deepEqual(JSON.parse(r.result.content[0].text),data);
    assert.equal(r.result.isError,r.id===6);
    return data;
  });
  assert.equal(draft.specId,specId);
  assert.equal(probe.expected,3);
  assert.equal(bad.verdict,"block");
  assert.equal(bad.differences,110);
  assert.equal(fixed.specId,bad.specId);
  assert.equal(fixed.verdict,"match");
  assert.equal(fixed.inputs,121);
  assert.equal(unsupported.verdict,"unassessed");
});
