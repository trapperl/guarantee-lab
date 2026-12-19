# When should an agent withhold a requirement?

Two agents independently caught all three contradictions introduced into copies of public Rattle PR evidence. The decision procedure withheld each disputed requirement and left the other decision for each PR unchanged. On the original material it supported **five of six** answers and held back one answer that looks well supported.

## What changed

We selected one scenario and two observable questions per PR. The edits below exist only in local copies. They demonstrate the decision procedure and imply no defect in the upstream projects.

| Public pull request | Synthetic change | Conflicting readings | Other decision |
| --- | --- | --- | --- |
| [KiwiPopLLC/rokio #13](https://github.com/KiwiPopLLC/rokio/pull/13) by jasonminsookim | R changed the docs from oldest to newest retained value | Docs imply 99 on the next read. The test expects 97. | Skip count still withheld |
| [hoklims/archtuner #2](https://github.com/hoklims/archtuner/pull/2) by hoklims | P removed the Pareto exception from a test's expected result | The test prunes a cheaper leaf with gain −1 against incumbent 0. The docs and integration caller require keeping it. | With Pareto off and gain tied at 0, keep the branch |
| [anthropics/rattle #91](https://github.com/anthropics/rattle/pull/91) by shutu-hub | I passed the length twice to the diagnostic formatter | The second call prints 2. The documented index and expected message give 18446744073709551615 on a 64-bit target. | Length stays 2 |

**Where the system was too cautious.** A slow receiver misses 97 sends when a three-slot ring receives values 0 through 99. Both agents derived 97 from the docs and test. The caller forwards `Lagged(n)`. One agent recorded silence for that caller, the other recorded uncertainty. The conservative rule withheld the count as `ambiguous`. The evidence suggests that a future version should distinguish forwarding an unknown value from evidence that several outcomes are allowed.

**Other controls.** E swapped the two operands of a Boolean OR in the pruning test. Both decisions survived. S replaced the exact resume rule with “resets the lag state.” The test still reports 97. Both agents flagged the missing choice of oldest versus newest, and the system withheld the resume requirement.

## How we ran it

The host selected the [questions and line ranges](topics.json) and supplied the same [source excerpts](originals.json) to two separate agent sessions with [different prompts](../prompts.json). One began with obligations and exceptions. The other traced caller behavior. Each inferred a requirement and a limitation, then recorded what each source family established. The agents saw no peer response, answer key or edit instructions.

We froze both sets of original replies before giving the same two sessions five altered packets in the order I, S, P, E, R. That makes **32 findings** across eight snapshots. Each agent could remember its own first pass. The agents shared a workspace and did not have independently attested isolation. These are hand-selected public cases, so a score here does not estimate performance on new projects.

[Independent checks](controls.js) interpret the relevant phrases, test expressions and call arguments for these scenarios. They receive the packet without the reviews or edit list. They are small, manually written readers that can share mistaken assumptions with the agents. The pruning caller comes from an integration test that exercises the public search API. Its role differs from the scalar assertion used as the test, though the two sources may be correlated.

We also **simulated both agents missing the same change**. For each contradiction the replay copied the original answers, reassigned their packet ID to the edited snapshot and reran the decision procedure. Neither copied report identified the conflict. The independent checks still blocked all three. The simulation measures this safeguard separately from [the agents' actual replies](reviews.json).

## Check observed behavior

[The GitHub Actions run](https://github.com/trapperl/guarantee-lab/actions/runs/50462910574) compiled the [extracted examples](native.js) with Rattle in its Rust dialect and with rustc. The outputs matched byte for byte. [The recorded output](native.json) includes the program digest, output digests, source commit and job ID.

- The original ring position function selected 97 in a filled three-slot buffer. The harness did not run the complete asynchronous receiver.
- The pruning function disagreed with 0 of 150 original expectations, 20 of 150 edited expectations and 0 of 150 reordered expectations. We counted mismatches in place of stopping on the first failed assertion.
- A small wrapper ran the original decimal formatter and the two call sequences without triggering a panic. The printed index changed from 18446744073709551615 to 2.

The runner used extracted functions with proof annotations omitted and `proved=False`. These are bounded executions. No proof of implementation correctness or of intended behavior follows from them.

## Reproduce the trial

Use Node 24 from the repository root. Replay runs offline, checks the [pins](pins.json), recomputes the decisions using frozen reviews and verifies the recorded observations. The full JSON includes every cited reading and witness. A successful replay can contain withheld answers.

```sh
node v14/trial/replay.js --summary
node v14/trial/replay.js
node --test v14/*.test.js v14/trial/*.test.js
```

Use `--packet NAME`, `--pair NAME` or `--checks NAME` to export individual records. The original names are `ring`, `prune` and `panic`. [edits.json](edits.json) defines R, P, I, E and S. The [CLI example](../README.md) shows how a host can inspect a single decision.

To compare excerpts and the harness against full Git sources, use an empty directory and curl with network access. The loader verifies ten files at the [pinned PR heads](manifest.json) without executing the downloaded code.

```sh
packets="$(mktemp -d)"
node v14/trial/inputs.js "$packets"
node v14/trial/replay.js --sources "$packets"
```

The PR description for #91 can change independently of Git. The loader uses its archived excerpt unless the full description is supplied as `panic/description.txt` under the source directory, in which case it also verifies that file's digest. The [workflow](../../.github/workflows/rattle-inference.yml) runs the native comparison separately.

## Credits

Thanks to the three PR authors and their projects for the public examples, and to Anthropic for [Rattle and AnTT](https://github.com/anthropics/rattle). The disposable runner used the hash-checked community compiler from [aarondcarr/rattle-automata](https://github.com/aarondcarr/rattle-automata) with a matching checksum published by [Decryptu/rattle-prebuilt](https://github.com/Decryptu/rattle-prebuilt). See [the compiler pins](../../v08/upstream.json).
