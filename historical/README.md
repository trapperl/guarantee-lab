# Historical regression suite

Each case starts with a published fix and an upstream regression test. The suite asks whether the same independent policy rejects a small model of the old behavior and accepts a model of the repair.

**7 pairs reproduced across 6 projects.** Across 198,781 in-scope pairs of arguments, the old models disagreed with their policies on 76,435 inputs. The repaired models disagreed on zero. These counts describe deliberately chosen slices. They do not measure the rate of bugs in the original libraries or predict performance on unseen code.

## Run locally

From the repository root with Node.js 20 or later, use these commands. The default suite runs offline.

```sh
node historical/run.js
node historical/run.js date-overlap
node compare.js historical/date-overlap/policy.json historical/date-overlap/before.rt
node compare.js historical/date-overlap/policy.json historical/date-overlap/after.rt
```

The first two commands exit 0 when the checks match the expected outcomes. The third intentionally exits 1 and shows the first counterexample. The fourth exits 0. The suite exits 1 for a missed regression or an unexpected finding, and 2 for an unknown case name.

[Evidence and revision manifest](cases.json) · [Recorded results](results.json) · [JavaScript replay](js-results.json) · [Python cross-check](python-results.json)

Run `node --test historical/run.test.js compare.test.js tests/*.test.js` for all Node tests, including checks that intentionally give the runner a wrong expected count, a false example and a repaired body in place of a broken one.

## Cases

Each link in the first column opens the project's regression test at the revision that fixed the issue. Each link in the second column opens the upstream change. The examples show the two encoded inputs and their old and corrected outputs.

| Project and test | Local case and fix | In scope | Differences | Example |
|---|---|---:|---:|---|
| [d3/d3-array](https://github.com/d3/d3-array/blob/4e126a75c1c4fea42a047dc702fd973a7be661ef/test/bisector-test.js) | [d3-bisect](d3-bisect/) · [fix](https://github.com/d3/d3-array/commit/4e126a75c1c4fea42a047dc702fd973a7be661ef) | 512 | 7 | (3, 1) → 3 then 0 |
| [date-fns/date-fns](https://github.com/date-fns/date-fns/blob/9ac551ce5c4f87b298c75cc961f50f9019b3f38b/src/areIntervalsOverlapping/test.ts) | [date-overlap](date-overlap/) · [fix](https://github.com/date-fns/date-fns/commit/9ac551ce5c4f87b298c75cc961f50f9019b3f38b) | 34,048 | 10,640 | (120, 150) → 0 then 1 |
| [python/cpython](https://github.com/python/cpython/blob/442a894d1efb2664648cb05eae6fb8b54c810a6b/Lib/test/string_tests.py) | [empty-prefix](empty-prefix/) · [fix](https://github.com/python/cpython/commit/442a894d1efb2664648cb05eae6fb8b54c810a6b) | 65,536 | 32,640 | (1, 0) → 1 then 0 |
| [python-pillow/Pillow](https://github.com/python-pillow/Pillow/blob/2150f088edfa7e4c3ee071110024c7b965c31659/Tests/test_file_png.py) | [png-transparency](png-transparency/) · [fix](https://github.com/python-pillow/Pillow/commit/2150f088edfa7e4c3ee071110024c7b965c31659) | 258 | 1 | (1, 1) → 1 then 255 |
| [ramda/ramda](https://github.com/ramda/ramda/blob/f64d990d06110b1a33e37bc57ea475fd7a095977/test/swap.js) | [ramda-swap](ramda-swap/) · [fix](https://github.com/ramda/ramda/commit/f64d990d06110b1a33e37bc57ea475fd7a095977) | 65,025 | 255 | (1, 1) → 1 then 0 |
| [jashkenas/underscore](https://github.com/jashkenas/underscore/blob/eade422174c8eaf5f54af68f48bce701cf7674cc/test/arrays.js) | [underscore-index](underscore-index/) · [fix](https://github.com/jashkenas/underscore/commit/eade422174c8eaf5f54af68f48bce701cf7674cc) | 32,896 | 32,640 | (2, 1) → 1 then 2 |
| [python/cpython](https://github.com/python/cpython/blob/4234827e99eb73adbd387e15619cd6290f80f655/Lib/test/test_codecs.py) | [utf8-signature](utf8-signature/) · [fix](https://github.com/python/cpython/commit/4234827e99eb73adbd387e15619cd6290f80f655) | 506 | 252 | (7, 1) → 0 then 3 |

### What the numbers mean

- **D3.** Find the left insertion index of a numeric key among two or three boxes with values 1 through the list size. The comparator expects an object on the left and a number on the right. The old implementation called it with two numbers and returned the upper bound. In the upstream three-box example, the key 1 belongs at index 0.
- **date-fns.** Use minutes from the Unix epoch for the start of the first interval and the end of the second. The intervals are [start, 180] and [−30, end]. Touching endpoints do not overlap. Starts 34 through 166 give seven-digit millisecond timestamps that sort after 10,800,000 as text. In this slice the old code therefore tests whether end exceeds 180. The numeric ordering checks whether end exceeds start. The [reported inputs](https://github.com/date-fns/date-fns/issues/3614) encode as (120, 150). The model covers that sorting error with fixed outer endpoints.
- **CPython empty prefix.** The inputs are a nonnegative start and a normalized stop. Use an all-x string of length stop and the empty prefix. The old early return accepted an empty prefix even when start exceeded stop. One means true.
- **Pillow.** The first argument encodes the highest sample in a one-bit or eight-bit grayscale PNG, either 1 or 255. The second is a valid transparent sample. Read the transparency metadata on reload. White in a one-bit image must map to 255. Only (1, 1) distinguishes the versions.
- **Ramda.** Use an array of distinct elements of positive length. Swap index 0 with a positive index. One means that the resulting array changed. The former test let index equal to length through, changing the output even for a single-element array. Strings and negative indices are out of scope.
- **Underscore.** The arguments are the first NaN's absolute position and its offset relative to the start of a successful search. The search begins at absolute minus offset. Use ascending finite values followed by two NaNs. The old result was relative to the sliced array. The new result is absolute. Searches without a match are excluded.
- **CPython UTF-8.** Use a first complete chunk of 3–255 bytes and a 0/1 flag for the three-byte signature. The remaining bytes are ASCII. The output is the number of bytes stripped. The old check missed signatures when the chunk also contained payload. The upstream example has a signature and four letters. Split signatures are excluded.

## Controls and evidence

`before.rt` and `after.rt` share a contract. Their bodies model the corresponding revisions. The policy is a separate decision table in `policy.json`. The contracts and tables were written for this benchmark. The upstream libraries did not supply Rattle contracts.

The runner checks the domain, exact disagreement count, first differing input and encoded upstream example. It verifies both the contract and the separate policy at those inputs. Matching a count alone is insufficient.

A third file, `drift.rt`, deliberately rewrites the local contract to match the old body. The independent policy stays fixed. Each of these seven synthetic controls passes local checking alone and is blocked by comparison. They are excluded from the historical bug count.

### Original JavaScript and TypeScript functions

The optional replay uses pinned source files from the parent and fix commits. The recorded run used Node.js 24.24.0 and checked both revisions over **132,481** included pairs across four projects. Both models matched their corresponding source behavior everywhere in scope. The replay uses upstream functions with small local adapters, without building entire packages.

Run the following from a trusted checkout with Node.js 24 or later. The download command obtains 14 files from GitHub by commit, verifies the [pinned digests](source-hashes.json) and stores them outside the repository. The replay rechecks every digest before evaluating the selected source locally. Review the harness and upstream code before running it. The VM context is not a sandbox for untrusted code.

```sh
node historical/js_reference.js --download ../guarantee-reference-cache
node historical/js_reference.js --replay ../guarantee-reference-cache
```

The source cache used for the recorded run came from GitHub's contents API. The optional download command uses the raw GitHub URLs for the same bytes. A populated cache is sufficient for offline replay. No upstream source files are bundled.

- D3 runs the bisector and both comparison helpers in one context after linking their names.
- date-fns runs the interval function and its date conversion helper with types stripped. Timestamps are supplied as UTC strings.
- Ramda runs the internal array swap function, without the general dispatch and currying wrappers.
- Underscore loads the original JavaScript file and invokes its public index search.

### Corrected Python libraries

```sh
python3 -B historical/python_reference.py --require-pillow
```

This compares both local models to the installed corrected APIs for all **66,300** in-scope pairs. The recorded run used CPython 3.12.16 and Pillow 13.0.0. All repaired results matched. The checks cover string prefix handling, incremental decoding and an in-memory PNG round trip. Without the flag, a missing Pillow installation is reported as a skip. We inspected the earlier Python changes and tests but did not run historical Python builds.

### How to add a regression

1. Record a public fix, its immediate parent and an upstream test. Choose a small domain that retains the actual failing example.
2. Encode the intended behavior in a decision table. Document exclusions and how to translate the original arguments.
3. Add the two behavior models, their shared contract and a separate synthetic drift control. Derive the expected counts independently and record both the upstream example and the lexicographically first counterexample in `cases.json`.
4. Compare the reductions to the real functions where possible. State exactly which versions ran. Test that the suite fails if the broken input is accidentally replaced with the fix.
5. Run the historical suite and refresh the reports. Keep these cases separate from the [authored pilot](../benchmark.json).

Every check above uses the local two-byte interpreter. No native Rattle or AnTT proof was run.
