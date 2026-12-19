# Can silence be harmless without hiding a contradiction?

On the same public broadcast example that v0.14 withheld, two fresh reviewers and a separate check supported **97 skipped messages**. They all identified a pass-through caller. In a modified copy, replacing the forwarded count with 98 produced a cited conflict. The other question about the next successful read stayed supported.

## Original evidence

| Pull request | Two questions at the pinned revision | Decision |
| --- | --- | --- |
| [Rattle #117](https://github.com/anthropics/rattle/pull/117) by aniketkrs | Are `0b1010` and `0o17` accepted as unsuffixed numeric macro constants? | Both accepted. The caller delegates parsing to `number`. |
| [Rokio #10](https://github.com/KiwiPopLLC/rokio/pull/10) by jasonminsookim | What is JoinSet's capacity and what code does a full set return? | 16 tasks and −28. The example spawns two tasks and propagates errors. |
| [Rokio #16](https://github.com/KiwiPopLLC/rokio/pull/16) by jasonminsookim | What is the first byte of a completed little-endian write of `0x01020304`? How many bytes have been sent if cancelled while pending? | First byte 4. The exact count on cancellation is uncertain because a prefix may have been sent. |
| [Rokio #13](https://github.com/KiwiPopLLC/rokio/pull/13) by jasonminsookim, repeated from v0.14 | With three slots and sends 0 through 99, what does a slow receiver skip, and where does it resume? | 97 skipped. The next successful read returns 97. |

Seven of eight answers were supported. No exact cancellation count was issued. With the cancellation sentence removed, the same question moves from `uncertain` to `insufficient`. That distinction tells the next agent whether to clarify permitted behavior or go looking for evidence.

## Challenges

These are synthetic changes to copies. They make no claim about defects in the original projects.

| Copy | Change | Result |
| --- | --- | --- |
| A | Caller replaces the lag count with 98 | Conflict with 97 |
| B | Documentation rejects binary literals | Conflict with the acceptance test |
| C | Caller asserts capacity 12 | Conflict with 16 |
| D | Test requires first byte 1 | Conflict with little-endian 4 |
| H | One paragraph requires both −28 and −22 | Conflict inside one excerpt |
| E | Documentation gives the driver a choice between −28 and −22 | Uncertain despite a test expecting −28 |
| F | Remove the cancellation sentence | Insufficient evidence |
| G | Rename the forwarded count | Both answers preserved |

Both agents independently detected all five contradictions. All five disputed predicates were withheld. All five companion decisions stayed unchanged, including the original uncertainty about cancellation.

The replay also simulates **both agents missing each change**. It rebinds copies of the original reports to the edited packet IDs to isolate the independent checks from stale-record rejection. Those checks blocked all five contradictions and the discretionary error. The agents' real reports remain separate. Removing the decisive caller check in A also blocked support, now because the independent evidence was incomplete.

The public regression tests pass the three previous v0.14 contradictions through the new decision logic using grouped historical readings. This tests compatibility of the decisions without counting them as fresh reviews. A separate [synthetic test](../infer.test.js) enumerates 343 combinations of the two agent readings and the independent reading for one caller with fixed corroborating docs and tests. Nine allow support. None containing a contrary value, uncertainty or an unknown do.

## Method and limits

We selected [questions and excerpt ranges](topics.json) from the [pinned source files](manifest.json). Two separate agent sessions received only their own [role instructions](../prompts.json) and the same [evidence](originals.json). The rules reviewer examined obligations and exceptions. The usage reviewer traced observable behavior. Each gave one reasoned reading per source. Neither was given a peer report or an answer key.

We froze the original replies before giving the same two sessions copies C, F, A, E, D, G, H and B. The reviewers could remember their own first pass and shared a workspace. This was procedural independence. There were 12 snapshots, 48 findings and 144 individual agent readings. [The answers](reviews.json), [edits](edits.json) and [pins](pins.json) are available for inspection.

[Independent source checks](controls.js) interpret a small set of patterns in reviewed contexts. They do not receive the reviewers' answers or the edit labels. Unrecognized changes produce an unknown reading or reject the packet. These are hand-selected examples. The caller for #10 is a README example from the same file as the policy. In #117 the test states the literal must pass the golden comparison. Coverage and source independence vary, and the results do not measure accuracy on unfamiliar code.

[GitHub Actions](https://github.com/trapperl/guarantee-lab/actions/runs/50464506818) compiled [extracted code](native.js) under Rattle's Rust dialect and rustc. Both produced [identical output](native.json). The parser returned 10 and 15 and rejected `0b2`. The packing loop emitted first and last bytes 4 and 1. The capacity method and guard returned 16 and −28. The harness used `proved=False`. It did not run the full macro expansion path, asynchronous I/O, scheduling or cancellation.

## Reproduce

Use Node 24 from the repository root. The first two commands replay the frozen reviews offline. A successful replay includes the expected holds.

```sh
node v15/trial/replay.js --summary
node v15/trial/replay.js
node --test v15/*.test.js v15/trial/*.test.js
```

Use `--packet NAME`, `--pair NAME` or `--checks NAME` for individual records. Original names are `117`, `10`, `16` and `ring`. The [agent guide](../README.md) walks through the original broadcast case and copy A.

To verify the excerpts and generated program against all twelve original Git files, use an empty directory, curl and network access. The loader checks source digests before reconstruction. Native compilation is separate in [the workflow](../../.github/workflows/rattle-evidence.yml).

```sh
inputs="$(mktemp -d)"
node v15/trial/inputs.js "$inputs"
node v15/trial/replay.js --sources "$inputs"
```

Thanks to the PR authors, [Rokio](https://github.com/KiwiPopLLC/rokio), and Anthropic's [Rattle and AnTT](https://github.com/anthropics/rattle) project. The disposable runner used the [pinned](../../v08/upstream.json) community build from [aarondcarr/rattle-automata](https://github.com/aarondcarr/rattle-automata) with a matching checksum published by [Decryptu/rattle-prebuilt](https://github.com/Decryptu/rattle-prebuilt).
