"use strict";

const {test} = require("node:test");
const assert = require("node:assert/strict");
const {prepare} = require("./gate.js");
const {sessionFor} = require("./intent.js");
const warehouse = require("../v03/trial/review.json");

// Model the owner's answer from the original business rule alone. No draft,
// candidate list, generated reference or previous verdict is an answer source.
const fulfill = (requested, stock) => requested <= stock ? requested : 0;
const reserveOne = (requested, stock) => requested < stock ? requested : 0;
const partial = (requested, stock) => Math.min(requested, stock);

function answer(session, decide) {
  const transcript = session.start();
  for (let i=0; i<session.count; i++) {
    const state = session.next(transcript);
    if (state.status !== "question") return transcript;
    const {id,args} = state.question;
    transcript.answers.push({id,args,expected:decide(...args)});
  }
  assert.fail("Interview failed to narrow the interpretations");
}

function noPin(report, state) {
  assert.equal(report.status, "blocked");
  assert.equal(report.intent.state, state);
  assert.equal(report.reviewId, undefined);
}

// Keep the expensive full-domain preparation shared across the transcript tests.
const primary = prepare(warehouse);
const {session} = primary;
const completed = answer(session, fulfill);
const copy = value => structuredClone(value);

test("agreeing drafts still require an owner decision and a completed interview", () => {
  assert.equal(session.agreed, true);
  assert.ok(completed.answers.length >= 2);
  for (let n=0; n<completed.answers.length; n++) {
    const partialTranscript = {...completed,answers:completed.answers.slice(0,n)};
    const pending = primary.inspect(partialTranscript);
    assert.equal(pending.status, "awaiting-owner");
    assert.equal(pending.reviewId, undefined);
    const {question} = session.next(partialTranscript);
    assert.deepEqual(Object.keys(question).sort(), ["args","id","prompt"]);
    assert.equal(question.id, completed.answers[n].id);
  }
  const full = primary.inspect(completed);
  assert.equal(full.status, "ready-for-review");
  assert.equal(full.intent.state, "complete");
  assert.equal(full.intent.remaining, 1);
  assert.ok(full.intent.steps.every(step => step.remaining < step.before));
  assert.match(full.reviewId, /^[a-f0-9]{64}$/);
  assert.equal(primary.inspect(copy(completed)).reviewId, full.reviewId);
});

test("owner replies distinguish saving the last unit from fulfilling on equality", () => {
  const transcript = answer(session, reserveOne);
  assert.ok(transcript.answers.some(({args:[a,b],expected}) => a===b && a>0 && expected===0));
  const report = primary.inspect(transcript);
  noPin(report, "needs-revision");
  assert.equal(report.intent.remaining, 1);
});

test("offering partial shipments is a distinct policy even when both drafts agree", () => {
  const transcript = answer(session, partial);
  assert.ok(transcript.answers.some(({args:[a,b],expected}) => a>b && b>0 && expected===b));
  noPin(primary.inspect(transcript), "needs-revision");
});

test("an owner answer outside every interpretation eliminates all candidates", () => {
  const transcript = answer(session, (a,b) => [42,43,44].find(n => n!==a && n!==b));
  const report = primary.inspect(transcript);
  noPin(report, "inconsistent");
  assert.equal(report.intent.remaining, 0);
  assert.equal(transcript.answers.length, 1);
});

test("malformed transcripts and self-reported completion cannot replace replay", () => {
  for (const bad of [null, {}, {...completed,answers:{}}, {...completed,version:"unknown"},
                     {...completed,status:"complete"}, {...completed,reviewId:"already approved"}]) {
    assert.throws(() => primary.inspect(bad));
  }
  const valid = completed.answers[0];
  for (const bad of [
    {...valid,expected:256}, {...valid,expected:-1}, {...valid,expected:"0"},
    {...valid,expected:false}, {...valid,expected:1.5}, {...valid,args:[0]},
    {...valid,args:[256,0]}, {...valid,remaining:1}, {args:valid.args,expected:0}
  ]) {
    assert.throws(() => primary.inspect({...completed,answers:[bad]}));
  }
});

test("reordered, repeated and appended answers cannot complete a different path", () => {
  const [one,two] = completed.answers;
  for (const answers of [[two,one], [one,copy(one)], [...completed.answers,one]]) {
    assert.throws(() => primary.inspect({...completed,answers}));
  }
  // Reusing a later answer after changing an earlier answer is stale.
  const changed = copy(completed);
  changed.answers[0].expected = partial(...one.args) === one.expected ? 42 : partial(...one.args);
  assert.throws(() => primary.inspect(changed));
  // A preview response cannot be transplanted into a host transcript either.
  const preview = sessionFor([primary.author], "preview");
  const first = preview.next(preview.start()).question;
  assert.throws(() => primary.inspect({...completed,answers:[{
    id:first.id, args:first.args, expected:fulfill(...first.args)
  }]}));
});

test("a new agreeing host probe invalidates the old answers even for unchanged drafts", () => {
  const bundle = copy(warehouse);
  bundle.probes.push({args:[9,9],expected:9});
  const revised = prepare(bundle);
  assert.notEqual(revised.session.challengeId, session.challengeId);
  assert.throws(() => revised.inspect(completed));
  const relabeled = {...completed,challengeId:revised.session.challengeId};
  assert.throws(() => revised.inspect(relabeled));
  const fresh = revised.inspect(answer(revised.session, fulfill));
  assert.equal(fresh.status, "ready-for-review");
  assert.notEqual(fresh.reviewId, primary.inspect(completed).reviewId);
});

test("copying the author's entire response provides no independent challenge", () => {
  const bundle = copy(warehouse);
  bundle.challenger = copy(bundle.author);
  const proposal = prepare(bundle);
  const report = proposal.inspect(answer(proposal.session, fulfill));
  assert.equal(report.intent.agentsAgree, true);
  assert.equal(report.previous.challenge.newProbes, 0);
  assert.equal(report.previous.status, "blocked");
  noPin(report, "complete");
});

function strictDraft(draft) {
  draft.requirements = draft.requirements.replace("at most","less than")
    .replace("at least","greater than");
  for (const example of draft.examples) example.expected = reserveOne(...example.args);
}

test("an owner selecting the author's view cannot make disagreeing agents ready", () => {
  const bundle = copy(warehouse);
  strictDraft(bundle.challenger);
  const proposal = prepare(bundle);
  const report = proposal.inspect(answer(proposal.session, fulfill));
  assert.equal(report.intent.agentsAgree, false);
  assert.equal(report.previous.disagreements.returns, 255); // zero ties already ship zero
  assert.equal(report.previous.disagreements.scope, 0);
  noPin(report, "needs-revision");
});

test("two wrong drafts and coherently wrong probes pass v0.3 but the owner's tie answer blocks v0.4", () => {
  const bundle = copy(warehouse);
  strictDraft(bundle.author);
  strictDraft(bundle.challenger);
  for (const probe of bundle.probes) probe.expected = reserveOne(...probe.args);
  assert.equal(bundle.intent, warehouse.intent);
  assert.ok(bundle.probes.some(p => p.args[0]===32 && p.args[1]===32 && p.expected===0));
  const wrong = prepare(bundle);
  const transcript = answer(wrong.session, fulfill);
  const report = wrong.inspect(transcript);
  // 'previous' comes from the actual legacy audit run by gate.prepare.
  assert.equal(report.previous.status, "ready-for-review");
  assert.equal(report.previous.disagreements.first, null);
  assert.deepEqual(report.previous.hostConflicts, []);
  assert.deepEqual(report.previous.challenge.survivors, []);
  assert.equal(report.intent.agentsAgree, true);
  assert.ok(transcript.answers.some(({args:[a,b],expected}) => a===b && a>0 && expected===a));
  noPin(report, "needs-revision");
  // Document the remaining assumption: if the owner shares the same mistake,
  // the mechanics alone cannot reconstruct the intended equality rule.
  assert.equal(wrong.inspect(answer(wrong.session, reserveOne)).status, "ready-for-review");
});
