#!/usr/bin/env node
"use strict";
const {once} = require("node:events");

const protocols = ["2025-11-25", "2025-06-18"];
const isObject = value => value !== null && typeof value === "object" && !Array.isArray(value);
const error = (id, code, message) => ({jsonrpc:"2.0", id, error:{code, message}});

function toolResult(value) {
  return {
    content:[{type:"text", text:JSON.stringify(value)}],
    structuredContent:value,
    isError:value.verdict === "unassessed"
  };
}

function createDispatcher(session) {
  let phase = "new";
  return function dispatch(request) {
    if (!isObject(request) || request.jsonrpc !== "2.0")
      return error(null, -32600, "Invalid request");
    const {id, method, params = {}} = request;
    // This server sends no requests. Never answer a client's response.
    if (method === undefined && ("result" in request || "error" in request)) return null;
    if (typeof method !== "string") return error(null, -32600, "Invalid request");
    if (id === undefined) {
      if (phase === "starting" && method === "notifications/initialized" && isObject(params))
        phase = "ready";
      return null; // Notifications never invoke tools or produce a response.
    }
    if (typeof id !== "string" && !Number.isSafeInteger(id))
      return error(null, -32600, "Invalid request ID");
    const ok = result => ({jsonrpc:"2.0", id, result});
    const invalid = message => error(id, -32602, message);
    if (!isObject(params)) return invalid("Expected an object for params");
    if (method === "ping") return ok({});
    if (method === "initialize") {
      if (phase !== "new") return error(id, -32600, "Already initialized");
      const {protocolVersion, capabilities, clientInfo} = params;
      if (typeof protocolVersion !== "string" || !isObject(capabilities) || !isObject(clientInfo)
          || typeof clientInfo.name !== "string" || typeof clientInfo.version !== "string")
        return invalid("Expected protocolVersion, capabilities and clientInfo");
      phase = "starting";
      return ok({
        protocolVersion:protocols.includes(protocolVersion) ? protocolVersion : protocols[0],
        capabilities:{tools:{listChanged:false}},
        serverInfo:{name:"guarantee-lab", version:session.version ?? "0.3.0"}
      });
    }
    if (phase !== "ready") return error(id, -32002, "Server not initialized");
    if (method === "tools/list") {
      if (params.cursor !== undefined) return invalid("Invalid cursor");
      return ok({tools:session.tools});
    }
    if (method !== "tools/call") return error(id, -32601, "Method not found");
    const {name, arguments:args = {}} = params;
    if (!session.tools.some(tool => tool.name === name)) return invalid("Unknown tool");
    if (!isObject(args)) return invalid("Expected an object for arguments");
    if (params.task !== undefined) return invalid("Tasks are unsupported");
    try {
      return ok(toolResult(session.call(name, args)));
    } catch (err) {
      const reason = typeof err?.message === "string" && err.message.split(/[\r\n]/, 1)[0].slice(0, 512);
      return ok(toolResult({verdict:"unassessed", reason:reason || "Tool execution failed", nativeProof:"not-run"}));
    }
  };
}

async function serve({input = process.stdin, output = process.stdout,
                      createSession = () => require("./agent.js").openSession()} = {}) {
  const dispatch = createDispatcher(createSession());
  const decoder = new TextDecoder("utf-8", {fatal:true});
  // Bound storage even if a client never sends a newline. Discard overlong
  // frames through their delimiter, then resume at the next request.
  const line = Buffer.alloc(1024 * 1024);
  let size = 0;
  function handleLine() {
    if (size > line.length) return error(null, -32600, "Message exceeds 1 MiB");
    let request;
    try {
      request = JSON.parse(decoder.decode(line.subarray(0, size)));
    } catch {
      return error(null, -32700, "Parse error");
    }
    return dispatch(request);
  }
  for await (const value of input) {
    const chunk = Buffer.isBuffer(value) ? value : Buffer.from(value);
    let start = 0;
    while (start < chunk.length) {
      const end = chunk.indexOf(10, start);
      const part = chunk.subarray(start, end < 0 ? chunk.length : end);
      if (size + part.length <= line.length) line.set(part, size);
      size += part.length;
      if (end < 0) break;
      const reply = handleLine();
      if (reply && !output.write(JSON.stringify(reply) + "\n")) await once(output, "drain");
      size = 0;
      start = end + 1;
    }
  }
}

if (require.main === module) serve().catch(() => {
  console.error("MCP server stopped unexpectedly");
  process.exitCode = 1;
});
module.exports = {serve, createDispatcher};
