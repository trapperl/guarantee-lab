"use strict";
const path = require("node:path");
const {read} = require("../v03/cli.js");
const {checkSource} = require("../v03/source.js");
const {audit} = require("../v03/review.js");
const previous = require("../v04/gate.js");
const {id,replay} = require("./protocol.js");
const {resolve} = require("./authority.js");

const index = ([a,b]) => (a<<8)|b;
const value = (s,i) => s.ruleLine(i)===null ? null : s.expected[i];
const format = "guarantee-lab-review/0.5";

// Only the gaps in the independently supplied evidence can be answered live.
// Bind those answers to this run and authority, even if the drafts are unchanged.
function interviewFor(session,facts,runId,authorityId) {
  const version="guarantee-lab-answers/0.5";
  const challengeId=id([version,runId,authorityId,session.challengeId]);
  const start=()=>({version,challengeId,answers:[]});
  function expand(input) {
    if (input?.version!==version || input.challengeId!==challengeId ||
        Object.keys(input).length!==3 || !Array.isArray(input.answers))
      throw Error("Invalid answers or wrong run or authority");
    const full=session.start(), evidence=[];
    let used=0;
    for (;;) {
      const state=session.next(full);
      if (state.status!=="question") {
        if (used!==input.answers.length) throw Error("Excess owner answers");
        return {state,full,evidence};
      }
      const {args,id:step}=state.question;
      const i=index(args);
      if (facts.has(i)) {
        full.answers.push({args,id:step,expected:facts.get(i)});
        evidence.push("standing");
      } else if (used<input.answers.length) {
        full.answers.push(input.answers[used++]); // Underlying session validates order and shape.
        evidence.push("live");
      } else return {state,full,evidence};
    }
  }
  return {start,next:t=>expand(t).state,expand};
}

function crossChecks(run,specs) {
  const seen=new Set(run.agents.flatMap(a=>a.draft.examples.map(e=>index(e.args))));
  const union=new Set();
  const reciprocal=run.reviews.map(({role,review})=>{
    const fresh=new Set(), conflicts=[];
    for (const c of review.checks) {
      const i=index(c.args);
      if (!seen.has(i)) {
        fresh.add(i);
        union.add(i);
      }
      const outcomes=specs.map(s=>value(s,i));
      if (outcomes.some(x=>x!==c.expected)) conflicts.push({...c,outcomes});
    }
    return {role,checks:review.checks.length,fresh:fresh.size,conflicts,concerns:review.concerns};
  });
  return {reciprocal,distinct:union.size};
}

function compareFacts(facts,specs) {
  let conflicts=0,first=null;
  for (const [i,expected] of facts) {
    const construction=value(specs[0],i), use=value(specs[1],i);
    if (construction!==expected || use!==expected) {
      conflicts++;
      first??={args:[i>>8,i&255],expected,construction,use};
    }
  }
  return {compared:facts.size,conflicts,first};
}

function prepare(input,authority,pins) {
  const run=structuredClone(input), runId=id(run), authorityId=id(authority);
  if (runId!==pins?.runId || authorityId!==pins?.authorityId)
    throw Error("Run and authority must match separate trusted host pins");
  const bundle=replay(run), {plan}=run;
  const facts=resolve(plan,authority), delegation=authority.delegation;
  const base=previous.prepare(bundle);
  // Repeat the old mutation test in the other direction. Each side must
  // supply useful independent examples, even if the rules read identically.
  const reverse=audit({...bundle,author:bundle.challenger,challenger:bundle.author});
  const specs=[base.author.s,reverse.author.s];
  if (specs.some(s=>s.policy.function!==plan.function ||
      s.policy.parameters.some((p,i)=>p!==plan.parameters[i]))) throw Error("Wrong target signature");
  const standing=compareFacts(facts,specs);
  const {reciprocal,distinct}=crossChecks(run,specs);
  const session=interviewFor(base.session,facts,runId,authorityId);
  function inspect(answers=session.start()) {
    const {state,full,evidence}=session.expand(answers);
    const {previous:prior,intent,reviewId:previousId}=base.inspect(full);
    const reasons=[];
    if (prior.status!=="ready-for-review" || reverse.report.status!=="ready-for-review")
      reasons.push("scope, agreement, acceptance or mutation failure");
    if (standing.conflicts) reasons.push("drafts contradict standing evidence");
    if (distinct<2) reasons.push("two distinct new cross checks required");
    for (const r of reciprocal) {
      if (!r.fresh) reasons.push(r.role+" supplied no new cross check");
      if (r.conflicts.length) reasons.push(r.role+" checks contradict a draft");
      if (r.concerns.length) reasons.push(r.role+" reported unresolved concerns");
    }
    if (delegation==="exact-policy" && run.agents.some(a=>a.draft.assumptions.length))
      reasons.push("assumptions require live review");
    if (!previousId && state.status!=="question") reasons.push("intent challenge failed");
    const status=reasons.length ? "needs-revision" : !previousId ? "awaiting-evidence" :
      delegation==="exact-policy" ? "delegated" : "ready-for-review";
    const report={format,status,runId,authorityId,delegation,reasons,standing,reciprocal,distinct,
      comparison:prior,reverseChallenge:reverse.report.challenge,
      intent:{...intent,evidence,question:state.question}};
    if (previousId && !reasons.length)
      report.reviewId=id([format,runId,authorityId,previousId,answers]);
    return structuredClone(report);
  }
  return {session,inspect,author:base.author};
}

const settings=["GUARANTEE_RUN_FILE","GUARANTEE_RUN_ID","GUARANTEE_AUTHORITY_FILE","GUARANTEE_AUTHORITY_ID"];
function load(env) {
  if (settings.some(k=>!env[k]) || Object.hasOwn(env,"GUARANTEE_REVIEW_FILE"))
    throw Error("Both v0.5 files and pins are required. Remove earlier review settings");
  return prepare(previous.readJSON(env.GUARANTEE_RUN_FILE),previous.readJSON(env.GUARANTEE_AUTHORITY_FILE),
    {runId:env.GUARANTEE_RUN_ID,authorityId:env.GUARANTEE_AUTHORITY_ID});
}
function locked(env=process.env) {
  const {inspect,author}=load(env);
  const report=inspect(env.GUARANTEE_OWNER_FILE ? previous.readJSON(env.GUARANTEE_OWNER_FILE) : undefined);
  const approved=env.GUARANTEE_REVIEW_ID;
  if (!report.reviewId || ((report.status!=="delegated" || approved!==undefined) && approved!==report.reviewId))
    throw Error("Release blocked or missing the correct independent review pin");
  return {reviewId:report.reviewId,runId:report.runId,authorityId:report.authorityId,
    delegation:report.delegation,...author};
}
function identify(result,lock) {
  const {reviewId,runId,authorityId,delegation}=lock;
  return {...result,format:"guarantee-lab-check/0.5",level:"G1",specId:lock.id,
    reviewId,runId,authorityId,delegation};
}
function check(sourceFile,env=process.env) {
  const lock=locked(env);
  return identify(checkSource(lock.s,read(sourceFile),path.extname(sourceFile).slice(1)),lock);
}
module.exports={prepare,load,locked,check,identify,settings};
