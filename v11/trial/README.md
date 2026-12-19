# Can two agents break an agent's repair?

We used [Rattle #21](https://github.com/anthropics/rattle/pull/21) and [Rattle #22](https://github.com/anthropics/rattle/pull/22), both by [vincentkoc](https://github.com/vincentkoc). The task was to independently fix the two original expansion problems on their [common base](https://github.com/anthropics/rattle/tree/3237c1496bb7566637d2bacf51c67d8c984d4e56). This is an alternate patch in Guarantee Lab. Neither upstream PR was modified.

**The repair passed. Its first set of executable examples missed six deliberately introduced faults.** Eight new cases distinguished all six. The reviewers identified gaps in our enforcement of the requirements. They did not establish six defects in the repair or in upstream Rattle.

## Experiment

1. A fresh author received the [brief](brief.txt), original source files, literal parser context and an example of Rattle contract syntax. The author wrote a [patch](repair.patch) and [32 executable cases](initial.json). It introduced private total byte helpers for decimal digit recognition and ordinary comment classification. Both have native postconditions and are called by the repair.
2. A rule reviewer and a usage reviewer received the same frozen candidate with [different methods](../prompts.json). Each independently examined the code and the specification. Neither saw the upstream patches, tests or peer report. The coordinator had already seen the public PRs in v0.10. All agents used separate contexts with instructions restricting file access on a shared filesystem. Independence here is procedural.
3. Both reviewers separately proposed premature underscore removal and skipping the rest of a comment. Their proposed edits produced the same bytes, so we counted each fault once. The host recorded both replies before sharing summaries. Each reviewer then supplied two different challenges. See the [condensed reports and literal edits](reviews.json).
4. We measured the original, each upstream implementation in isolation, our combined repair, and three deliberately faulty copies. Each copy carried one change per independent feature. The probes directly call the corresponding module, so judgments concern those calls. The author retained all 32 cases and added the eight probes to the [strengthened spec](strengthened.json). Both reviewers checked their scenarios again. The coordinator clarified the wording about the separate minus sign. No implementation edits followed the first freeze.

## What got through

| Proposed edit | Input that distinguishes it | Repair | Faulty copy |
| --- | --- | --- | --- |
| Strip underscores before recognizing the suffix | `001f_32` | Reject | `"001"` |
| Skip the rest of an ordinary comment after a permitted CR | `////é\rx\u202e\n///\r` | Byte 8 | Byte 15 |
| Reject consecutive trailing digit separators | `-00_7__f64` | `"-007"` | Reject |
| Treat a nested opener as the outer comment's type | `/* /*!inner\r*/ */` | No forbidden character | Byte 11 |
| Require a suffix on existing scientific notation | `-01_0E-0_2` | `"-010E-02"` | Reject |
| Misclassify a Markdown bullet in a doc comment | `///* item\rcontinued` | Byte 9 | No forbidden character |

The second reviewer also distinguished the first two faults with `00_12f_64` and `/***é\rx\u202e*/\n///\ry`. In the table, `\r`, `\n` and `\u202e` denote actual characters. Offsets count UTF-8 bytes. The probes run `Joining::add_literal` with concat mode enabled and `find_forbidden_in_rs` on unnormalized text. A separate control checks that string-only mode rejects a number. The 40 data rows do not model a full macro invocation.

### What the proof covers

The [clean repair run](https://github.com/trapperl/guarantee-lab/actions/runs/50449286000) passed the original 31 expansion tests and both theorem targets. It used the edited expansion library, the original tests and the existing upstream build definitions. Rattle's runtime harness is unproved. The expansion and test-crate theorems are separate targets. See the [repair evidence](repair.txt).

The [combined negative control](https://github.com/trapperl/guarantee-lab/actions/runs/50449662150) deliberately introduced the first two errors in the table. **Both theorem targets passed. The runtime suite caught the scanner fault.** The original `the_others_are_found` test failed, leaving 30 of 31 tests passing. We retained the [failed run](contrast.txt) as evidence. It cannot satisfy a positive proof check.

In the [isolated run](https://github.com/trapperl/guarantee-lab/actions/runs/50450655134) we applied each substitution separately to the repair and ran the unchanged 31 upstream runtime tests. Only the scanner substitution failed a test. The other five passed. The [measurement job](../../.github/workflows/rattle-repair-isolated.yml) completed successfully because it records test failures as outcomes. Its [six exit codes](isolated.txt) are 0, 3, 0, 0, 0, 0. We did not rerun native proofs for all six in isolation.

The exact local byte model covered 65,536 inputs for `decimal_byte` and 16,777,216 for `ordinary_comment`, including every candidate return. Both gave a unique allowed result for every input. Only one of the six substitutions touched a helper body. The model rejected that edit on `[47, 47, 42]`, the three bytes after the first slash of `///*`. The other edits affected calling code. The 32 original examples alone distinguished zero of the six. The new examples detect all six on the recorded inputs. These measurements do not estimate recall on unseen changes.

### An unresolved compatibility question

The [native comparison](https://github.com/trapperl/guarantee-lab/actions/runs/50449543068) used exactly the implementation blobs from [#21](https://github.com/vincentkoc/rattle/tree/e1228fad8c3689700d1053976915e9854cc70b55) and [#22](https://github.com/vincentkoc/rattle/tree/28d630d37168ee4c0d138de995e2e62544b3719d) over the base. Each feature was compared to its own PR. Our repair matched 39 of 40 examples. On `340282366920938463463374607431768211456f64`, the first whole number above the unsigned 128-bit limit, #21's joiner returned `CannotConcatenate`. The agent inspected the token spelling before conversion and retained all the digits. [Rust 1.100.1](https://github.com/trapperl/guarantee-lab/actions/runs/50449719244) also kept the digits and rejected `001f_32`.

Should the expansion accept that spelling when its digits exceed the integer parser's range? No authority was supplied for this choice. The example captures the author's interpretation. The checker keeps the question open. Other PR results serve as comparison points for this experiment only. They cannot establish project policy. Changes to the wording also stay open for review.

## Check the evidence

```sh
node v11/trial/replay.js
node v11/trial/replay.js --sources /path/to/patched/rattle-repository
node v11/trial/replay.js --logs /path/to/job-logs
```

The first command is offline. It checks the saved markers, revisions, test names, case digest, inputs and source pins. The second also verifies the two patched source files and all eight proposed substitutions. The last accepts full Actions job logs named `repair.txt`, `contrast.txt`, `isolated.txt` and `probe.txt`. The two negative-control files are pinned to these specific runs, including their recorded failures and timings. These checks establish consistency of the supplied evidence. Trust in the workers and original runs remains external.

The [table](table.json) names each variant's asserted outcomes. Missing variant fields inherit `repair`. The [test generator](render.js) encoded them as assertions. The [probe log](probe.txt) records 41 checks per tree, including one string-context control. A passing assertion on a deliberately faulty variant confirms the alternate result. The offline evaluator then compares the outcomes against both sets of examples. The variants are measured with a separate unproved harness. The clean theorem runs do not include those probe functions.

For a fresh run, use independent disposable workers with the [proof](../../.github/workflows/rattle-repair-proof.yml), [contrast](../../.github/workflows/rattle-repair-contrast.yml), [probe](../../.github/workflows/rattle-repair-probes.yml) and [Rust comparison](../../.github/workflows/rattle-repair-reference.yml) workflows. The Rattle scripts expect a fresh [v0.8 installation](../../v08/bootstrap.sh) and the exact pinned Git tree. They edit a disposable checkout. Never run them on a personal working tree or feed them unreviewed proposals.

Thanks to [Anthropic and the Rattle and AnTT contributors](https://github.com/anthropics/rattle), [vincentkoc](https://github.com/vincentkoc) for the two public fixes, [aarondcarr](https://github.com/aarondcarr/rattle-automata) for the community compiler build and [Decryptu](https://github.com/Decryptu/rattle-prebuilt) for the independent checksum. The compiler is unofficial and checked against the [recorded hashes](../../v08/upstream.json). The experiment used no held-out examples.
