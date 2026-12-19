# Two agents reviewing four open Rattle PRs

We selected four small, readable compiler changes from [vincentkoc](https://github.com/vincentkoc) against [the same Anthropic Rattle base](https://github.com/anthropics/rattle/tree/3237c1496bb7566637d2bacf51c67d8c984d4e56). These are public development examples from one author and one repository. The coordinator knew what changed. The review agents received implementation files without PR titles, descriptions, added tests or check results. Source comments were visible. There was no held-out evaluation.

## What each agent saw

Two fresh, separate agent contexts received different [prompts](prompts.json). The contract reviewer started with rules. The usage reviewer traced caller scenarios. Both aimed for a clean product. They read full copies of the affected implementation files using read-only commands. They shared a filesystem, with instructions limiting access to the assigned packets. This was a process experiment without sandbox-enforced separation.

1. The agents picked their own probes from the base files. None of their four original probes on the two output-changing PRs distinguished the new outputs. This is based on their subsequent assessments. We did not run every initial probe.
2. After both replied, we provided the head files. Both independently described the two output changes and two work reductions. Only the usage reviewer called an original scenario changed, for fewer watch checks even though a persistent edit still triggers a rebuild.
3. We recorded both predictions and then gave each agent a summary of its peer's predictions. Each supplied four new challenges. We checked distinguishing examples and adjacent controls regardless of agreement. [Review records](reviews.json) are condensed summaries, with the local path in the prompt text replaced by `<packet-root>` before hashing. The prompts predate the reusable MCP interface. The digests bind these published templates. Records cannot authenticate the agents.

| PR | Contract prediction | Usage prediction | Evidence and next task |
| --- | --- | --- | --- |
| [#21](https://github.com/anthropics/rattle/pull/21) | Joining `007f32` changes from `CannotConcatenate` to `"007"`. | Joining `-007f32`, `"/"` and `0_08f64` now yields `"-007/008"`. | Both reproduced. Check whether callers rely on preserved spelling. |
| [#22](https://github.com/anthropics/rattle/pull/22) | A bare CR in `//// x\ry\n` changes from `Some(6)` to `None`. | `////x\ry` changes from `Some(5)` to `None`. | Both reproduced. Check whether plain comments may contain bare CR. |
| [#52](https://github.com/anthropics/rattle/pull/52) | Stable idle poll checks five files once instead of twice. | Ten stamp calls become five. Direct build looks still make five. | Author reports 1,750 to 875 prebuilt file syscalls across 25 polls, four targeted tests and a compiler verdict. Check transient edits separately. |
| [#61](https://github.com/anthropics/rattle/pull/61) | Prebuilt crates skip a dependency walk on changed exports. | For three prebuilt crates and one source, four initial walks become one. | Author reports 259 to two walks in a different workload, nine targeted tests and a compiler verdict. Replay the agents' exact workload. |

The last two rows have **author reports only**. Internal calls and OS syscalls are different measures. An unchanged build can already skip work. The reported direction is consistent with the agents' predictions. We did not independently reproduce those timing, count or proof claims.

## Evidence for the expansion changes

The [probe run](https://github.com/trapperl/guarantee-lab/actions/runs/50448175854) exercised the actual `Joining::add_literal` and `find_forbidden_in_rs` functions. We appended tests inside the modules in disposable trees and used a separate, unproved test harness. These are helper-level observations. The job did not run a newly built end-to-end compiler. Both named tests ran on all three revisions, including controls on the unrelated PR. The [initial run](https://github.com/trapperl/guarantee-lab/actions/runs/50447315555) preceded the binary literal and two-slash controls.

- The `007u32` control stayed `"7"`. The challengers' `0b10f32` failed on both sides and `0x00f32` stayed `"3890"`. The parser distinguishes non-decimal floats from hexadecimal digits.
- Three-slash documentation comments still flagged CR. Both challenged plain-comment forms, `//*x\ry\n` and `/*/x\ry*/`, stopped reporting byte 4. In these examples `\r` denotes an actual carriage return.
- [Observations](observations.json) transcribe the assertions that passed. They omit unrun inputs. An agent can replay the [action planner](../plan.js) to see which probes still need measurement, which controls to keep and which outcomes need an independent rule. No policy authority was supplied.

The [clean run](https://github.com/trapperl/guarantee-lab/actions/runs/50447064243) used a separate checkout without our tests. On the [base](https://github.com/anthropics/rattle/tree/3237c1496bb7566637d2bacf51c67d8c984d4e56), [#21 head](https://github.com/vincentkoc/rattle/tree/e1228fad8c3689700d1053976915e9854cc70b55) and [#22 head](https://github.com/vincentkoc/rattle/tree/28d630d37168ee4c0d138de995e2e62544b3719d), **all 31 named expansion tests and both theorem targets passed**. The same names ran on each tree. We used each tree's own tests, so source under a test name may differ. The [runtime target](https://github.com/anthropics/rattle/blob/3237c1496bb7566637d2bacf51c67d8c984d4e56/rattle/compiler/syntax/expand/tests/BUILD.bazel) uses an unproved runner. Separate theorem targets check the [expansion library](https://github.com/anthropics/rattle/blob/3237c1496bb7566637d2bacf51c67d8c984d4e56/rattle/compiler/syntax/expand/BUILD.bazel) and its test crate. See [clean results](native.txt), [probe results](probe.txt) and the exact [Bazel invocation](native.sh). We did not run the whole compiler suite or the separate dialect target.

The expansion crate [describes its proof scope](https://github.com/anthropics/rattle/blob/3237c1496bb7566637d2bacf51c67d8c984d4e56/rattle/compiler/syntax/expand/src/lib.rt#L4-L5). The proofs do not specify these particular outputs. The author supplied new regression cases, including changes inside the comment tests in #22 and a separate dialect test for #21. A passing head can intentionally change behavior and tests. Neither result is evidence of an accidental regression. The four upstream PR heads did not have green repository-wide CI in our check. Each listed an action-required approval check.

## Reproduce the review

Run from a protected Guarantee Lab checkout. The first command validates the stored review structure, prompt bindings, evidence extracts and exact revision order. The second also fetches only the implementation files from pinned public GitHub revisions, verifies each SHA-256 and rescans all four snapshot pairs. No compiler runs in these commands.

```sh
node v10/trial/replay.js
node v10/trial/replay.js --fetch
```

For an offline source cache use `--sources DIR` with `DIR/base/A/rattle/...` and `DIR/head/A/rattle/...` through D, as listed in [reviews.json](reviews.json). The scanner lists 17 changed items. All are outside the exact scalar model. Test extractions preserve the named runtime checks, target results and completion markers. For downloaded GitHub job logs use `--logs DIR` with `native.txt` and `probe.txt`. The log parser checks consistency. Review the original workflows and immutable run revisions to assess provenance.

For fresh Linux runs, follow the [clean upstream workflow](../../.github/workflows/rattle-pr-trial.yml) and [instrumented workflow](../../.github/workflows/rattle-pr-probes.yml) on separate disposable workers. Each uses the [v0.8 pins](../../v08/upstream.json), public fetches, no repository credentials, restricted build actions and an empty environment except for home, locale and path. The unofficial compiler is hash-checked. A checksum establishes matching bytes, without proving compiler correctness. Do not run those scripts on a personal working tree.

Thanks to [Anthropic and the Rattle and AnTT contributors](https://github.com/anthropics/rattle), [vincentkoc](https://github.com/vincentkoc) for the four patches and measurements, [aarondcarr](https://github.com/aarondcarr/rattle-automata) for the community build and [Decryptu](https://github.com/Decryptu/rattle-prebuilt) for the independent checksum.
