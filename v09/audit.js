"use strict";

const {inventory,limits,digest} = require("./project");
const {probe,checkCase} = require("./scalars");
const {parse} = require("../v07/parse");
const {analyze,inspect} = require("../v07/analyze");
const {orders} = require("../v07/orders");

const meta={format:"guarantee-lab-project/0.9",nativeProof:"not-run",releaseAuthorized:false};
const call=(fn,args)=>fn.name+"("+args.join(", ")+")";
const outline = ({kind,name,line})=>({kind,name,line});
const returns = fn=>!["","()","!"].includes(fn.returnType);
const valueClauses = fn=>fn.clauses.filter(c=>c.kind==="ensures" && c.name!=="io");
const priorities={"inconsistent-contract":0,"implementation-mismatch":1,"empty-scope":2,
  "multiple-results":3,"dead-promise":4,"result-unmentioned":5,"missing-postcondition":6};

// This path checks the body too, but only when every token is within v0.7's
// restricted grammar. Limit work per declaration before enumerating groups.
function exact(fn) {
  if (!fn.total || fn.method || !fn.body || fn.clauses.some(c=>c.name==="io")) return;
  let p;
  try {
    p=parse(fn.source);
    const max=Math.min(10000,Math.max(1,Math.floor(2000000/(fn.source.length*(p.constants.length+1)/12))));
    orders(p.params.length,p.constants,max).next();
  } catch (e) {
    if (e instanceof SyntaxError || e instanceof RangeError) return;
    throw e;
  }
  const audit=analyze(fn.source);
  const base={method:"byte-order",exhaustive:true,admitted:audit.inputs,
    domain:audit.covered,groups:audit.classes,bodyChecked:true};
  const findings=[];
  const line=n=>fn.startLine+n-1;
  if(!audit.inputs) findings.push({rule:"empty-scope",question:"Which inputs should the preconditions admit?"});
  const {contradiction,violations,ambiguous}=audit.witnesses;
  if(contradiction) findings.push({rule:"inconsistent-contract",args:contradiction.args,
    count:audit.counts.contradiction,question:"No byte satisfies the promises for "+call(fn,contradiction.args)+". Which promise should change?"});
  if(violations && audit.counts.violations>audit.counts.contradiction) {
    let example=violations;
    if (!example.allowedCount) {
      // A contradictory contract rejects every return. Give the programmer
      // an actionable body witness from a different, satisfiable class.
      for (const {args} of orders(p.params.length,p.constants)) {
        if (!p.pre.every(c=>c.test(args))) continue;
        const actual=p.run(args);
        if (p.post.every(c=>c.test(args,actual))) continue;
        const named=new Set([...args,...p.constants]);
        let other=0;
        while (named.has(other)) other++;
        if (other<256) named.add(other);
        if (![...named].some(x=>p.post.every(c=>c.test(args,x)))) continue;
        example=inspect(fn.source,args);
        break;
      }
    }
    findings.push({rule:"implementation-mismatch",args:example.args,actual:example.actual,
      count:audit.counts.violations-audit.counts.contradiction,failed:example.failed.map(c=>({...c,line:line(c.line)})),
      returnLine:line(example.trace.at(-1).line),
      question:"The return violates a promise. What should "+call(fn,example.args)+" return?"});
  }
  if(ambiguous) {
    const observed=inspect(fn.source,ambiguous.args);
    const allowed=observed.allowed.slice(0,2);
    findings.push({rule:"multiple-results",args:ambiguous.args,allowed,actual:observed.actual,
      count:audit.counts.ambiguous,allowedCount:observed.allowed.length,
      question:ask(fn,ambiguous.args,allowed)});
  }
  for(const clause of audit.emptyClauses) findings.push({rule:"dead-promise",
    clause:clause.label,line:line(clause.line),question:"Should any admitted input activate this promise?"});
  return {...base,findings};
}

function ask(fn,args,values) {
  return "Should "+call(fn,args)+" allow both "+values[0]+" and "+values[1]+", or should its result be more specific?";
}

function assess(fn, budget) {
  const unknown=reason=>({method:"unassessed",reason,exhaustive:false,bodyChecked:false,findings:[]});
  const structural=(rule,question)=>({method:"structural",bodyChecked:false,exhaustive:false,
    findings:[{rule,question}]});
  if (fn.uncertain) return unknown("Uncertain declaration boundaries");
  if (fn.unconfined) return unknown("Explicitly unconfined function. Review effects separately.");
  const post=valueClauses(fn);
  const special=fn.clauses.some(c=>!["requires","ensures"].includes(c.kind) || c.name==="io");
  if (!returns(fn)) return unknown("No ordinary return value. Effects and termination need separate review.");
  if (special) return unknown("Special contract or effect clause outside the return model");
  if (!post.length) return structural("missing-postcondition",
    "Which "+fn.returnType.slice(0,100)+" values should callers of "+fn.name+" be able to rely on?");
  if (budget.left<=0) return unknown("Project semantic check limit reached");
  budget.left--;
  const audit=exact(fn);
  if (audit) return audit;
  const p=probe(fn);
  const base={method:"scalar-contract",bodyChecked:false,checked:p.checked,
    inputsChecked:p.inputsChecked,exhaustive:p.exhaustive,findings:[]};
  if (p.impossible) base.findings.push({rule:"inconsistent-contract",args:p.impossible,
    question:"No result satisfies all promises for "+call(fn,p.impossible)+". Which promise should change?"});
  if (p.status==="witness") base.findings.push({rule:"multiple-results",args:p.args,
    allowed:p.allowed,question:ask(fn,p.args,p.allowed)});
  else if (p.status==="contradiction") base.findings.push({rule:"inconsistent-contract",args:p.args,
    question:"No result satisfies all promises for "+call(fn,p.args)+". Which promise should change?"});
  else if (p.status==="empty") base.findings.push({rule:"empty-scope",question:"Which inputs should the preconditions admit?"});
  else if (p.status==="unknown") {
    if(!post.some(c=>/\bresult\b/u.test(c.text))) return structural("result-unmentioned",
      "The postconditions never name result. What should the return value of "+fn.name+" guarantee?");
    return {...base,reason:p.reason,method:p.checked || p.inputsChecked ? "bounded":"unassessed"};
  }
  return base;
}

function scan(root, options={}) {
  const inv=inventory(root,options);
  const entries=new Map(), functions=[],findings=[];
  const budget={left:limits.semanticChecks};
  let unknown=0, complete=0, structural=0, bodies=0;
  for (const {file,fn,sha256} of inv.selected) {
    const id=digest(JSON.stringify([file,sha256,fn.line,fn.name,functions.length])).slice(0,24);
    const pos={id,file,line:fn.line,fn:fn.name};
    const {findings:notes,...evaluation}=assess(fn,budget);
    if (evaluation.reason) unknown++;
    if (evaluation.exhaustive) complete++;
    if (evaluation.method==="structural") structural++;
    if (evaluation.bodyChecked) bodies++;
    const row={...pos,endLine:fn.endLine,visibility:fn.visibility|| (fn.traitPublic?"trait":"private"),
      context:fn.context,returnType:fn.returnType.slice(0,140),clauses:fn.clauses.map(outline),
      ...evaluation,issues:notes.map(n=>n.rule)};
    functions.push(row);
    const issues=notes.map(n=>({...pos, ...n,method:evaluation.method}));
    entries.set(id,{fn,row,issues});
    findings.push(...issues);
  }
  findings.sort((a,b)=>priorities[a.rule]-priorities[b.rule]);
  const coverage={files:inv.files.length,bytes:inv.bytes,selected:functions.length,
    outsideVisibility:inv.omitted,ignoredTrees:inv.ignoredTrees,exhaustive:complete,
    structural,unresolved:unknown,bodiesChecked:bodies,warningCount:inv.warningCount};
  const incomplete=!!inv.warningCount || complete<functions.length;
  const verdict=inv.warningCount || !functions.length ? "unassessed" : findings.length ? "review" :
    incomplete ? "unassessed":"no-finding";
  const report={...meta,snapshot:inv.snapshot,scope:inv.scope,coverage,verdict,incomplete,
    findings,functions,files:inv.files,warnings:inv.warnings};
  function get(id) {
    if (!entries.has(id)) throw Error("Unknown function ID in this snapshot");
    return entries.get(id);
  }
  function locate(file,line) {
    const matches=functions.filter(f=>f.file===file && f.line===line);
    if (matches.length!==1) throw Error("Expected exactly one selected function at this path and line. Use its ID instead.");
    return matches[0].id;
  }
  function detail(id) {
    const {fn,row,issues}=get(id);
    // Keep model input in a separate data field. Do not pass through bodies.
    return {...meta,snapshot:inv.snapshot,review:row,findings:issues,
      sourceData:{signature:fn.signature,clauses:fn.clauses}};
  }
  function evaluate(id,args,values) {
    const {fn,row}=get(id);
    const check=fn.uncertain || fn.unconfined ? {status:"unknown",reason:row.reason} : checkCase(fn,args,values);
    const allowed=check.results?.filter(r=>r.allowed).map(r=>r.value);
    return {...meta,snapshot:inv.snapshot,id,file:row.file,line:fn.line,fn:fn.name,...check,
      ...(allowed ? {multipleAllowed:new Set(allowed).size>1} : {}),
      verdict:check.status==="unknown"?"unassessed":check.status};
  }
  return {report,locate,detail,evaluate};
}
module.exports={scan,meta};
