"use strict";
const {test} = require("node:test");
const assert = require("node:assert/strict");
const {Readable, Writable} = require("node:stream");
const {serve, createDispatcher} = require("./mcp.js");

const tools = [{name:"check", description:"Test fixture", inputSchema:{type:"object"}}];
const request = (id, method, params) => ({jsonrpc:"2.0", id, method, params});
const init = version => request(0, "initialize", {
  protocolVersion:version, capabilities:{}, clientInfo:{name:"fixture", version:"1"}
});
const ready = request(undefined, "notifications/initialized");
const call = (id, args) => request(id, "tools/call", {name:"check", arguments:args});
const line = value => JSON.stringify(value) + "\r\n";

test("initialization negotiates versions and gates tools until initialized", () => {
  for (const version of ["2025-11-25", "2025-06-18", "unknown"]) {
    const dispatch = createDispatcher({tools});
    const list = request("a", "tools/list");
    assert.equal(dispatch(ready), null);
    assert.equal(dispatch(list).error.code, -32002);
    assert.equal(dispatch(request(1, "initialize", {})).error.code, -32602);
    const reply = dispatch(init(version));
    assert.equal(reply.id, 0);
    assert.equal(reply.result.protocolVersion, version === "unknown" ? "2025-11-25" : version);
    assert.deepEqual(reply.result.capabilities, {tools:{listChanged:false}});
    assert.equal(dispatch(list).error.code, -32002);
    assert.equal(dispatch(ready), null);
    assert.deepEqual(dispatch(list), {jsonrpc:"2.0", id:"a", result:{tools}});
    assert.equal(dispatch(init(version)).error.code, -32600);
  }
});

test("invalid requests and notifications cannot run a tool", () => {
  let calls = 0;
  const dispatch = createDispatcher({tools, call() { calls++; }});
  dispatch(init("2025-11-25"));
  dispatch(ready);
  assert.equal(dispatch(call(undefined, {})), null);
  assert.equal(dispatch(request(undefined, "notifications/cancelled")), null);
  assert.equal(dispatch({jsonrpc:"2.0", id:"unused", result:{}}), null);
  assert.equal(dispatch([call(1)]).error.code, -32600);
  assert.equal(dispatch(call(null)).error.code, -32600);
  assert.equal(dispatch({...call(1), jsonrpc:"1.0"}).error.code, -32600);
  assert.equal(dispatch(request(2, "unknown")).error.code, -32601);
  assert.equal(dispatch(request(3, "tools/call", {name:"unknown"})).error.code, -32602);
  assert.equal(dispatch(call(4, [])).error.code, -32602);
  assert.equal(calls, 0);
});

test("blocks are successful calls, thrown errors are unassessed with no stack", () => {
  const dispatch = createDispatcher({tools, call(name, args) {
    if (args.throw) throw Error("Missing requirement\n    at hidden path");
    return {verdict:args.verdict};
  }});
  dispatch(init("2025-11-25"));
  dispatch(ready);
  for (const verdict of ["match", "block", "unassessed"]) {
    const {result} = dispatch(call(1, {verdict}));
    assert.equal(result.isError, verdict === "unassessed");
    assert.deepEqual(result.structuredContent, {verdict});
    assert.deepEqual(result.content, [{type:"text", text:JSON.stringify({verdict})}]);
  }
  const {result} = dispatch(call(2, {throw:true}));
  assert.equal(result.isError, true);
  assert.equal(result.structuredContent.verdict, "unassessed");
  assert.equal(result.structuredContent.reason, "Missing requirement");
  assert.deepEqual(JSON.parse(result.content[0].text), result.structuredContent);
  assert.doesNotMatch(JSON.stringify(result), /hidden path|stack/);
});

test("stdio shares one session across fragmented UTF-8 frames and recovers after bad lines", async () => {
  let sessions = 0;
  function createSession() {
    sessions++;
    let count = 0;
    return {tools, call(name, args) { return {name, args, count:++count}; }};
  }
  const text = Buffer.from(line(call(1, {rule:"≤\n255"})));
  const split = text.indexOf("≤") + 1;
  const input = Readable.from([
    line(init("2025-11-25")) + line(ready), text.subarray(0, split), text.subarray(split),
    "{bad json}\n", Buffer.from([0xff, 10]), Buffer.alloc(1024 * 1024, 32),
    line(call("too-large")), line(request("p", "ping")) + line(call(2))
  ]);
  let data = "";
  const output = new Writable({
    highWaterMark:1,
    write(chunk, encoding, done) { data += chunk.toString(); done(); }
  });
  await serve({input, output, createSession});
  assert.equal(sessions, 1);
  assert.ok(data.endsWith("\n"));
  const replies = data.trimEnd().split("\n").map(JSON.parse);
  assert.deepEqual(replies.map(r => r.id), [0, 1, null, null, null, "p", 2]);
  assert.deepEqual(replies[1].result.structuredContent, {name:"check", args:{rule:"≤\n255"}, count:1});
  assert.deepEqual(replies.slice(2, 5).map(r => r.error.code), [-32700, -32700, -32600]);
  assert.deepEqual(replies[5].result, {});
  assert.deepEqual(replies[6].result.structuredContent, {name:"check", args:{}, count:2});
});
