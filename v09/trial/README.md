# One contract, two provable answers

[Public scan](results.json) · [Native evidence](proofs.json) · [GitHub Actions job](https://github.com/trapperl/guarantee-lab/actions/runs/50445229334/job/155650632578) · [Source pins](projects.json)

## Lanternwold's edge policy

Credit goes to **mikamika06 and the Lanternwold contributors** for [the original index calculation](https://github.com/mikamika06/lanternwold/blob/018510f46c5de184e247783c204febba87f51b0e/cellindex/src/lib.rt#L5-L14). It maps a block's three coordinates into an array. The contract requires an in-bounds index for every call. It additionally requires a specific formula when `x < 16`, `y < 96` and `z < 16`.

The scanner read the original file and found `(16, 0, 0)` by trying literal boundaries. Its first two allowed candidates were 0 and 1. A follow-up check compared the actual clamped index with zero and the first out-of-bounds index.

| Input | Result 1440 | Result 0 | Result 24576 |
| --- | --- | --- | --- |
| `(15, 0, 0)` | Allowed | Rejected by `exact` | Rejected |
| `(16, 0, 0)` | Allowed | Allowed | Rejected by `inside` |

The [project documentation](https://github.com/mikamika06/lanternwold/blob/018510f46c5de184e247783c204febba87f51b0e/README.md) describes the same limited promise. The [Rust twin's tests](https://github.com/mikamika06/lanternwold/blob/018510f46c5de184e247783c204febba87f51b0e/cellindex/src/rust.rs#L14-L38) check bounds for large coordinates and exact placement inside the volume. This can be a deliberate choice. The practical question is whether any caller depends on the clamping policy.

### Native confirmation

We separately built three libraries in [this run](https://github.com/trapperl/guarantee-lab/actions/runs/50445229334) at [commit 1696135](https://github.com/trapperl/guarantee-lab/commit/1696135af72ee278eb7d5631bc41d17da39aa34f). The pinned source digest is checked before any edits. The [trial driver](native.js) only modifies temporary copies. No upstream build script runs.

| Library | Original contract | Implementation | Extra assertion at `(16, 0, 0)` | Native check |
| --- | --- | --- | --- | --- |
| `gl_index_original` | Preserved | Original | None | Proved |
| `gl_index_clamp` | Preserved | Original | Result equals 1440 | Proved |
| `gl_index_zero` | Preserved | Guarantee Lab alternative returning zero outside the grid | Result equals 0 | Proved |

The two extra assertions are observations added by Guarantee Lab. Only the zero policy changes the implementation. Both augmented contracts include every original promise. Clients relying on a specific edge answer need an additional requirement. These are library proofs of three small functions. They make no claim about the full game or about what its maintainers intended.

The job used the [v0.8 toolchain](../../v08/upstream.json), an unofficial compiler with a checked digest, the pinned official upstream sources, a fresh GitHub-hosted worker and the default AnTT tactic. The recorded report contains source, compiler and build output digests. Binary proof files stayed on the worker. The scanner does not invoke Bazel on arbitrary projects.

## Coverage across public projects

Only explicitly public items and members of public traits are selected by default. The second pass includes private functions too.

| Source scope | Files | Public functions | All functions | Public outcome |
| --- | ---: | ---: | ---: | --- |
| Lanternwold `cellindex` | 1 | 1 | 1 | One input with multiple permitted outputs |
| Anthropic `exprc` and its CLI | 8 | 11 | 41 | One missing return promise and ten unresolved |
| `rattle-automata` application source | 1 | 1 | 3 | One unresolved AnTT definition |

For [Anthropic's parser](https://github.com/anthropics/rattle/blob/3237c1496bb7566637d2bacf51c67d8c984d4e56/rattle/examples/exprc/cli/src/parse.rt#L9-L31), a useful review question is whether `7 2 sub` must preserve operand order while `7 sub` and `7 2` must fail. The [upstream example](https://github.com/anthropics/rattle/blob/3237c1496bb7566637d2bacf51c67d8c984d4e56/rattle/examples/exprc/README.md) intentionally leaves functional behavior of the CLI unspecified. Including private functions also let the scanner check the original `mod_rm` contract over 65,536 input pairs. Only 64 pairs met the preconditions, and each permitted exactly one byte.

[The cellular automaton](https://github.com/aarondcarr/rattle-automata/blob/d3cb282d864b88e762ec2512700fc74678d445db/src/main.rt#L11-L14) has a postcondition expressed using `specs.row`. The scanner records the definition as unresolved. It makes no inference about proof quality from that limitation.

## Reproduce the public scan

Use Node 24 and a fresh cache outside this repository. The optional downloader fetches ten public Rattle files and verifies each against [projects.json](projects.json). The scanner itself uses no network.

```sh
export GUARANTEE_RATTLE_CACHE="$PWD/../gl-public-rattle"
node v09/trial/replay.js download "$GUARANTEE_RATTLE_CACHE"
node v09/trial/replay.js scan "$GUARANTEE_RATTLE_CACHE"
node v09/scan.js "$GUARANTEE_RATTLE_CACHE/cellindex" --case src/lib.rt:6 '[16,0,0]' '[1440,0,24576]'
node --test v09/*.test.js v09/trial/*.test.js
```

The tests compare the complete scanner report and all three native input hashes with the saved records. To rerun the separate proof experiment, use an isolated x86-64 Linux worker and follow [the trial workflow](../../.github/workflows/rattle-audit-trial.yml) or run the following there with the same cache and trusted compiler choice.

```sh
root="$PWD/../gl-proof-toolchain"
bash v08/bootstrap.sh --community "$root"
PATH="$root/bin:$PATH" node v09/trial/native.js "$root/upstream/rattle" "$GUARANTEE_RATTLE_CACHE/cellindex/src/lib.rt"
```

## Credits and provenance

- **Lanternwold** — Copyright 2026 the Lanternwold contributors. [mikamika06/lanternwold](https://github.com/mikamika06/lanternwold/tree/018510f46c5de184e247783c204febba87f51b0e) supplies the original contracted function. [Apache License 2.0](https://github.com/mikamika06/lanternwold/blob/018510f46c5de184e247783c204febba87f51b0e/LICENSE) · [Notice](https://github.com/mikamika06/lanternwold/blob/018510f46c5de184e247783c204febba87f51b0e/NOTICE).
- **Rattle and AnTT** — Copyright 2026 Anthropic PBC. [anthropics/rattle](https://github.com/anthropics/rattle/tree/3237c1496bb7566637d2bacf51c67d8c984d4e56) supplies the language, compiler sources, proof system and expression compiler example. [License](https://github.com/anthropics/rattle/blob/3237c1496bb7566637d2bacf51c67d8c984d4e56/LICENSE) · [Notice](https://github.com/anthropics/rattle/blob/3237c1496bb7566637d2bacf51c67d8c984d4e56/NOTICE).
- **aarondcarr** — [rattle-automata](https://github.com/aarondcarr/rattle-automata/tree/d3cb282d864b88e762ec2512700fc74678d445db) supplies the cellular automaton example and [the community compiler build](https://github.com/aarondcarr/rattle-automata/releases/tag/build-3237c1496). [License](https://github.com/aarondcarr/rattle-automata/blob/d3cb282d864b88e762ec2512700fc74678d445db/LICENSE).
- **Decryptu** — [rattle-prebuilt](https://github.com/Decryptu/rattle-prebuilt) independently published the same compiler digest. [Bazelisk](https://github.com/bazelbuild/bazelisk) selects the upstream Bazel version.

Guarantee Lab wrote the scanner, review questions, additional assertions and alternative policy. This independent experiment implies no endorsement by the credited projects.
