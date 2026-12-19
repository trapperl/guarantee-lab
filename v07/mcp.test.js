"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const {spawnSync} = require("node:child_process");
const {openSession} = require("./mcp.js");

const requirements = "Function keep(x).\nReturn x.";
const source = "#[total] pub fn keep(x:u8) -> u8 ensures { result ≡ x } { x }";
function checkPreview(result) {
  assert.equal(result.preview, true);
  assert.equal(result.releaseAuthorized, false);
  assert.equal(result.nativeProof, "not-run");
}

test("inline generation, audit and inspection work across independent clients", () => {
  const generated = openSession().call("generate_rattle", {requirements});
  checkPreview(generated);
  assert.match(generated.source, /pub fn keep\(x: u8\)/);
  const audit = openSession().call("audit_rattle", {source:generated.source});
  checkPreview(audit);
  assert.equal(audit.covered, 256);
  assert.equal(audit.verdict, "match");
  const result = openSession().call("inspect_rattle", {source:generated.source, args:[23]});
  checkPreview(result);
  assert.equal(result.actual, 23);
  assert.deepEqual(result.allowed, [23]);
  assert.equal(result.trace.at(-1).kind, "return");
});

test("audit compares a reference, and even self-comparison cannot approve release", () => {
  const {call} = openSession();
  const bad = call("audit_rattle", {source:source.replace("{ x }","{ 0 }"), against:source});
  checkPreview(bad);
  assert.equal(bad.verdict, "block");
  assert.equal(bad.counts.wrongReturn, 255);
  const self = call("audit_rattle", {source, against:source});
  checkPreview(self);
  assert.equal(self.referenceId, self.sourceId);
  assert.equal(self.verdict, "match");
  assert.throws(() => call("release_rattle", {source}), /Unknown tool/);
  assert.throws(() => call("audit_rattle", {source, releaseAuthorized:true}), /Unexpected/);
});

test("runtime validation rejects extra fields, missing arguments and invalid data", () => {
  const {call} = openSession();
  for (const input of [null, [], {}, {requirements:123}, {requirements:""}, {requirements:"x".repeat(16385)},
    {requirements,path:"input.txt"}, {requirements,session:"release"}]) {
    assert.throws(() => call("generate_rattle", input), /Expected|Unexpected|Missing/);
  }
  for (const input of [{source:null}, {source,against:null}, {source,against:1}, {source,against:""},
    {source,sourcePath:"input.rt"}, {source,constructor:"bad"}, {source,against:source,approve:true}]) {
    assert.throws(() => call("audit_rattle", input), /Expected|Unexpected/);
  }
  assert.throws(() => call("inspect_rattle", {source}), /Missing/);
  assert.throws(() => call("inspect_rattle", {source,args:[1],path:"x"}), /Unexpected/);
  for (const args of ["0", [], [0,1], [1,2,3,4,5,6], [null], ["1"], [1.2], [-1], [256], Array(1)]) {
    assert.throws(() => call("inspect_rattle", {source,args}), /Expected/);
  }
});

test("stdio negotiates 0.7, lists only previews and recovers after rejected calls", () => {
  const message = (id, method, params) => JSON.stringify({jsonrpc:"2.0", id, method, params});
  const call = (id,name,input) => message(id,"tools/call",{name,arguments:input});
  const input = [
    message(1,"initialize",{protocolVersion:"2025-06-18", capabilities:{}, clientInfo:{name:"test",version:"1"}}),
    message(undefined,"notifications/initialized",{}),
    message(2,"tools/list",{}),
    call(3,"generate_rattle",{requirements}),
    call(4,"audit_rattle",{source,against:source}),
    call(5,"inspect_rattle",{source,args:[256]}),
    call(6,"release_rattle",{source}),
    call(7,"inspect_rattle",{source,args:[13]})
  ].join("\n")+"\n";
  const child = spawnSync(process.execPath,[require.resolve("./mcp.js")],{input,encoding:"utf8",timeout:10000});
  assert.equal(child.status, 0, child.stderr);
  assert.equal(child.stderr, "");
  const replies = child.stdout.trim().split("\n").map(s => JSON.parse(s));
  assert.deepEqual(replies.map(r => r.id), [1,2,3,4,5,6,7]);
  assert.equal(replies[0].result.serverInfo.version, "0.7.0");
  assert.equal(replies[0].result.protocolVersion, "2025-06-18");
  const tools = replies[1].result.tools;
  assert.deepEqual(tools.map(t => t.name), ["generate_rattle","audit_rattle","inspect_rattle"]);
  for (const t of tools) {
    assert.equal(t.inputSchema.additionalProperties, false);
    assert.equal(t.annotations.readOnlyHint, true);
    assert.equal(t.annotations.openWorldHint, false);
  }
  for (const {result} of [replies[2],replies[3],replies[6]]) {
    assert.equal(result.isError, false);
    checkPreview(result.structuredContent);
    assert.deepEqual(JSON.parse(result.content[0].text), result.structuredContent);
  }
  assert.equal(replies[4].result.isError, true);
  assert.equal(replies[4].result.structuredContent.verdict, "unassessed");
  assert.equal(replies[5].error.code, -32602);
  assert.equal(replies[6].result.structuredContent.actual, 13);
});
