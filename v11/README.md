# Agent repair loop

Give an author the original behavior requirement and a clean source snapshot. Freeze its patch and strengthened specification. Give two independent reviewers different methods and let each challenge the other's report. A separate host runs the examples, validates the evidence and assigns further work.

The deliverable is an **action list**. Agreement cannot grant permission to merge. A proposed change to the checker, policy, harness, evidence or its own authority leaves this route and goes through the [protected review process](../v05/GUARD.md).

## Replay the public example

Use Node 24 from the Guarantee Lab root. The local commands require no network, models or compiler.

```sh
node v11/trial/replay.js
node v11/cli.js prepare v11/trial/brief.txt v11/trial/repair.patch v11/trial/initial.json v11/trial/reviews.json
```

The first command checks the archived evidence and shows every distinguishing input, both helper checks, progress on the specification and open decisions. The second produces the work list before observations are known. See the [Rattle experiment](trial/README.md) for native reproduction, limitations, PRs and credits.

## Run on a new change

A trusted orchestrator supplies one implementation agent, two fresh reviewers and an independent replay worker. These tools make no model calls. Give agents the same product objective. Avoid incentives for approval, rejection, agreement, issue counts or speed.

1. **Freeze the task.** Pin a brief, the original source revision and earlier obligations outside the project. Ask the author for a source patch plus a specification file. Verify the allowed paths and preservation of pre-existing tests and contracts separately. Bind the exact base to the brief or patch for each experiment.
2. **Review independently.** Use `freeze` to bind the brief, candidate bytes and initial spec. Preserve the identifiers, role prompts and both first replies in protected storage. Withhold tests, previous answers, peer work, upstream fixes and scores while drafting. Record unsuccessful attempts. Do not let an author choose its reviewers.
3. **Challenge even on agreement.** Only after both replies are frozen, supply each reviewer the other's initial array. Require a new input per feature from each side, including an alternative implementation that the original examples might miss. Preserve both first replies unchanged. If no honest counterexample can be proposed, record the limitation and withhold a complete run. The checker requires both submissions to proceed.
4. **Run the work list.** `prepare` enumerates probes and proposed substitutions. These are untrusted strings. Inspect and apply each eligible change to a separate copy, pin the actual source bytes, and run every input in its scope against the repair and the changed version. Use a disposable worker with the checker, policies and secrets outside the candidate's control. The supplied native workflows are for the pinned public example only.
5. **Return evidence to the author.** `assess` compares intended and observed results. It can request a code repair, a spec correction, another probe, a regression case or a decision on one input. A new implementation requires a fresh run. If the implementation is unchanged, a candidate spec extension can be checked against the same evidence. Preserve every earlier case and answer. Added or altered wording still requires review.
6. **Retest.** Keep proposed changes as drafts until trusted evidence resolves outstanding intent and coverage. Re-run the two-agent review when the task or policy changes. Preserve unexplained differences instead of delegating a deciding vote.

```sh
node v11/cli.js prompts
node v11/cli.js freeze BRIEF PATCH SPEC
node v11/cli.js prepare BRIEF PATCH SPEC REVIEWS
node v11/cli.js assess BRIEF PATCH SPEC REVIEWS RECEIPT PIN [STRENGTHENED]
node v11/cli.js inspect SOURCE HELPER
```

`assess` exits 1 for work remaining. `inspect` exits 1 for a gap. Invalid inputs, incomplete evidence and unsupported models exit 2. Zero means the requested operation completed within its stated scope. It never authorizes a release.

### MCP sessions

Launch each as a separate stdio server under the host. Give each role only the permitted source snapshot, tools and context. An author's editor or patch submission channel belongs to the host.

```sh
node v11/mcp.js author BRIEF
node v11/mcp.js rules BRIEF PATCH SPEC
node v11/mcp.js usage BRIEF PATCH SPEC
node v11/mcp.js rules BRIEF PATCH SPEC USAGE_REVIEW_ARRAY
node v11/mcp.js usage BRIEF PATCH SPEC RULES_REVIEW_ARRAY
```

Start with `repair_brief`. Reviewers can call `read_patch` and `read_spec`. Only a challenge session has `read_peer`. The servers read their inputs at startup, expose no path-changing tool and never execute proposals. Host isolation must extend to the agents' other tools and filesystem. Plain IDs and digests cannot attest to process identity, independence or timing.

### Record formats

- [Specification](trial/initial.json) groups a text rule and exact cases by feature. Use JSON strings, safe integers, booleans or null as inputs and outcomes. Use an agreed string representation for structured calls. Preserve byte offsets and line endings. The checker compares scalar values exactly. It cannot infer semantic equivalence of prose.
- [Reviews](trial/reviews.json) contain `rules` and `usage`, each with `review` and `challenge` arrays. A first reply supplies a finding on the code, a finding on the specification, an uncertainty, a probe and a proposed source substitution per feature. The follow-up supplies a new probe, mutation and predicted alternate output. `prepare` provides stable submission names. The host must verify the edits correspond to those mutations.
- **Receipt** fields are `runId`, `instances` with distinct `author`, `rules` and `usage` IDs, `submissions` mapping each name to the SHA-256 of the actual substituted source, and `observations`. Each observation has `feature`, `input`, `actual`, `source`, `variants` keyed by all scoped source digests, and `policy`. Use `{"expected":null,"source":"..."}` for a known null result. A null policy means unknown intent. Missing observations are errors.
- The host pin is SHA-256 of UTF-8 `JSON.stringify` of the parsed receipt in its original key order. Supply it through a protected channel. A pin provided by a reviewing agent cannot confer authority. The demo stores a pin alongside its fixtures for reproducibility. A release host must keep the authoritative pin outside the change.

To inspect an actual receipt and the outstanding tasks, run the following in a fresh temporary directory for the output. The assessment ends with exit 1 because a range question and new wording are pending.

```sh
trial=v11/trial
work=$(mktemp -d)
node "$trial/replay.js" --receipt > "$work/receipt.json"
node v11/cli.js assess "$trial/brief.txt" "$trial/repair.patch" "$trial/initial.json" \
  "$trial/reviews.json" "$work/receipt.json" "$(cat "$trial/receipt.sha256")" "$trial/strengthened.json"
```

### Exact helper check

`inspect` handles a private free `#[total]` function with one to four byte inputs and a byte result in the local [comparison grammar](../v07/parse.js). It partitions the full input and output space by order and equality, using both body and contract constants. At most 250,000 classes are modeled. An exact result requires every input to be admitted, every actual answer to satisfy the clauses, and no input to permit multiple answers. An unsupported construct yields no partial success. A clause may be internally exact while expressing the wrong rule. The result concerns that helper alone.

Run the local suite with `node --test v11/*.test.js v11/trial/*.test.js`.
