"use strict";
const {digest} = require("../v03/spec.js");
const {propose} = require("../v03/agent.js");
const {alternatives} = require("./alternatives.js");
const {select} = require("./select.js");

const version = "guarantee-lab-intent/1";
const sameKeys = (o,keys) => o !== null && typeof o === "object" && !Array.isArray(o) &&
  Object.keys(o).length === keys.length && keys.every(key => Object.hasOwn(o,key));
const isValue = v => v === null || (Number.isInteger(v) && v >= 0 && v <= 255);

// Hash the entire behavior, not a sample or the text of a mutation. Encoding
// is fixed across hosts, with 0 for excluded and 1..256 for byte outcomes.
function behaviorId(values) {
  const bytes = Buffer.alloc(2*65536);
  for (let i=0;i<65536;i++) bytes.writeUInt16LE(values[i]+1,2*i);
  return digest(bytes);
}

function sessionFor(proposals,context) {
  if (proposals.length<1 || proposals.length>2) throw Error("Expected one or two drafts");
  const [left] = proposals;
  const {function:fn,parameters} = left.s.policy;
  for (const p of proposals) {
    if (p.draft.intent !== left.draft.intent) throw Error("Drafts must share the exact same brief");
    if (p.s.policy.function !== fn || parameters.some((v,i) => p.s.policy.parameters[i]!==v))
      throw Error("Drafts must use the same function and ordered parameters");
  }

  // Always challenge. Even identical drafts must face independently generated
  // alternatives. Neither draft examples nor the old audit filter this set.
  const candidates = alternatives(proposals);
  if (candidates.length<2) throw Error("No distinct alternative. Review cannot proceed");
  const ids = candidates.map(c => behaviorId(c.values));
  if (new Set(ids).size!==ids.length) throw Error("Duplicate behavior in challenge set");
  const challengeId = digest(JSON.stringify([version,context,proposals.map(p=>p.id),ids]));
  const agreed = proposals.every(p => p.s.indices.length===left.s.indices.length &&
    p.s.indices.every(i => left.s.ruleLine(i)!==null && left.s.expected[i]===p.s.expected[i]));
  const start = () => ({version,challengeId,answers:[]});

  // A validated answer prefix fixes the remaining behaviors. Cache just the
  // selected index, never an answer or a status. Resume still validates each step.
  const chosen = new Map();
  function ask(remaining,chain,k) {
    const i = chosen.get(chain) ?? select(remaining);
    if (i===null) throw Error("No distinguishing question for competing interpretations");
    chosen.set(chain,i);
    const args = [i>>8,i&255];
    const id = digest(JSON.stringify([chain,k,args]));
    const bindings = parameters.map((p,j) => p+" = "+args[j]).join(" and ");
    return {i,question:{id,args,prompt:`For ${fn} with ${bindings}, what should the function return?`}};
  }
  const follow = (id,expected) => digest(JSON.stringify([id,expected]));

  // Build only the question paths needed for a network-free owner form.
  // Leaves carry no votes, approval or preferred outcome. The host always
  // replays the exported inputs from scratch, without trusting this tree.
  function branch(remaining,chain,k) {
    const {i,question} = ask(remaining,chain,k);
    const buckets=new Map();
    for (const c of remaining) {
      const v=c.values[i]===-1 ? null : c.values[i];
      if (!buckets.has(v)) buckets.set(v,[]);
      buckets.get(v).push(c);
    }
    const next={};
    for (const [v,group] of buckets) {
      if (group.length>1) next[v]=branch(group,follow(question.id,v),k+1);
    }
    return {...question,next};
  }

  // Rebuild the survivor set from the original drafts and each owner reply.
  // Status flags, elimination counts and suggested answers are never inputs.
  function replay(transcript) {
    if (!sameKeys(transcript,["version","challengeId","answers"]) ||
        transcript.version!==version || transcript.challengeId!==challengeId ||
        !Array.isArray(transcript.answers) || transcript.answers.length>=candidates.length)
      throw Error("Transcript is malformed or belongs to a different review");
    let remaining = candidates, chain=challengeId;
    const steps=[];
    let question;
    for (let k=0;k<=transcript.answers.length;k++) {
      if (remaining.length<=1) {
        if (k!==transcript.answers.length) throw Error("Unexpected answer after the interview ended");
        break;
      }
      const {i,question:current} = ask(remaining,chain,k);
      const {id,args} = current;
      if (k===transcript.answers.length) {
        question = current;
        break;
      }
      const answer = transcript.answers[k];
      if (!sameKeys(answer,["id","args","expected"]) || answer.id!==id ||
          !Array.isArray(answer.args) || answer.args.length!==2 ||
          !args.every((v,j)=>answer.args[j]===v) || !isValue(answer.expected))
        throw Error("Invalid, stale or out-of-order answer at step "+(k+1));
      const before = remaining.length;
      remaining = remaining.filter(c => c.values[i]===(answer.expected ?? -1));
      if (remaining.length>=before) throw Error("Question failed to separate candidates");
      steps.push({args,expected:answer.expected,before,remaining:remaining.length});
      chain = follow(id,answer.expected);
    }
    const status = question ? "question" : !remaining.length ? "inconsistent" :
      agreed && remaining[0]===candidates[0] ? "complete" : "needs-revision";
    const state = question ? {status,question} : {status};
    return {state,steps,chain,remaining:remaining.length,
      selected:remaining.length===1 ? remaining[0].labels : undefined};
  }

  return {
    tree:() => ({fn,parameters,start:start(),root:branch(candidates,challengeId,0)}),
    start, next:transcript => replay(transcript).state, replay,
    challengeId,agreed,count:candidates.length
  };
}

// Agent preview is read-only and deliberately not a host transcript.
function challengeFor(inputs) {
  const session=sessionFor(inputs.map(propose),"preview");
  return session.next(session.start());
}
module.exports={sessionFor,challengeFor};
