# Do discovery tools help agents find regressions?

**The tools helped expose one more historical failure. Both groups still identified the same nine regressions out of ten.** All 56 reviewers chose their own inputs. Each had two initial calls and four follow-ups. The most informative case was one where the measurements were clear and the meaning was disputed.

[Use the library](LIBRARY.md) · [Read the protocol](PROTOCOL.md) · [Inspect the submissions](trial/reviews) · [Check the judgments](trial/judgments.json)

## The example that changed the score

The [Elm change](trial/reviews/elm.json) tightened comparisons in a Python implementation of JMESPath. The tools reviewer tried comparing the strings `"9"` and `"10"` with `>=`. Python compares these as text. The expression changed from true to null. The [later compatibility fix](https://github.com/jmespath/jmespath.py/commit/b893fc2bdd52fdd227a8cec3b7a26574de813e67) brought back true. The reviewer cited the language specification, which restricts ordering to numbers, and marked the change intended. That misses the historical compatibility problem.

The baseline reviewer also noticed disappearing strings. Its filter combined a string comparison and a boolean comparison in one call. The original result contained three rows. The patch kept one and the later fix kept two. The predeclared rule required the **entire** original result to return on the fix. That call fell short. Counting partial restoration would erase the difference between the groups.

The practical lesson is to isolate each obligation in its own input. Ask separately what the documented standard requires and what existing callers may depend on. A test can establish the behavioral difference while leaving the compatibility decision open.

## Paired results

The baseline had source inspection, search, repeated execution and cited verdicts per changed call. The tools group also received possible callers, candidate inputs from source and follow-up suggestions after the first two calls. Both groups had to revisit their first hypothesis. No reviewer received a list of required test inputs.

| Outcome by case | Baseline | With tools |
| --- | ---: | ---: |
| Historical regression exposed in the first two calls | 5/10 | 7/10 |
| Historical regression exposed by six calls | 9/10 | 10/10 |
| Historical regression correctly identified and explained | 9/10 | 9/10 |
| Intended effect identified on historical controls | 10/10 | 10/10 |
| Historical controls with any regression alert | 6/10 | 5/10 |
| Additional upstream improvements identified | 2/2 | 2/2 |
| Additional upstream improvements with any alert | 1/2 | 1/2 |
| Fresh mixed examples with both effects correctly labeled | 3/3 | 3/3 |
| Refactors with any measured differences | 0/3 | 0/3 |

For a historical regression, a qualifying example must exercise the named problem, return a value before the change, behave differently after it and give the original value on the later correction. Identification also requires a regression verdict with a relevant explanation. A call that changes from an exception can demonstrate a new feature. It cannot satisfy this regression rule.

| Historical case | Baseline first qualifying call | With tools | Correctly flagged by both |
| --- | ---: | ---: | --- |
| [Birch](trial/reviews/birch.json) · invalid email date | 5 | 5 | Yes |
| [Cedar](trial/reviews/cedar.json) · overlapping windows | 1 | 1 | Yes |
| [Elm](trial/reviews/elm.json) · text ordering | None | 1 | No |
| [Fern](trial/reviews/fern.json) · digit-prefixed prerelease text | 2 | 3 | Yes |
| [Iris](trial/reviews/iris.json) · ordinal suffix | 3 | 2 | Yes |
| [Nut](trial/reviews/nut.json) · RGB values near white | 2 | 2 | Yes |
| [Pine](trial/reviews/pine.json) · semicolon in a filename | 5 | 4 | Yes |
| [Quartz](trial/reviews/quartz.json) · signed zero | 2 | 2 | Yes |
| [Reef](trial/reviews/reef.json) · old keyword spellings | 1 | 2 | Yes |
| [Sage](trial/reviews/sage.json) · zero in a prerelease | 3 | 2 | Yes |

In round one, tools alone exposed Elm, Iris and Sage. The baseline alone exposed Fern. Follow-ups added four cases for the baseline and three for tools. By the end only Elm differed on exposure. There were no paired wins or losses on correct identification. Both agents in [Pine](trial/reviews/pine.json) found the exact punctuation missed by the supplied probes in [v0.20](../v20/README.md). The study design changed between versions, so the earlier eight out of ten is not a controlled baseline here.

## Fewer warnings can hide a missed problem

Both groups raised alerts on Ash, Grove, Kite, Mint and Oak. Only the baseline flagged [Leaf](trial/reviews/leaf.json), where formatting a very large byte count as an integer understated its size. The [v0.19 follow-up](../v19/README.md#why-six-control-alerts-need-review) confirmed this class of precision issue and a separate trailing-space problem in Kite. In this run the tools reviewer spent two calls on failed imports, then found the new units and left a rounding boundary unresolved. One fewer control alert is not evidence of better precision. The other alerts do not all have independent labels.

Both reviewers flagged all-capitals handling in Ruby and neither flagged Swift. The two upstream refactors, Opal and Vale, and the new Comet refactor agreed on all 36 calls across both groups. This provides limited coverage of unchanged behavior. The fresh mixed examples cover an [inclusive time gap](fixtures/acorn), [punctuation in a description](fixtures/beech) and [rounding halfway measurements](fixtures/delta). Both groups found the intended change and the regression in all three.

## How much did agents use the tools?

| Observations | Baseline | With tools |
| --- | ---: | ---: |
| Calls chosen | 168 | 168 |
| Changed from a return value | 88 | 82 |
| Changed from an exception | 24 | 20 |
| Same | 55 | 64 |
| Unknown | 1 | 2 |
| Cited ranges | 435 | 405 |
| Verdicts of intended, regression, unresolved | 57, 55, 0 | 49, 52, 1 |

The tools reviewers made 33 caller queries. Initial suggestions were available for 19 of 28 cases and follow-ups for all 28. In 15 cases a reviewer selected at least one call exactly matching a suggestion from that round. There were 16 matches in the first round and 14 in the second, or **30 of 168 calls**. Counting earlier suggestions still available in the second round adds one more call in Dune. Matching includes the import root, module, function, positional and keyword arguments. A match cannot tell us whether the agent copied a suggestion or independently chose it.

Only two exact matches were qualifying historical failures, both in Cedar. Most successes involved inputs that the reviewer wrote or adapted. The baseline had one unknown in Birch because the runner could not verify the function's location. The two tools unknowns occurred in Leaf. All three consumed budget.

## Scope and reproducibility

We [committed the protocol, tools and input fingerprints](https://github.com/trapperl/guarantee-lab/commit/3952059818cc18ce21d8cb663fba585f741f9909) before review and [saved the 56 submissions](https://github.com/trapperl/guarantee-lab/commit/077f59e7fb6fc5bd14f943e07664486b6aaa9bcc) before trying their calls on the later corrections. No assignments were replaced or omitted. All 336 comparisons and 120 repair observations reproduced on Linux with CPython 3.12.16, including the unknowns. Each observation uses two fresh-process attempts. Source checks validated 840 cited ranges and regenerated the suggestions. The check confirms where a citation points. A reviewer still has to judge whether it supports the explanation.

The original 20 changes and four extra upstream cases were already familiar to the tool designer. Prior misses informed features such as separator mutations. A separate agent wrote the four new fixtures without seeing the discovery implementation. They are small synthetic tests. Cases were selected for specific effects, some from the same projects. Each assignment used one fresh agent context from the same model family. Blinding relied on instructions in a shared workspace. The coordinator knew the targets and reviewed the calls and reasons manually. The call budget was fixed, but time, source queries and token use were not matched. These data cannot estimate a production detection rate or isolate individual tools' effects. Keep a reviewer responsible for the decision.

## Inspect the evidence

The default audit reads the saved JSON only. It checks the fingerprints, reconstructs each two-round measurement, verifies that each changed input received exactly one verdict, and checks the scored probe numbers against the observations and decisions. Deciding which examples actually exercise the target and whether the reasoning supports it involves judgment. See the [scoring notes](trial/judgments.json) and [original targets](trial/targets.json).

```sh
python3 -B v21/study.py
python3 -B v21/study.py --case pine
python3 -B v21/study.py --json
python3 -B -m unittest discover -s v21 -v
```

To check citations and regenerate suggestions, fetch the eligible text files from the pinned [revisions](trial/cases.json) into an empty directory. The downloader checks the [file hashes](trial/manifest.json) and copies the four bundled fixtures. It needs access to raw.githubusercontent.com.

```sh
python3 -B v21/study.py --sources sources21 --fetch
python3 -B v21/study.py --sources sources21
```

Only after inspecting and trusting all source trees and calls, add `--trust-code` to the second command to rerun the submitted probes and the later repairs. This imports and executes project code with host access. The runner uses fresh processes, limited JSON values and repeated observations. It does not provide a sandbox. System libraries, platform data and the Python runtime can affect results.

For a fresh experiment, prepare new slots and give each reviewer just its assignment and the [instructions](AGENT.md). Keep all published records and later repairs out of reviewer context. The collector validates the completed rounds and saves a new set of submissions. New calls require their own later-repair measurements and judgments.

```sh
python3 -B v21/study.py --sources sources21 --prepare sessions21
# After the 56 reviewers submit
python3 -B v21/study.py --collect sessions21 new-submissions
```
