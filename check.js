#!/usr/bin/env node
"use strict";
const fs=require("node:fs");
const {analyze}=require("./engine.js");
const usage="node check.js [--json] [--baseline approved.rt] candidate.rt";
const args=process.argv.slice(2);
if(args.length===1 && args[0]==="--help") {console.log(usage);process.exit(0);}
const json=args.includes("--json");
try {
  let path=null, ref=null;
  for(let i=0;i<args.length;i++) {
    const k=args[i];
    if(k==="--json") continue;
    if(k==="--baseline" && ref===null && args[i+1] && !args[i+1].startsWith("-")) ref=args[++i];
    else if(!k.startsWith("-") && path===null) path=k;
    else throw Error(usage);
  }
  if(!path) throw Error(usage);
  const read=file=>fs.readFileSync(file,"utf8");
  const source=read(path),baseline=ref===null?null:read(ref);
  const {summary:s}=analyze(source,baseline);
  if(json) console.log(JSON.stringify({...s,source,baseline},null,2));
  else {
    console.log((s.pass?"PASS":"HOLD")+" · "+s.function+" · "+s.scope+" · no native proof");
    console.log(s.inputs+" input pairs, "+s.excluded+" excluded, "+s.triples+" input/output triples");
    console.log(s.unique+" unique, "+s.ambiguous+" ambiguous, "+s.impossible+" impossible, "+s.violations+" code violations");
    if(ref) console.log(s.changed+" decisions differ from baseline");
    if(s.issues.length) console.log("Reasons · "+s.issues.join(", "));
    for(const [k,c] of Object.entries(s.witnesses)) console.log(k+" · "+JSON.stringify(c));
  }
  process.exitCode=s.pass?0:1;
} catch(e) {
  const error={pass:false,error:e.message};
  if(json) console.log(JSON.stringify(error));
  else console.error("Cannot check · "+error.error);
  process.exitCode=2;
}
