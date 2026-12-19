#!/usr/bin/env node
"use strict";
const {scan,meta}=require("./audit");
const usage=[
  "node v09/scan.js PROJECT [--all] [--rust] [--json]",
  "node v09/scan.js PROJECT --case FILE:LINE|ID '[inputs]' '[candidate outputs]' [--all] [--rust] [--json]",
  "node v09/mcp.js PROJECT [--all] [--rust]",
  "Default scope includes public declarations in .rt files. --all adds private functions. --rust adds .rs files."
].join("\n");

function options(argv,server=false) {
  let root, point;
  const flags={all:false,rust:false,json:false};
  for (let i=0;i<argv.length;i++) {
    const word=argv[i];
    if (word==="--all" || word==="--rust" || !server && word==="--json") flags[word.slice(2)]=true;
    else if (!server && word==="--case" && !point && i+3<argv.length) {
      point={selector:argv[++i],args:JSON.parse(argv[++i]),values:JSON.parse(argv[++i])};
    } else if (!root && !word.startsWith("-")) root=word;
    else throw Error(usage);
  }
  if (!root) throw Error(usage);
  return {root,point,...flags};
}

function query(project, point) {
  const m=/^(.+):([1-9]\d*)$/.exec(point.selector);
  const id=m ? project.locate(m[1],Number(m[2])) : point.selector;
  return project.evaluate(id,point.args,point.values);
}

function render(r) {
  if (r.status) {
    const head=r.file+":"+r.line+" "+r.fn+" · "+r.status;
    if(r.status==="unknown") return head+" · "+r.reason;
    if(r.status==="excluded") return head+" by "+r.excludedBy.join(", ");
    return [head+" for ("+r.args.join(", ")+")"+(r.multipleAllowed?" · multiple permitted results":""), ...r.results.map(t=>
      "  "+t.value+"  "+(t.allowed?"allowed":"rejected by "+t.failed.join(", ")))].join("\n");
  }
  const c=r.coverage;
  const lines=[
    "Rattle specification scan · "+r.verdict.toUpperCase()+" · no native proof performed",
    c.files+" files · "+c.selected+" functions selected · "+c.outsideVisibility+" outside visibility filter",
    c.exhaustive+" exhaustive checks · "+c.bodiesChecked+" bodies checked · "+c.unresolved+" unresolved · "+r.findings.length+(r.findings.length===1?" finding":" findings")
  ];
  for(const f of r.findings.slice(0,50)) {
    lines.push("",f.file+":"+f.line+"  "+f.fn+"  ["+f.rule+"]", "  "+f.question);
    if(f.failed) lines.push("  Failed "+f.failed.map(c=>c.label+" at line "+c.line).join(", ")+" · return line "+f.returnLine);
    if(f.count) lines.push("  "+f.count+" affected inputs");
    if(f.method==="structural") lines.push("  Structural review only. No scalar --case check available.");
    if(f.allowed) lines.push("  --case "+f.id+" '"+JSON.stringify(f.args)+"' '"+JSON.stringify(f.allowed)+"'");
  }
  if (r.findings.length>50) lines.push("Additional findings in --json");
  for(const w of r.warnings.slice(0,10)) lines.push("Skipped or uncertain  "+w.file+(w.line?":"+w.line:"")+"  "+w.message);
  if(c.unresolved) lines.push("Inspect unresolved functions and reasons with --json.");
  lines.push("Scope is limited to the modeled contracts. No release approval.");
  return lines.join("\n");
}

if (require.main===module) {
  const args=process.argv.slice(2);
  if (args.length===1 && ["--help","-h"].includes(args[0])) console.log(usage);
  else try {
    const opts=options(args);
    const project=scan(opts.root,opts);
    const r=opts.point ? query(project,opts.point) : project.report;
    const text=opts.json ? JSON.stringify(r,null,2) : render(r).replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/g,"?");
    console.log(text);
    process.exitCode=r.verdict==="unassessed"?2:["no-finding","included"].includes(r.verdict)?0:1;
  } catch(e) {
    if(args.includes("--json")) console.log(JSON.stringify({...meta,verdict:"unassessed",reason:e.message}));
    else console.error("UNASSESSED "+e.message);
    process.exitCode=2;
  }
}
module.exports={options,query,render};
