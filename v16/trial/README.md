# How far do the same checks travel?

A single source reader found enough evidence for **five of eight original questions** across six public PRs. Both independent agents caught all 12 generated contradictions. The reader also caught all 12 when both original reviews were deliberately reused on altered evidence.

Coverage was uneven. All five supported answers came from three Rokio PRs. The two additional transfer cases chosen after the reader was frozen both ended in `unknown`. We have evidence of reuse across several APIs and evidence of substantial gaps in generalization to unfamiliar code.

## The eight original questions

| Public source | Observable | Independent decision |
| --- | --- | --- |
| [Rokio #5](https://github.com/KiwiPopLLC/rokio/pull/5) | `read_exact` runs out of input early | Supported −61 |
| [Rokio #5](https://github.com/KiwiPopLLC/rokio/pull/5) | `write_all` stalls while data remains | Supported −32. The caller forwards the error. |
| [Rokio #8](https://github.com/KiwiPopLLC/rokio/pull/8) | Nonblocking receive on an empty live channel | Supported `Empty` |
| [Rokio #8](https://github.com/KiwiPopLLC/rokio/pull/8) | Awaited receive after closure and draining | Supported `Disconnected` |
| [Rokio #12](https://github.com/KiwiPopLLC/rokio/pull/12) | First byte past the end of a loader block | Supported 0 |
| [Rattle #41](https://github.com/anthropics/rattle/pull/41) | AnTT exit status for help on an unknown command | Held. Both agents found 2. The source reader could not interpret the longer explanation or compound test predicate. |
| [Rokio #7](https://github.com/KiwiPopLLC/rokio/pull/7) | Semaphore closes while an acquisition waits | Held. The test requires `Closed`. The docs describe rejection without naming the variant, and the caller propagates the error. |
| [Rokio #9](https://github.com/KiwiPopLLC/rokio/pull/9) | Spawn before the runtime starts | Held. Both agents found −6. The reader could not interpret the prose, handle binding or nested match. |

We inspected examples from #5, #8, #12 and #41 while designing the grammar. We then [froze its code](https://github.com/trapperl/guarantee-lab/commit/be962db5b65401a123717ea2c49bb4c1fbeccb3a) before scoring and included #7 and #9 to check transfer. The [workflow](../../.github/workflows/rattle-portable.yml) checks for reader changes against that commit. The [extraction code](../extract.js) has no project identifiers or case-specific branches. The host still chose the questions, answer domains, source roles and [text ranges](topics.json). This is a small public development sample.

## What was automatic?

- **File discovery.** We ran [the scanner](../scan.js) across 16 pinned files in 19 file/role combinations. It proposed 153 candidate lines. Exactly **14 of 24** selected excerpts were recovered in full with matching readings. Only the loader question had all three excerpts recovered. The [recorded comparison](scan.json) measures recovery of selected lines. Other candidates were not labeled for precision.
- **Reading selected evidence.** The same parser classified **18 of 24** excerpts after the host supplied the ranges. Four more passages became readable when the host isolated the relevant documentation clause. A clause can be misleading out of context. Inspect the surrounding file before trusting a packet.
- **Challenges.** The [generator](../challenge.js) found 12 unique, replaceable literals in corroborated excerpts. It chose alternative values from the supplied format, then changed one literal at a time. All 12 came from the five readable questions. These results measure sensitivity on the supported grammar. They cannot estimate how often an arbitrary PR defect would be found.

Roles can be correlated. The network integration test in #5 acts as one client of `read_exact`. The loader client and assertion in #12 come from separate call sites in the same test file. The #8 callers translate a lower-level acquisition error. Whether a wrapper should pass through or translate a value depends on which interface is being specified.

## Two reviewers and four additional cases

One agent started from obligations and exceptions. The other traced the caller's data flow. They received [different prompts](../../v15/prompts.json), the questions and raw excerpts. They had no peer reports, independent readings or edit key. We froze their original replies before they read 16 modified packets in mixed order. The same sessions could remember earlier replies. They shared a workspace, so independence was procedural.

There are 48 [recorded findings](reviews.json) and 144 individual source readings. The host replayed the original answers against the modified evidence separately, reassigning packet IDs on copies so even a complete reviewer miss could be tested. Both actual reviews and that simulation blocked every generated contradiction. No upstream code was changed.

The [four additional examples](extra.json) probe cases a literal replacement alone misses.

| Copy | Change to the stalled write | Decision |
| --- | --- | --- |
| `m13` | Caller replaces the forwarded error with −5 | Conflict with −32. Check whether translation is intentional. |
| `m14` | Docs explicitly allow −32 or −11 | Uncertain despite the single test expectation |
| `m15` | Rename the forwarded binding | Still supports −32 |
| `m16` | Equivalent guarded match checks the same error | Both agents read −32. The reader withheld because guarded patterns are unsupported. |

## Reproduce

The [clean GitHub Actions run](https://github.com/trapperl/guarantee-lab/actions/runs/50466062350) verified the frozen reader, fetched the 16 [pinned source files](manifest.json) and reconstructed all eight originals. These are static evidence checks. The workflow does not compile or execute upstream projects.

Use Node 24 from the repository root. Offline replay uses frozen reviews and recorded full-file discovery results. Supplying a source directory recomputes discovery.

```sh
node v16/trial/replay.js --summary
node v16/trial/replay.js
node --test v16/*.test.js v16/trial/*.test.js
```

For source verification, use curl, an empty directory and network access.

```sh
inputs="$(mktemp -d)"
node v16/trial/inputs.js "$inputs"
node v16/trial/replay.js --sources "$inputs"
node v16/trial/replay.js --plan stall > "$inputs/plan.json"
node v16/packet.js "$inputs/plan.json" "$inputs/5/README.md" "$inputs/5/ext.rt" "$inputs/5/main.rt"
```

Export `--packet NAME`, `--pair NAME` or `--checks NAME` for `eof`, `stall`, `live`, `drain`, `block`, `help`, `lock`, `spawn` and `m1` through `m16`. `--plan` applies to originals only. The [agent guide](../README.md) covers using a new checkout.

Thanks to jasonminsookim and [KiwiPopLLC/rokio](https://github.com/KiwiPopLLC/rokio), 404khai and [Anthropic's Rattle and AnTT project](https://github.com/anthropics/rattle) for the public examples.
