# Guarantee Lab v0.5

Two agents share one objective. Deliver a clean product that meets the original requirement. One starts with a rule, the other starts with user examples. A host records both answers before showing either rule to the other participant. Evidence decides what behavior is acceptable.

[Standard](STANDARD.md) · [Guarding changes to the checker](GUARD.md) · [Gaming experiments](games/README.md) · [Recorded run](trial/run.json) · [Host audit](trial/audit.json)

## Try the recorded run

Use Node.js 20 or later, Git and a clean shell at the repository root. The public fixtures simulate a trusted operator. They convey no real release authority.

```sh
. v05/trial/demo.env
node v05/cli.js audit
node v05/cli.js check v05/trial/fit.ts
node v05/cli.js check v05/trial/fit.rt
node v05/games/replay.js
node --test v05/*.test.js
```

The synthetic [packing policy](trial/authority.json) authorizes automatic checking of every unsigned byte pair. The host compares each draft to it, checks the 22 distinct new examples, and uses it to answer three questions that distinguish 20 interpretations. Both candidate implementations match all 65,536 pairs. Rattle is interpreted locally. No native proof ran.

### Try a silent owner

In a clean shell use the same run with [review authority](trial/live.json). The owner can pause or resume. The first audit intentionally exits 1 with `awaiting-evidence`.

```sh
. v05/trial/demo.env
export GUARANTEE_AUTHORITY_FILE=v05/trial/live.json
export GUARANTEE_AUTHORITY_ID=7d47b910cc8d764b463f488224f08f41cd312b983da2464597cca960df543c29
node v05/cli.js ask
node v05/cli.js audit
export GUARANTEE_OWNER_FILE="$(mktemp -d)/answers.json"
node v05/cli.js interview
node v05/cli.js audit
```

Answer using a byte, `exclude` or `unsure`. The recorded brief gives 1, 2 and 0 for the three questions in this run. A completed interview concerns only the intent challenge. Only a successful audit yields an eligible review digest. In review mode a separate authorized process must set `GUARANTEE_REVIEW_ID` to that digest before `check` will run. Never pipe an unreviewed digest directly into the release environment.

## Connect two agents

The orchestration API is provider independent. A trusted launcher supplies two fresh isolated sessions and durable storage. Each `ask(prompt)` sends the exact rendered text to its assigned session and returns a parsed JSON object. The launcher binds distinct agent and context IDs from its own execution records. Use separate bound functions. The adapters must keep each session alive through both calls and must not share memory, tools or side channels.

```js
const {collect, id} = require("./v05/protocol.js");
const {resolve} = require("./v05/authority.js");

async function review(plan, approved, host) {
  // The authority pin was registered before either participant was launched.
  if (id(approved) !== host.authorityId) throw Error("Wrong authority");
  resolve(plan, approved);
  const pair = await Promise.all([host.launchFresh(), host.launchFresh()]);
  const run = await collect(plan, pair, snapshot => host.saveCheckpoint(snapshot));
  await host.saveRun(run);
  await host.pinRun(id(run));
}
```

`host` is an integration interface supplied by the operator. Validate launcher identities and retain a failed attempt even if a provider returns malformed output. The library does not open paid model sessions or attest provider identity. Receipts verify the assigned methods and exact recorded data. They cannot prove the model followed a particular reasoning process.

- Start with [plan.json](trial/plan.json). Choose a new `runId` for each attempt. The ordered signature, verbatim intent, expected scope size and 1–32 probes belong to the host. The renderer keeps the probes private.
- Use `subject(plan)` from [authority.js](authority.js) to scope the separate authority document. Set `delegation` to `review` or `exact-policy`. An `examples` entry gives a pair and a byte or `null` for exclusion. A `policy` is either null or a [v1 decision table](../Guarantee-Lab-Spec.md). Unattended mode requires a complete deterministic table.
- Rendered [prompts](prompts.js) define the reply shapes. Each round allows 1–32 examples per agent. Inputs are two bytes. Use the [controlled language](../v03/README.md) for the first draft. The second round accepts only checks and concerns. Keep source and authority out of both rounds.
- Supply `GUARANTEE_RUN_FILE`, `GUARANTEE_RUN_ID`, `GUARANTEE_AUTHORITY_FILE` and `GUARANTEE_AUTHORITY_ID` from the protected host. The ID variables are `id(object)` from [protocol.js](protocol.js), SHA-256 over UTF-8 JavaScript `JSON.stringify` output. Object key order matters. The run digest binds the plan, identities, prompt digests, commitments and cross-checks. The short `plan.runId` is just a human-readable run name.
- Review the audit for counterexamples. `needs-revision` requires corrective work. `awaiting-evidence` means an answer is missing. `ready-for-review` requires separate approval. `delegated` means standing authority covers this spec. Only `check` evaluates the candidate. Exit 0 from that command means match, 1 means a mismatch or review hold, and 2 means unassessed.

## Agent tools

Use `node v05/mcp.js` over stdio. With no pins it offers draft tools including `challenge_intent`. A draft source match is marked `guarantee-lab-preview/0.5`. With valid locked settings it offers only `get_spec`, `inspect_input` and `check_source`. Partial settings fail startup. The server has no approval, file-writing or policy-replacement tool.

The pinned result includes the source digest, spec ID, run digest, authority digest, review digest, bounded verdict and evidence level. A client may fix source under the same spec. Run the decisive check in a separate trusted job against the exact proposed bytes. See [GUARD.md](GUARD.md) for pull requests.
