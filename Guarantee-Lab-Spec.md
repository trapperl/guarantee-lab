# Guarantee Lab · Independent policy review

**v0.2 • 18 December 2026 • Independent policy comparison**

A function and its contract can agree perfectly and still encode the wrong decision. Guarantee Lab compares both with a separate decision table that a reviewer can read and keep under independent control.

## A decision worth testing

A sensor should turn its indicator on when the reading reaches the threshold. A revision changes “at least” to “greater than” both in the code and in the contract. They still agree. The previous rule, kept separately, exposes 256 decisions that change.

| Reading | Threshold | Intended output | Changed code | Changed contract permits |
|---:|---:|---:|---:|---:|
| 9 | 10 | 0 | 0 | 0 |
| 10 | 10 | 1 | 0 | 0 |
| 11 | 10 | 1 | 1 | 1 |

The smallest example is a reading and threshold of zero. The policy requires 1, while the candidate returns and requires 0. This is a deliberately constructed example.

## Separate responsibilities

| Artifact | Who controls it | What it records |
|---|---|---|
| Policy | Product owner or domain reviewer | Function identity, inputs in scope, allowed answers and policy revision |
| Candidate | Developer or coding agent | A function and its own contract in the supported Rattle fragment |
| Case | Test designer | Policy reference, candidate fixture and expected classification |
| Evaluator | Maintainer of the trusted checker | Interpretation, comparisons and verdict rules |
| Report | Produced by the evaluator | Domain coverage, issue counts, first counterexamples and native proof status |

Keep the policy and checker at a separately approved revision. A coding agent can propose policy changes for review. A candidate must never be able to replace its own reference as part of an automatic approval. This prototype accepts local files and does not enforce access control, reviewer identity or immutable storage.

The case, evaluation and report structure draws on general testing practice and the [Pydantic Evals workflow](https://pydantic.dev/docs/ai/evals/evals/). The file format, code and decision rules are independent. The core requires Node.js only. No AI inference, Pydantic package, hosted service or telemetry is involved.

## Policy format v1

```json
{
  "version": 1,
  "id": "indicator-v1",
  "function": "indicator",
  "parameters": ["reading", "threshold"],
  "rows": [
    {"when": [["reading", ">=", "threshold"]], "allow": [1]},
    {"when": [["reading", "<", "threshold"]], "allow": [0]}
  ]
}
```

1. Use a nonempty policy ID and an ordered pair of distinct parameters. The function name and parameter names must match the candidate exactly. Use a new ID when the policy changes.
2. Use 1–64 rows. Each row has a `when` array of up to 16 comparisons, all of which must hold. An empty array always matches. A comparison is an operand, an operator and an operand. An operand is a parameter name or an integer from 0 through 255. Operators are `<`, `<=`, `==`, `!=`, `>=` and `>`.
3. Each row must declare either `"exclude": true` or a nonempty `allow` array of up to 256 operands. Allowed answers form a set. For example, `["first", "second"]` allows either argument, with one possible return when they are equal.
4. Every ordered input pair must match exactly one row. Gaps, overlaps, unreachable rows and policies that exclude everything invalidate the review. Row order has no effect on meaning.
5. Use unique object keys. Files use standard Node JSON parsing, which resolves repeated keys to the last value. The prototype does not detect duplicate JSON keys. Review the resolved policy embedded in the output.

## Evaluation

For each of the 65,536 ordered pairs of unsigned byte values, resolve the approved outputs P and the candidate contract’s outputs C. Either domain may exclude the pair. An excluded input differs from an included input with no possible answer. For inputs in both domains, separately evaluate the function body to obtain r.

| Finding | Condition | Default decision |
|---|---|---|
| Lost coverage | Policy includes the pair and the candidate excludes it | Block |
| Added coverage | Candidate includes the pair and the policy excludes it | Review |
| Unauthorized choice | At least one answer in C is absent from P | Block |
| Removed choice | At least one answer in P is absent from C | Review |
| Incorrect return | r is absent from P | Block |
| Local failure | The candidate excludes every input, has an impossible contract, or breaks its own contract on an included pair | Block |

The local checker also examines candidate inputs outside the approved scope. If a local failure occurs there, it still blocks the change. A single pair may trigger several findings. The combined count `differingPairs` counts each pair with a scope or policy difference once. Local implementation violations are counted separately in `local.violations`.

### Verdicts

- **Unassessed** means input, policy or supported language requirements were not met. The CLI exits 2. No correctness conclusion follows.
- **Block** means at least one blocking condition holds. The CLI exits 1.
- **Review** means a policy difference remains without a blocking condition. The CLI exits 1. A reviewer decides whether to change the approved rule.
- **Match** means equal domains and permitted sets, a nonempty domain and a conforming implementation. The CLI exits 0. Several answers are valid when both policy and contract explicitly allow them. The implementation need not choose every permitted answer.

A block takes precedence over review. This agreement check is intentionally stricter than asking whether one implementation obeys a permissive specification. Narrowing the contract can change promises to callers and warrants review.

## Supported language and evidence

The comparison uses [Guarantee Lab 0.1](https://github.com/trapperl/guarantee-lab/tree/2d4bbee543bf3ee85f53a3f9c9cf23f5a09a5105) to interpret one loop-free `#[total] pub fn` with two `u8` parameters, a `u8` result, optional preconditions and one or more postconditions. It supports comparisons, simple logical combinations, constants, parameters and nested branches. Arithmetic, calls, side effects, concurrency and general AnTT formulas are outside this fragment.

Each completed CLI report contains the original candidate text, parsed policy, row coverage, per-category counts, first examples, and separate local results. Examples use ascending input order. Permitted intervals are inclusive. Excluded inputs have no claimed return. An assessment error returns a reason instead.

The model covers normal returns under this local interpretation. Native Rattle compilation and AnTT proofs have not run. A match cannot establish the correctness of the business rule, the interpreter, a compiled executable or the deployed application.

## Pilot findings

All 17 authored cases produced their expected verdicts. Six matched, eight blocked, two needed review and one arithmetic example was unassessed. Eight fixtures were written from the public grammar without consulting the engine. The collection is a small development suite. Its score is not an estimate of accuracy on unseen software.

| Case | Local check without a baseline | Independent decision | Affected input pairs |
|---|---|---|---:|
| Threshold with a missing tie rule | Multiple outputs | Block | 256 |
| Both threshold rules changed together | Pass | Block | 256 |
| Equal inputs removed by a precondition | Pass | Block | 256 |
| Deliberate choice of either shade | Multiple outputs | Match | 0 |
| Shade selection restricted to the first shade | Pass | Review | 65,280 |
| Correct darker and lighter models | Pass | Match | 0 each |
| Swapped darker and lighter models | Pass | Block | 65,280 each |

A protected 0.1 baseline can already detect deterministic changes. The added capability is expressing intent independently of a previous implementation, including approved sets of choices and explicit exclusions.

The optional comparison used [Pillow 13.0.0 channel operations](https://pillow.readthedocs.io/en/stable/reference/ImageChops.html) and Python minimum and maximum as references. Both operations agreed on every byte pair. Deliberate changes to our own models disagreed wherever the inputs differed. These results establish no defect in Pillow.

## Proposed next trial

Freeze this format, checker revision and scoring rules before collecting new cases. Invite maintainers to submit small, non-sensitive functions with documented intended outcomes. Have someone independent encode the policy. Include valid examples, deliberate changes, intentionally flexible contracts and previously documented regressions with their fixes. Keep the expected labels separate until scoring.

Report supported coverage, confirmed misses, false blocks, review workload and unsupported cases separately. Report any disagreements between the local model and a native Rattle build separately too. A useful first target is a reproducible before-and-after example that the original maintainer agrees captures the issue. Publish only verified, shareable examples with the source, version, scope and smallest input that demonstrates the difference.
