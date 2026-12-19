# Which stronger rules should we keep?

Two agents independently challenged **seven generated additions** on three real Rattle PRs. Both found valid replacements excluded by the same five. A sixth rule still allowed a caller-visible error. The seventh survived the checks and is available as a [one-line candidate patch](position.patch).

| Pinned target | Proposed addition | Result |
| --- | --- | --- |
| [Search demo](https://github.com/gabrielmanhaes/rattle/blob/501663297b884be856a76f06b524718ffaa94aa3/rattle/tools/follows/demo/linear/src/lib.rt#L34-L47) | First matching index | Excludes reverse search |
| Same search | Start of a run of matching keys | Excludes a correct middle-first search |
| [Broadcast channel](https://github.com/KiwiPopLLC/rokio/blob/41de5564675495ec352466afaf9b3974b3719398/src/sync/broadcast.rt#L40-L48) | Check only reads that do not wrap | Incomplete on wrapped reads |
| Same channel | Check both sides of the wrap | Candidate for review |
| [Build diagnostics](https://github.com/anthropics/rattle/blob/679e8d94b6f693d2bf95bf0aa2a269dcab24c34a/rattle/compiler/cli/src/render.rt#L47-L54) | Fixed object field order | Excludes a sorted-key encoder |
| Same diagnostics | Literal slashes only | Excludes equivalent escaped paths |
| Same diagnostics | Long escapes for backspace and form feed | Excludes standard short escapes |

No upstream change was made. The experiment concerns alternative specifications of the selected functions. The outcomes do not imply a defect in any original PR.

## What counted as a good implementation?

**Search.** [gabrielmanhaes/rattle #1](https://github.com/gabrielmanhaes/rattle/pull/1) is a proposal on a community fork. Its linear demo promises *a* matching position, including on unsorted inputs. We retained that freedom. The generator used the [v0.12 experiment](../../v12/trial/README.md) in which the next matching neighbor changed 75 of 366 answers and still proved. Both new rules exclude that variant on all 75 differences. Rattle proved both rules on the original linear search. The reviewers showed why a proof about the original cannot justify either restriction.

One reviewer tried `[47, 47]` with key 47 and a reverse scan. The other tried `[4294967295, 0, 7, 4294967295]` with the maximum key. Both results point to a genuine match. Neither result is the first position.

**Ring.** [KiwiPopLLC/rokio #13](https://github.com/KiwiPopLLC/rokio/pull/13) gives `position` a bounds guarantee. The [consumer](https://github.com/KiwiPopLLC/rokio/blob/41de5564675495ec352466afaf9b3974b3719398/src/sync/broadcast.rt#L130-L147) reads a slot and decrements the unread count. For this trial we interpret the intended order as oldest unread first. This is an explicit assumption drawn from the caller.

A replacement returning the next write position always proved the bounds guarantee. It can skip an unread message. When `next = 0`, `unread = 1` and `capacity = 2`, slot 1 is required. A rule covering non-wrapping reads alone still admits slot 0. The complete generated postcondition is

```rust
ensures gl_cyclic { (unread ≤ next → result + unread ≡ next) × (next < unread → result + unread ≡ next + capacity) }
```

Rattle proved this on both the original and an algebraically different implementation. The deliberately wrong cursor replacement left an open goal. A separate backwards walk checked 1,552 input and output pairs over the 204 legal inputs for capacities 1 through 8 and one additional capacity-256 case. The full rule preserved all expected slots and excluded every incorrect one in that set. The partial rule still admitted 885 incorrect pairs.

**Diagnostics.** [anthropics/rattle #108](https://github.com/anthropics/rattle/pull/108) describes [versioned JSON diagnostics](https://github.com/anthropics/rattle/blob/679e8d94b6f693d2bf95bf0aa2a269dcab24c34a/rattle/README.md). Our independent policy preserves the decoded build-error object and exact message. We assumed consumers parse JSON and have no byte-for-byte requirement. Field order, escaped slashes and equivalent control-character encodings are legitimate choices under that policy. A client that signs or compares raw bytes would need a separately justified requirement.

We extracted `json_build_error` and `json_string` unchanged, then ran the original and four edited copies on 16 messages. All 80 results matched byte for byte across Rattle's Rust dialect and rustc for each corresponding implementation and call. Three alternate encoders preserved the data. The negative control dropped path separators on three calls and failed the original semantic check, so it could not justify a new rule. The style checks here are executable JavaScript postconditions. The PR provides no native proof of these output properties.

## How we challenged the proposals

1. The host pinned public sources, selected a policy family and documented the caller interpretation. The generator instantiated predicates, discarded clauses contradicted by the original and retained clauses that eliminated at least one previously acceptable observed alternative. [Plans and discriminating inputs](plans.json) record the result. This is a finite template search on public examples. The cases informed the templates.
2. Two fresh sessions received different [review prompts](../prompts.json), the same frozen rules and their requirements. The sessions were instructed to read only their own brief. Neither saw the measured alternatives, the other reply or the coordinator's results. These were separate contexts sharing a filesystem. No claim of different underlying models or enforced process isolation is made.
3. The [two sets of findings](reviews.json) contain a strategy and a specific input and output for each rule. The host checked all 14 answers and ran [local transcriptions](replacements.js) of the proposed algorithms on the baseline calls and each reviewer's extra case. All 2,386 strategy calls met the old and intended policies. These are finite evaluations of the recorded strategies. They do not certify arbitrary implementations or establish general success rates.
4. The [independent check](../review.js) exercised old-permitted alternatives even after agreement. It looked for both good answers excluded and wrong answers still allowed. A surviving amendment remains advisory.

## Reproduce and inspect

```sh
node v13/trial/replay.js --summary
node v13/trial/replay.js
```

The default replay checks [pinned evidence](pins.json) offline and redoes the local assessment. To reconstruct the exact native source packets and emitted clauses with Node 24 and curl, use a fresh directory.

```sh
packets="$(mktemp -d)"
node v13/trial/files.js "$packets" proof
node v13/trial/files.js "$packets" json
node v13/trial/replay.js --sources "$packets"
```

Source verification checks the pinned upstream files, every amended source hash, every proof compilation input, the ring harness, the five encoder source hashes and the messages. The replay does not invoke a compiler. Keep the trusted revision and its evidence pins outside any untrusted change.

- [Native proof run](https://github.com/trapperl/guarantee-lab/actions/runs/50461116436) and [15 proof records](proofs.json). The full linear demo included its original AnTT files. The extracted private ring helper used the default automatic tactic. Eleven targets proved. Four intentionally incompatible combinations left named goals open. Concrete counterexamples establish the differences independently of proof search. The private helper's extra clauses do not change the public interface artifact. The source hashes and build outcomes distinguish those checks.
- [Diagnostic runtime run](https://github.com/trapperl/guarantee-lab/actions/runs/50461126787) and [output vectors](diagnostics.json). The [combined repeat](https://github.com/trapperl/guarantee-lab/actions/runs/50461618389) reproduced all five vectors and checked [612 ring calls](runtime.json) against both compilers. The ring replay independently reconstructs the complete vector and compares its digest. The executable ring copies retain the function bodies and omit the Rattle annotations.
- The [proof workflow](../../.github/workflows/rattle-strengthen.yml) and [runtime workflow](../../.github/workflows/rattle-strengthen-json.yml) use disposable, unprivileged runners with selected inputs and the [hash-checked community compiler](../../v08/upstream.json). We did not build the complete upstream projects or execute their CI scripts.

Credit to [gabrielmanhaes](https://github.com/gabrielmanhaes) for the `tools/follows` proposal, [jasonminsookim](https://github.com/jasonminsookim) and [KiwiPopLLC](https://github.com/KiwiPopLLC/rokio) for the broadcast example, and [shutu-hub](https://github.com/shutu-hub) for the JSON diagnostics PR. Thanks to [Anthropic and Rattle contributors](https://github.com/anthropics/rattle) for Rattle, AnTT and the search example, [aarondcarr](https://github.com/aarondcarr/rattle-automata) for the compiler build and [Decryptu](https://github.com/Decryptu/rattle-prebuilt) for the independent checksum.
