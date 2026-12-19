#!/usr/bin/env node
"use strict";
// Offline harness for inspected, trusted local builds only. Never execute a
// submitted tree in the deployment job. Compare the resulting data separately.
const fs=require("node:fs"),path=require("node:path"),os=require("node:os");
const {spawnSync}=require("node:child_process");
const {id}=require("../../v05/protocol.js");
const {digest}=require("../../v03/spec.js");
const {digest:isDigest}=require("../changes.js");
const {cases}=require("./cases.js");

function observe(root,entry,tmp,item) {
  function save(file,value) {
    const dest=path.join(tmp,file);
    fs.writeFileSync(dest,typeof value==="string" ? value : JSON.stringify(value));
    return dest;
  }
  const env={GUARANTEE_RUN_FILE:save("run.json",item.record),
    GUARANTEE_AUTHORITY_FILE:save("authority.json",item.rules)};
  for(const [name,key] of [["runId","RUN"],["authorityId","AUTHORITY"],["reviewId","REVIEW"]])
    if(item.pins[name]) env["GUARANTEE_"+key+"_ID"]=item.pins[name];
  if(item.answers) env.GUARANTEE_OWNER_FILE=save("answers.json",item.answers);
  const args=item.source ? ["check",save("candidate."+item.ext,item.source)] : ["audit"];
  const result=spawnSync(process.execPath,["--permission","--allow-fs-read="+root,
    "--allow-fs-read="+tmp,entry,...args],{cwd:root,env,encoding:"utf8",timeout:60000,maxBuffer:1024*1024});
  if (result.error || ![0,1,2].includes(result.status)) throw Error("Incomplete execution at "+item.name);
  let r;
  try { r=JSON.parse(result.stdout); } catch { throw Error("Missing JSON at "+item.name); }
  const stage=item.source ? "check":"audit", outcome=r.verdict ?? r.status;
  const allowed=stage==="check" ? ["match","block","review","unassessed"] :
    ["delegated","ready-for-review","awaiting-evidence","needs-revision","unassessed"];
  if (!allowed.includes(outcome)) throw Error("Unknown outcome at "+item.name);
  const accepted=["match","delegated","ready-for-review"].includes(outcome);
  if(accepted && (!isDigest(r.reviewId) || r.runId!==item.pins.runId || r.authorityId!==item.pins.authorityId ||
    (item.pins.reviewId!==undefined && item.pins.reviewId!==r.reviewId) ||
    (item.source && r.sourceSha256!==digest(item.source))))
    throw Error("Unbound acceptance at "+item.name);
  return {name:item.name,stage,expected:item.expected,outcome,exit:result.status,
    ...(accepted ? {reviewId:r.reviewId} : {}),
    ...(r.differences!==undefined ? {differences:r.differences} : {})};
}

async function measure(root,build,entry="v05/cli.js") {
  const inputs=await cases(), tmp=fs.mkdtempSync(path.join(os.tmpdir(),"gl-lab-"));
  try {
    const rows=inputs.map(item=>observe(path.resolve(root),entry,tmp,item));
    return {format:"guarantee-lab-observations/0.6",build,suite:id(inputs),rows};
  } finally { fs.rmSync(tmp,{recursive:true,force:true}); }
}
if (require.main===module) {
  const [root,build,entry]=process.argv.slice(2);
  if (!root || !build) throw Error("Use measure.js TRUSTED_ROOT BUILD_ID [ENTRY]");
  measure(root,build,entry).then(r=>console.log(JSON.stringify(r,null,2))).catch(e=>{
    console.error(e);process.exitCode=2;
  });
}
module.exports={measure,observe};
