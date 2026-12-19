# Can an agent discover a downstream effect on its own?

**Both reviewers found a reproducible downstream change in all 20 positive cases.** Neither reported propagation on any of the four controls. Together they tested 31 of 57 possible public callers. A separate follow-up found **13 more callers with changed results**. Asking for one good example leaves substantial work open.

[Tool guide](LIBRARY.md) · [Protocol](PROTOCOL.md) · [Instructions](AGENT.md) · [Case metadata](trial/cases.json) · [Submissions](trial/reviews) · [Follow-up measurements](trial/followup.json)

## A price change and a shipping limit

In [Khaki](../v23/fixtures/khaki), a padded envelope now weighs 31 g instead of 24 g. Both agents independently chose a 76 g enclosure, putting the old package exactly at 100 g. The new package weighs 107 g and costs more to post. A separate check caught a second customer-facing effect.

| Caller and input | Before | After | Who tested it |
| --- | ---: | ---: | --- |
| Postage for 76 g of contents | 95 cents | 130 cents | [Both reviewers](trial/reviews/khaki.json) |
| Eligible for letter service with 476 g of contents | Yes, 500 g | No, 507 g | Follow-up |
| Weight of 50 empty envelopes | 1,200 g | 1,550 g | Follow-up |

The reviewers fulfilled the instruction to find one affected caller. The second and third rows show why a host needs to track which callers remain untested before relying on the review.

## What reviewers received

Each reviewer started with a change title and access to two source snapshots through a tool interface. The brief included partial patches and automatically derived leads. Reviewers could inspect existing examples, navigate unchanged code, request possible callers and run up to eight individual inputs. The coordinator supplied no function selection, inputs or measured outcomes. The [v0.23 comparison](../v23/README.md) supplied both calls and their outputs, so its score answers a different question.

Each assignment used a fresh context from the same model family. Reviewers were separated by instructions in a shared workspace. The coordinator knew the references. We committed [the protocol, references and inputs](https://github.com/trapperl/guarantee-lab/commit/85ec157bb2bcd8cc6cfc1cef7be3fa74bd4c1147) and [the tested interface](https://github.com/trapperl/guarantee-lab/commit/7360e8918aa4f0e708f9ff792e963952549c54af) before review. We retained [all 48 submissions before scoring](https://github.com/trapperl/guarantee-lab/commit/cba7f9e6b74f582c4b904db4d5b53198aa3142ae). No responses were missing or replaced.

## Primary results

| Cases | Individual successes | Both reviewers succeeded |
| --- | ---: | ---: |
| New examples with an effect | 18/18 | 9/9 |
| Earlier examples with an effect | 12/12 | 6/6 |
| Upstream changes with an effect | 10/10 | 5/5 |
| Change absorbed by a caller | 6/6 | 3/3 |
| Caller reached only different inputs | 2/2 | 1/1 |

All 40 positive submissions recovered the reference target and caller functions. Only 10 used the exact reference call objects, including how arguments were supplied. A keyword and an equivalent positional argument can count as distinct here. **The two reviewers chose identical direct and caller requests on 19 of 24 cases.** Repeat agreement gives limited evidence about exploration breadth.

Each scored positive required a repeatable change to a direct call, a different public caller, matching bound arguments in both revisions, the same representative route, a changed caller outcome and a propagation label. The coordinator reviewed the explanations against the code and observations and found no unsupported attribution. The machine score does not validate every claim in prose or prove causation. All 209 cited ranges verified. All references, tool response digests and measurements reproduced on Linux with CPython 3.12.16.

## Did reviewers have the tools they needed?

All 48 read the catalog and source, measured the target, and ran downstream traces. No reviewer reported a missing tool. No request was rejected. There were no unknown observations or traces. The first direct input found a change and the first downstream attempt exposed propagation in all 40 positive reviews. This leaves recovery after a failed attempt untested.

| Tool | Reviews using it | Requests |
| --- | ---: | ---: |
| Brief and tool catalog | 48 each | 48 each |
| Numbered source ranges | 48 | 221 |
| File inventory | 42 | 42 |
| Measured caller plan | 17 | 17 |
| Text search | 6 | 6 |
| Definitions | 2 | 2 |
| Name-based caller lookup | 1 | 1 |
| Direct measurements | 48 | 48 |
| Downstream measurements | 48 | 48 |
| Standalone paths, suggestions, challenges, contracts, status, prior result | 0 | 0 |

There were 48 direct inputs and 61 downstream inputs. Batches explain the different request count. Of 48 reviews, 38 spent two calls, seven spent three, and three spent four. None exhausted the budget. Both repeats had the same tools. This design cannot isolate an individual tool's contribution or determine whether a larger budget would help.

## Retrospective check of untested callers

After scoring, we searched up to five hops on both revisions from each reference function. We deduplicated [static candidates](trial/candidates.json) within each case by import root, module and function. We pooled both reviewers' downstream attempts, including unselected rows, and ignored argument differences for this comparison. All tested callers were in the graph. Eleven cases still had untested callers.

For each of the 26 untested callers a separate investigator selected one input, using the reference target and trying to expose a difference. This investigator had access to the answers. These observations are outside the blinded study.

| Follow-up outcome | Callers |
| --- | ---: |
| Reached the reference input and changed | 13 |
| Reached the reference input and returned the same result | 9 |
| Reached only other inputs | 4 |

The 13 changed callers were in Khaki (2), Fern (2), Swift (1) and Sage (8). Eleven came from python-semver. Related functions can share one underlying cause. Do not interpret this as 13 distinct bugs or as a complete denominator for recall. Static search can miss dynamic or external consumers, and one unchanged example cannot rule out effects on other inputs.

We added the [coverage tool](LIBRARY.md) after this finding. It shows a reviewer which candidate callers have no attempts and how prior attempts turned out. The original panel retains its prior catalog for replay. The study gives no estimate of how much this addition improves discovery.

## Limits and next test

Twelve changes are new small fixtures written by three authors. Seven reuse earlier examples. Five come from pinned snapshots of CPython, inflection and python-semver, including three from the last project. The study selected for observable, deterministic Python functions. Static paths are short, inputs are JSON, and the available source usually makes the effect apparent. Two reviews of one change are related observations. The perfect first-finding score does not support a production reliability estimate.

A stronger next test would give both groups an explicit goal of finding multiple impacts, keep the same call budget, and randomize access to the coverage tool. Use larger unseen projects, independently enumerate known effects and include changes that distract from the true cause. Measure verified effects found, unsupported claims and untested callers.

## Reproduction

From the repository root with Python 3.12+, read the saved records without running reviewed code.

```sh
python3 -B v24/study.py
python3 -B v24/study.py --case khaki
python3 -B v24/study.py --json
python3 -B v24/reach.py
```

To check the sources and regenerate read-only tool responses, download the pinned upstream text and copy the bundled fixtures into a new directory. This requires access to raw.githubusercontent.com. The manifest contains the expected file digests.

```sh
python3 -B v24/study.py --fetch sources24
python3 -B v24/study.py --sources sources24
python3 -B v24/reach.py --sources sources24
```

Only after inspecting and trusting the code and inputs, add `--trust-code` to the two commands with `--sources` to replay the measurements. These run project code with host access. Python may warn about escape sequences in older upstream source. See [execution boundaries](LIBRARY.md#boundaries). The test suite also executes bundled synthetic examples.

To run fresh reviews, use separate empty destinations. Give each reviewer the [original instructions](AGENT.md) and a single slot. They assume the commands run from the parent of a checkout named guarantee-lab with a sibling sessions24 directory. The following host commands run from inside the checkout.

```sh
python3 -B v24/study.py --sources sources24 --prepare ../sessions24
# After reviewers have finished
python3 -B v24/study.py --collect ../sessions24 new-reviews
python3 -B v24/study.py --reviews new-reviews --sources sources24
```

The retrospective check is specific to the committed submissions. Replaying stored inputs checks reproducibility of measurements. New reviewers can choose different calls.
