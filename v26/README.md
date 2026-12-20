# Do reviewers find additional compatibility concerns on recent pull requests?

**Both groups flagged reproducible changes on the same two of 25 pull requests.** Adding Guarantee Lab produced no extra qualifying alerts in this pilot. There were no pairs with an advantage for either group. The study cannot establish equivalence, bug prevalence, or how many regressions both groups missed.

[Protocol](PROTOCOL.md) · [Selected changes and file hashes](roster.json) · [Assignments](schedule.json) · [Reviewer instructions](AGENT.md) · [Archive fingerprint](baseline.json) · [Aggregate results](aggregate.json)

## What counted

Two fresh reviewers inspected each change. Both could read the source, use ordinary analysis tools and compare function calls on both revisions. One could also use Guarantee Lab's measurement and inspection tools. Each could submit one concern. To count, its nominated call had to yield different results across revisions, and **two independent plain executions per side** had to repeat the original results. A changed result could be a normalized return value or an exception type.

| Outcome | Ordinary tools | With Guarantee Lab |
| --- | ---: | ---: |
| PRs reviewed | 25 | 25 |
| Alerts meeting the primary rule | 2 | 2 |
| Other alerts with inconclusive observations | 1 | 0 |
| Quiet reviews | 19 | 19 |
| Blocked reviews | 3 | 4 |
| Uncertain or missing submissions | 0 | 0 |
| Reviews observing at least one reproducible difference | 16 | 16 |

The two groups tied on 25 pairs. Two pairs had a qualifying concern on both sides. The remaining 23 had none on either side, including blocked reviews. A quiet review can include an expected change. A blocked review provides no assurance of compatibility.

A separate review of the cited sources and inputs supported all four qualifying alerts as plausible compatibility concerns. The extra ordinary-tools alert relied on a return type outside the runner's supported data model. Its paired reviewer described the same issue and marked the review blocked. A supplementary check that could represent that return type reproduced the predicted effect. It earned no primary credit. No alert was judged clearly intended or unsupported by source review. None has a confirmed upstream disposition in this baseline.

## Enrollment and limitations

We used a **retrospective sample with prospective follow-up**. The PRs had already merged when we selected them. We froze the [sampling and scoring rules](https://github.com/trapperl/guarantee-lab/commit/4982a994e0158a42fd14e06b2b772b337931d1f6) before screening. We then [pinned 533 source-file instances and 50 assignments](https://github.com/trapperl/guarantee-lab/commit/5f216b8cc2820cb283aee4d3bb52143e13229d99) before running any candidate calls. The review window covered PRs merged from September 21 through December 19, 2026 UTC. The 25 selected changes merged between September 29 and December 11.

| Project | Candidates in the sampling record | Selected PRs | Blocked reviews, ordinary / Lab |
| --- | ---: | ---: | ---: |
| CPython | 100 | 0 | — |
| Django | 100 | 1 | 1 / 1 |
| more-itertools | 36 | 5 | 0 / 0 |
| packaging | 100 | 6 | 1 / 1 |
| Sphinx | 47 | 0 | — |
| Babel | 63 | 11 | 0 / 1 |
| pytest | 100 | 2 | 1 / 1 |
| **Total** | **546** | **25** | **3 / 4** |

The first five contributing projects filled the sample after redistribution. We also screened pip in parallel as a reserve. Its 64 records contributed no eligible PRs and are outside the sampling total. Project membership was determined from repository paths and public function names. Some module functions sit outside a package's top-level API. We selected small, deterministic calls with JSON inputs, excluding class-only behavior and system operations. Some functions accept richer values that our probes could not supply. The snapshots include selected modules, local dependencies where feasible and relevant tests. They can behave differently from an installed package. We compared each merge to its first parent and checked the relevant patch even where squash or rebase history was ambiguous.

Babel accounts for 11 of the 25 cases. Changes share origins and sometimes functions. One reviewer per group and case cannot estimate variability. Each assignment used a fresh context in the same model family. Reviewers knew their tools. Assignments were separated by instructions in a shared workspace. Ordinary shell exploration and model tokens were not captured.

## Cost and observability

| Measure | Ordinary tools | With Guarantee Lab |
| --- | ---: | ---: |
| Inputs, at most 12 per review | 190 | 195 |
| Reproduced different results | 46 | 47 |
| Reproduced same results | 101 | 93 |
| Unverified inputs | 43 | 55 |
| Recorded requests including navigation | 62 | 144 |
| Execution requests | 36 | 38 |
| Rejected requests | 0 | 0 |
| Median seconds from start to submission | 22.8 | 27.9 |

All 385 inputs received four fresh executions, for 1,540 checks in total. Of these inputs, 287 yielded repeatable observations and 98 had an unknown observation. There were no conflicting known repeats. A repeatable exception can still represent a blocked review. For example, the isolated environment denied an operation on both revisions in one pair. The two reviewers marked it blocked, correctly distinguishing the environment limit from the intended behavior under test.

All 25 Lab reviewers used direct measurements. Thirteen requested plans, eight used coverage, five asked for contract evidence and one requested a caller trace. Some changes had no suitable caller in the supplied module or allowed call set. Internal execution costs differ by tool. Elapsed seconds include waiting and concurrent worker activity. These figures describe this run and do not establish a speed difference.

## Evidence and follow-up

We [recorded the private archive fingerprint](https://github.com/trapperl/guarantee-lab/commit/fd417582b699decf33f78b08c276f9c3f633799f) before scoring. All 50 submissions and 281 source citations were retained. The [baseline results](https://github.com/trapperl/guarantee-lab/commit/db5a8c44ad3761b76e7e2f228837c1662387b84d) precede the search for related public discussions. Related work existed for all three concerns. We cannot establish that any finding was previously unknown. Individual hypotheses, original answers, screening decisions, reproductions and adjudications remain private. We did not post upstream reports.

The 90-day check falls on **March 20, 2027 UTC**. Search all 25 cases for dated acknowledgments, explicit dismissals, reverts and fixes, including cases with quiet reviews. Match the behavior to the same input and verify a correction before crediting it. Keep prior knowledge and later evidence distinct. Absence of a response leaves a case unresolved.

## Verify or repeat

From the repository root with Python 3.12, check consistency of the public counts and assignments offline.

```sh
python3 -B v26/check.py
```

An owner with the extracted private bundle can also verify the screening digest, submission fingerprint and stored results. Recomputing published counts from those records does not require executing project code.

```sh
python3 -B v26/check.py --private /path/to/private
```

For fresh execution, the launcher requires Linux with unprivileged user, network, PID, IPC and mount namespaces, util-linux unshare, libseccomp and compatible system libraries. The isolation tests run local synthetic fixtures. The study used CPython 3.12.16. Run the tests on a disposable credential-free host before considering execution. The launcher gives workers a read-only view of a single approved source tree and the Python runtime, removes environment values and restricts system calls. It returns an unknown observation if setup fails. It cannot establish that a project's output is truthful.

```sh
python3 -B -m unittest discover -s v26 -v
python3 -B v26/prepare.py --fetch sources26
```

The fetch step needs access to raw.githubusercontent.com. It retrieves pinned text without installing packages. Review the code and inputs before authorizing replay. Use a new destination for every recording, and keep review directories private.

```sh
python3 -B v26/study.py /path/to/private/submissions.json --sources sources26 --execute-isolated --record new-replays.json
python3 -B v26/study.py /path/to/private/submissions.json --replays new-replays.json
```

To repeat the paired experiment, prepare rooms with `python3 -B v26/prepare.py --prepare sources26 ../rooms26`. The [instructions](AGENT.md) assume a checkout named `guarantee-lab`. Use fresh contexts, one per assigned slot. Collect completed rooms with `python3 -B v26/archive.py ../rooms26 new-submissions.json` and preserve that file before scoring. Fresh reviews may choose different inputs.
