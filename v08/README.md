# Native Rattle verification

Can an AI turn a requirement into Rattle that actually compiles and satisfies its contract? Can the contract still be wrong? This trial asks both questions about two familiar functions.

- [Interval overlap](generated/overlap.rt) decides whether two ordered time intervals conflict. A flag controls what happens when they touch.
- [List swap](generated/swap.rt) decides whether exchanging two nonnegative indices changes a list of distinct values.

The [v0.7 interpreter](../v07/README.md) first compares each function and the promises it makes with a separate specification. Then the native build compiles each library and asks Rattle to check its own contract using AnTT. Neither check can authorize release.

## Results

**Both generated contracts compiled and proved without manual proof changes.** The [successful GitHub Actions job](https://github.com/trapperl/guarantee-lab/actions/runs/50443076673/job/155643719968) ran at [commit 6c7151d](https://github.com/trapperl/guarantee-lab/commit/6c7151d00decbd1446f16532ed5d6e1501ce4c9d) with the hash-checked community compiler. [results.json](results.json) preserves the native report from that job. It records artifact digests and open goals. The binary proof files themselves stayed on the disposable worker.

| Source | Native result | Comparison with the requirement |
| --- | --- | --- |
| [Generated overlap](generated/overlap.rt) | Proved | Match |
| [Mode-based overlap](../v07/overlap/src/lib.rt) | Proved | Match |
| [Order-based overlap](../v07/trial/rule.rt) | Proved | Match |
| [Generated swap](generated/swap.rt) | Proved | Match |
| [Handwritten swap](../v07/swap/src/lib.rt) | Proved | Match |
| [Missing promise](../v07/examples/overlap/gap.rt) | Proved | Block. 5,657,856 inputs allow extra answers. |
| [Wrong promise and matching code](../v07/examples/overlap/agreement.rt) | Proved | Block. 5,657,856 returns disagree. |
| [Faulty swap](../v07/examples/swap/bug.rt) | Compiled with two open proof goals | Block. 65,280 returns disagree. |

For meetings from 9 to 11 and 11 to 13 in strict mode, the requirement expects 0. The incomplete contract allows any byte for this case. The wrong contract requires 1, which its implementation returns. Both programs meet their own promises. A reviewer relying only on the native proof would miss both defects.

In the faulty swap the bounds check uses `>` where the contract requires rejecting equality too. Rattle reported the `invalid_left` and `invalid_right` obligations at line 10. An open goal alone can indicate an incomplete proof. Here the independent interpreter also gives concrete failures for `swap_changes(1, 1, 0)` and `swap_changes(1, 0, 1)`.

The [first run](https://github.com/trapperl/guarantee-lab/actions/runs/50442928036) omitted two dependencies from the upstream checkout. It stopped during Bazel analysis and produced no proof evidence. The second run restored the AnTT libraries without changing the input contracts.

## Inspect the inputs

Run from the repository root with Node 24.

```sh
node v08/native.js plan
node v07/rattle.js inspect v07/examples/swap/bug.rt 1 0 1
```

The plan records the expected outcomes and source hashes. Its native status is `not-run`. The second command intentionally fails. Index 1 is outside a one-element list, and the faulty implementation reports a change.

[cases.js](cases.js) generates fresh Rattle from both requirements on every run. The [generated files](generated) here are readable snapshots. A test checks them byte for byte against the generator. The other five positive or deliberately incomplete inputs and the invalid swap come from v0.7. The runner uses the same [overlap](../v07/overlap/proofs/Lib.antt) and [swap](../v07/swap/proofs/Lib.antt) proof modules as before. Each asks the default tactic to discharge open goals.

## Run on a fresh Linux worker

The [toolchain pins](upstream.json) fix the Rattle revision and Bazel version. Use a disposable x86-64 Linux machine with AVX2, Git, GCC, Node, curl and a fresh output directory. The default setup follows [Anthropic's bootstrap](https://github.com/anthropics/rattle/blob/3237c1496bb7566637d2bacf51c67d8c984d4e56/rattle/README.md#building-from-source) and also needs rustup and 32 GiB of RAM.

```sh
root="$PWD/../gl-rattle"
bash v08/bootstrap.sh "$root"
PATH="$root/bin:$PATH" node v08/native.js verify "$root/upstream/rattle" > native.json
```

To use the same community compiler as the [GitHub job](../.github/workflows/rattle-native.yml), replace the setup command with `bash v08/bootstrap.sh --community "$root"` on a disposable worker. It fetches the [unofficial archive](https://github.com/aarondcarr/rattle-automata/releases/tag/build-3237c1496), checks the archive digest, extracts just the executable and verifies its digest before use. [A second publisher](https://github.com/Decryptu/rattle-prebuilt) reports the same compiler digest. The upstream code, logic and core library come from the pinned official checkout. The workflow uses a standard hosted Ubuntu worker, anonymous Git fetches, empty repository permissions and a fresh home directory. No third-party proof cache is imported.

A matching hash identifies the selected binary. It does not establish compiler correctness. This experiment trusts the runner, Bazel, the compiler, its front end, its bundled AnTT checker and the [upstream assumptions](https://github.com/anthropics/rattle/blob/3237c1496bb7566637d2bacf51c67d8c984d4e56/rattle/docs/THREAT_MODEL.md). It checks library contracts. No linked program, historical JavaScript implementation or deployed service receives that proof.

## Read the report

The runner stages each source as its own library in a new directory. It requests ordinary Bazel output with `proved = True`, `proves_on_build = True` and `sliced = False`. In [upstream's build rules](https://github.com/anthropics/rattle/blob/3237c1496bb7566637d2bacf51c67d8c984d4e56/rattle/bazel/checked.bzl), `checked=off` disables substitution of recorded build outputs. The [proof steps](https://github.com/anthropics/rattle/blob/3237c1496bb7566637d2bacf51c67d8c984d4e56/rattle/bazel/proofs.bzl) run during the build.

A successful native result needs a zero exit and nonempty interface, object, contracts, theorem and typing files from that target. The JSON records their sizes and SHA-256 digests. The deliberately incorrect swap must compile, produce contract metadata and leave an open proof goal. A failed download, syntax error or missing compiler cannot satisfy that control.

`verify` writes the JSON report to stdout and Bazel logs to stderr. Exit 0 means the trial reproduced its expected outcomes, including the deliberately failing control. Exit 1 means incomplete or unexpected results. Exit 2 means the environment or inputs prevented a reliable run. A report always has `releaseAuthorized: false`. Existing [two-agent review](../v05/STANDARD.md) and [change review](../v06/STANDARD.md) remain separate.

```sh
node v08/check-report.js native.json
node --test v08/*.test.js
```

The first command checks records against the current inputs, the pinned community compiler digest and both expected bounds obligations. For the recorded run use `node v08/check-report.js v08/results.json`. A local bootstrap with a different compiler digest needs separate review. Neither command reruns native proofs or authenticates a build host.
