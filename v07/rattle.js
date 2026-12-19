#!/usr/bin/env node
"use strict";
const {read}=require("../v03/cli.js");
const {analyze,inspect,metadata}=require("./analyze.js");

const usage=[
  "node v07/rattle.js generate RULES.txt [--json]",
  "node v07/rattle.js check [--against RULES.txt|REFERENCE.rt] SOURCE.rt... [--json]",
  "node v07/rattle.js inspect SOURCE.rt BYTE... [--json]"
].join("\n");

function main(args,load=read) {
  const [mode,...files]=args;
  if (!files.length) throw Error(usage);
  if (mode==="generate" && files.length===1) {
    const source=require("./rules.js").generate(load(files[0]));
    const verification=analyze(source);
    if(verification.verdict!=="match") throw Error("Generated contract did not pass local checks");
    return {...metadata,mode,source,verification,verdict:"match"};
  }
  if (mode==="inspect" && files.length>=2) {
    const bytes=files.slice(1);
    if(bytes.some(x=>!/^(0|[1-9][0-9]{0,2})$/.test(x))) throw Error("Use unsigned decimal bytes");
    const point=inspect(load(files[0]),bytes.map(Number));
    const verdict=!point.included ? "excluded" : point.failed.length ? "block" :
      point.allowed.length>1 ? "review" : "observed";
    return {...point,mode,verdict};
  }
  if (mode!=="check") throw Error(usage);
  let reference,against;
  if (files[0]==="--against") {
    files.shift();
    reference=files.shift();
    if(!reference || !files.length) throw Error(usage);
    const original=load(reference);
    against=reference.endsWith(".txt") ? require("./rules.js").generate(original) : original;
    const check=analyze(against);
    if(check.verdict!=="match") throw Error("Reference is incomplete or inconsistent. Check it separately.");
  }
  if(files.some(f=>f.startsWith("-"))) throw Error(usage);
  const results=files.map(file=>{
    try {return {file,...analyze(load(file),against)};}
    catch(e) {return {file,verdict:"unassessed",reason:e.message,line:e.line};}
  });
  const verdict=["unassessed","block","review","match"].find(v=>results.some(r=>r.verdict===v));
  return {...metadata,mode,reference,results,verdict};
}

function describe(w) {
  if(!w.included) return "excluded by "+w.excludedBy.map(c=>c.label+" (line "+c.line+")").join(", ");
  const trace=w.trace.map(t=>t.kind==="branch" ? "line "+t.line+" was "+t.taken : "return line "+t.line);
  const parts=["returned "+w.actual];
  if(w.expected!==undefined) parts.push("reference expects "+w.expected);
  if(w.allowedCount===1) parts.push("contract expects "+w.sample[0]);
  if(w.allowedCount>1) parts.push("contract permits "+w.allowedCount+" results");
  if(w.allowedCount===0) parts.push("contract permits no result");
  if(w.failed.length) parts.push("failed "+w.failed.map(c=>c.label+" (line "+c.line+")").join(", "));
  if(!w.active.length) parts.push("no active postcondition");
  return parts.concat(trace).join(" · ");
}
const labels={
  scopeLost:"required inputs excluded",scopeAdded:"new inputs in scope",
  violations:"returns violate a promise",wrongReturn:"returns disagree with the reference",
  contradiction:"inputs have contradictory promises",ambiguous:"inputs allow several answers",
  extraChoices:"inputs permit an unintended answer",missingExpected:"inputs rule out the required answer"
};
function render(report) {
  if(report.mode==="generate") return report.source.trimEnd();
  const lines=["Rattle preview · native proof not run"];
  if(report.mode==="inspect") {
    const w={...report,allowedCount:report.allowed?.length,sample:report.allowed};
    lines.push(report.verdict.toUpperCase()+" "+report.fn+"("+report.args.join(", ")+") · "+describe(w));
    if(report.included) lines.push("Active promises  "+(report.active.map(c=>c.label+" (line "+c.line+")").join(", ")||"none"));
    return lines.join("\n");
  }
  for(const r of report.results) {
    lines.push(r.verdict.toUpperCase()+" "+r.file);
    if(r.reason) {lines.push("  "+r.reason);continue;}
    lines.push("  "+r.inputs.toLocaleString("en-US")+" inputs in scope · "+r.inScopeClasses+" of "+r.classes+" order classes in scope");
    if(!r.inputs) lines.push("  Every input is excluded.");
    const printed=new Set();
    for(const key of Object.keys(labels)) {
      const w=r.witnesses[key];
      if(!w) continue;
      lines.push("  "+r.counts[key].toLocaleString("en-US")+" "+labels[key]);
      const call=r.fn+"("+w.args.join(", ")+")";
      if(!printed.has(call)) {lines.push("    "+call+" · "+describe(w));printed.add(call);}
    }
    for(const c of r.emptyClauses) lines.push("  Unreachable promise "+c.label+" at line "+c.line);
    for(const q of r.questions) lines.push("  "+q.prompt);
  }
  return lines.join("\n");
}
if(require.main===module) {
  const args=process.argv.slice(2), json=args.includes("--json");
  try {
    const report=main(args.filter(x=>x!=="--json"));
    console.log(json ? JSON.stringify(report,null,2) : render(report));
    process.exitCode=report.verdict==="unassessed" ? 2 : ["match","observed"].includes(report.verdict) ? 0 : 1;
  } catch(error) {
    const report={...metadata,verdict:"unassessed",reason:error.message,line:error.line};
    if(json) console.log(JSON.stringify(report,null,2));
    else console.error("UNASSESSED "+error.message);
    process.exitCode=2;
  }
}
module.exports={main,render};
