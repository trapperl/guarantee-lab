# Can a different answer still pass the original proof?

**Yes.** Rattle proved two versions of `find` against the same contract. On `find([0, 0], 0)` the original returns `Some(0)`. A generated copy returns `Some(1)`. The author promises *a* matching position. Both answers are correct. Ask callers whether position matters before strengthening the contract.

We generated **31 single-edit implementations** of three functions in three public pull requests. All three originals proved. All 31 copies ran. The 30 copies that left proof goals open also gave concrete answers outside the written policy. The remaining copy proved and changed 75 of 366 results. These are deliberately introduced changes to public examples. We found no evidence of a defect in the three original functions.

| Pinned PR target | Generated | Different on agent probes | Rejected by supplied examples | Open proof goals | Proved copies with different results |
| --- | ---: | ---: | ---: | ---: | ---: |
| [archtuner #2](https://github.com/hoklims/archtuner/pull/2) · [prune](https://github.com/hoklims/archtuner/blob/977dfad85334a677205f4850f6e22faa51cad025/experiments/rattle/src/main.rt) | 8 | 8 | 7 of 8 | 8 | 0 |
| [AssertLedger #178](https://github.com/hoklims/assertledger/pull/178) · [credit](https://github.com/hoklims/assertledger/blob/8a6fdf50eada753b01eac5c3765b2706114add21/experiments/rattle/src/main.rt) | 21 | 6 | 21 of 21 | 21 | 0 |
| [Rattle fork #1](https://github.com/gabrielmanhaes/rattle/pull/1) · [find](https://github.com/gabrielmanhaes/rattle/blob/501663297b884be856a76f06b524718ffaa94aa3/rattle/tools/follows/demo/linear/src/lib.rt) | 2 | 1 | No comparable fixture run | 1 | 1 |

Each count is a number of generated copies, including the column for copies with open proof goals. Two operators were designed with the public examples in view. The sample measures whether the workflow works on these cases. It cannot estimate effectiveness on unseen projects.

## What agreement missed

Two separate agents reviewed the three original functions and their written promises, one from the rules and one from a caller's perspective. They worked in separate contexts on a shared filesystem with different [instructions](prompts.json), without the generated copies, each other's replies or the example checks. Both judged all three originals consistent with the requirements. See the [condensed replies](reviews.json) and [executable probe inputs](probes.json). The prompts here preserve the task-specific review instructions. For new targets use the generic prompts in the CLI.

Both reviewers explicitly recognized that the search contract permits other answers. They tried `[9, 2, 7, 2]` and `[9, 0, 9]`, where matching items are separated. The generator proposed returning the next position when the neighbor also matches. Their inputs missed that version. Immediate duplicates reveal the difference. The original and alternative had identical compiled interface and contract hashes, different object hashes and successful theorem and typing artifacts.

The pruning case goes the other way. Both agents deliberately chose a witness larger than the supplied bound. The PR's 150 example checks restrict the witness to be at most the bound. Replacing `upper` with `upper.max(descendant)` passed every supplied check. On `prune(0, 1, false, 1)` the original returns true and the copy returns false. The safety implication is conditional, but the decision rule applies to every input. Broader probes found 22 violations. The copy also left a proof goal open.

The credit example requires both tags to be 1 and all four flags to be true. The agents' probes distinguished six variants. The author's systematic examples distinguished all 21. Sparse reviewer probes, systematic examples and proofs each supply different evidence.

## Nine suggested regression cases

The [selector](../checks.js) chooses the input that distinguishes the most remaining policy violations, breaking ties by short inputs and then input order. It stops when each observed violation has a witness. This set complements the PRs' existing tests. It is specific to these generated copies and carries no minimality or general coverage claim.

| Call | Required result | Additional copies caught |
| --- | --- | ---: |
| `prune(0, 1, false, 1)` | true | 5 |
| `prune(0, 0, false, 1)` | false | 3 |
| `credit(1, 1, false, true, true, true)` | false | 6 |
| `credit(1, 1, true, false, true, true)` | false | 5 |
| `credit(1, 1, true, true, false, true)` | false | 3 |
| `credit(1, 1, true, true, true, false)` | false | 3 |
| `credit(0, 1, true, true, true, true)` | false | 2 |
| `credit(1, 0, true, true, true, true)` | false | 2 |
| `find([0], 0)` | `Some(0)` | 1 |

## Evidence and scope

- The [source manifest](projects.json) pins the PRs, source paths, Git blobs and SHA-256 hashes. The [plans](plans.json) record the complete generated edits. Only the selected Rattle code and support files are in scope. The first two targets are standalone Rattle models accompanying Rust projects. The third is a demonstration on a community fork. No production Rust implementation, complete upstream CI suite or upstream PR was changed or assessed.
- The [native proof job](https://github.com/trapperl/guarantee-lab/actions/runs/50451371099) built a fresh Rattle library per variant. For the standalone models we extracted the annotated target and supplied proof file. For search we used the full linear demo library with its specs and proofs. We kept the original contracts and tactics. [Proof records](proofs.json) include hashes of the compiled source, interface, object, contracts and successful theorem and typing outputs. A named unsolved goal is distinct from a build failure. An open goal alone cannot establish a violation.
- The [runtime job](https://github.com/trapperl/guarantee-lab/actions/runs/50451706053) ran the unchanged PR `cases.rs` checks with Rust against each applicable function body. It separately compiled renamed, annotation-free copies of the same bodies into a Rattle executable and a Rust executable. Every output vector had to match exactly. The [recorded vectors](observations.json) cover 38,575 calls including originals. A missing example fixture is recorded as `null`. This job measures runtime results separately from proof checking.
- The [input and policy adapter](domain.js) enumerates 253 pruning calls including signed extremes, 1,600 credit calls with ten tags and all flag combinations, and 366 searches including all slices through length four over three symbols with three keys. The latter also includes three reviewer calls. These are finite probes. The adapter is a separately written reading of the postconditions. It preserves all allowed matching positions. Booleans are encoded by `0` and `1`, positions by their digit and absence by `-`. Signed 128-bit inputs use decimal strings.
- [Pins](pins.json) bind the ordered, compact JSON for the trial and each complete receipt. They detect drift relative to this revision. Retain an independently trusted copy of the revision or pins for adversarial use. Agents with write access to both data and evaluator could change both.

After adding work limits to the generator, we repeated both the [runtime job](https://github.com/trapperl/guarantee-lab/actions/runs/50451964188) and [proof job](https://github.com/trapperl/guarantee-lab/actions/runs/50451964232). All 37 runtime records and 34 proof records matched the initial evidence exactly, including the artifact hashes.

## Replay

From the repository root with Node 24, the first command checks the stored data, reconstructs the receipts, compares every output to the permitted set and reports concrete witnesses. The second emits a complete receipt for one function.

```sh
node v12/trial/replay.js
node v12/trial/replay.js --receipt search
```

To regenerate all 31 edits and verify the exact bytes sent to proof checking, fetch only the ten pinned public files into an empty directory or supply an existing copy. This step needs `curl` and network access for missing sources. It never executes the downloaded projects.

```sh
packets="$(mktemp -d)"
node v12/trial/inputs.js "$packets"
node v12/trial/replay.js --sources "$packets"
```

For a fresh native run follow the [proof workflow](../../.github/workflows/rattle-mutations-proof.yml) and [runtime workflow](../../.github/workflows/rattle-mutations.yml) on separate disposable Linux workers with no credentials. These workflows use fixed inputs and a [hash-checked community compiler](../../v08/upstream.json). They are specific to this trial. Running a compiler or untrusted program requires separate isolation from the evaluator.

## Credits

Thanks to [hoklims](https://github.com/hoklims) for the archtuner and AssertLedger experiments, [gabrielmanhaes](https://github.com/gabrielmanhaes) for the `tools/follows` proposal and linear search demo on their fork, and [Anthropic and Rattle contributors](https://github.com/anthropics/rattle) for Rattle, AnTT and the underlying search example. [aarondcarr](https://github.com/aarondcarr/rattle-automata) published the community compiler build and [Decryptu](https://github.com/Decryptu/rattle-prebuilt) provided the independent checksum.
