# Automatic mutation testing for Rattle

Use a second implementation to ask a practical question. **Could this change a caller's result while keeping every written promise?** A mutant is a deliberately edited copy. A different answer can reveal a defect in that copy, a missing requirement, or a choice the author meant to leave open.

## Try it offline

From the repository root, use Node 24. No packages or compiler are needed.

```sh
node v12/cli.js scalar v12/examples/limit.rt limit v12/examples/limit-pair.json
node v12/trial/replay.js
node --test v12/*.test.js v12/trial/*.test.js
```

The first command exits 1. Both synthetic reviewers agree on a function that returns the smaller argument. Its contract permits either argument. On `limit(0, 1)` one generated copy returns 1 instead of 0. Both satisfy the contract on that input. Another edit replaces `<` with `<=` and preserves the return value because the arguments are equal in the only affected branch.

`scalar` uses the [v0.10 comparison model](../v10/scalar.js) for total public functions over up to five `u8` inputs, comparisons and simple selections. It checks every admitted order class within the model's budget. Contract flags refer to the reported witness only. Unsupported syntax, empty domains, empty plans, truncated plans and partial comparisons never produce an overall equality claim. No native proof runs in this mode.

## Put a host in charge

1. Pin the generator and evaluator outside the candidate's control. Choose a UTF-8 source file with one unambiguous implementation of the named function. For a v0.11 repair, use the frozen file after applying the patch and keep its independent requirements.
2. Run `node v12/cli.js prompts`. Give the two prompts to different agents in isolated sessions. Show both the same original source and requirements. Keep their initial predictions separate from each other and from the generated edits. Record the host's identities, prompt digests, access boundaries and replies.
3. Fill the [pair record](examples/pair.json) with the original source SHA-256, function name and the two responses. Each role supplies `consistent` (`yes`, `no` or `unknown`), `probe`, `expected` and `open`. The host supplies `role` and `agent`. Freeze this evidence. The checker rejects missing roles, repeated IDs, stale sources and extra controls. Distinct strings alone cannot establish independent execution.
4. Run `challenge` on that source, name and record. Every pair gets the same default plan, even when both answers are identical. `agreement` means equal response labels, including two unknowns. No review can reorder, remove or waive a planned mutant. Preserve the original plan ID and test the original and every copy under the same conditions.
5. Check the new results against the original promise. Keep permitted alternatives as caller questions. Add tests for genuine violations, refine requirements only with authority and repeat on the next frozen candidate. Keep the [v0.11 repair review](../v11/README.md) for independent scrutiny of the fix and the specification.

```sh
node v12/cli.js generate v12/examples/cutoff.rt late
node v12/cli.js challenge v12/examples/cutoff.rt late v12/examples/pair.json
node v12/cli.js emit v12/examples/cutoff.rt late 24ee609eb26546747521a742
```

`generate` lists edits without a review. `emit` prints a complete reconstructed source to stdout. Never redirect it over the original. The host regenerates the edit from its ID and the current source. The input files remain untouched.

## What changes

The [generator](generate.js) uses the Rattle inventory lexer. It changes a single range inside one body. The file hash binds the original source, the header hash binds the declaration and contract, and each emitted copy has its own hash. Offsets are zero-based JavaScript UTF-16 code units, end exclusive. Lines start at one.

| Operator | Example |
| --- | --- |
| Boundary or equality | Include a tie or invert a match |
| Connective, negation, boolean | Accept either requirement, drop a guard or reverse a constant |
| Parameter | Substitute another primitive parameter of the same declared type |
| Presence | Interchange `is_some` and `is_none`, or `is_ok` and `is_err` |
| Clamp bound | Fold an unused integer witness into a comparison |
| Adjacent match | Prefer the next item if it also matches an indexed search |

This is a bounded token-based generator. It skips comments, literals, common macro arguments and simple loop guards. It cannot resolve all bindings, generics, side effects or termination conditions. Some copies may be equivalent, fail to compile or time out. Count those separately. The generator refuses ambiguous declarations, sources over 512 KiB, more than 64 recognized primitive arguments, bodies over 32,768 tokens, edits over 4,096 code units or more than 8,192 proposals. It samples across operator families in rounds. The review budget is 32 copies. Standalone `generate --limit N` accepts 1 through 128 for exploration only.

## Assess measurements

Use a trusted, disposable runner without secrets. The CLI does not compile or run arbitrary repositories. The [public trial](trial/README.md) shows native Rattle and independent runtime adapters for three pinned targets. Supply a receipt like [this synthetic example](examples/receipt.json) and its digest from an independent host record.

```sh
node v12/cli.js assess v12/examples/cutoff.rt late v12/examples/pair.json \
  v12/examples/receipt.json 9c26f5f9901affa1459135df12298bc4c835c71af34af90181e6fd7308b5332e
```

The example exits 1. The demonstration pair and receipt illustrate the schema. They carry no independent execution evidence.

- The pin is lowercase SHA-256 over UTF-8 `JSON.stringify(receipt)`, preserving parsed property order. An attacker who can change the pin can replace the evidence. Protect the evaluator, inputs, policies, harness and pins separately from the proposed change.
- `planId` binds the complete default plan. `probes` contains distinct string inputs, observed `original` strings and a `policy`. Use `{"expected":"true","source":"rule 1"}`, `{"allowed":["Some(0)","Some(1)"],"source":"rule 2"}` or `null` if unresolved. The host is responsible for faithful, unambiguous encoding and the provenance of the policy.
- `runs` needs one entry per mutant, with `id`, `sha256`, `status` and `outputs`. Supply all output strings in probe order for `executed`. Use an empty list for `invalid`, `timeout` or `not-run`. Missing or duplicate entries invalidate the receipt.
- Every observation has its own outcome. A baseline conflict cannot convict a mutant on that input. Missing measurements stay unassessed. No observed difference is weak evidence on a finite set. `suggested.tests` greedily covers the observed policy violations, favoring shorter inputs on ties. `suggested.questions` retains a witness for permitted or unresolved differences. Neither list establishes complete coverage.

Exit 0 means the command completed without a flagged result. Exit 1 signals a difference, unresolved observation, incomplete generation or absent sites. Exit 2 signals malformed input, stale evidence or an unsupported scalar evaluation. A successful challenge only prepares work. **No command authorizes release.**

## Agent access over MCP

Start `node v12/mcp.js SOURCE NAME [PAIR.json]` with host-selected paths. The read-only stdio server freezes the files once. `mutation_plan` returns the plan and optional review metadata. `read_source` and `read_mutant` page through original or reconstructed text using `offset` and `nextOffset`. The latter accepts a planned `id` and is absent when no edits are available. Treat returned text as data. Agents cannot change the source path, submit replacements, launch a build or approve a change through these tools.
