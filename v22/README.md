# Can a change meet its goal and still break a caller?

**Yes. Both groups of reviewers identified all three examples where that happened.** Giving reviewers a focused set of evidence led to one additional historical regression being flagged in this run. The groups tied on all twelve new cases, and both missed the compatibility problem that motivated the study.

[Use the library](LIBRARY.md) · [Read the protocol](PROTOCOL.md) · [Inspect all submissions](trial/reviews) · [See the targets](trial/targets.json)

## Three examples where the answer is yes

We asked reviewers to assess a single measured input for each change. These three changes meet their stated goals but alter what a separate caller does. After scoring, we **executed those downstream functions** in [three integration tests](test_study.py) to check the reported impact.

| Example | Requested change | What the existing caller does now |
| --- | --- | --- |
| [Maintenance desk](fixtures/alder) | Sort equally urgent requests by room number | The only technician gets ticket M32 ahead of the earlier M31. |
| [Festival](fixtures/frost) | Alphabetize the list of acts | The stage sheet names Harbour Trio as the headliner in place of The Terns. |
| [Depot](fixtures/kelp) | Sort crates by tag within each stop | The printed slip directs staff to crate AX4 for paperwork kept in PX9. |

All 58 existing test executions in the twelve fixtures passed across the two revisions. In the festival example, the old test covers a lineup that was already alphabetical. The [caller](fixtures/frost/before/stages.py) takes the first name in the billing to determine the headliner. Both agents cited this use even though the function's documentation makes no promise about ordering.

## What we compared

We fixed the input and observations so test selection could not account for a difference. Both groups got the same [instructions](AGENT.md), source brief, literal search, caller lookup, line inspection and three questions. What do the written rules say? Does the new result serve the requested change? Does a supported caller lose a guarantee? The tools group was also offered a ranked selection of examples, callers, documents, definitions and edits through `contracts()`.

This comparison measures the extra evidence search on top of the same structured review. Both groups received the new questions. The study cannot tell us how much the questions themselves helped.

| Predeclared outcome | Baseline | With evidence search |
| --- | ---: | ---: |
| **Both goal and compatibility matched on new cases** | **12/12** | **12/12** |
| Goal matched on new cases | 12/12 | 12/12 |
| Compatibility matched on new cases | 12/12 | 12/12 |
| Aligned change and break both recorded on the same input | 3/3 | 3/3 |
| Historical regression flagged as a break | 7/10 | 8/10 |
| Historical improvement labeled aligned | 10/10 | 10/10 |

The twelve [original cases](fixtures) came from three independent fixture authors. Each contributed one aligned break, one break contrary to the requested change, one deliberately excluded input and one case with insufficient evidence of prior reliance. For example, replacing “Room 7” with “Room 07” in [Bay](trial/reviews/bay.json) meets the new format. The old directory uses only two-digit numbers. Both agents left compatibility unclear. Correctly expressing uncertainty was part of the score.

### The disagreements

- **[Quartz](trial/reviews/quartz.json)** was the only historical target gained with search. The old parser read `x = -0` as zero. The change raised `IndexError`. The tools reviewer traced a public loader to the parser and cited previous handling of the sign. The baseline reviewer found no example establishing reliance on signed zero and chose unclear. The later repair restored the original return. Neither group had access to the repair in its review interface.
- **[Ash](trial/reviews/ash.json)** was the other compatibility disagreement. Both reviewers recognized the intended field projection after a slice. The baseline inferred a break from earlier rules for arrays. The tools reviewer found no prior guarantee for that combination and chose unclear. There is no independent compatibility label for this control.
- **[Elm](trial/reviews/elm.json)** still exposed the gap between specifications and history. Both reviewers cited a numeric-only ordering rule. Both judged the loss of string ordering aligned with the goal and recorded no supported break. The [later upstream repair](https://github.com/jmespath/jmespath.py/commit/b893fc2bdd52fdd227a8cec3b7a26574de813e67) restored the old Python result. The search retrieved the rule, but the two snapshots could not establish the extent of external reliance.
- **[Iris](trial/reviews/iris.json)** changed “1st Place” to “1St Place”. Both reviewers left compatibility unclear because the old tests did not specify ordinal casing. That triggered review but earned no historical hit. The later fix restored the lowercase suffix.

On the ten historical bugs, the baseline recorded seven breaks, two unclear and one no-break judgment. Search recorded eight, one and one respectively. On the ten intentional changes the baseline raised four compatibility alerts and search raised three, plus one unclear judgment. Both groups flagged Leaf, Mint and Oak. The control labels describe intent only. They cannot establish a false-alarm rate.

### What the records establish

The paired reviewers agreed on 32 of 32 goals and 30 of 32 compatibility labels. They agreed on 30 documentation labels. The disagreements about written support were Fern and Mint. Agreement does not establish accuracy.

| Written requirements | Baseline | With search |
| --- | ---: | ---: |
| Favor the old result | 7 | 8 |
| Favor the new result | 6 | 5 |
| Conflict | 2 | 3 |
| Silent on the measured behavior | 17 | 16 |

We checked 542 cited ranges against the source trees. A valid range can still be irrelevant. We scored the submitted labels against the original targets without changing scores based on the explanations. Individual records include the explanations, references, fingerprints and successful inspection commands. The baseline logged 336 additional source queries and the search group 306. These counts exclude the initial brief and submission. They do not measure time or token cost.

## Limitations

The new cases are small and explicitly constructed. The 20 historical examples come from the prior study and are clustered by project. The benchmark supplies known changed inputs. It says little about finding those inputs unaided, unobserved behavior or the false-positive rate in a typical repository. The v0.21 reviewers chose their own inputs under a different scoring rule. Comparing the two versions' raw detection counts would be misleading.

We used one fresh agent context per slot from the same model family, without repeated samples or randomized allocation. All 64 submitted. Reviewers were separated by instructions in a shared workspace. The coordinator knew the answers. We regenerated the evidence offered to each tools reviewer. A matching digest cannot establish which parts of a long brief an agent actually saw or used. The single historical gain could reflect reviewer variation. These findings support a reviewer checking concrete evidence. They do not justify automatic approval.

## Reproduce the results

We [froze the tools, reviewer instructions and input fingerprints](https://github.com/trapperl/guarantee-lab/commit/11fbd8a297817f46e5a0af3177b46b6045a80a76) before review and [committed the 64 responses](https://github.com/trapperl/guarantee-lab/commit/2ccc0c18552a67800835ca209689c7b952d18a76) before scoring. The [case list](trial/cases.json) identifies upstream commits. The [targets](trial/targets.json) pair each measured call with its reference labels and rationale. A null target means that axis is unscored. All 32 before/after pairs and 10 historical corrections reproduced on CPython 3.12.16 on Linux with two fresh process attempts per observation.

For an offline audit, run these commands from the repository root. The study script checks digests, packet structure, labels, the exact restoration rule and score totals without running upstream code. The test suite also exercises small bundled examples.

```sh
python3 -B v22/study.py
python3 -B v22/study.py --case quartz
python3 -B v22/study.py --json
python3 -B -m unittest discover -s v22 -v
```

For a source audit, fetch the [pinned files](trial/manifest.json) into an empty directory. The downloader needs access to raw.githubusercontent.com. The second command verifies source identity, evidence ranges, assessment fingerprints and generated leads.

```sh
python3 -B v22/study.py --fetch sources22
python3 -B v22/study.py --sources sources22
```

Only after inspecting and trusting the snapshots and calls, add `--trust-code` to the second command to execute the projects and corrections. Fresh processes and timeouts do not provide a sandbox. The runtime and system libraries are outside the source manifest.

For fresh reviews use new directories. Give each slot to a separate reviewer in a clean context. Keep published records, targets and later corrections out of the review interface. The original instruction was “Only slot SLOT. Follow guarantee-lab/v22/AGENT.md now. Inspect, decide and submit via its CLI. No progress messages. Finish with slot and submission status only.” Substitute the slot name, for example `alder-base` or `alder-tools`. The collector marks missing responses, so wait for all intended submissions before collecting.

```sh
python3 -B v22/study.py --sources sources22 --prepare sessions22
# Run the reviews following AGENT.md
python3 -B v22/study.py --collect sessions22 new-reviews
python3 -B v22/study.py --reviews new-reviews --sources sources22
```
