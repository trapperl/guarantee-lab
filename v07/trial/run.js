#!/usr/bin/env node
"use strict";
const assert=require("node:assert/strict");
const path=require("node:path");
const {read}=require("../../v03/cli.js");
const {digest}=require("../../v03/spec.js");
const {parse}=require("../parse.js");
const {analyze,metadata}=require("../analyze.js");
const {generate}=require("../rules.js");
const load=name=>read(path.join(__dirname,name));

function pilot() {
  const reviews=require("./reviews.json"),drafts=JSON.parse(load("drafts.json"));
  assert.equal(digest(load("drafts.json")),reviews.frozen.drafts);
  const roles=["rule","use"],sources=roles.map(role=>{
    const src=load(drafts[role].source);
    assert.equal(digest(src),reviews.frozen[role]);
    return src;
  });
  const programs=sources.map(parse);
  const agreement=analyze(sources[1],sources[0]);
  assert.equal(agreement.verdict,"match");
  const english=generate(load("../examples/overlap/rules.txt"));
  for (const src of sources) assert.equal(analyze(src,english).verdict,"match");
  const initial=new Set(roles.flatMap(role=>drafts[role].initialExamples.map(([args])=>args.join())));
  const allFresh=new Set();
  const review=roles.map(role=>{
    const {checks,concerns}=reviews[role],examples=drafts[role].initialExamples;
    assert.deepEqual(concerns,[]);
    for (const [args,expected] of [...examples,...checks]) {
      for (const p of programs) {
        const actual=p.pre.every(c=>c.test(args)) ? p.run(args) : null;
        assert.equal(actual,expected,"Mismatch for "+role+" at "+args.join());
      }
    }
    const fresh=new Set(checks.map(([args])=>args.join()).filter(k=>!initial.has(k)));
    assert.ok(fresh.size>0);
    for(const k of fresh) allFresh.add(k);
    return {role,examples:examples.length,checks:checks.length,fresh:fresh.size};
  });
  assert.ok(allFresh.size>=2);
  const controls={};
  for(const name of ["gap","bug","agreement"]) {
    const src=load("../examples/overlap/"+name+".rt");
    const local=analyze(src),result=analyze(src,sources[0]);
    assert.equal(result.verdict,"block");
    assert.equal(local.verdict,{gap:"review",bug:"block",agreement:"match"}[name]);
    controls[name]={standalone:local.verdict,againstReference:result.verdict,counts:result.counts,
      first:result.witnesses.ambiguous ?? result.witnesses.wrongReturn};
  }
  const swapSource=load("../swap/src/lib.rt"), swapReference=generate(load("../examples/swap/rules.txt"));
  const swap=analyze(swapSource,swapReference);
  assert.equal(swap.verdict,"match");
  const faulty=analyze(load("../examples/swap/bug.rt"),swapReference);
  assert.equal(faulty.verdict,"block");
  assert.equal(faulty.counts.wrongReturn,65280);
  const report={...metadata,review,distinctFresh:allFresh.size,agreement,englishId:digest(english),controls,
    swap,swapControl:{counts:faulty.counts,first:faulty.witnesses.wrongReturn}};
  const oracle=args=>{
    if(!programs[1].pre.every(c=>c.test(args))) throw Error("Trial input outside Rattle scope");
    return programs[1].run(args);
  };
  return {report,oracle,swapOracle:parse(swapSource).run};
}
function run(cache) {
  const {report,oracle,swapOracle}=pilot();
  if(cache) {
    const date=require("./date.js").replay(cache,oracle);
    const swap=require("./swap.js").replay(cache,swapOracle);
    assert.equal(date.inputs,12168);
    assert.equal(date.beforeMismatches,4038);
    assert.equal(date.afterMismatches,0);
    assert.equal(swap.inputs,12167);
    assert.equal(swap.beforeMismatches,506);
    assert.equal(swap.afterMismatches,0);
    report.upstream={date,swap};
  }
  return report;
}
if (require.main===module) {
  if(process.argv.length>3) throw Error("Use run.js [TRUSTED_CACHE]");
  console.log(JSON.stringify(run(process.argv[2]),null,2));
}
module.exports={run,pilot};
