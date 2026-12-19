# Checking a Rattle contract before review

Two meetings run from 9 to 11 and from 11 to 13. Should a scheduling app flag a conflict? [The contract](overlap/src/lib.rt) says the meetings can touch in strict mode. The last argument selects strict (`0`) or inclusive (`1`) mode.

From the repository root, with Node 24, try both versions.

```sh
node v07/rattle.js inspect v07/examples/overlap/bug.rt 9 11 11 13 0
node v07/rattle.js inspect v07/overlap/src/lib.rt 9 11 11 13 0
```

The faulty version returns `1`. The checker points to `strictno` on line 7 and the branch that returned the wrong value on line 12. The second version returns the required `0`. Changing the flag to `1` makes `1` the expected answer.

**Evidence level.** This is a local JavaScript interpreter for a small Rattle fragment. The [native build](#native-build) is separate. No native compiler or AnTT proof ran for the checked-in [results](trial/results.json). The preview cannot authorize release. The [two-agent standard](../v05/STANDARD.md) and [change review](../v06/STANDARD.md) still apply. The existing host gate covers its original two-input domain.

## Find a missing promise

```sh
node v07/rattle.js check v07/examples/overlap/gap.rt
node v07/rattle.js check --against v07/examples/overlap/rules.txt v07/examples/overlap/gap.rt v07/examples/overlap/bug.rt v07/examples/overlap/agreement.rt v07/overlap/src/lib.rt
```

The first command asks what `overlaps(0, 0, 0, 0, 0)` should return. Removing one `ensures` clause left **5,657,856 inputs** where the body happens to return the intended answer but the contract allows any byte.

The second command fixes the [requirements](examples/overlap/rules.txt) before reading the candidates. A complete, separately reviewed `.rt` reference works too. Both functions must have the same name and ordered parameter names.

| Candidate | Checked alone | Compared to the requirement |
| --- | --- | --- |
| [Missing promise](examples/overlap/gap.rt) | Review | Block because the contract permits extra answers |
| [Wrong implementation](examples/overlap/bug.rt) | Block | Block because the return value violates the contract |
| [Wrong implementation and matching wrong promise](examples/overlap/agreement.rt) | Match | Block because both disagree with the reference |
| [Mode-specific implementation](overlap/src/lib.rt) | Match | Match |

A standalone match establishes internal consistency and a unique result for each admitted input. The reference can still encode a misunderstanding. Keep the original requirement and concrete user examples available for review.

## Generate Rattle from a requirement

The [swap example](examples/swap/rules.txt) asks whether a swap changes a list of distinct values. All three arguments are unsigned bytes.

```text
Function swap_changes(length, left, right).
When left is below length and right is below length and left is not equal to right, return 1.
Otherwise, return 0.
```

```sh
node v07/rattle.js generate v07/examples/swap/rules.txt
node v07/rattle.js generate v07/examples/swap/incomplete.txt
node v07/rattle.js check --against v07/examples/swap/rules.txt v07/examples/swap/bug.rt v07/swap/src/lib.rt
```

The first command prints a function with labeled postconditions. The second asks about a one-element list with both indices at zero. The last compares two implementations and finds 65,280 incorrect answers in the first, starting with `swap_changes(1, 0, 1)`.

Use one sentence per line. Start with `Function name(a, b).` and optionally add `Require a is at most b.` before any return rules. Use one or more `When …, return ….` rules with an optional final `Otherwise, return ….`, or a single unconditional `Return a.`. Compare an input or literal to another using `below`, `above`, `less than`, `greater than`, `at most`, `at least`, `equal to` or `not equal to` after `is`. Repeat the subject in each comparison. `and` binds more tightly than `or`. Return an input or a decimal byte.

The generator rejects unknown wording, gaps, overlapping cases, dead rules and empty scope. It compares the emitted guards, scope and results to an independent evaluation of the parsed sentences. That comparison shares the English parser and cannot establish that a sentence reflects the author's intent.

## Use from an agent

Add `--json` to any preview command. Findings include the input counts, first counterexample for each kind of error, contract lines and branch trace. Counts can overlap. `inspect` lists all permitted results for one input or the preconditions excluding it.

| Exit code | Meaning |
| --- | --- |
| 0 | A match, successful generation or one fully specified observation |
| 1 | Block, review or an excluded observation |
| 2 | Unassessed, including unsupported syntax, invalid reference or budget limit |

For a batch the most severe exit code wins. The deliberately faulty examples above return nonzero.

Run `node v07/mcp.js` as a stdio MCP server. The three stateless tools take inline text. They have no path, approval or release arguments.

| Tool | Input | Output |
| --- | --- | --- |
| `generate_rattle` | `requirements` | Rattle source |
| `audit_rattle` | `source` and optional Rattle `against` | Contract, implementation and scope comparison |
| `inspect_rattle` | `source` and ordered byte array `args` | One observation and its trace |

Preview metadata includes `preview: true`, `nativeProof: "not-run"` and `releaseAuthorized: false`. Losing required inputs blocks a match. Adding inputs or leaving an input-only promise unreachable triggers review. A reference must be nonempty, have reachable promises, uniquely prescribe each answer and return it.

## How the preview counts inputs

The parser accepts one `#[total] pub fn` with one to five `u8` parameters and a `u8` output. Use lowercase identifiers, decimal bytes, immutable `let` bindings, nested `if` expressions and comparisons. Conditions support `&&` and `||`. Contracts use `<`, `≤`, `≡`, `×`, `⊎` and `→`. Each occurrence of `result` must compare it for equality to an input or literal. The activity report counts consecutive input-only guards at the start of an implication. It does not diagnose every redundant subexpression. Arithmetic, calls, loops, side effects and general AnTT expressions are outside the preview.

[orders.js](orders.js) groups tuples by the order and ties of the inputs relative to each other and all literals in both files. Every comparison is constant within a group. A body can only select an input or a literal. For a gap containing `w` available byte values and `k` distinct input ranks there are `C(w,k)` ways to choose their values. Multiplying across gaps gives the group size. All groups together must cover `256^arity` tuples.

[analyze.js](analyze.js) evaluates the contract for each distinct named byte and one representative of the remaining bytes. They are indistinguishable to result equality tests. A single answer is a complete specification for that input, zero is a contradiction, and several require review. The overlap model covers 2,164,293,632 admitted inputs in 206 of 2,163 groups. These are exact counts under the preview semantics. [Checks against historical implementations](trial/README.md) use finite grids.

Limits include 16,384 characters per source, 4,096 tokens, 64 clauses, nesting depth 32 and 250,000 groups. An over-budget check returns unassessed.

## Native build

Prepare a trusted [Rattle checkout](https://github.com/anthropics/rattle/blob/main/rattle/README.md) with `build/rattle` and Bazel available. Pass the inner `rattle/` workspace containing `bazel/rules.bzl`.

```sh
node v07/native.js /path/to/anthropics/rattle/rattle
```

The runner stages the [overlap](overlap/src/lib.rt), [alternate overlap](trial/rule.rt) and [swap](swap/src/lib.rt) implementations plus both generated references in a temporary directory there. It runs `bazel build --keep_going` on five [library targets](https://github.com/anthropics/rattle/blob/main/rattle/bazel/rules.bzl), forwards diagnostics and status, then removes the staged sources. Each target has a `proofs/Lib.antt` with the [default tactic](https://github.com/anthropics/rattle/blob/main/rattle/docs/GUIDE.md#proofs). Syntax changes or handwritten proofs may be needed. The runner has been tested for staging and error propagation only. It never substitutes a preview for a failed build.

## Reproduce the checks

```sh
node --test v07/*.test.js v07/trial/*.test.js
node v07/trial/run.js
```

See the [trial report](trial/README.md) to include the two public source regressions. Without a cache, tests that need upstream source are skipped.
