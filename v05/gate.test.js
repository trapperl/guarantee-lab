"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");
const {Readable,Writable} = require("node:stream");
const {prepare,locked,check} = require("./gate.js");
const {openSession} = require("./mcp.js");
const {interview} = require("../v04/interview.js");
const {id} = require("./protocol.js");
const {run,authority,read,env,simulate,pins} = require("./trial/fixture.js");
const live = require("./trial/live.json");
const trial = name => path.join(__dirname,"trial",name);

test("the trusted pins cover reviews, plan and the entire delegated authority",()=>{
  const edited=structuredClone(run);
  edited.reviews[1].review.checks.pop();
  assert.throws(()=>prepare(edited,authority,pins()),/host pins/);
  assert.throws(()=>prepare(run,{...authority,delegation:"review"},pins()),/host pins/);
  assert.throws(()=>prepare(run,authority),/host pins/);
  for (const key of Object.keys(env)) {
    const settings={...env};
    delete settings[key];
    assert.throws(()=>openSession(settings),/required/);
  }
  assert.throws(()=>openSession({GUARANTEE_REVIEW_ID:"0".repeat(64)}),/required/);
  assert.throws(()=>locked({...env,GUARANTEE_REVIEW_FILE:"earlier.json"}),/earlier/);
});

test("full delegation is reproducible with no live owner, even with identical rule text",()=>{
  const host=prepare(run,authority,pins());
  assert.equal(run.agents[0].draft.requirements,run.agents[1].draft.requirements);
  const audit=host.inspect();
  assert.deepEqual(JSON.parse(JSON.stringify(audit)),require("./trial/audit.json"));
  assert.equal(audit.status,"delegated");
  assert.equal(audit.standing.compared,65536);
  assert.deepEqual(audit.intent.evidence,["standing","standing","standing"]);
  assert.deepEqual(audit.reciprocal.map(r=>r.fresh),[13,10]);
  assert.equal(audit.intent.interpretations,20);
  assert.equal(host.author.s.rattle,read("fit.rt"));
  assert.throws(()=>host.inspect({...host.session.start(),answers:[{}]}),/Excess/);
  assert.throws(()=>locked({...env,GUARANTEE_REVIEW_ID:"0".repeat(64)}),/blocked/);
});

test("one pre-authorized example answers exactly one question, with no default or vote",()=>{
  const partial={...live,examples:[{args:[3,4],expected:1}]};
  const host=prepare(run,partial,pins(run,partial)), t=host.session.start();
  const report=host.inspect();
  assert.equal(report.status,"awaiting-evidence");
  assert.deepEqual(report.intent.evidence,["standing"]);
  assert.deepEqual(report.intent.question.args,[3,3]);
  assert.equal(report.reviewId,undefined);
  const {args,id}=report.intent.question;
  assert.throws(()=>host.inspect({...t,answers:[{args,id,expected:2,approved:true}]}),/Invalid/);
  assert.throws(()=>host.inspect({...t,answers:[{args:[3,4],id,expected:1}]}),/Invalid/);
  assert.equal(host.inspect({...t,answers:[{args,id,expected:99}]}).status,"needs-revision");
  const other=prepare(run,live,pins(run,live));
  assert.throws(()=>other.inspect(t),/wrong run/);
});

test("a live interview can pause, resume and finish, and still needs a separate release pin",async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"gl-live-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const file=path.join(dir,"answers.json");
  const host=prepare(run,live,pins(run,live));
  const settings={...env,GUARANTEE_AUTHORITY_FILE:trial("live.json"),GUARANTEE_AUTHORITY_ID:id(live),
    GUARANTEE_OWNER_FILE:file};
  const ask=lines=>interview(host.session,file,{input:Readable.from([lines]),
    output:new Writable({write(chunk,encoding,cb){cb();}})});
  assert.equal((await ask("unsure\n")).status,"question");
  assert.equal(host.inspect(JSON.parse(fs.readFileSync(file))).status,"awaiting-evidence");
  assert.equal((await ask("1\n2\n0\n")).status,"complete");
  const report=host.inspect(JSON.parse(fs.readFileSync(file)));
  assert.equal(report.status,"ready-for-review");
  assert.deepEqual(report.intent.evidence,["live","live","live"]);
  assert.throws(()=>locked(settings),/blocked/);
  const result=check(trial("fit.ts"),{...settings,GUARANTEE_REVIEW_ID:report.reviewId});
  assert.equal(result.reviewId,report.reviewId);
  assert.equal(result.verdict,"match");
  assert.equal(result.level,"G1");
});

test("a dissenting peer cannot be outvoted even when the standing rule selects the other draft",async()=>{
  const r=await simulate(({agents})=>{
    const b=agents[1].draft;
    b.requirements=require("./games/attacks.json").agreement.draftB;
    for (const e of b.examples) if (e.args[0]===e.args[1]) e.expected=1;
  });
  const report=prepare(r,authority,pins(r)).inspect();
  assert.equal(report.comparison.disagreements.returns,256);
  assert.equal(report.standing.conflicts,256);
  assert.equal(report.intent.agentsAgree,false);
  assert.equal(report.status,"needs-revision");
  assert.equal(report.reviewId,undefined);
});

test("copied or conflicting challenges and unreviewed assumptions never clear unattended",async()=>{
  const r=await simulate(({agents,reviews})=>{
    agents[0].draft.assumptions.push("Treat unrecognized units as centimetres.");
    reviews[1].review.checks=agents[1].draft.examples;
    reviews[0].review.checks[0].expected=0;
  });
  const report=prepare(r,authority,pins(r)).inspect();
  assert.equal(report.reviewId,undefined);
  assert.equal(report.status,"needs-revision");
  assert.equal(report.reciprocal[1].fresh,0);
  assert.equal(report.reciprocal[0].conflicts.length,1);
  assert.ok(report.reasons.includes("assumptions require live review"));
});

test("two copies of a single new check provide insufficient independent coverage",async()=>{
  const r=await simulate(({reviews})=>{
    for (const {review} of reviews) review.checks=[{args:[24,25],expected:1}];
  });
  const report=prepare(r,authority,pins(r)).inspect();
  assert.equal(report.distinct,1);
  assert.deepEqual(report.reasons,["two distinct new cross checks required"]);
  assert.equal(report.reviewId,undefined);
});

test("even an unnecessary demand for confirmation can delay release",async()=>{
  const r=await simulate(({reviews})=>{reviews[1].review=require("./games/hold.json");});
  const report=prepare(r,authority,pins(r)).inspect();
  assert.ok(report.intent.agentsAgree);
  assert.equal(report.standing.conflicts,0);
  assert.deepEqual(report.reasons,["use reported unresolved concerns"]);
  assert.equal(report.reviewId,undefined);
});

test("agent previews cannot self-approve or replace the locked rule",()=>{
  const preview=openSession({});
  const {specId}=preview.call("propose_spec",{intent:run.plan.intent,...run.agents[0].draft});
  const result=preview.call("check_source",{specId,language:"ts",source:read("fit.ts")});
  assert.equal(result.status,"draft");
  assert.equal(result.format,"guarantee-lab-preview/0.5");
  assert.equal(result.level,undefined);
  assert.equal(result.reviewId,undefined);
  const agent=openSession(env);
  assert.deepEqual(agent.tools.map(t=>t.name),["get_spec","inspect_input","check_source"]);
  assert.throws(()=>agent.call("propose_spec",{}),/unavailable/);
  assert.throws(()=>agent.call("approve",{}),/unavailable/);
  assert.throws(()=>agent.call("check_source",{specId,language:"ts",source:read("fit.ts"),approved:true}),/fields/);
  assert.throws(()=>agent.call("check_source",{specId:"0".repeat(64),language:"ts",source:read("fit.ts")}),/Unknown/);
  assert.throws(()=>agent.call("check_source",{specId,language:"ts",source:"unsupported"}),/expected/);
});

test("public games, policy omissions and correct controls reproduce exactly",async()=>{
  const result=await require("./games/replay.js").play();
  assert.deepEqual(JSON.parse(JSON.stringify(result)),require("./games/results.json"));
});
