# What does replay add to an AI dependency review?

**One of 12 existing consumer examples failed after an upgrade. All three fresh reviewers found the same failure.** For the 96 other calls we recorded, ordinary regression assertions caught every change that Guarantee Lab found. The extra evidence from tracing shows where a changed value reached a consumer without changing its output.

[Design](PROTOCOL.md) · [Pinned sources](sources.json) · [Saved calls](evidence/0.2.13.json) · [All measurements](evidence) · [Results](report.json) · [Independent reviews](reviews)

## An intentional fix broke a consumer's example

[ftfy 6.3.1](https://github.com/rspeer/python-ftfy/blob/5340af6746ff655a9cd7cb2b50c2fd0b35bb91d3/ftfy/formatting.py#L52-L53) gives an example of measuring the width of a word with an invisible soft hyphen. Its [test configuration](https://github.com/rspeer/python-ftfy/blob/5340af6746ff655a9cd7cb2b50c2fd0b35bb91d3/pytest.ini#L2) enables doctests.

```python
monospaced_width("owl\u00adflavored")
```

| wcwidth release | Expected by ftfy | Returned by ftfy | Direct width of the string |
| --- | ---: | ---: | ---: |
| 0.2.13 | 11 | 11 | 11 |
| 0.2.14 | 11 | 12 | 12 |
| 0.3.0 | 11 | 12 | 12 |
| 0.9.6 | 11 | 12 | 12 |

The [0.2.14 release notes](https://github.com/jquast/wcwidth/releases/tag/0.2.14) identify a deliberate correction. The soft hyphen now contributes one cell. [ftfy issue 226](https://github.com/rspeer/python-ftfy/issues/226) already documented this exact failing example in January 2026. We checked that history after scoring. We make no novelty claim and filed no issue.

The ftfy expectation was among the [12 selected upstream checks](historical.json). It was outside the 96 calls used to test predictions. After the main run, a [separate replay](followup.json) traced this input from ftfy into the dependency on all four releases. The other 11 existing examples passed throughout.

## How much did the saved evidence help?

We kept [tabulate 0.9.0](https://github.com/astanin/python-tabulate/tree/bf58e37e6b35e3cc9a0bd740f752abfd32b6e6f8), [PrettyTable 3.10.0](https://github.com/prettytable/prettytable/tree/6498a578ba81ccb45d741905d6ef675b1b53a709) and [ftfy 6.3.1](https://github.com/rspeer/python-ftfy/tree/5340af6746ff655a9cd7cb2b50c2fd0b35bb91d3) fixed. Each release below is compared with the same 0.2.13 baseline.

| Upgrade | Changed widths out of 16 strings | Changed consumer outputs out of 96 | Failures on the same 96 plain assertions | Existing examples failing out of 12 |
| --- | ---: | ---: | ---: | ---: |
| 0.2.14 | 2 | 6 | 6 | 1 |
| 0.3.0 | 2 | 6 | 6 | 1 |
| 0.9.6 | 5 | 15 | 15 | 1 |

**Retaining expectations.** A single saved plan ran across all three upgrades without choosing new inputs or asking a model to reinterpret them. Two fresh plain workers per call agreed on all 496 observations across the four versions. A separate single-run regression comparison agreed on every one of the 288 upgrade decisions. The plain assertions used the same inputs, baseline and normalization as the replay. Their coverage was deliberately equal. They required fewer executions.

**Checking AI claims.** Before any runs, three [source-only reviewers](predictions) received the endpoint code and the 16 strings. They predicted every final output decision correctly, including 15 changes and 81 unchanged results. The verifier contradicted all 15 deliberately constructed claims that the changes extended to the companion interfaces. These were inverted predictions used as controls. There were zero actual reviewer errors to correct.

**Finding a failure without the saved inputs.** In a [separate exploratory review](REVIEW.md) after scoring, three fresh reviewers each investigated one upgrade using source and ordinary comparisons. All three found the failing ftfy example on their first submitted call. They had access to the docstring containing it. We independently replayed all seven submitted calls. Two extra attempts to call the decorated single-character function were unsupported. Each reviewer's confirming call to ftfy reproduced. This is one failure repeated across upgrades.

## Where a trace changes the explanation

For the Devanagari text `का` (U+0915 U+093E), the direct width went from one to two cells. The number of padding dots in ftfy's centered result fell from nine to eight.

| Observed call with the same text | 0.2.13 | 0.9.6 | Did the call reach wcswidth with that text? |
| --- | --- | --- | --- |
| Center with dots to width 10 | `....का.....` | `....का....` | Yes |
| Left justify to width 1 | `का` | `का` | Yes |
| Export a PrettyTable as CSV | `X\r\nका\r\n` | `X\r\nका\r\n` | No |

Across the five changed strings in 0.9.6, 30 calls divided into three groups. Fifteen changed their output. Ten called the width function with the same text but absorbed the change. Five CSV exports never called the measured function. The ordinary assertions alone cannot distinguish the last two groups. A developer could also collect these traces independently.

Each release produced 76 exact input matches, four calls with other inputs after normalization and 16 CSV calls with no visit to the target. Both trace executions had to agree and return the same output as the plain workers. The target is the Python implementation of wcswidth, with defaults bound separately on each version. A matching stack cannot establish sole causation.

## Inspect a claim offline

Run from the repository root with Python 3.12. These commands read saved data and never import the third-party packages.

```sh
python3 -B -m v27.study --check
python3 -B -m v27.study --case upstream/ftfy-width-soft-hyphen --version 0.2.14 --claim same
python3 -B -m v27.study --case centered/vowel --claim changed
python3 -B -m v27.study --case minimum/vowel --claim changed
python3 -B -m v27.study --list
python3 -B -m v27.followup
python3 -B -m unittest discover -s v27 -v
```

A claim applies to one named input and one pair of releases. The default upgrade is 0.9.6. The command returns the calls, exact results, verdict and available traces. Missing or conflicting observations leave a claim unresolved. The check recomputes the summary and verifies stored record digests. It cannot authenticate the original execution. [memory.py](memory.py) contains the reusable comparison and trace checks. This is an experiment in the checkout, outside the installed library API.

## Repeat the study

We [froze inputs and predictions](https://github.com/trapperl/guarantee-lab/commit/e7ff2798ec6bd708fe88be5dc41ef630226225cd) before execution. A [preserved setup failure](attempts/README.md) exposed a missing standard-library codec path after isolation. We repaired the path and repeated the whole baseline. All results outside ftfy were identical on the two attempts. We then [froze the working baseline](https://github.com/trapperl/guarantee-lab/commit/3a3d9a65f9210f58aa78f634e5e31205c8667a62) before [recording the upgrades](https://github.com/trapperl/guarantee-lab/commit/018814a977c1165b9b8edb3d622735d996068b06).

The fetch step retrieves only pinned Python files from GitHub and verifies their Git blob IDs. It includes two test files for reading during review. The isolated workers see only the approved runtime files, the relevant consumer and the adapters. Review the code before authorizing execution.

```sh
python3 -B -m v27.snapshots --fetch ../data27
```

For execution, use a disposable credential-free Linux host without network access, CPython 3.12.16, unprivileged user and mount namespaces, util-linux unshare and libseccomp. Use fresh output paths. The worker uses a read-only snapshot and refuses to fall back to ordinary execution. Running third-party code still carries risk.

```sh
python3 -B -m unittest -q v26.test_isolate
python3 -B -m v27.capture baseline --execute-isolated --sources ../data27 --output ../rerun27
python3 -B -m v27.capture upgrades --execute-isolated --sources ../data27 --output ../rerun27
python3 -B -m v27.study --evidence ../rerun27
python3 -B -m v27.followup --execute-isolated ../data27 --output ../review-replay.json
```

We reran all four releases from a fresh directory. Every plain result, trace, assertion and supplemental replay matched the archived data. Fresh timestamps change the evidence digests. Use the default summary to compare a new run and reserve `--check` for the published archive.

## Limits

This is one hand-picked dependency and three fixed pure-Python consumer snapshots. A release can improve Unicode handling while breaking exact output comparisons. The examples do not measure rendering on a physical terminal, the full upstream suites, native extensions or current installed releases. The 96 calls share just 16 inputs. Reviewers used the same model family with separate contexts in a shared workspace. Reviewer time and token costs were not controlled.

The evidence supports repeatable cross-repository checks and a way to inspect the call path. It provides no evidence of better discovery than an AI with ordinary tools or an equally comprehensive regression suite. The question left open is whether keeping consumer expectations in one place saves enough work across future upgrades to justify maintaining them.
