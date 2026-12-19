# Two Rattle models and two public regressions

[Recorded results](results.json) · [Run the preview](../README.md) · [First drafts](drafts.json) · [Peer checks](reviews.json)

## What happened when the agents agreed

Two separate AI sessions received the same interval requirement and the same goal of producing a correct implementation. One started from the rule and [split the cases by endpoint order](rule.rt). The other started from scheduling examples and [split by mode](../overlap/src/lib.rt). Each submitted 16 examples before seeing the other's work.

Both initially guessed the same incorrect delimiter after a clause label. Both flagged their uncertainty. After a syntax clarification, each revised its own source to use braces. The host recorded the two revised files and initial examples by digest before the peer review. The agents then provided 17 and 16 checks, covering **31 distinct new inputs** between them. In the records, `null` means excluded. Neither reviewer reported a remaining concern. Separate sessions of one model can share mistakes. The stored digests detect drift during replay, while anyone editing the whole repository can also replace the records.

The preview checked both sources against each other and against a third version generated from [controlled English](../examples/overlap/rules.txt). All three agree on scope and the return value for every modeled input. This exercise tests the review process. It supplies no independent evidence that the starting requirement was correct.

Three deliberate changes to the Rattle examples test what a reviewer could miss.

| Change | Standalone result | Compared to the frozen rule |
| --- | --- | --- |
| Remove the promise for touching in strict mode | Review | 5,657,856 inputs allow 255 extra answers each |
| Count touching as overlap in both modes | Block | 5,657,856 wrong answers |
| Also rewrite the promises to agree with that error | Match | 5,657,856 wrong answers |

The tie count has a direct check. With one interval ending where the other starts, the three ordered endpoint values have `C(258,3)` choices. Count both orientations and subtract the 256 times all endpoints coincide. Only strict mode is affected.

## What happened on the historical source

These are **two known public defects** previously used in the project. The new models vary all four interval endpoints plus mode, or the list length plus both indices. Each revision sees the same grid. The expected value comes from interpreting the corresponding Rattle implementation. The historical functions execute in Node.

| Function | Calls per revision | Disagreements before | Disagreements after |
| --- | ---: | ---: | ---: |
| date-fns, strict overlap | 6,084 | 1,869 | 0 |
| date-fns, inclusive overlap | 6,084 | 2,169 | 0 |
| Ramda, swap on arrays | 12,167 | 506 | 0 |
| **Total** | **24,335** | **4,544** | **0** |

**date-fns.** [Before](https://github.com/date-fns/date-fns/blob/a49902e17c89f84642c30e52bc8d67d56dbe6afe/src/areIntervalsOverlapping/index.ts#L74-L78) · [Repair](https://github.com/date-fns/date-fns/commit/9ac551ce5c4f87b298c75cc961f50f9019b3f38b) · [Adapter](date.js)

Intervals from minute 0 to 9 and minute 1 to 9 overlap. The old function said false. It used the default string sort on numeric times at lines 74 and 78. The fix uses numeric order. The adapter strips TypeScript types and links the historical function with its own `toDate`. It converts 12 minute offsets from the Unix epoch to ISO timestamps, then combines all 78 ordered intervals with each other in both modes. Reversed endpoints, invalid dates and other representations are outside the replay. The deliberate Rattle tie error above has a different cause.

**Ramda.** [Before](https://github.com/ramda/ramda/blob/5c8f6e6baab263685df807a94ce9ffbce9df1404/source/swap.js#L30-L31) · [Repair](https://github.com/ramda/ramda/commit/f64d990d06110b1a33e37bc57ea475fd7a095977) · [Adapter](swap.js)

Swapping indices 0 and 1 in a list with one element must leave it unchanged. The old bounds checks at lines 30 and 31 allowed an index equal to the list length. The adapter extracts the original `swapList` helper and varies three arguments independently over 23 values. The model checks whether a list of distinct items changed. It makes no claim about negative indices, duplicate values, the exact permutation or other Ramda dispatch paths.

The grids give evidence for these revisions and observations only. The larger exact counts in the preview describe the bounded Rattle models. No blind cases enter this trial.

## Reproduce

With Node 24, run from the repository root. The default command rechecks the stored drafts, peer examples, generated references and deliberate errors without network access.

```sh
node v07/trial/run.js
```

For the historical run, use a fresh cache directory outside the repository or reuse a verified one. The first command fetches the public snapshots in the [existing source manifest](../../historical/source-hashes.json). The replay uses six files and verifies their digests before running each pair. Use trusted sources only. Node's VM supplies the module context and provides no security boundary.

```sh
export GUARANTEE_PUBLIC_CACHE="$PWD/../guarantee-public-cache"
node historical/js_reference.js --download "$GUARANTEE_PUBLIC_CACHE"
node v07/trial/run.js "$GUARANTEE_PUBLIC_CACHE"
node --test v07/*.test.js v07/trial/*.test.js
```

The test compares the complete report with [results.json](results.json). A TypeScript stripping warning may appear on stderr.
