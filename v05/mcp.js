#!/usr/bin/env node
"use strict";
const {serve} = require("../v03/mcp.js");
const {createSession} = require("../v03/agent.js");
const {locked,identify,settings} = require("./gate.js");
function openSession(env=process.env) {
  const keys=[...settings,"GUARANTEE_REVIEW_FILE","GUARANTEE_REVIEW_ID","GUARANTEE_OWNER_FILE"];
  const lock=keys.some(k=>Object.hasOwn(env,k)) ? locked(env) : null;
  const session=lock ? createSession({lock}) : require("../v04/mcp.js").openSession({});
  function call(name,input) {
    const result=session.call(name,input);
    if (name!=="check_source") return result;
    return lock ? identify(result,lock) : {...result,format:"guarantee-lab-preview/0.5",status:"draft"};
  }
  return {version:"0.5.0",tools:session.tools,call};
}
if (require.main===module) serve({createSession:openSession}).catch(()=>{
  console.error("Guarantee Lab MCP server failed to start or stopped unexpectedly");
  process.exitCode=1;
});
module.exports={openSession};
