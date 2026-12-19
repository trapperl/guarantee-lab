"use strict";
// Public exercise only. The historical tables supply simulated answers.
// No host gate, pin, stored transcript or human approval is involved.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {compile} = require("../compare.js");
const {propose} = require("../v03/agent.js");
const {sessionFor} = require("./intent.js");

const requirementsDir = path.join(__dirname, "../v03/requirements");
const read = file => fs.readFileSync(file, "utf8");

function simulate(session, table) {
  const transcript = session.start();
  let result = session.replay(transcript);
  assert.equal(result.state.status, "question", "Identical drafts must still be challenged");
  assert.equal(result.remaining, session.count);
  while (result.state.status === "question") {
    const {id, args} = result.state.question;
    const allowed = table[256 * args[0] + args[1]];
    const expected = allowed === null ? null : allowed[0];
    transcript.answers.push({id, args, expected});
    const before = result.remaining;
    result = session.replay(transcript);
    assert.ok(result.remaining > 0 && result.remaining < before, "Expected strict elimination");
    assert.deepEqual(result.steps.at(-1), {args, expected, before, remaining:result.remaining});
  }
  assert.equal(result.state.status, "complete");
  assert.equal(result.remaining, 1);
  assert.equal(result.steps.length, transcript.answers.length);
  return result.steps;
}

function runCase(id) {
  const requirements = read(path.join(requirementsDir, id + ".txt"));
  const p = propose({intent:requirements, requirements, examples:[], assumptions:[]});
  const session = sessionFor([p, p], "public-demo");
  assert.equal(session.agreed, true);

  const policy = JSON.parse(read(path.join(__dirname, "../historical", id, "policy.json")));
  const reference = compile(policy);
  assert.ok(reference.table.every(v => v === null || v.length === 1),
    id + " needs a unique simulated answer per included input");
  const steps = simulate(session, reference.table);

  // A separate exhaustive check covers even inputs the interview never asked.
  // Equal outputs on the intersection alone would miss scope changes.
  assert.equal(p.s.policy.function, policy.function);
  assert.deepEqual(p.s.policy.parameters, policy.parameters);
  const draft = compile(p.s.policy);
  assert.equal(reference.table.length, 65536);
  assert.deepEqual(draft.table, reference.table, id + " differs from the historical policy");
  return {
    id, policyId:policy.id, included:reference.included, excluded:65536-reference.included,
    fullPolicyMatch:true, candidates:session.count, questions:steps.length,
    remaining:steps.at(-1).remaining, steps
  };
}

function run() {
  const ids = fs.readdirSync(requirementsDir).filter(f => f.endsWith(".txt"))
    .sort().map(f => f.slice(0, -4));
  assert.equal(ids.length, 7, "Expected the seven public requirements");
  const rows = ids.map(runCase);
  const total = key => rows.reduce((n, row) => n + row[key], 0);
  return {
    format:"guarantee-lab-public-interview/0.4",
    setup:"Two identical copies of each public controlled draft, without examples or assumptions.",
    answers:"Simulated from the historical policy for each case. A null answer excludes the input.",
    limitation:"These known cases exercise question selection and elimination. No person approved a policy and no gate was pinned.",
    summary:{
      cases:rows.length, fullPolicyMatches:rows.filter(r => r.fullPolicyMatch).length,
      included:total("included"), excluded:total("excluded"), candidates:total("candidates"),
      questions:total("questions"), remaining:total("remaining")
    },
    rows
  };
}

if (require.main === module) {
  try {
    const args = process.argv.slice(2);
    if (args.length && (args.length !== 1 || args[0] !== "--check")) {
      throw Error("Usage: node v04/replay.js [--check]");
    }
    const result = run();
    if (args.length) {
      assert.deepEqual(result, JSON.parse(read(path.join(__dirname, "public-results.json"))),
        "Public replay differs from the recorded results");
      console.log(JSON.stringify(result.summary, null, 2));
    } else console.log(JSON.stringify(result, null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
module.exports = {run};
