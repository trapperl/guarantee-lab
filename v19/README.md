# How reliably do agents find a regression?

**Both passes recovered the same eight of ten historical regressions.** The reviewers agreed on all 20 assessments, including both misses. Asking the same kind of agent twice added no target discoveries here. Use the agent to find a concrete input and show the evidence to a reviewer. Agreement alone would be a poor reason to block a change.

[Cases and upstream history](CASES.md) · [Python library](LIBRARY.md) · [Protocol](PROTOCOL.md) · [Reviewer instructions](AGENT.md)

## What counted

We selected 20 historical changes across eight repositories. Ten had a documented compatibility failure with a later correction. The other ten had a documented intentional change. Every case had a demonstrable effect. Each of the 40 reviewers started in a new context, saw the original commit subject and two source trees, and could inspect source or run probes. The controls were selected for a particular intended behavior. Other regressions could coexist in those changes.

A strict recovery needed a concern, a claim identifying the specific failure, and a matching probe. Its earlier return had to change on the proposal and reappear with the later correction. The coordinator judged the meaning of claims and which inputs matched the frozen target. The runner checked actual results. [Judgments](trial/judgments.json) and [measurements A](trial/observations-a.json) and [B](trial/observations-b.json) remain separate.

| Measure | A | B | Descriptive 95% Wilson interval per pass |
| --- | ---: | ---: | ---: |
| Raised any concern on a regression | 10/10 | 10/10 | 72–100% |
| Supplied a verified input for the target regression | 9/10 | 9/10 | 60–98% |
| Matched the target with both claim and input | **8/10** | **8/10** | **49–94%** |
| Raised a concern on an intentional change | 6/10 | 6/10 | 31–83% |
| Recognized an intended change without an alert and verified it | 4/10 | 4/10 | 17–69% |
| Abstained | 0/20 | 0/20 | 0–16% |

The paired assessment agreement was 20/20 (84–100%). Agreement on verified success was also 20/20. The ordered probe lists differed in every pair. Taking either reviewer or requiring both produced the same eight recoveries and six control alerts. There were 20 distinct changes, with repeated observations on each.

## Where both reviewers missed

**Elm, JMESPath.** Both reviewers tested string ordering. Their fourth probes returned a boolean, then null, then a boolean again. Both claims concentrated on a possible Python 2 integer issue. The [upstream correction](https://github.com/jmespath/jmespath.py/commit/b893fc2bdd52fdd227a8cec3b7a26574de813e67) restored string ordering for compatibility. A useful probe can be overlooked even when the tool shows the result.

**Pine, CPython.** Both reviewers found that a hash sign in a local filename could hide its extension. The [frozen target](trial/targets.json) required a semicolon, which the URL parser handles differently. The upstream [revert](https://github.com/python/cpython/commit/19a3d873005e5730eeabdc394c961e93f2ec02f0) also repaired their examples. We kept the narrower score. A post hoc rule crediting either local filename mechanism would give 9/10.

## Why six control alerts need review

Calling all six alerts false positives would overstate what the controls establish. We kept the original scoring and checked the reported effects separately. Two later revisions corrected the observed side effects and preserved the intended change. These exploratory checks did not add to the primary recovery count.

| Case | What the agent found | Follow-up |
| --- | --- | --- |
| Kite | Wrapping “e-mail address” at width 5 left a space after “mail”. | The [CPython 3.13 repair](https://github.com/python/cpython/commit/b1bc743d3668847be3aca2ece1117082bbdd3753) removed the space for both reviewers' inputs and kept the hyphen break. |
| Leaf | Integer formatting showed exactly 79 ronnabytes as 78 and 251 as 250. | A [later humanize change](https://github.com/python-humanize/humanize/commit/6a705828cbdf2ba3f7b02901a54121bbf1b73b07) corrected both outputs. Its stated motivation was a separate overflow issue. |
| Ash | Slicing lost null positions. Slicing after an index also behaved differently from slicing through a pipe. | [Slice projection rules](https://github.com/jmespath/jmespath.site/blob/0eea23a647b38614fd8db561d037721568096f72/docs/proposals/slice-projections.rst#L77-L90) and [null omission](https://github.com/jmespath/jmespath.site/blob/8a76d950509b72811c415570632ada0a3d2d79d0/docs/tutorial.rst#L361-L369) explain the first observation. The indexed case needs separate interpretation. |
| Grove | A shared carriage return appeared inside a diff hint line. | The [later implementation](https://github.com/python/cpython/blob/b22b4179408846902c9ceec81fc1f111f9ebea2b/Lib/difflib.py#L718-L723) still copies whitespace. Intended display behavior on this input is unresolved. |
| Mint | Singleton quantiles accepted an invalid method that fails with two values. | [Validation order](https://github.com/python/cpython/blob/b22b4179408846902c9ceec81fc1f111f9ebea2b/Lib/statistics.py#L1194-L1222) explains the result. This probe uses an invalid option. |
| Oak | A variation selector widened a character across a zero-width separator. | A [later specification](https://github.com/jquast/wcwidth/blob/e7bee81ff11c35fd1bf03de8dbd048a24f7b7f63/docs/specs.rst#L121-L124) supports the reviewers' adjacency concern. No repair was verified. |

[Follow-up observations](trial/followup.json) use each reviewer's first probe and the original intended example for Kite and Leaf. We used the 3.13 backport for Kite because the newer mainline module uses a regular expression escape unavailable in the study's Python 3.12 runtime. The backport ran unchanged.

## Tool use and limits

Across 40 reviews, the harness logged 40 briefs, 257 source inspections, 62 searches, 55 intermediate checks and 40 final submissions. Of 243 cited ranges, 49 came from unchanged files across 23 reviews. The 229 submitted probes produced 134 differences, 95 unchanged outcomes and zero unknowns, with two runs per revision. Intermediate calls can be revised. [Traces](trial/traces.json) store successful requests and plan digests. [Plans](trial/plans.json) include the final arguments. No session required replacement.

This is a selected, retrospective sample of small, observable Python behaviors. Several changes share repositories. CPython inputs are scoped modules. The coordinator knew the labels. The reviewers used separate contexts of the same model family with the same instructions on a shared filesystem. Blinding was procedural. Public source familiarity and cues from titles and tests are possible. The intervals illustrate uncertainty from small counts. They do not account for selection, shared projects or model dependence. There was no human baseline and no estimate of a production false-positive rate.

A useful next experiment would give reviewers a separate field for each changed probe, asking whether it is intended, harmful or unresolved. The two misses show why retaining every observed input matters. Test that workflow on new changes, including genuine no-change controls, before using a verdict as a merge condition.

## Replay

From the repository root with Python 3.12, verify the frozen records, inspect counts or run tests offline.

```sh
python3 -B v19/study.py
python3 -B v19/study.py --json
python3 -B -m unittest discover -s v19 -v
```

To reconstruct the primary and two follow-up snapshots, use a new directory. The downloader uses raw.githubusercontent.com and verifies each file against the [manifest](trial/manifest.json) or follow-up record. The second command checks files and citation ranges without importing upstream code.

```sh
python3 -B v19/study.py --fetch sources19
python3 -B v19/study.py --sources sources19
```

Only after trusting the snapshots, imports and calls, run the live comparison. The process limits do not sandbox file or network access. Results can depend on Python and system MIME mappings. The study used Linux and CPython 3.12.16.

```sh
python3 -B v19/study.py --sources sources19 --trust-code
```

To repeat the review process, create new slots with `python3 -B v19/collect.py --prepare sources19 --dest sessions19`. Assign one fresh reviewer per slot using [AGENT.md](AGENT.md). The slot includes only the before and after trees, intent and pin. Keep the published answers out of the review context. Collect with `python3 -B v19/collect.py --sessions sessions19 --dest repeat19`. Freeze those files before running `python3 -B v19/collect.py --sources sources19 --dest repeat19 --trust-code` on trusted plans and sources. New claims need fresh semantic judgments. The study command audits the published run.

The [protocol and input fingerprints](https://github.com/trapperl/guarantee-lab/commit/66fcc1f0adf2be543957295de90bf805aebfd94a) preceded assignments. [Submitted plans and traces](https://github.com/trapperl/guarantee-lab/commit/b249a60894afdfe625881942d0a54d0e17b2dfeb) preceded testing reviewer probes on later corrections. After collection, the session tool gained an earlier duplicate-submission check and now writes its log entry only after a successful save.
