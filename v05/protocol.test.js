"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const {setImmediate: nextTurn} = require("node:timers/promises");
const {collect, replay, id} = require("./protocol.js");
const {goal, roles, first, second} = require("./prompts.js");
const trial = require("./trial/run.json");
const plan = require("./trial/plan.json");

function adapters(respond) {
  return trial.agents.map(({agentId, contextId}, i) => {
    let calls = 0;
    return {agentId, contextId, ask(...args) { return respond(i, ++calls, args); }};
  });
}

test("collection requires two agents, separate contexts and channels, and a checkpoint", async () => {
  const unused = () => assert.fail("invalid configuration reached an agent");
  await assert.rejects(collect(plan, adapters(unused).slice(0, 1), unused), /distinct host agents/);
  for (const key of ["agentId", "contextId", "ask"]) {
    const pair = adapters(unused);
    pair[1][key] = pair[0][key];
    await assert.rejects(collect(plan, pair, unused), /distinct host agents|Separate agent channels/);
  }
  await assert.rejects(collect(plan, adapters(unused)), /checkpoint/);
});

test("both methods share the goal and see only the brief until both drafts are checkpointed", async () => {
  const brief = {intent: plan.intent, function: plan.function, parameters: plan.parameters};
  const prompts = roles.map(role => first(brief, role));
  assert.notEqual(prompts[0], prompts[1]);
  for (const role of roles) {
    const short=first({...plan,intent:"Classify whether it fits."},role);
    assert.match(short,/Required signature\nfit\(size, space\)/);
    assert.ok(!short.includes(JSON.stringify(plan.probes[0].args)));
  }
  for (const prompt of prompts) {
    assert.ok(prompt.startsWith(goal + "\n"));
    assert.ok(prompt.includes(plan.intent));
  }

  // Distinct rules make a self-review or a leaked draft observable.
  const drafts = trial.agents.map(({draft}, i) => ({
    ...draft, requirements: `Function fit(size, space).\nReturn ${210 + i}.`
  }));
  const submitted = structuredClone(drafts);
  let saved = false;
  const pair = adapters(async (i, call, args) => {
    if (call === 1) {
      assert.deepEqual(args, [prompts[i]]);
      assert.ok(!args[0].includes(drafts[1-i].requirements));
      assert.ok(!args[0].includes(JSON.stringify(plan.probes[0].args)));
      if (i === 1) {
        await nextTurn();
        submitted[0].examples[0].args[0] = 99;
      }
      return submitted[i];
    }
    assert.equal(call, 2);
    assert.ok(saved, "peer revealed before checkpoint finished");
    assert.deepEqual(args, [second(brief, roles[i], drafts[1-i])]);
    assert.ok(args[0].startsWith(goal + "\n"));
    assert.ok(args[0].includes(JSON.stringify(drafts[1-i].requirements)));
    return trial.reviews[i].review;
  });
  const run = await collect(plan, pair, async snapshot => {
    assert.deepEqual(snapshot.agents.map(a => a.draft), drafts);
    assert.equal(snapshot.barrier, id(snapshot.agents.map(a => a.commitment)));
    assert.ok(!Object.hasOwn(snapshot, "reviews"));
    for (const i of [0, 1]) {
      submitted[i].requirements = "changed by agent";
      snapshot.agents[i].draft.examples.length = 0;
    }
    await nextTurn();
    saved = true;
  });
  assert.deepEqual(run.agents.map(a => a.draft), drafts);
  replay(run);
});

test("a failed checkpoint prevents both reveals", async () => {
  const calls = [];
  const pair = adapters(i => {
    calls.push(i);
    return trial.agents[i].draft;
  });
  await assert.rejects(collect(plan, pair, async () => { throw Error("save failed"); }), /save failed/);
  assert.deepEqual(calls.sort(), [0, 1]);
});

test("the public trial replays with the original plan and both independent drafts", () => {
  assert.deepEqual(trial.plan, plan);
  const {intent, expectedInputs, probes} = plan;
  assert.deepEqual(replay(trial), {
    intent, expectedInputs, probes,
    author: {intent, ...trial.agents[0].draft},
    challenger: {intent, ...trial.agents[1].draft}
  });
});

test("replay rejects altered receipts and extra assertions", () => {
  function reject(change, reason) {
    const run = structuredClone(trial);
    change(run);
    assert.throws(() => replay(run), reason);
  }
  reject(r => r.agents[1].contextId = r.agents[0].contextId, /distinct host agents/);
  reject(r => r.agents[1].role = r.agents[0].role, /Wrong method/);
  reject(r => r.agents[0].prompt = r.agents[1].prompt, /Wrong method/);
  reject(r => r.plan.probes[0].expected = 42, /draft commitment/);
  reject(r => r.agents[1].draft.examples[0].expected = 42, /draft commitment/);
  reject(r => r.agents[0].commitment = r.agents[1].commitment, /draft commitment/);
  reject(r => r.barrier = "premature", /Both drafts/);
  reject(r => r.reviews.pop(), /two reviews/);
  reject(r => r.reviews[0].peer = r.agents[0].commitment, /frozen peer/);
  reject(r => r.reviews[1].prompt = r.reviews[0].prompt, /frozen peer/);
  reject(r => r.plan.method = "override", /exactly these fields/);
  reject(r => r.endorsements = ["approved", "approved"], /exactly these fields/);
  reject(r => r.agents[0].draft.approved = true, /exactly these fields/);
  reject(r => r.reviews[1].review.endorsement = true, /exactly these fields/);
});
