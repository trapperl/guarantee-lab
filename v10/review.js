#!/usr/bin/env node
"use strict";
const {inventory,digest,limits}=require("../v09/project");
const {compareScalar}=require("./scalar");

const contract=fn=>fn.clauses.map(({kind,name,text})=>({kind,name,text}));
const unsupported=reason=>({status:"unsupported",reason});
const hash=value=>digest(JSON.stringify(value));
const meta={version:"0.10.0",releaseAuthorized:false,tests:"not-run",nativeProof:"not-run",
  scope:"Local Rattle source text only. No build, calls, macros or whole-project equivalence inferred."};

function index(project) {
  const groups=new Map();
  for(const {file,fn} of project.selected) {
    const key=JSON.stringify([file,fn.name]);
    if(!groups.has(key)) groups.set(key,[]);
    groups.get(key).push(fn);
  }
  return groups;
}

// Retain all surrounding text, including data, macros and module boundaries.
// Delimit the holes with the function names so moves are visible as well.
function surroundings(project) {
  const parts=new Map();
  for(const [file,source] of project.sources) parts.set(file,{source,at:0,chunks:[]});
  for(const {file,fn} of project.selected) {
    const item=parts.get(file);
    item.chunks.push(item.source.slice(item.at,fn.startOffset),fn.name);
    item.at=fn.endOffset;
  }
  const result=new Map();
  for(const [file,{source,at,chunks}] of parts) result.set(file,hash([...chunks,source.slice(at)]));
  return result;
}

function compare(baseRoot,headRoot,{rust=false}={}) {
  const opts={all:true,rust,retainSource:true};
  const base=inventory(baseRoot,opts), head=inventory(headRoot,opts);
  const snapshots={base:base.snapshot,head:head.snapshot};
  const reviewId=hash([meta.version,snapshots]);
  const files=new Map(), changes=[], details=new Map();
  for(const [side,project] of Object.entries({base,head})) {
    for(const {file,sha256} of project.files) {
      if(!files.has(file)) files.set(file,{file,base:null,head:null,changedItems:0});
      files.get(file)[side]=sha256;
    }
  }
  const changedFiles=[...files.values()].filter(f=>f.base!==f.head);
  const oldContext=surroundings(base),newContext=surroundings(head);
  for(const f of changedFiles) f.contextChanged=oldContext.get(f.file)!==newContext.get(f.file);
  const left=index(base),right=index(head);
  let modeled=0,attempts=0;
  for(const key of new Set([...left.keys(),...right.keys()])) {
    const [file,name]=JSON.parse(key);
    const row=files.get(file);
    if(row.base===row.head) continue;
    const a=left.get(key)||[], b=right.get(key)||[];
    const status=a.length>1||b.length>1?"ambiguous":!a.length?"added":!b.length?"removed":"modified";
    const different=[];
    let model=unsupported("No unique pair of functions at this path and name.");
    if(status==="modified"){
      const [x]=a, [y]=b;
      if(x.source===y.source && x.context===y.context && x.traitPublic===y.traitPublic &&
          x.uncertain===y.uncertain) continue;
      for(const part of ["signature","body","total","unconfined","visibility","context","traitPublic","uncertain"])
        if(x[part]!==y[part]) different.push(part);
      if(hash(contract(x))!==hash(contract(y))) different.push("contract");
      if(!different.length) different.push("attributes-or-formatting");
      if(base.warningCount||head.warningCount) model=unsupported("Resolve inventory warnings before modeling.");
      else if(attempts>=limits.semanticChecks) model=unsupported("Comparison budget reached.");
      else {
        attempts++;
        model=compareScalar(x,y);
        if(model.status!=="unsupported") modeled++;
      }
    }
    const id=hash([reviewId,key]).slice(0,24);
    const actions=[];
    if(status==="ambiguous") actions.push("resolve_identity");
    if(status==="added"||status==="removed") actions.push("check_callers");
    if(different.includes("contract")||different.includes("signature")) actions.push("compare_promises");
    if(model.status==="changed") actions.push("replay_witness","check_intent");
    if(model.status==="unsupported") actions.push("collect_paired_observations");
    if(!actions.length) actions.push("check_surrounding_context");
    const item={id,file,name,status,baseLines:a.map(x=>x.line),headLines:b.map(x=>x.line),
      different,model,actions};
    changes.push(item);
    row.changedItems++;
    details.set(id,{...item,sourceData:{base:a,head:b}});
  }
  const warningCount=base.warningCount+head.warningCount;
  const warnings=[...base.warnings.map(w=>({...w,side:"base"})),...head.warnings.map(w=>({...w,side:"head"}))];
  const witnesses=changes.filter(c=>c.model.status==="changed").length;
  const uncovered=changedFiles.filter(f=>!f.changedItems).length;
  const contextChanges=changedFiles.filter(f=>f.contextChanged).length;
  const incomplete=!!(warningCount||uncovered||contextChanges||modeled<changes.length);
  const nextAction=warningCount?"repair_inventory":!changedFiles.length?"no_source_delta":
    "collect_independent_reviews";
  const report={...meta,reviewId,snapshots,extensions:base.scope.extensions,
    coverage:{changedFiles:changedFiles.length,filesWithoutItemDelta:uncovered,contextChanges,
      changedItems:changes.length,modeled,witnesses,unsupported:changes.length-modeled},
    nextAction,incomplete,warningCount,warnings,changedFiles,changes};
  function detail(id) {
    if(!details.has(id)) throw Error("Unknown change for this snapshot pair");
    return {...meta,reviewId,...details.get(id)};
  }
  return {report,detail,base,head};
}

function run(args) {
  const [base,head,...flags]=args;
  const json=flags.includes("--json");
  const usage="Usage: node v10/review.js BASE HEAD [--json] [--rust] [--pair RECORD.json]";
  if(!base||!head||base.startsWith("-")||head.startsWith("-")) throw Error(usage);
  const pair=flags.indexOf("--pair");
  const record=pair<0?null:flags.splice(pair,2)[1];
  if(pair>=0&&(!record||record.startsWith("-"))||new Set(flags).size!==flags.length||
     flags.some(f=>!["--json","--rust"].includes(f))) throw Error(usage);
  const {report}=compare(base,head,{rust:flags.includes("--rust")});
  if(record){
    const {checkPair,readRecord}=require("./pair");
    report.pair=checkPair(report,readRecord(record));
    report.nextAction=report.pair.nextAction;
  }
  if(json) console.log(JSON.stringify(report,null,2));
  else {
    const c=report.coverage;
    console.log(`${c.changedFiles} changed source files, ${c.witnesses} changed returns, ${c.unsupported} unresolved items`);
    for(const item of report.changes.slice(0,50)){
      const {file,name,model}=item, w=model.witness;
      console.log(JSON.stringify(file),name,item.status,item.different.join(", "),model.status,w?
        `(${w.args.join(", ")}) returned ${w.base} -> ${w.head}, allowed by own contract ${w.baseAllowed} -> ${w.headAllowed}`:
        model.reason||"Same returns in the local model",item.actions.join(", "));
    }
    const context=report.changedFiles.filter(f=>f.contextChanged||!f.changedItems);
    for(const f of context.slice(0,50)) console.log(JSON.stringify(f.file),"Review surrounding source");
    if(report.warningCount) console.log(report.warningCount,"inventory warnings. See --json.");
    if(context.length>50||report.changes.length>50) console.log("Output truncated. See --json.");
    console.log(`Next action ${report.nextAction}. Tests and native proofs not run. No release authority.`);
  }
  return report.warningCount?2:report.changedFiles.length?1:0;
}
if(require.main===module) {
  try { process.exitCode=run(process.argv.slice(2)); }
  catch(e) { console.error(e.message); process.exitCode=2; }
}
module.exports={compare,meta,hash};
