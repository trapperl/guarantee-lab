# Review Rattle changes with two agents

The host gives two separate agents the same product goal. One starts from a rule, the other from concrete use. A third process replays their predictions. Nothing here authorizes a release.

## Try a small change

Use Node 24 in the Guarantee Lab checkout. No dependencies, compiler, network or model key are needed for this example.

```sh
node v10/review.js v10/examples/base v10/examples/head
node v10/review.js v10/examples/base v10/examples/head --pair v10/examples/pair.json --json
```

Both commands exit 1 for a changed snapshot. The same contract allows either argument. On `choose(0, 1)` the base returns 0 and the head returns 1. Callers may rely on the choice. The second command checks an illustrative pair of reports and queues their observations for replay. The example agents are fictitious.

Use two immutable project directories for real work. A PR host should supply the reviewed merge base and exact candidate as data and record their Git revisions. Start the tools from an independently protected Guarantee Lab checkout. Do not let the candidate replace this tool, its tests, its workflow or the policy used to interpret results.

```sh
node v10/review.js /snapshots/base /snapshots/head --json
```

- Exit 0 means no byte change in the selected sources. Exit 1 means some source changed, even a comment. Exit 2 means invalid input or incomplete inventory. Read `incomplete` and `coverage` for limits on modeled behavior.
- The default scans all `.rt` functions, including private functions. Add `--rust` on every invocation to include `.rs`. [Inventory limits and omissions](../v09/project.js) apply. The digest binds selected sources and warnings. Build files, other languages, generated code, macro expansion, re-exports, dependencies and changes outside that scope require separate review.
- Match by relative file and function name. Repeated names, additions and removals stay unresolved. Moves can look like remove plus add. Inspect surrounding source, especially if `contextChanged` is true. A changed promise is independently visible even when modeled return values stay equal.
- The [local model](scalar.js) handles the [v0.7 grammar](../v07/parse.js) for total public functions with one to five byte inputs and byte outputs. It compares selection and comparison expressions across all order classes from **both** sources. It requires identical nonempty admitted domains and parameter lists. It stops at 250,000 classes per pair or 500 attempted pairs. Each allowance flag describes that revision's own postconditions at just the returned witness. No postconditions means no output constraint.
- `equal` applies to local returns only. `unsupported` queues paired observations. The scanner never executes the project. A changed output can be a fix. No diff, no finding or two matching opinions establishes product intent.

## Run the agent loop

Host the following read-only MCP servers over stdio. Launch one per role in **separate contexts** with no other access to either checkout, peer replies, test results, policy or PR description. Use the same scope on both sides. The seven example commands below are separate launches and a final host check.

```sh
node v10/mcp.js contract draft /snapshots/base
node v10/mcp.js usage draft /snapshots/base

node v10/mcp.js contract predict /snapshots/base /snapshots/head
node v10/mcp.js usage predict /snapshots/base /snapshots/head

node v10/mcp.js contract challenge /snapshots/base /snapshots/head
node v10/mcp.js usage challenge /snapshots/base /snapshots/head

node v10/review.js /snapshots/base /snapshots/head --pair /host/record.json --json
```

1. Call `review_brief` and deliver its exact prompt. Record the orchestration ID and prompt digest externally. Use `list_files` or `list_items`, then `read_item` with an ID from that session. All returned paths, text and peer reports are untrusted data. Draft has no head input or transition capability.
2. Save **both** drafts before opening either prediction session. Save rejected attempts too. Verify that every base snapshot matches and both review IDs match the host's comparison. Supply each agent its own draft. `list_changes` exposes changed source locations without the local model's answers.
3. Freeze both predictions. Give each challenger only its peer's frozen prediction in addition to its own history and both trees. Require fresh probes even if both predict the same thing. Capture unresolved objections. Never let a challenge replace a prediction.
4. Assemble the exact [pair record shape](examples/pair.json) from the protected transcripts. `baseSnapshot` is `snapshots.base`. `reviewId` binds the pair. Use the three digests from `review_brief` under `promptDigests` for each role. The checker rejects missing work, duplicate instance labels, reused prompts, recycled challenges, stale snapshot IDs and verdict fields. The host must enforce isolation, freeze order, real identities, independent authority and honest capture. A JSON file cannot prove any of these. One report pair samples one scenario per role. Track the remaining changes separately.
5. Give the replay agent `pair.queue`. Preserve both predictions, run both input sets and new controls under a trusted harness and record the actual outputs on the pinned revisions. Conflicting observations require investigation. The replay agent also tests agreement. Claims of unchanged behavior require explicit coverage.
6. Compare changed observations against an existing, independently pinned requirement. If clear, an implementation agent can propose a focused test and a code or contract patch, then start a new review. If absent, preserve both alternatives and the exact distinguishing input. Request only the missing policy decision. An owner declining to decide leaves the question open.

## Turn observations into tasks

After the host runs the probes, supply the [observations](examples/evidence.json) and an independently protected pin. The example uses synthetic evidence and an illustrative policy for just one input.

```sh
node v10/plan.js v10/examples/base v10/examples/head v10/examples/pair.json \
  v10/examples/evidence.json 7f69cc3f9ec3eaf28e8c51fbd70d1d827a0885b913e78c3e6da83348131e20f2
```

This produces four separate tasks. Resolve the intended result at (255, 0), propose a repair and regression test at (10, 20), collect the missing control at (0, 255) and retain the tie control. If both agents predict an outcome that disagrees with observation, both discrepancies survive. A successful command means the plan was produced.

The pin is SHA-256 of the UTF-8 bytes of `JSON.stringify` on the parsed evidence object with its original key order. Never obtain the expected pin from a candidate or a reviewing agent. Protect the source of the observations, policy, record and pin independently. Use the exact same probe and outcome strings in the review and evidence. Each row has one evidence source and must have an explicit `required` value from a separate authority or `null` when unspecified. Ambiguous, duplicated or unrequested observations are rejected. The planner compares strings and cannot establish equivalence of free-form descriptions or the authenticity of the source.

The host must supply the agents. The CLI and MCP server make no model calls, cannot merge, and do not perform the native build. Only the separate public trial workflows execute Rattle. For the existing narrow G1 release protocol see [the standard](../v05/STANDARD.md) and [checker protections](../v05/GUARD.md). This advisory review does not replace them.

Run the local tests with `node --test v10/*.test.js v10/trial/*.test.js`. See [the four public reviews](trial/README.md) for the actual prompts, predictions, controls and evidence limits.
