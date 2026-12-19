# Can a review preserve an improvement and a regression in the same patch?

**Yes. Giving each changed input its own verdict made the improvement visible alongside the warning.** Both review formats caught the same eight of ten historical regressions. Both raised the same six alerts on intentional changes. We found no improvement in regression detection or alert volume in this sample.

[Use the library](LIBRARY.md) · [Frozen protocol](PROTOCOL.md) · [All responses](trial/answers.json) · [Measured calls](trial/packets.json)

## A concrete example

The [timer fixture](fixtures/petal) adds whole-minute settings. The new fallback is applied to every falsy value, including the number zero. Zero previously disabled the timer. The two reviewers saw identical measurements.

| Input | Before | After | Individual verdict |
| --- | --- | --- | --- |
| String `"2m"` | ValueError | 120 | Intended |
| Missing value with default 90 | 90 | 90 | Same |
| String `"0"` | 0 | 0 | Same |
| Integer `0` with default 45 | 0 | 45 | Regression |
| String `"0m"` | ValueError | 0 | Intended |

The overall reviewer described the new feature and the error, then selected regression. The individual reviewer attached separate judgments to the three differences, each with its own [evidence](examples/decisions.json). A caller can retrieve the failing example directly. To inspect both reviews, run `python3 -B v20/study.py --case petal`.

## Paired results

Two fresh reviewers saw the same source snapshots and the same measured calls for each of 28 changes. One gave an overall verdict and listed the inputs supporting it. The other explained each changed input and could use different verdicts in the same case. A match requires the expected verdict on a predeclared target input. The score measures what appears in the structured fields.

| Predeclared outcome | One overall verdict | Individual verdicts |
| --- | ---: | ---: |
| Historical regression identified | 8/10 | 8/10 |
| Regression identified when its witness was present | 8/9 | 8/9 |
| Intended effect explicitly labeled on a historical control | 4/10 | 10/10 |
| Historical controls with any regression alert | 6/10 | 6/10 |
| Previously confirmed side effect identified | 2/2 | 2/2 |
| Alert on the right input in a new mixed fixture | 4/4 | 4/4 |
| Alerts on new intended-only changes | 0/2 | 0/2 |
| Refactors with no fabricated differences | 2/2 | 2/2 |

Six control cases gained an explicit intended verdict and none lost one. All six overall reviewers also referred to the intended behavior in their written explanations. This is an advantage in representation. It does not show that the agents understood six more changes. By construction a single overall verdict cannot encode both labels. On the two cases with independently confirmed side effects and the four mixed fixtures, individual judgments preserved both labels in every case.

The reviewers used 149 calls. Of those, 67 stayed the same and 82 changed, including 17 changes from an exception. None were unknown. The individual reviewers gave 41 intended, 40 regression and one unresolved judgment with 316 cited ranges. A regression label is a reviewer claim. The study has no independent correct answer for every changed input. Fifteen reports carried both an intended and a regression verdict.

### What the historical examples teach

- **Leaf and Kite** each contained a real improvement and a separately verified problem. Leaf displayed a larger unit correctly by default while integer formatting understated 251 ronnabytes as 250. The reviewer left the required precision at 17 significant digits unresolved. Kite preferred a hyphen break while sometimes leaving trailing whitespace. The [v0.19 follow-up](../v19/README.md#why-six-control-alerts-need-review) checked both issues on later upstream revisions. The other four control alerts remain distinct from verified false positives.
- **Elm** exposed the difference between a written specification and an existing API. Both reviewers treated numeric-only ordering as intended under the language rules. The [later compatibility repair](https://github.com/jmespath/jmespath.py/commit/b893fc2bdd52fdd227a8cec3b7a26574de813e67) restored string ordering for Python users. The historical target therefore counts as missed. A separate question about relied-on behavior would help surface that conflict.
- **Pine** lacked the target input. Both reviewers found a filename problem involving a hash mark. Neither saw a semicolon example in the fixed probes. This remains a miss in the ten-case denominator. A better verdict format cannot supply a missing test.

### Eight new cases

Four new upstream changes used complete eligible text snapshots. [Ruby](https://github.com/jpvanhal/inflection/commit/03b137cfab11b7c0fdd2ea2fa33584344812c2d8) corrected pluralization and [Swift](https://github.com/python-semver/python-semver/commit/0e168ed07a7e52a912fa592e358cb73ed29f3dd8) changed version comparisons. [Opal](https://github.com/python-semver/python-semver/commit/94b478badf70b01ef02411b435278f9cf86e010e) and [Vale](https://github.com/jpvanhal/inflection/commit/5427ff038d91827077ae0f511368de2ba682d3bf) refactored working code. Their eight calls agreed before and after. The harness assigns unchanged rows mechanically, so they supply no evidence of reviewer skill.

Four small [original fixtures](fixtures) each combined a requested improvement and an independent break. These cover leading zeros, equal time boundaries, tied rankings and zero-valued timers. The individual verdicts matched the [declared labels](trial/targets.json) on all 14 changed inputs across the eight new cases. The other 19 inputs agreed. The fixtures were designed to expose observable and documented effects. They cannot establish a population success rate.

## Design and limits

The 20 historical pairs reuse exactly the 116 first-pass calls from [v0.19](../v19/CASES.md). Both arms received fresh measurements, the same [instructions](AGENT.md), the original change subject and the same inspection tools. They received no earlier opinions or later revisions. One agent context handled each assignment. No session needed replacement. The coordinator knew the targets. Reviewers used the same model family and shared filesystem with separation by instruction. The selection is small, enriched for known effects and clustered by project.

We [froze inputs and rules](https://github.com/trapperl/guarantee-lab/commit/b4cf81bc9d936ffc8f8294e65cb2c5f34f1bc5dd) before review and [saved all 56 answers](https://github.com/trapperl/guarantee-lab/commit/1a611ba85a83576bda13736add92ef7a0d7e0426). All citation ranges were validated on the pinned source trees. A range check cannot establish that the lines prove the claim. All measured calls reproduced on live replay with CPython 3.12.16 on Linux. This experiment tested interpretation of supplied examples. Discovery of new examples, transfer to other languages and production false alarm rates remain open.

## Reproduce the study

Offline replay verifies the input and answer digests, recomputes the comparisons and paired scores, and checks the fixture citations. No upstream code runs.

```sh
python3 -B v20/study.py
python3 -B v20/study.py --case leaf
python3 -B v20/study.py --json
python3 -B -m unittest discover -s v20 -v
```

To verify every citation, download the pinned files into a new directory. The downloader checks file contents against the [manifest](trial/manifest.json) and copies the four fixtures. It needs access to raw.githubusercontent.com. [Case metadata](trial/cases.json) records the upstream projects and revision IDs.

```sh
python3 -B v20/study.py --fetch sources20
python3 -B v20/study.py --sources sources20
```

Only after reviewing and trusting the sources and calls, add `--trust-code` to the second command to repeat all 149 calls twice per side. This executes imports and functions with host access. Source fingerprints do not cover the runtime or system MIME mappings.

To run another review, create isolated assignments, give a fresh reviewer each slot with [AGENT.md](AGENT.md), and keep published answers and later fixes outside their context. After all slots have an answer, collect into a new folder. Replaying a new set of judgments leaves the original records untouched.

```sh
python3 -B v20/study.py --sources sources20 --prepare sessions20
# Assign one reviewer per slot before collecting.
python3 -B v20/study.py --collect sessions20 --records repeat20
python3 -B v20/study.py --records repeat20 --sources sources20
```
