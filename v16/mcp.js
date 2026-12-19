#!/usr/bin/env node
"use strict";
const {serve}=require("../v03/mcp");
const {openSession:previous}=require("../v15/mcp");

function openSession(args){
  return {...previous(args),version:"0.16.0"};
}

if(require.main===module)serve({createSession:()=>openSession(process.argv.slice(2))})
  .catch(e=>{console.error(e.message);process.exitCode=2;});
module.exports={openSession};
