"use strict";
const path = require("node:path");
const {audit} = require("../v03/review.js");
const {digest} = require("../v03/spec.js");
const {read} = require("../v03/cli.js");
const {checkSource} = require("../v03/source.js");
const {sessionFor} = require("./intent.js");

const readJSON = file => JSON.parse(read(file));

function prepare(bundle) {
  const {report:base,author,challenger} = audit(bundle);
  // The v0.3 ID is never accepted as release authority here. Bind the entire
  // bundle including both sets of examples and the host probes, even on failure.
  const session=sessionFor([author,challenger],digest(JSON.stringify(bundle)));
  function inspect(transcript) {
    const replay=session.replay(transcript);
    const {reviewId:oldId,...previous}=base;
    const ready=!!oldId && replay.state.status==="complete" && replay.steps.length>0;
    const report={
      format:"guarantee-lab-review/0.4",
      status:ready ? "ready-for-review" : replay.state.status==="question" ? "awaiting-owner" : "blocked",
      previous, intent:{
        challengeId:session.challengeId, agentsAgree:session.agreed, interpretations:session.count,
        state:replay.state.status, steps:replay.steps, remaining:replay.remaining,
        selected:replay.selected
      }
    };
    if (ready) report.reviewId=digest(JSON.stringify([report.format,oldId,session.challengeId,replay.chain]));
    return report;
  }
  return {session,inspect,author};
}

function locked(env=process.env) {
  const {GUARANTEE_REVIEW_FILE:file,GUARANTEE_OWNER_FILE:answers,GUARANTEE_REVIEW_ID:id}=env;
  if (!file || !answers || typeof id!=="string" || !/^[0-9a-f]{64}$/.test(id))
    throw Error("A review file, owner transcript and externally pinned v0.4 review ID are required");
  const {inspect,author}=prepare(readJSON(file));
  const report=inspect(readJSON(answers));
  if (!report.reviewId || report.reviewId!==id) throw Error("Review incomplete, blocked or different from the host pin");
  return {reviewId:id,...author};
}

function check(sourceFile,env=process.env) {
  const lock = locked(env);
  const result=checkSource(lock.s,read(sourceFile),path.extname(sourceFile).slice(1));
  return {...result,format:"guarantee-lab-check/0.4",reviewId:lock.reviewId,specId:lock.id};
}
module.exports={prepare,locked,check,readJSON};
