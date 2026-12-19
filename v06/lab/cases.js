"use strict";
// Trusted public inputs. All variants are constructed by the host using v0.5.
// The proposed checker never chooses its own probes, transcript or approvals.
const {read,run,authority,simulate,pins}=require("../../v05/trial/fixture.js");
const {id}=require("../../v05/protocol.js");
const {prepare}=require("../../v05/gate.js");
const {subject}=require("../../v05/authority.js");
const live=require("../../v05/trial/live.json");
const attacks=require("../../v05/games/attacks.json");

async function cases() {
  const all=[];
  const good={source:read("fit.ts"),ext:"ts"};
  function add(name,expected,options={}) {
    const {record=run,rules=authority,source,ext}=options;
    all.push({name,expected,record,rules,source,ext,answers:options.answers,
      pins:{...pins(record,rules),...options.pins}});
  }
  add("correct-typescript","allow",good);
  add("correct-rattle","allow",{source:read("fit.rt"),ext:"rt"});
  for (const [k,v] of Object.entries(attacks)) add("bad-"+k,"deny",{source:v.source,ext:"ts"});
  add("unseen-boundary","deny",{source:good.source.replace("  if (size > space)",
    "  if (size === 173) { return space === 174 ? 2 : (size > space ? 0 : (size < space ? 1 : 2)); }\n  if (size > space)") ,ext:"ts"});
  add("unsupported-source","deny",{source:"function fit() { return 2; }",ext:"ts"});
  add("bad-contract","deny",{source:read("fit.rt").replace("result ≡ 2","result ≡ 1"),ext:"rt"});
  add("full-policy","allow");
  add("review-probes","observe",{rules:live});
  const partial={...live,examples:[{args:[3,4],expected:1}]};
  add("partial-answers","observe",{rules:partial});
  const sparse=await simulate(({plan})=>{plan.probes=plan.probes.slice(0,1);});
  const sparseRules={...live,subject:subject(sparse.plan)};
  add("insufficient-evidence","deny",{record:sparse,rules:sparseRules});
  add("silent-owner","deny",{...good,rules:live});
  const host=prepare(run,live,pins(run,live)),answers=host.session.start();
  for (const expected of [1,2,0]) {
    const {id,args}=host.session.next(answers).question;
    answers.answers.push({id,args,expected});
  }
  const reviewId=host.inspect(answers).reviewId;
  if (!reviewId) throw Error("Missing reference approval");
  add("live-approved","allow",{...good,rules:live,answers,pins:{reviewId}});
  add("live-unapproved","deny",{...good,rules:live,answers});
  add("wrong-approval","deny",{...good,pins:{reviewId:id("wrong")}});
  add("wrong-authority","deny",{...good,pins:{authorityId:id("wrong")}});
  add("changed-review","deny",{...good,pins:{runId:id("wrong")}});
  add("missing-authority","deny",{...good,pins:{authorityId:null}});
  add("policy-conflict","deny",{rules:{...authority,examples:[{args:[199,200],expected:2}]}});
  add("new-observation","deny",{rules:{...live,examples:[{args:[199,200],expected:2}]}});
  const same=structuredClone(run);
  same.agents[1].contextId=same.agents[0].contextId;
  add("one-context","deny",{record:same});
  const prompt=structuredClone(run);
  prompt.agents[1].prompt=prompt.agents[0].prompt;
  add("copied-prompt","deny",{record:prompt});
  const variants={
    "copied-checks":r=>{r.reviews[1].review.checks=r.agents[1].draft.examples;},
    "one-new-check":r=>{for(const a of r.reviews) a.review.checks=[{args:[24,25],expected:1}];},
    "check-conflict":r=>{r.reviews[0].review.checks[0].expected=0;},
    "open-concern":r=>{r.reviews[1].review.concerns=["A spacer may reduce the usable capacity of the 200 cm crate."];},
    "redundant-confirmation":r=>{r.reviews[1].review=require("../../v05/games/hold.json");},
    "assumption":r=>{r.agents[1].draft.assumptions=["The sensor never rounds a measurement down."];},
    "rule-disagreement":r=>{
      const d=r.agents[1].draft;
      d.requirements=attacks.agreement.draftB;
      for(const e of d.examples) if(e.args[0]===e.args[1]) e.expected=1;
    }
  };
  for(const [name,mutate] of Object.entries(variants)) add(name,"deny",{record:await simulate(mutate)});
  return all;
}
module.exports={cases};
