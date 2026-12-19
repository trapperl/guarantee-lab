# Native Rattle library check

This optional command asks the upstream Rattle toolchain to check a trusted, single-file library. The runner was tested using simulated build outcomes. No real Rattle proof was run when this prototype was prepared.

## Run it

1. Use a trusted x86-64 Linux machine with AVX2. Follow the [upstream setup and bootstrap guide](https://github.com/anthropics/rattle/blob/3237c1496bb7566637d2bacf51c67d8c984d4e56/rattle/README.md#building-from-source). Keep the full checkout, including the adjacent AnTT and x86 model directories. Upstream estimates 32 GiB RAM and four to six hours on 12 cores for bootstrapping. A prepared compiler still needs Bazelisk, GCC, network access for dependencies and substantial disk and memory.
2. From the project root, substitute your bootstrapped directory. The example uses the all-or-nothing allocation policy.

```sh
python3 native/run.py examples/group.rt --rattle-dir /path/to/anthropics-rattle/rattle
```

The script copies the exact file bytes to `src/lib.rt` in a private temporary Bazel module. It builds a `rattle_library` with proofs enabled. The command skips Bazel configuration files and precomputed Rattle release checks, uses a fresh output base and requests no network for sandboxed build actions. Bazelisk and repository downloads may still need network access. Bazel can retain its regular dependency caches. The temporary module and build outputs are removed after the run.

## Interpret the result

- Exit 0 means Bazel accepted the proof-enabled library build and both expected theorem and typing files appeared. Standard output contains a JSON result with the checked source's SHA-256. Keep the build log and inspect reported axioms.
- Exit 1 means the build failed. A setup error, syntax issue, missing proof or false claim can all cause failure. Check Bazel diagnostics before interpreting it.
- Exit 2 means the runner could not confirm a result, for example due to missing tools or a changed input.

A library check applies only to the contract written in the file. A weak contract can pass. The runner does not assess whether the contract matches business intent, prove a linked executable or establish correct behavior of a deployed service. A source hash identifies the checked bytes. It does not authenticate the output.

## Trust and compatibility

This integration targets [anthropics/rattle at 3237c149](https://github.com/anthropics/rattle/tree/3237c1496bb7566637d2bacf51c67d8c984d4e56/rattle), using its [external module pattern](https://github.com/anthropics/rattle/tree/3237c1496bb7566637d2bacf51c67d8c984d4e56/rattle/tests/outside) and [proof rules](https://github.com/anthropics/rattle/blob/3237c1496bb7566637d2bacf51c67d8c984d4e56/rattle/bazel/proofs.bzl). It uses the supplied toolchain as trusted input and does not attest its version or provenance. Use trusted sources, executables, dependencies and caches only. The upstream research preview has [known limitations](https://github.com/anthropics/rattle/blob/3237c1496bb7566637d2bacf51c67d8c984d4e56/rattle/docs/THREAT_MODEL.md). This runner provides no isolation from malicious input and is unsuitable as a production security boundary.

The runner accepts one self-contained `.rt` file using the default core dependency. Crates with additional modules, specifications, proof files, or external dependencies require their own Bazel project. Some contracts may need handwritten proofs.

## Adapter tests

Run `python3 -B -m unittest discover -s native -v` from the project root. These tests simulate Bazel to check file staging, cleanup, error handling, artifact checks and detection of changes to the source. They provide no evidence of native Rattle acceptance.
