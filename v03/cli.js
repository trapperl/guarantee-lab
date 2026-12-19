#!/usr/bin/env node
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const {generate} = require("./spec.js");
const {checkSource} = require("./source.js");

const usage = "Use spec REQUIREMENTS [--write NEW_DIRECTORY] or check REQUIREMENTS SOURCE";
function read(file) {
  const bytes = fs.readFileSync(file);
  if (bytes.length > 262144) throw Error("Input file exceeds 256 KiB");
  return new TextDecoder("utf-8",{fatal:true,ignoreBOM:true}).decode(bytes);
}
function main(args) {
  const [mode,file,third,fourth] = args;
  const write = args.length === 4 && third === "--write" && !!fourth;
  if (!(mode === "spec" && (args.length === 2 || write)) &&
      !(mode === "check" && args.length === 3)) throw Error(usage);
  const s = generate(read(file));
  if (mode === "check") return checkSource(s,read(third),path.extname(third).slice(1));
  if (write) {
    fs.mkdirSync(fourth);
    const save = (name,text) => fs.writeFileSync(path.join(fourth,name),text,{flag:"wx"});
    save("policy.json",JSON.stringify(s.policy,null,2)+"\n");
    save("reference.rt",s.rattle);
    save("spec.json",JSON.stringify(s.meta,null,2)+"\n");
  }
  return {...s.meta,policy:s.policy,rattle:s.rattle};
}

if (require.main === module) {
  try {
    const result = main(process.argv.slice(2));
    console.log(JSON.stringify(result,null,2));
    if (result.verdict && result.verdict !== "match") process.exitCode = 1;
  } catch (error) {
    console.log(JSON.stringify({verdict:"unassessed",reason:error.message,nativeProof:"not-run"},null,2));
    process.exitCode = 2;
  }
}
module.exports = {main,read};
