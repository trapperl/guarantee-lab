# Which changes reach a caller?

**Both groups identified all 24 effects and call routes correctly.** Reviewers offered runtime traces made fewer additional source queries, 84 compared with 131. These cases show that tracing can produce repeatable evidence. They do not establish that it improves accuracy or reduces total review cost.

[Library and CLI](LIBRARY.md) · [Study protocol](PROTOCOL.md) · [Reference cases](trial/targets.json) · [Measured calls and traces](trial/reports.json) · [Reviewer submissions](trial/reviews)

## A concrete effect

In [Jade](fixtures/jade), the studio extends the hold time for celadon from 15 minutes to 25. Starting at 08:30, the booking board moves the unloading time from 22:45 to 22:55. The observed stack includes a private helper and an imported alias.

| Function | Evidence |
| --- | --- |
| [studio.unload_at](fixtures/jade/before/studio.py) | Formats the time displayed to staff. |
| [studio._opening_time](fixtures/jade/before/studio.py) | Adds the cycle duration to the start time. |
| [kiln.cycle_minutes](fixtures/jade/before/kiln.py) | Adds heating, the hold and cooling. It calls the hold function under the name `soak`. |
| [glazes.hold_minutes](fixtures/jade/after/glazes.py) | Returns 25 for celadon in the revised schedule. |

The [installed example](examples/consumer.py) also checks clear glaze. That caller reaches the same function with a different argument and still returns 22:35. This second call was added for illustration and is outside the scored cases.

## Why both measurements matter

The graph found a possible path from the nominated caller to the target on both revisions of all 24 cases. A static link alone leaves several possibilities open.

| What the caller did on the supplied input | Cases | Example |
| --- | ---: | --- |
| Reached the selected input and exposed its effect | 10 | [Fern](trial/reviews/fern.json) passes the version operands to a comparator. A boolean match becomes a ValueError. |
| Reached it and absorbed the difference | 4 | [Aqua](trial/reviews/aqua.json) raises a parcel fee from 38 to 42 cents, both below a 50-cent minimum. |
| Skipped the target and returned the same result | 5 | [Flax](trial/reviews/flax.json) uses a supplied billing credit and skips the name formatter. |
| Skipped the target but changed independently | 3 | [Bronze](trial/reviews/bronze.json) changes the loose-goods label without calling the bagged-goods formatter. |
| Called the target only on other inputs | 2 | [Russet](trial/reviews/russet.json) pluralizes `sweet_potato` while the direct check uses `potato`. |

A trace establishes entry with particular bound values. The report deliberately uses `matched_changed` when the same input is observed and the caller's result differs. Establishing the mechanism requires inspecting the code. The three independent changes illustrate why similar output differences alone can mislead.

## Paired comparison

The host preselected a target, downstream caller and inputs. Both reviewers received the same two plain measurements, title, changed filenames and access to source search, excerpts, caller lookup and the diff. The tools group was also offered the relevant static paths, entry counts, exact-match counts and representative runtime frames. We withheld the summary relation and reference explanation in both groups.

| Outcome | Baseline | With paths and traces |
| --- | ---: | ---: |
| **Correct effect on the 12 new examples** | **12/12** | **12/12** |
| Correct effect on the six earlier examples | 6/6 | 6/6 |
| Correct effect on the six upstream inputs | 6/6 | 6/6 |
| Exact nonempty function route | 16/16 | 16/16 |
| Correct effect and route including eight skips | 24/24 | 24/24 |
| Incorrectly attributed independent changes | 0/3 | 0/3 |
| Missing responses | 0 | 0 |

No case switched from a hit to a miss in either direction. A route match requires the exact ordered list of function names on the before revision, with an empty list for a verified skip. The tools group could read this information in the brief. The effect score compares structured labels with [the targets](trial/targets.json). We verified 161 cited ranges against source. Neither score evaluates every statement in the written reasoning.

| Successful source requests after the initial brief | Baseline | With paths and traces |
| --- | ---: | ---: |
| Open a range | 71 | 55 |
| Literal search | 30 | 5 |
| Caller lookup | 6 | 0 |
| Diff | 24 | 24 |
| Total | 131 | 84 |

The command count is descriptive. Tracing requires extra subprocesses and adds material to the brief. We did not control for time, context size, agent variation or cost. The comparison gives no evidence about agents choosing which downstream input to test.

## Scope and preservation

Three independent fixture authors supplied four [new examples](fixtures) each, covering propagation, absorption, an unchanged skip and an independent change. Six more cases use [v0.22 fixtures](../v22/fixtures). The six upstream inputs cover five changes in CPython, python-semver and inflection. Ruby and Russet share revisions. The [case metadata](trial/cases.json) and [manifest](trial/manifest.json) identify the snapshots. These small, selected examples contain mostly short, deterministic paths. They do not represent the frequency or difficulty of production failures.

We used a fresh context from the same model family for every slot. The coordinator knew the answers. Reviewers were separated by instructions in a shared workspace. The logged brief digest verifies what the interface offered, not what a reviewer read. No answers were replaced. See the [pre-review commit](https://github.com/trapperl/guarantee-lab/commit/47d777f077e24c680744d4c8fe91369e22897d4d) and [48 submissions committed before scoring](https://github.com/trapperl/guarantee-lab/commit/8cfe196e720c00a3cd2e7f49ee09eec32485346d).

After review, a separate test found that an import-time function replacement could be mistaken for the measured target. We [tightened declaration and default checks](https://github.com/trapperl/guarantee-lab/commit/3ee56be2833a3a6cc6350f37f98a6dbd6e1e3acc) and made a changed helper path explicit. Unknown traces cannot earn skip credit. All 24 original target packets, caller reports, traces and reviewer briefs reproduced under the final code on CPython 3.12.16 on Linux. The original input and submission digests remain unchanged.

## Reproduce the study

From the repository root, verify the saved records and inspect a case without executing reviewed projects.

```sh
python3 -B v23/study.py
python3 -B v23/study.py --case jade
python3 -B v23/study.py --json
```

To verify source ranges and regenerate the briefs, fetch the upstream text snapshots and copy the bundled fixtures into a new directory. Downloading needs access to raw.githubusercontent.com. Each downloaded file is checked against the manifest.

```sh
python3 -B v23/study.py --fetch sources23
python3 -B v23/study.py --sources sources23
```

Only after inspecting and trusting the code and inputs, add `--trust-code` to the second command to execute both revisions, twice per target and twice per caller with and without tracing. This runs project code with host access. See the [execution limits](LIBRARY.md#boundaries). The test command `python3 -B -m unittest discover -s v23 -v` also runs small synthetic modules.

For a fresh panel, use separate directories. Give each reviewer one slot and [the original instructions](AGENT.md), excluding other assignments, answers and records from its context. The original prompt was “Only slot SLOT. Follow guarantee-lab/v23/AGENT.md now. Inspect and submit through its CLI. No progress messages. Finish with slot and status only.” The instructions assume the repository is named `guarantee-lab`. When running inside the checkout, use `python3 -B v23/panel.py sessions23/SLOT brief` and the same prefix for the other commands. Adjust the session directory if needed.

```sh
python3 -B v23/study.py --sources sources23 --prepare sessions23
# After the intended reviewers have submitted
python3 -B v23/study.py --collect sessions23 new-reviews
python3 -B v23/study.py --reviews new-reviews --sources sources23
```
