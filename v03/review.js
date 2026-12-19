"use strict";
// This is a host command. No MCP tool can write a review, change the pin or
// approve its own draft. Run the release decision in a separate trusted job.
const path = require("node:path");
const {read} = require("./cli.js");
const {digest} = require("./spec.js");
const {parseRequirements} = require("./requirements.js");
const {propose} = require("./agent.js");
const {checkSource} = require("./source.js");

const pair = i => [i>>8,i&255];
const index = ([a,b]) => a*256+b;
const expected = (s,i) => s.ruleLine(i) === null ? null : s.expected[i];
const operand = (ast,v,i) => typeof v === "number" ? v : v===ast.parameters[0] ? i>>8 : i&255;

// These mutants are functions over the approved input domain. Never modify
// either draft. An equivalent mutation has no distinguishing input.
function challenge(author,examples) {
  const {s,draft} = author;
  const ast = parseRequirements(draft.requirements);
  const tested = new Set(examples.map(e => index(e.args)));
  const authorInputs = new Set(draft.examples.map(e => index(e.args)));
  const newProbes = [...tested].filter(i => !authorInputs.has(i)).length;
  const survivors = [];
  let killed=0;
  function mutant(label,different) {
    const witness = s.indices.find(different);
    if (witness === undefined) return;
    if (examples.some(e => {
      const i = index(e.args);
      return s.ruleLine(i)!==null && different(i);
    })) killed++;
    else survivors.push({label,args:pair(witness)});
  }
  for (const r of ast.rules) {
    for (const replacement of [0,1,255,...ast.parameters]) {
      if (replacement === r.value) continue;
      mutant("line "+r.line+" returns "+replacement,i =>
        s.ruleLine(i)===r.line && operand(ast,replacement,i)!==s.expected[i]);
    }
  }
  const [first,other] = ast.rules;
  if (ast.rules.length===2 && !other.test) {
    const [a,,b] = first.test;
    mutant("change equality boundary",i => operand(ast,a,i)===operand(ast,b,i) &&
      operand(ast,first.value,i)!==operand(ast,other.value,i));
  }
  const excludedTest = s.meta.excluded===0 || examples.some(e => e.expected===null);
  return {distinctProbes:tested.size,newProbes,excludedTest,killed,survivors};
}

function audit(bundle) {
  const {intent,author,challenger,expectedInputs,probes} = bundle;
  if (!intent || author.intent!==intent || challenger.intent!==intent)
    throw Error("Both proposals must use the original brief verbatim");
  if (!Number.isInteger(expectedInputs) || expectedInputs<1 || expectedInputs>65536)
    throw Error("The host must state the expected domain size");
  if (!Array.isArray(probes) || probes.length<1 || probes.length>32)
    throw Error("Provide 1 to 32 host acceptance cases");
  const left = propose(author), right = propose(challenger);
  if (!right.draft.examples.length) throw Error("Missing independent challenge cases");
  const a=left.s, b=right.s;
  if (a.policy.function!==b.policy.function || a.policy.parameters.some((p,i) => p!==b.policy.parameters[i]))
    throw Error("Drafts disagree about the function signature");
  let scope=0, returns=0, first=null;
  for (let i=0;i<65536;i++) {
    const x=expected(a,i), y=expected(b,i);
    if (x===y) continue;
    if (x===null || y===null) scope++;
    else returns++;
    first ??= {args:pair(i),author:x,challenger:y};
  }
  for (const p of probes) {
    if (!Array.isArray(p.args) || p.args.length!==2 ||
        ![...p.args,...(p.expected===null ? [] : [p.expected])].every(v => Number.isInteger(v)&&v>=0&&v<256))
      throw Error("Malformed host acceptance case");
  }
  const conflicts = probes.filter(p => expected(a,index(p.args))!==p.expected || expected(b,index(p.args))!==p.expected);
  const tests = challenge(left,right.draft.examples);
  const ready = !first && a.meta.inputs===expectedInputs && conflicts.length===0 &&
    tests.newProbes>0 && !tests.survivors.length && tests.excludedTest;
  const report = {status:ready?"ready-for-review":"blocked",compared:65536,expectedInputs,
    authorInputs:a.meta.inputs,challengerInputs:b.meta.inputs,disagreements:{scope,returns,first},
    hostConflicts:conflicts,challenge:tests,authorId:left.id,challengerId:right.id};
  // Bind the whole review, including the exact brief, cases and both generated
  // specs. A trusted host selects the ID separately. Agreement cannot set it.
  if (ready) report.reviewId=digest(JSON.stringify([bundle,left.id,right.id]));
  return {report,author:left,challenger:right};
}

function locked(file,id) {
  if (!file || !id || !/^[0-9a-f]{64}$/.test(id)) throw Error("A review file and external review ID are both required");
  const {report,author} = audit(JSON.parse(read(file)));
  if (report.reviewId!==id) throw Error("Review blocked or different from the host pin");
  return {reviewId:id,...author};
}

function gate(file,id,sourceFile) {
  const lock = locked(file,id);
  const result = checkSource(lock.s,read(sourceFile),path.extname(sourceFile).slice(1));
  return {reviewId:id,specId:lock.id,...result};
}

if (require.main===module) {
  try {
    const args=process.argv.slice(2);
    if (args.length===2 && args[0]==="audit") {
      const {report}=audit(JSON.parse(read(args[1])));
      console.log(JSON.stringify(report,null,2));
      if (!report.reviewId) process.exitCode=1;
    } else if (args.length===2 && args[0]==="check") {
      const result=gate(process.env.GUARANTEE_REVIEW_FILE,process.env.GUARANTEE_REVIEW_ID,args[1]);
      console.log(JSON.stringify(result,null,2));
      if (result.verdict!=="match") process.exitCode=1;
    } else throw Error("Use audit REVIEW.json or check SOURCE");
  } catch (error) {
    console.log(JSON.stringify({verdict:"unassessed",reason:error.message},null,2));
    process.exitCode=2;
  }
}
module.exports = {audit,locked,gate};
