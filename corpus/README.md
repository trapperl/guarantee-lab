# Guarantee Lab 100

**100 documented defects across 21 projects.** We ran the 80 public development cases. The remaining 20 come from four different projects and have no score yet.

[Browse the 80 cases](INDEX.md) · [Saved run](results.json) · [Evaluation plan](PROTOCOL.md) · [Blind procedure](BLIND.md) · [Replay a Java test](REPLAY.md)

## What the score means

Each pair models a specific behavior before and after an upstream repair. A successful pair requires the checker to block the old behavior on at least one disallowed return, accept the repair throughout the modeled domain, and reproduce the recorded example. The new cases also check for an unchanged input where both agree with policy. Each bug counts once, regardless of the size of the domain.

| Cohort | Projects | Pairs passed | Misses | Fixes rejected | Unassessed |
|---|---:|---:|---:|---:|---:|
| Original historical cases | 6 | 7 / 7 | 0 | 0 | 0 |
| New development cases | 11 | 73 / 73 | 0 | 0 | 0 |
| **Development total** | **17** | **80 / 80** | **0** | **0** | **0** |
| Held out | 4 | Unscored | — | — | — |

Across the 446 modeled inputs in the new cases, 158 exposed a wrong return and 288 served as unchanged controls. The corrected models matched all 446. In the [original seven](../historical/README.md), the corresponding figures were 76,435 differences in 198,781 in-scope inputs and zero after repair. Their separate synthetic drift checks and the [17-case pilot](../benchmark.json) add no defects to the count.

**The development score measures agreement with supplied policies.** Curators knew the fixes when they wrote the small models and tables. The checker can compare them exhaustively. It has no way to establish that the table is the right requirement or that a reduction captures the upstream implementation. A direct comparison of finite tables could also separate these pairs. This run gives no estimate of bug discovery on new repositories. The optional [policy-writing exercise](BLIND.md#optional-policy-writing-exercise) asks a different question by withholding the tables.

## Try one bug

Apache Commons CLI once treated the sign in `--num -42` as the start of another option. The repaired behavior returns the integer −42. From the repository root with Node.js 20 or later, run the following offline.

```sh
node corpus/run.js Cli-21
node corpus/show.js Cli-21 0 policy > policy.json
node corpus/show.js Cli-21 0 before > before.rt
node corpus/show.js Cli-21 0 after > after.rt
node check.js before.rt
node compare.js policy.json before.rt
node compare.js policy.json after.rt
```

The old body satisfies its own contract. The first comparison exits 1. At `x=1, y=0`, the model returns outcome 4 (option exception), where the policy expects 2 (−42). The repair exits 0. The neighboring positive input remains valid. See [the catalog](INDEX.md#apache-commons-cli) for patch and trigger links.

## Reproduce the development run

```sh
node corpus/run.js > fresh-development.json
node --test corpus/*.test.js historical/run.test.js compare.test.js tests/*.test.js
node corpus/catalog.js > fresh-index.md
```

The runner exits 0 for an expected run, 1 for a failed pair and 2 for an integrity or invocation error. A failed pair remains in the denominator. Issue counts can overlap. The original seven use the frozen historical runner, which reports assertion failures as errors. The suite checks the content digests before scoring. Use a checkout with LF line endings. Preserve this edition when experimenting with new checkers.

## How to read a case

Each [new record](development.json) names an active Defects4J bug, the upstream revision pair, a triggering method and its trigger-file Git blob. The [catalog](INDEX.md) links each record to the pinned source patch and trigger. Defects4J reconstructs a buggy version from a fixed checkout, so the removed lines in its source patch describe the repair. The trigger identifies the historical failure. Other grid points are explicit modeling assumptions.

- `x`, `y` and `outputs` are ordered lists of labels. Their zero-based positions encode inputs and return values.
- `oracle[y][x]` is the intended output index. The witness gives x, y, old result and repaired result, in that order.
- `before` and `after` contain reduced branch expressions. The [adapter](model.js) evaluates each candidate at each input. It constructs a self-consistent contract from those results without consulting the policy. It then checks both the body and that contract against the separately supplied table.
- Each y row becomes one Rattle fragment to stay within the interpreter's clause limit. The policy excludes every other y and every x beyond the row. A review, an unsupported expression, a wrong witness or the absence of an unchanged control prevents a successful pair.

The 73 added development cases have 70 distinct combinations of expression pair and policy table, ignoring candidate order. Cli-10 and JacksonXml-2 share one pattern. Cli-12, JacksonCore-3 and JacksonDatabind-9 share another. The 20 reserved cases have 20 such patterns, with no exact overlap with the 70. Syntactically different models can still represent equivalent behavior.

## Evidence and reproducibility

The [protocol commit](https://github.com/trapperl/guarantee-lab/commit/6af0019b70b31eb42b151ce9d1d2357913eb679d) precedes the [case and runner freeze](https://github.com/trapperl/guarantee-lab/commit/183190eebe3a792b25cbbcee2ae9dda2dd98bd24). Both precede the development results. The [protocol](protocol.json) pins the v0.2 checker and [Defects4J snapshot](https://github.com/rjust/defects4j/tree/8c16da8230843cdc918eaf4ddb449637f02b83c6). The [seal](seal.json) commits to the private files, models and scoring code.

The 93 added defects use the public regression records from [Defects4J](https://github.com/rjust/defects4j), introduced by René Just, Darioush Jalali and Michael D. Ernst at ISSTA 2014. All Java case descriptions and models here are reductions. No Java project build, native Rattle compilation or AnTT proof contributed to this score. [Native replay](REPLAY.md) is a separate optional check on a prepared Defects4J installation.
