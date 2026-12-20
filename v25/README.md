# Does Guarantee Lab help an agent find more affected callers?

**Both groups found all 59 known caller changes.** They tied on every one of the 20 cases. With ordinary tools already at 100% on this sample, the study could not show an improvement in discovery.

The useful difference was visible during review. With Guarantee Lab, reviewers recorded a runtime trace linking every reported caller to the specific arguments they had tested in the changed function. Reviewers with ordinary tools supplied equally good input pairs. We confirmed those links afterward by tracing both groups' submissions independently.

[Design](PROTOCOL.md) · [Reviewer instructions](AGENT.md) · [Cases](trial/cases.json) · [All 40 submissions](trial/reviews) · [Replay evidence](trial/replays) · [Scoring code](scoring.py)

## A longer name makes a shorter page header

In [Iris](fixtures/iris), a publisher starts keeping both initials of a hyphenated name. The change is easy to see in the [formatting function](fixtures/iris/after/house_style.py). The surprise appears in the [pocket edition](fixtures/iris/after/margins.py), where the header has room for nine characters.

| Question | Before | After |
| --- | --- | --- |
| How is Anne-Marie North credited? | `A. North` | `A.-M. North` |
| Does the credit need condensing? | No | Yes |
| What appears on page 7 of the spring pocket edition? | `A. North` | `North` |

[Both reviewers](trial/reviews/iris.json) found these consequences and two other affected callers. The ordinary reviewer used all 12 inputs, including five checks of unchanged results. The reviewer with Guarantee Lab used seven inputs and explained the other five callers by reading the source.

In [Cedar](trial/reviews/cedar.json) that pattern reversed. Changing the seat numbering changed which entrance a member used. Reversing seats 1 through 10 preserved which seats were on the aisle. Both reviewers explained this. The Guarantee Lab reviewer also tested all four unchanged callers, using 11 inputs against seven for the ordinary reviewer.

## Results

Each case had two independent reviewers, one per group. The ordinary group could inspect both revisions, use shell and Python tools, and run a simple comparison. The other group also had the [v0.24 library](../v24/LIBRARY.md), including caller search, traces and coverage. Each had 12 inputs across both revisions. A direct call and a caller call cost one input each. No reviewer received an answer key.

| Case source | Cases with an effect | Controls | Known changed callers | Ordinary tools | With Guarantee Lab | Inputs, ordinary / Lab |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| New examples | 9 | 3 | 38 | 38 | 38 | 108 / 109 |
| Earlier examples | 2 | 1 | 4 | 4 | 4 | 12 / 12 |
| Historical upstream changes | 5 | 0 | 17 | 17 | 17 | 26 / 28 |
| **Total** | **16** | **4** | **59** | **59** | **59** | **146 / 149** |

- **Discovery.** Both groups recovered 59/59 known callers, averaged 100% with equal weight per positive case, and completed 16/16 positive cases. A finding counted when the caller's import root, module and function matched a known effect and two fresh runs on each revision reproduced the reported change in return value or exception type.
- **Linked evidence.** All 59 findings per group also passed the stricter check. The submitted direct input changed reproducibly, and a fresh trace showed the caller reaching that function with the same bound arguments on both revisions along a stable route. A matching trace alone cannot establish sole causation.
- **Controls.** Both groups answered `none` on Ash, Juniper, Lynx and Shale. Each group had 16 `found`, four `none`, zero `uncertain` and zero missing answers. No one claimed a caller change on a control. No submitted findings were unsupported, unverified or outside the reference set.
- **Paired comparison.** Guarantee Lab had zero wins, 20 ties and zero losses, including 16 ties on positive cases. The prespecified two-sided exact sign test excludes ties. Zero pairs remained, so there is no informative p-value. The JSON report records `null`.

The [79 reference checks](trial/references) included 59 changed results and 20 unchanged caller results despite an underlying change. A caller can absorb a change on one input and expose it on another. The 59 identities are a fixed lower bound. The total number of possible effects is unknown.

## What reviewers actually did

| Recorded activity | Ordinary tools | With Guarantee Lab |
| --- | ---: | ---: |
| Individual inputs | 146 | 149 |
| Reviews using all 12 inputs | 2 | 1 |
| Plain comparison requests | 34 | 0 |
| Direct measurement requests | 0 | 20 |
| Caller trace requests | 0 | 49 |
| Source ranges cited | 129 | 130 |
| Unknown return or exception observations | 0 | 0 |
| Rejected requests | 0 | 0 |

All 20 Lab reviewers inspected the tool catalog and used both measurement and tracing. Sixteen used the brief, eight used path search, two listed files, two checked coverage and one requested a plan. The 149 Lab inputs comprised 46 direct measurements and 103 caller checks. Of those caller checks, 59 matched the specified input and changed, 40 matched and stayed the same, one reached another input and three had inconclusive traces.

All three inconclusive traces came from [Birch](trial/reviews/birch.json), a scoped CPython example. The `utils` wrappers import `email._parseaddr` by its package name. The selected target was the bare module `_parseaddr`. The wrappers returned the same values across revisions. Their traces could not verify the link to that target. Both reviewers instead showed that calling `_parseaddr.parsedate("23 Sep 2001")` changed from returning `None` to raising `TypeError`. These observations concern the supplied files and import environment.

The input counts do not measure total review cost. The Lab runner repeats calls and collects traces internally. Time, model tokens, subprocesses and ordinary shell work were not equalized. Shell exploration was not logged. Only two reviewers used coverage, and the design compares the entire tool set.

## What the tie hides

These observations are exploratory. They did not change the score.

- The groups used identical caller requests on 31 of the 59 shared hits. Only 13 ordinary and 15 Lab findings exactly repeated both frozen calls. Exact comparisons include how arguments were supplied.
- Both [Fern reviewers](trial/reviews/fern.json) found an ordering reversal between `rc2` and `rc10`. Both [Swift reviewers](trial/reviews/swift.json) also showed how a release with build metadata could overtake a prerelease. These examples differed from the [Fern](trial/references/fern.json) and [Swift](trial/references/swift.json) reference inputs while exercising known callers.
- A separate reading of the explanations and sources found support for all 118 reported effects. One [Heron](trial/reviews/heron.json) note credits the ordinary comparison tool with verifying the exact input links. That tool measured the functions separately. The [independent replay](trial/replays/heron.json) established those links. Automated scoring checks the observations and trace structure, leaving the prose to human or agent review.

The five historical changes draw on CPython, inflection and three changes to python-semver. The examples favor deterministic, synchronous functions with small JSON inputs. The same model family reviewed both sides in fresh contexts. Separation relied on instructions in a shared workspace. The coordinator knew the references. One review per group per case cannot measure run-to-run variability. These results cannot establish general equivalence or a production false-positive rate.

A useful next test would select recent pull requests before knowing their outcomes. Record every alert, quiet review and inconclusive run with a timestamp. Track reviewer effort, check the evidence against the public contract, and follow later fixes or maintainer feedback. Keep unresolved claims separate. A change in behavior can be intentional.

## Inspect or reproduce the study

The [frozen design and inputs](https://github.com/trapperl/guarantee-lab/commit/0268a94971ff1599161648ba2d822cdf02a9e980) preceded all reviews. We [saved every original response before scoring](https://github.com/trapperl/guarantee-lab/commit/aae5646531dd65bbc926391113f7759bbf908129). There were no missing or replacement submissions. All 259 citations and 265 source files matched their recorded digests. All 295 inputs, 118 nominated links and 79 references reproduced on Linux with CPython 3.12.16. Regenerating the submission and replay directories reproduced both archives byte for byte.

From the repository root with Python 3.12 or later, these commands read local records without importing or executing the reviewed projects.

```sh
python3 -B v25/study.py
python3 -B v25/study.py --case iris
python3 -B v25/study.py --json
```

The offline audit checks the frozen schedule, source pins, reference records, input budgets, logged observations, submissions and replay evidence for consistency. The next two commands retrieve pinned source text from raw.githubusercontent.com, copy bundled examples and verify files, citations and nonexecuting tool responses. Use a new source directory.

```sh
python3 -B v25/study.py --fetch sources25
python3 -B v25/study.py --sources sources25
```

**Running reviewed code gives it host access.** Inspect the sources and inputs first. Use disposable infrastructure without credentials or network access for execution. Python subprocesses and timeouts do not provide isolation. Only use the next commands for code you have approved. The tests execute small bundled examples. Older Python files may emit warnings about escape sequences.

```sh
python3 -B -m unittest discover -s v25 -v
python3 -B v25/study.py --sources sources25 --trust-code --jobs 4
```

### Run a new comparison

Use fresh directories. The [review instructions](AGENT.md) assume the checkout is named `guarantee-lab` with a sibling directory `rooms25`. Run the host commands below from the checkout. After preparation, assign each slot to a fresh reviewer using the [schedule](trial/schedule.json) and [exact prompt](PROTOCOL.md). Collect the responses once everyone has finished. Preserve them before generating scores.

```sh
python3 -B v25/study.py --sources sources25 --prepare ../rooms25
# After all reviews
python3 -B v25/study.py --collect ../rooms25 new-reviews
# After preserving the original submissions and approving execution
python3 -B v25/study.py --reviews new-reviews --sources sources25 --trust-code --record new-replays
python3 -B v25/study.py --reviews new-reviews --replays new-replays --json
```
