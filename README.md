# Guarantee Lab · Rattle prototype 0.1

An offline review tool for one small decision at a time. It asks three questions.

1. Which answers does this contract allow?
2. Does this function give an allowed answer?
3. Would this revision change a decision the owner already approved?

**Start here.** Open `Guarantee-Lab.html` in a modern browser with JavaScript enabled. Try **refusing everyone**. The function violates zero rules under the original limits. Choose **Test stricter rules** to reveal the missing promise. Reset, require full bookings when they fit, then decide what to do during a shortage. The demo starts with a proposed policy and leaves the choice to you.

Use **Edit source** to check another function in the supported fragment. Save the working source with **Save .rt**. The **Export report** button downloads a JSON record of the exact source, counts and first examples. The example text and proposed changes are authored in advance. The results are recomputed on every change. Everything runs locally without an account, installed packages or an AI service.

## What this version establishes

The local interpreter computes the permitted set for every included input pair using 256-bit masks. Bit i represents permission to return i. Conjunction intersects sets, disjunction unions them and implication takes the union of the complement of its premise with its conclusion. A separate evaluation computes the body’s actual return. The code never executes a submitted file as JavaScript.

With no preconditions, 256 × 256 input pairs and 256 possible returns cover **16,777,216 triples**. Checking the contract separately from the implementation reveals outcomes another implementation could choose. The checker treats multiple outcomes as a review item because the example calls for a deterministic policy. Some APIs intentionally allow choices.

**Boundaries.** This is an independent finite interpretation of a small Rattle fragment. The host where we developed it did not run the native compiler or AnTT. Acceptance here cannot establish that a file parses, type-checks or proves in upstream Rattle. It does not prove the interpreter correct or verify an executable. This example computes the number of seats to grant for a single request and a supplied availability count. It knows nothing about concurrent sales, storage, retries, customer identity, timing or the freshness of inventory. A uniquely specified policy can still be wrong.

## Repeatable checks

The command-line tool uses Node.js 20 or later with no dependencies. Run from the unpacked project directory.

```sh
node check.js examples/weak_reject.rt
node check.js examples/group.rt
node check.js --json --baseline examples/group.rt examples/split.rt
```

The first and third commands intentionally exit 1. The second exits 0.

| File in examples/ | Ambiguous | Impossible | Code violations | Local decision |
|---|---:|---:|---:|---|
| weak.rt | 65,025 | 0 | 0 | Review |
| weak_reject.rt | 65,025 | 0 | 0 | Review |
| fill.rt | 32,385 | 0 | 0 | Review |
| group.rt | 0 | 0 | 0 | Pass |
| split.rt | 0 | 0 | 0 | Pass |
| reject.rt | 0 | 0 | 32,640 | Block |
| conflict.rt | 0 | 32,640 | 32,640 | Block |
| empty.rt | 0 | 0 | 0 | Block, zero in-scope inputs |
| max.rt | 0 | 0 | 0 | Pass |

`group.rt` and `split.rt` agree when there are enough seats or none left. They differ on **32,385** input pairs. At one available seat and a request for two, the former grants zero and the latter grants one. A comparison reports this change even when both versions individually pass.

### Use a reviewed baseline

Keep the approved source in a protected revision. Compare a candidate with the copy from that trusted revision. Use the checker from the trusted revision too. Reviewing the candidate against a baseline it supplies would let an edit silently rewrite both.

```sh
node check.js --json --baseline approved.rt candidate.rt > review.json
```

- Exit 0 requires a nonempty domain, one permitted answer per included input and no code violations. When a baseline is provided, its permitted sets and domain must match.
- Exit 1 holds the change for review. Inspect `issues` and `witnesses`. The checker counts each failing input once even when it breaks several rules.
- Exit 2 signals unsupported syntax, missing input, a baseline that does not pass on its own, or mismatched function or parameter names. Stop the check on any nonzero exit.
- The comparison includes changes to preconditions. An excluded input differs from one with no permitted output. Without a baseline, a passing result can still exclude many inputs. Inspect `excluded` before approval.
- Each `permitted` entry is an inclusive range [low, high]. The clause field `active` counts input pairs for which some possible output makes the premise true. Unconditional clauses are active for every included input. The CLI JSON embeds source text. Treat it with the same care as your code.

The tool has no user accounts, signature validation or deployment controls. Its review record is reproducible evidence, not an authenticated approval. Preserve the original files and rerun the check to validate a result.

## Supported fragment

- One `#[total] pub fn`, exactly two `u8` parameters, a `u8` result and at least one `ensures`. Zero or more `requires` clauses go before `ensures`. The parser supports up to 16 clauses in total, simple lowercase ASCII identifiers and up to 16,384 UTF-16 code units of source. Give clauses of the same kind distinct names. An unnamed clause uses the name `value`.
- Operands are parameters or decimal literals from 0 to 255. Only postconditions can use `result`. Contracts use one comparison (`<`, `≤` or `≡`) or two comparisons joined by one `→`, `×` or `⊎`. Each comparison may be parenthesized.
- A body returns an operand or a nested `if ... { ... } else { ... }` expression, up to eight levels. Conditions compare operands with `<`, `<=`, `>`, `>=`, `==` or `!=`. Comments, arithmetic, calls, assignments, loops, imports, external definitions and custom proofs are unsupported.
- The interpreter only models normal returns for this loop-free subset. It reads the totality annotation as a format requirement. It does not verify native totality, compilation or resource bounds.

## Optional native check

The separate Python adapter in [native/README.md](native/README.md) stages one trusted source file for a proof-enabled Rattle library build. It requires a separately bootstrapped upstream compiler. Only simulated adapter tests ran here. For a first native exercise, try `examples/group.rt`, then the deliberately invalid `examples/reject.rt`. A native rejection needs inspection of the compiler diagnostic to distinguish a counterexample from missing proof automation or build issues. Never count unproved builds as evidence.

## Rebuild and test

```sh
node report/build.js
node --test tests/*.test.js
python3 tests/oracle.py
python3 -B -m unittest discover -s native -v
```

The Node tests cover the interpreter, parser boundaries, CLI, and report controls in a simulated document. They do not assess visual layout. The independent Python oracle enumerates the example policies with sets and compares its results to the Node engine. The adapter tests simulate Bazel. Rebuilding the HTML embeds the same engine and fixtures the CLI reads.

## Directions for a coding assistant

Give an assistant the candidate file, a read-only approved baseline and this request.

> Run the checker against the approved baseline. Explain the first changed decision in business language. If the change concerns a policy choice, show two outcomes and ask the owner to decide. Keep the baseline unchanged. Only change the implementation to enforce an already approved rule. If the approved rule cannot be expressed in the supported fragment, report the limitation. Return the exact command, exit code, evidence and native proof status.

The owner should review any change to the rules independently of the code. A useful first trial is to have someone unfamiliar with Rattle choose the shortage policy, then ask a coding assistant to refactor the function. Verify both that an equivalent implementation passes and that switching to the other policy triggers review.

## Sources and related work

- [Rattle language guide](https://github.com/anthropics/rattle/blob/3237c1496bb7566637d2bacf51c67d8c984d4e56/rattle/docs/GUIDE.md) and [threat model](https://github.com/anthropics/rattle/blob/3237c1496bb7566637d2bacf51c67d8c984d4e56/rattle/docs/THREAT_MODEL_DETAILS.md). The examples target the public research preview. This is an independent prototype.
- [Microsoft Research PDD Kit](https://www.microsoft.com/en-us/research/blog/formally-verifying-agent-written-full-stack-web-apps-with-pdd-kit/) covers related work on approved intent, mutation checks, agent-generated proofs and CI. The specific experiment here is to show the entire set of permitted answers at a given input and compare policies across all inputs in a finite fragment. No claim of priority is made.
