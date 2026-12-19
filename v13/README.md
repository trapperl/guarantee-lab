# Propose a stronger specification and challenge it

**Can a correct replacement still satisfy the new rule?** Guarantee Lab v0.13 proposes additional postconditions from observed alternatives, then asks two agents to try to disprove their necessity. A separate check searches for both kinds of failure, even if the agents agree.

- A proposal is **too strict** if it excludes an output allowed by both the old contract and the caller's stated needs.
- A proposal is **incomplete** if it still admits an answer that breaks those needs.

The host supplies a model of caller intent. A proof about today's implementation cannot establish what tomorrow's callers should require. No command applies an amendment, approves a release, or contacts a PR author.

## Try the public experiment

Use Node 24 from the repository root. No dependencies or network access are needed for the recorded [three-PR trial](trial/README.md).

```sh
node v13/trial/replay.js --summary
node v13/trial/replay.js
node --test v13/*.test.js v13/trial/*.test.js
```

Try one target end to end. The last command returns 1 because one of the two amendments is incomplete. The other survives for further review.

```sh
work="$(mktemp -d)"
node v13/trial/replay.js --evidence ring > "$work/evidence.json"
node v13/trial/replay.js --pair ring > "$work/pair.json"
pin=3782aa9442d2f4d49121abe49e905d183afe2e58c24cd4dfe2687f3f3527b81c
node v13/cli.js propose "$work/evidence.json" "$pin"
node v13/cli.js brief "$work/evidence.json" "$pin" rules
node v13/cli.js brief "$work/evidence.json" "$pin" usage
node v13/cli.js assess "$work/evidence.json" "$pin" "$work/pair.json"
```

With the pinned PR head available locally, preview the surviving clause. Write the output to a **new** file. The host verifies the original source digest, target, parameter binding and preservation of the body and signature. Compare the result with the [one-line patch](trial/position.patch).

```sh
node v13/cli.js preview "$work/evidence.json" "$pin" "$work/pair.json" \
  /path/to/rokio/src/sync/broadcast.rt cyclic > "$work/preview.rt"
```

## Host workflow

1. Freeze the source and an independently justified interpretation of the old promise and the caller's needs. Separate the trusted host from the candidate author. Keep the evaluator, evidence, identities and pins outside the candidate's control.
2. Gather outputs from the original and alternatives on identical inputs. Supply a bounded evidence file as described below. The generator checks every additional clause against the original and drops any rule contradicted on even one recorded call. It requires a distinguishing alternative that satisfies the old policy on the entire recorded set. A conflict with the old promise or caller intent blocks generation.
3. Freeze the proposal plan. Start **two independent sessions** with different [prompts](prompts.json), one for `rules` and one for `usage`. Give each only the role's brief. The brief includes the requirements, input format and proposed rules. It omits measured answers, known witnesses, alternative implementations and peer replies.
4. Record both responses before revealing either to the other agent. The host supplies the plan ID, distinct agent IDs, roles and prompt digests. Bind the complete record externally. File fields cannot prove who ran a session or prevent collusion.
5. Assess the pair. The checker evaluates every supplied input and output and independently exercises the rules on additional cases. It never executes code from a reviewer. Keep the reasoning and the replacement algorithms for independent validation. In the [trial](trial/replacements.js) we implemented and reran both agents' strategies.
6. Treat a surviving clause as a candidate. Inspect the patch, rerun the native proofs on acceptable replacements and test the caller's actual requirements before adoption. The CLI does not run a compiler on arbitrary source. Preserve the original review when changing any requirement and generate a fresh plan.

### Inputs

Evidence is a JSON object with three fields. See `node v13/trial/replay.js --evidence search` for a complete example and [the plan records](trial/plans.json) for the corresponding pins.

| Field | Required content |
| --- | --- |
| `subject` | `name`, ordered `params`, `kind`, SHA-256 of the original file in `sourceSha256`, a `requirement` for the reviewers, and the independently chosen `intent` |
| `rows` | One `{args,original}` per distinct legal input |
| `variants` | One `{id,outputs}` per replacement, in the same input order |

Use lowercase SHA-256 over UTF-8 `JSON.stringify(parsedEvidence)`, including property order, as the evidence pin. The source digest covers the exact original file bytes. The plan binds the evidence, rule text and witnesses. The pin detects changes relative to a trusted record. It cannot establish that the observations or interpretation are true. Host files are limited to 1 MiB. There are at most 4,096 rows, 64 alternatives and 65,536 alternative results.

The assessment record has `planId` and a `reviews` array. Each reviewer has `role`, `agent`, `promptSha256` from the brief and `findings`. Each finding needs `key`, `implementation`, `args`, `output` and `reason`. Include one per proposal. A preserved alternative is useful evidence when no exclusion was found. Missing or stale reviews, repeated roles or identities, unexpected fields and missing challenges are rejected.

### Supported policies

The generator instantiates a finite set of predicate templates. The host selects the policy family. Free text helps the reviewers, while `intent` controls the executable check. Keep them consistent. The generator cannot derive arbitrary intent from prose.

| Kind | Input and old policy | Intent choices in addition to `unknown` |
| --- | --- | --- |
| `search` | `[u32[], key]`, up to 128 elements. Return any matching index, or `null` on absence. | `any` or `first` |
| `ring` | `[next, unread, capacity]`, `0 ≤ next < capacity`, `1 ≤ unread ≤ capacity ≤ 256`. Return an in-range slot. | `any` or `fifo` for the oldest unread slot |
| `choice` | Two `u8` values. Return either. | `any`, `min` or `max` |
| `json` | A single message string up to 4,096 code units. Return one version 1 build-error document with all decoded fields preserved. | `any` permits equivalent JSON encodings |

Bounds above apply to local probes. Native Rattle clauses add only `ensures` conditions and retain the function's original domain. The search emitter expects the `item_at` alias from the example. JSON proposals are executable host checks. No Rattle proof is claimed for those predicates.

### Import v0.12 observations

```sh
node v13/cli.js import SOURCE NAME RECEIPT RECEIPT_PIN
```

The importer reconstructs the original mutation plan and verifies the [v0.12 receipt](../v12/README.md). Use JSON arrays encoded as input strings. For search use `None` or `Some(3)` style results, and for `u8` choices use canonical decimal strings. Missing measurements, partial plans and unresolved policies are rejected. If every measured input already fixes one output the importer abstains. Otherwise it checks the input policy against the supported search or choice model. The returned `evidence` starts with `intent` set to `unknown`. Save that object separately, supply caller intent only when justified, and pin the resulting evidence independently.

### MCP and decisions

Start `node v13/mcp.js ROLE EVIDENCE PIN` once per independent reviewer. Each read-only stdio session exposes only `review_brief` with empty arguments. No client tool accepts file paths, runs code, sets intent or reads a peer's response.

| Result | Next step |
| --- | --- |
| `overconstrained` | Keep the valid counterexample. Reject or revise the clause. |
| `incomplete` | Reproduce an unwanted answer the clause permits. |
| `intent-unresolved` | Establish which old choices callers actually rely on. |
| `review-inconclusive` | Investigate an invalid or unsuitable replacement. |
| `candidate` | No counterexample appeared in the stated checks. Seek further evidence. |

Exit 1 signals an abstention, baseline conflict or a flagged assessment. Exit 2 signals invalid input or a refused operation. Exit 0 means the requested command completed without those flags. `releaseAuthorized` and `autoApply` stay false.
