"use strict";
const {createHash}=require("node:crypto");
const prompts=require("./prompts.json");
const roles=["rules","usage"], stages=["review","challenge"];
const digest=x=>createHash("sha256").update(typeof x==="string"?x:JSON.stringify(x)).digest("hex");
const valid=s=>typeof s==="string"&&s.length<=8192&&s.trim()!=="";
const scalar=v=>v===null||typeof v==="boolean"||Number.isSafeInteger(v)||typeof v==="string"&&v.length<=8192;
const key=(feature,input)=>JSON.stringify([feature,input]);
function check(ok,message) { if(!ok) throw Error(message); }
function shape(value,fields) {
  check(value&&typeof value==="object"&&!Array.isArray(value)&&Object.keys(value).length===fields.length&&
    fields.every(k=>Object.hasOwn(value,k)),"Expected only "+fields.join(", "));
}
function rows(value) {
  check(Array.isArray(value)&&value.length>0&&value.length<=512,"Missing or oversized list");
  return value;
}
function specMap(spec) {
  check(spec&&typeof spec==="object"&&!Array.isArray(spec),"Expected feature map");
  const features=Object.keys(spec);
  check(features.length>0&&features.length<=16,"Expected 1–16 features");
  const cases=new Map();
  for(const feature of features){
    check(/^[a-z][a-z0-9_]{0,47}$/.test(feature),"Invalid feature name");
    const item=spec[feature];
    shape(item,["rule","cases"]);
    check(valid(item.rule),"Missing rule");
    for(const sample of rows(item.cases)){
      shape(sample,["input","expected"]);
      const id=key(feature,sample.input);
      check(scalar(sample.input)&&scalar(sample.expected)&&!cases.has(id),"Invalid or duplicate case");
      cases.set(id,{feature,...sample});
    }
  }
  return cases;
}
function freeze(brief,code,spec) {
  check(valid(brief)&&typeof code==="string"&&code.trim()&&code.length<=1024*1024,
    "Expected a brief and a bounded source or patch");
  specMap(spec);
  const digests={brief:digest(brief),code:digest(code),spec:digest(spec)};
  return {candidateId:digest(digests),digests};
}

function collect(spec,reviews) {
  const tests=specMap(spec), features=Object.keys(spec), mutations=new Map(), disagreements=[];
  shape(reviews,roles);
  for(const role of roles) shape(reviews[role],stages);
  for(const stage of stages) for(const role of roles) {
    const seen=new Set();
    for(const r of rows(reviews[role][stage])) {
      const first=stage==="review";
      shape(r,first?["feature","codeFinding","specFinding","uncertainty","probe","mutation"]:
        ["feature","challenge","probe","mutation","mutatedExpected"]);
      const {feature,probe,mutation}=r;
      check(features.includes(feature)&&!seen.has(feature),"Wrong or repeated feature");
      seen.add(feature);
      check(first?[r.codeFinding,r.specFinding,r.uncertainty].every(valid):
        valid(r.challenge)&&scalar(r.mutatedExpected),"Explain both surfaces and limits");
      shape(probe,["input","expected"]);
      check(scalar(probe.input)&&scalar(probe.expected),"Invalid probe");
      const id=key(feature,probe.input), previous=tests.get(id);
      // Reviewers can choose the same new boundary. Retain both predictions
      // and require both follow-up probes to extend the combined set.
      if(previous){
        check(first&&previous.stage==="review","Every challenge must be new. Review probes must extend the spec.");
        if(previous.expected!==probe.expected) disagreements.push({feature,input:probe.input,role,stage});
      } else tests.set(id,{feature,...probe,stage});
      shape(mutation,["find","replace"]);
      check(valid(mutation.find)&&typeof mutation.replace==="string"&&mutation.replace.length<=8192&&
        mutation.find!==mutation.replace,"Empty or unchanged mutation");
      mutations.set([role,stage,feature].join("/"),{feature,role,stage,mutation,probe});
    }
    check(seen.size===features.length,"Incomplete review");
  }
  check(tests.size<=512,"Too many replay cases");
  return {tests,mutations,disagreements};
}

// Produce a host work list. Treat substitutions as data. Never execute them.
function prepare(brief,code,spec,reviews) {
  const frozen=freeze(brief,code,spec);
  const {tests,mutations}=collect(spec,reviews);
  const commitments={};
  for(const role of roles) commitments[role]={prompt:digest(prompts[role]),
    review:digest(reviews[role].review),challenge:digest(reviews[role].challenge)};
  const runId=digest({version:"0.11",...frozen,commitments,prompts:digest(prompts)});
  return {...frozen,runId,commitments,releaseAuthorized:false,
    tests:[...tests.values()].map(({feature,input})=>({feature,input})),
    substitutions:[...mutations].map(([id,{mutation,feature}])=>({id,feature,...mutation}))};
}

function validateNext(spec,next,tests) {
  const original=specMap(spec), proposed=next===undefined?original:specMap(next);
  if(next!==undefined) {
    check(Object.keys(next).length===Object.keys(spec).length&&
      Object.keys(next).every(f=>Object.hasOwn(spec,f)),"Changed feature scope");
    for(const [id,row] of original)
      check(proposed.get(id)?.expected===row.expected,"An earlier obligation was removed or changed");
    for(const id of proposed.keys()) check(tests.has(id),"Unobserved addition. Prepare a new run.");
  }
  return {original,proposed};
}

function validateReceipt(receipt,pin,run,mutations) {
  check(typeof pin==="string"&&pin===digest(receipt),"Evidence pin mismatch");
  shape(receipt,["runId","instances","submissions","observations"]);
  check(receipt.runId===run.runId,"Stale evidence for a different repair or review");
  shape(receipt.instances,["author",...roles]);
  const ids=Object.values(receipt.instances);
  check(ids.every(s=>typeof s==="string"&&/^[a-zA-Z0-9_./-]{1,128}$/.test(s))&&
    new Set(ids.map(s=>s.toLowerCase())).size===3,"Three distinct host instances required");
  // Different proposals producing the same bytes get one experimental result.
  shape(receipt.submissions,[...mutations.keys()]);
  const changes=new Map();
  for(const [name,{feature}] of mutations) {
    const sha=receipt.submissions[name];
    check(typeof sha==="string"&&/^[a-f0-9]{64}$/.test(sha),"Missing mutation source digest");
    if(!changes.has(sha)) changes.set(sha,{sha,feature,submissions:[],distinguishedBy:[]});
    const entry=changes.get(sha);
    check(feature===entry.feature,"Conflicting mutation scope");
    entry.submissions.push(name);
  }
  return changes;
}
function assess({brief,code,spec,reviews,receipt,pin,next}) {
  const run=prepare(brief,code,spec,reviews);
  const {tests,mutations,disagreements}=collect(spec,reviews);
  const {original,proposed}=validateNext(spec,next,tests);
  const changes=validateReceipt(receipt,pin,run,mutations);
  const observations=new Map(), actions=[], predictionErrors=[];
  for(const row of rows(receipt.observations)) {
    shape(row,["feature","input","actual","policy","variants","source"]);
    const {feature,input,actual,policy,variants,source}=row;
    const id=key(feature,input);
    check(tests.has(id)&&!observations.has(id)&&scalar(actual)&&valid(source),"Invalid, duplicate or unrequested observation");
    const scoped=[...changes.values()].filter(c=>c.feature===feature);
    shape(variants,scoped.map(c=>c.sha));
    observations.set(id,row);
    for(const change of scoped){
      const answer=variants[change.sha];
      check(scalar(answer),"Invalid substitution outcome");
      if(answer!==actual) change.distinguishedBy.push({input,actual,alternative:answer});
      for(const name of change.submissions) {
        const m=mutations.get(name);
        if(m.stage!=="challenge"||m.probe.input!==input) continue;
        const predicted=reviews[m.role].challenge.find(r=>r.feature===feature).mutatedExpected;
        if(predicted!==answer) predictionErrors.push({name,input,predicted,observed:answer});
      }
    }
    if(policy===null) {
      actions.push({type:"resolve_intent",feature,input,actual});
      continue;
    }
    shape(policy,["expected","source"]);
    check(scalar(policy.expected)&&valid(policy.source),"Invalid policy evidence");
    const expected=policy.expected;
    if(actual!==expected) actions.push({type:"repair_code",feature,input,actual,expected});
    if(!proposed.has(id)) actions.push({type:"add_case",feature,input,expected});
    else if(proposed.get(id).expected!==expected) actions.push({type:"repair_spec",feature,input,expected});
    for(const [name,m] of mutations) if(m.feature===feature&&m.probe.input===input&&m.probe.expected!==expected)
      predictionErrors.push({name,input,predicted:m.probe.expected,expected});
  }
  check(observations.size===tests.size,"Missing observation. Finish the paired replay.");
  for(const change of changes.values()) {
    const caught=cases=>change.distinguishedBy.some(({input,actual})=>{
      const id=key(change.feature,input);
      return cases.get(id)?.expected===actual&&observations.get(id).policy?.expected===actual;
    });
    change.before=caught(original);
    change.after=caught(proposed);
    if(!change.distinguishedBy.length) actions.push({type:"find_distinguishing_input",change:change.sha});
    else if(!change.after) actions.push({type:"close_gap",change:change.sha});
  }
  if(predictionErrors.length) actions.push({type:"recheck_predictions"});
  const ruleChanges=next?Object.keys(spec).filter(k=>spec[k].rule!==next[k].rule):[];
  if(ruleChanges.length) actions.push({type:"review_rule_wording",features:ruleChanges});
  const values=[...changes.values()];
  return {version:"0.11.0",releaseAuthorized:false,runId:run.runId,
    specDigest:digest(next||spec),scope:"Exact recorded inputs and substitutions only",
    status:actions.length?"work_remaining":"sampled_obligations_met",
    counts:{before:original.size,after:proposed.size,probes:tests.size-original.size,submissions:mutations.size,
      distinct:changes.size,caughtBefore:values.filter(c=>c.before).length,caughtAfter:values.filter(c=>c.after).length},
    changes:values,disagreements,predictionErrors,actions};
}
module.exports={digest,freeze,prepare,assess,prompts};
