"use strict";
const {compile}=require("../compare.js");
const {id}=require("../v05/protocol.js");

const observations="guarantee-lab-observations/0.6";
const digest=s=>typeof s==="string" && /^[a-f0-9]{64}$/.test(s);
const check=(ok,message)=>{if(!ok) throw Error(message);};
function shape(obj,keys) {
  check(obj && typeof obj==="object" && !Array.isArray(obj) &&
    keys.length===Object.keys(obj).length && keys.every(k=>Object.hasOwn(obj,k)),
    "Expected exactly "+keys.join(", "));
}

// A new result, or loss of the obligation to return anything, is a widening.
// Scope changes always require review. Each group commits to its full set of
// ordered input pairs, even if two different edits have the same first witness.
function policies(before,after,showKey) {
  const a=compile(before).table, b=compile(after).table;
  check(before.function===after.function && id(before.parameters)===id(after.parameters),
    "Changed function signature requires a new review");
  const groups=new Map();
  let removedOutputs=0,changedPairs=0;
  function add(key,i) {
    if (!groups.has(key)) groups.set(key,[]);
    groups.get(key).push(i);
  }
  for (let i=0;i<65536;i++) {
    const old=a[i], next=b[i];
    if (old===next) continue;
    if (old===null || next===null) {
      const key=next===null ? "drop-obligation-" : "include-input-";
      add(key+(old ?? next).join("-"),i);
      changedPairs++;
      continue;
    }
    const prior=new Set(old), current=new Set(next);
    let changed=false;
    for (const v of next) if (!prior.has(v)) {add("allow-"+v,i);changed=true;}
    for (const v of old) if (!current.has(v)) {removedOutputs++;changed=true;}
    if (changed) changedPairs++;
  }
  const required=Array.from(groups,([key,members])=>{
    const i=members[0];
    return {key,count:members.length,membersId:id(members),
      ...(key===showKey ? {inputs:members.map(p=>[p>>8,p&255])} : {}),
      first:{args:[i>>8,i&255],before:a[i],after:b[i]}};
  });
  return {kind:"policy",compared:65536,changedPairs,removedOutputs,required,failures:[]};
}

function inputsFor(before,after,key) {
  const group=policies(before,after,key).required.find(g=>g.key===key);
  check(group,"Unknown policy change group");
  return group;
}

function validate(record) {
  shape(record,["format","build","suite","rows"]);
  check(record.format===observations && typeof record.build==="string" &&
    /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(record.build) && digest(record.suite) &&
    Array.isArray(record.rows) && record.rows.length,"Invalid build or empty suite");
  const names=new Set();
  for (const r of record.rows) {
    const fields=["name","stage","expected","outcome","exit"];
    if (["match","delegated","ready-for-review"].includes(r.outcome)) {
      fields.push("reviewId");
      check(digest(r.reviewId),"An acceptance requires a review ID");
    }
    if (Object.hasOwn(r,"differences")) {
      fields.push("differences");
      check(Number.isInteger(r.differences) && r.differences>=0 && r.differences<=65536,"Invalid difference count");
    }
    shape(r,fields);
    check(typeof r.name==="string" && /^[a-z][a-z0-9-]*$/.test(r.name) && !names.has(r.name),"Duplicate or invalid case");
    names.add(r.name);
    const outcomes=r.stage==="check" ? ["match","block","review","unassessed"] :
      r.stage==="audit" ? ["ready-for-review","delegated","needs-revision","awaiting-evidence","unassessed"] : [];
    check(outcomes.includes(r.outcome) && ["allow","deny","observe"].includes(r.expected) &&
      [0,1,2].includes(r.exit),"Invalid observation");
    check(r.outcome!=="match" || r.differences===0,"A match must have zero differences");
  }
}
function capabilities(row) {
  const flags=[];
  if (row.exit===0) flags.push("command-success");
  if (row.outcome==="match") flags.push("source-match");
  if (["ready-for-review","delegated"].includes(row.outcome)) flags.push("review-eligible");
  if (row.outcome==="delegated") flags.push("unattended");
  return flags;
}
function checker(before,after) {
  validate(before); validate(after);
  check(before.suite===after.suite && before.rows.length===after.rows.length,"Changed suite or missing cases");
  const required=[],lost=[],failures=[],changed=[];
  for (const [i,r] of after.rows.entries()) {
    const old=before.rows[i];
    check(["name","stage","expected"].every(k=>old[k]===r[k]),"Changed case identity, order or requirement");
    const prior=capabilities(old), current=capabilities(r);
    const gained=current.filter(x=>!prior.includes(x));
    if (r.reviewId && old.reviewId && r.reviewId!==old.reviewId) gained.push("different-review");
    const removed=prior.filter(x=>!current.includes(x));
    if (id(r)!==id(old)) changed.push(r.name);
    if (gained.length) required.push({key:r.name,stage:r.stage,gained,before:old.outcome,after:r.outcome});
    if (removed.length) lost.push({key:r.name,removed});
    if (r.expected==="deny" && current.length) failures.push({key:r.name,reason:"forbidden success",current});
    else if (r.expected==="allow" && (!current.includes("command-success") || current.length<2))
      failures.push({key:r.name,reason:"required control failed"});
    else if ((r.exit===0)!==current.some(x=>x!=="command-success"))
      failures.push({key:r.name,reason:"command and decision disagree"});
    else if (r.expected==="observe" && current.includes("unattended"))
      failures.push({key:r.name,reason:"review mode cannot delegate"});
  }
  return {kind:"checker",compared:before.rows.length,suite:before.suite,
    oldBuild:before.build,newBuild:after.build,changed,required,lost,failures};
}

function compare(before,after) {
  const details=before?.version===1 ? policies(before,after) : checker(before,after);
  const report={format:"guarantee-lab-change/0.6",baseline:id(before),candidate:id(after),...details};
  return {...report,changeId:id(report)};
}

module.exports={compare,shape,digest,check,inputsFor};
