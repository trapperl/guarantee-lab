# Guarantee Lab

Guarantee Lab helps a reviewer compare two Python revisions, run approved inputs and trace a changed result into the functions that use it.

[Use the library and CLI](v24/LIBRARY.md) · [Run an example](v24/examples/consumer.py) · [Read the cross-repository study](v27/README.md)

## One dependency upgrade, three consumers

An intentional correction in wcwidth changed how ftfy measured a word containing a soft hyphen. An existing example expected 11 cells and got 12. We reproduced the failure on three later versions. Three fresh AI reviewers found it too.

We also saved 96 calls across tabulate, PrettyTable and ftfy. Across three upgrades, plain regression assertions agreed with Guarantee Lab on all 288 comparisons. On the last upgrade, traces showed ten calls that reached a changed width calculation yet returned identical text. Five CSV exports skipped the measured function altogether.

[Read the study and inspect a claim offline](v27/README.md) · [See the saved evidence](v27/evidence)

## A paired pilot on 25 recently merged Python pull requests

**Both groups flagged the same two pull requests with reproducible compatibility concerns.** Reviewers with ordinary tools and reviewers with Guarantee Lab each observed a repeatable difference in 16 of 25 reviews. The distinction matters because many differences reflect what the change was meant to do.

We recorded all 50 reviews before scoring. A separate check later reproduced a third concern involving a return type the original runner could not represent. The primary scores are unchanged. The study leaves upstream confirmation open.

[Read the pilot and its limits](v26/README.md) · [Inspect the sampling rules](v26/PROTOCOL.md) · [Check the totals](v26/aggregate.json)

## Does Guarantee Lab help an agent find more affected callers?

**The two groups tied on all 20 changes in v0.25.** Reviewers with ordinary tools and reviewers with Guarantee Lab each found all 59 known caller changes. Both groups correctly reported no effect on the four controls.

In one example, the credit for Anne-Marie North grows from `A. North` to `A.-M. North`. The new credit exceeds the nine characters available on a pocket edition's page header. The header gets shorter, displaying just `North`. Both reviewers caught it.

The Guarantee Lab group had matching runtime traces for all 59 findings during review. Independent replay later confirmed the same links for the ordinary group. The study shows how to check a finding and leaves the benefit for discovery open.

Inspect the [40 reviews](v25/trial/reviews) and [independent replays](v25/trial/replays) with Python 3.12 or later. These commands read saved evidence without running the reviewed projects.

```sh
python3 -B v25/study.py
python3 -B v25/study.py --case iris
```

## Autonomous discovery in v0.24

**Can an agent find the downstream effect of a code change on its own?** Guarantee Lab gives a reviewer tools to inspect two Python revisions, choose inputs, run approved checks and trace a changed result into a public caller.

[Use the library and CLI](v24/LIBRARY.md) · [Read the 48-review study](v24/README.md) · [Run the example](v24/examples/consumer.py)

A padded envelope gets heavier. Both reviewers found a price increase. A separate check found that a letter which used to weigh exactly 500 g now exceeds the service limit. These are different consequences of the same change.

Both reviewers found a reproducible effect in all 20 positive cases and handled four controls correctly. Together they tested 31 of 57 candidate callers. A follow-up found 13 more callers with changed results. The new `coverage` tool lists untested callers and the outcomes of previous attempts. It was added after the study.

Inspect the saved evidence with Python 3.12 or later. These commands do not execute reviewed code.

```sh
python3 -B v24/study.py --case khaki
python3 -B v24/study.py
python3 -B v24/reach.py
```

Install the checkout with `python3 -m pip install .` in a development environment. Import `AgentSession` and `Review` from `guarantee_lab` or run `guarantee-lab-tools` for a JSON lines interface. Sessions start read-only. The host controls execution, input approval and budget. Running reviewed code requires trust and gives it host access. No result authorizes a release.

## Downstream impact in v0.23

**Which callers actually feel a change?** Guarantee Lab is a Python library and CLI that helps an agent or developer find possible callers, run approved inputs on two revisions and check whether they reached the changed function with the arguments under review.

[Library and CLI](v23/LIBRARY.md) · [Paired study](v23/README.md) · [Runnable example](v23/examples/consumer.py)

A studio adds ten minutes to a kiln setting. The booking board calls two helpers before it reaches that setting. For a celadon load starting at 08:30 the displayed unloading time moves from 22:45 to 22:55. A clear glaze passes through the same code and keeps its original time.

Inspect the recorded celadon case with Python 3.12 or later from the repository root. These commands read saved observations without executing upstream code.

```sh
python3 -B v23/study.py --case jade
python3 -B v23/study.py
```

Install this checkout with `python3 -m pip install .` in a development environment. Use `trace_callers` for a source-only search or `plan_impact` for paths and examples tied to an existing measurement. Build the request with `impact_request`. The host controls execution through `impact`. Its downstream measurements work with the [contract review tools](v22/LIBRARY.md). No report authorizes a release.

Both groups in the 48-review study identified all 24 downstream effects and call routes correctly. The group given paths and traces made 84 additional source queries compared with 131 for the baseline. The study supplied the caller and input and did not measure total review cost.

## Contract discovery in v0.22

**A change can do exactly what the author asked and still break a caller.** Guarantee Lab is an importable Python library and CLI that helps an agent or a developer investigate two revisions, measure concrete effects and explain which obligations are at risk.

[Use the library](v22/LIBRARY.md) · [Read the paired study](v22/README.md) · [Run the example](v22/examples/consumer.py)

Consider a festival lineup. The new parser alphabetizes the acts as requested. The stage manager's code still treats the first name as the headliner. The change quietly puts a different band on the poster.

The new `contracts()` tool finds evidence in documentation, tests, callers, definitions and edits. `assess_contracts()` records three independent judgments per changed call. What do the written rules require? Does the result meet the goal? What does an existing caller lose? Each judgment carries its own explanation and source citations.

Inspect this example offline from the repository root using Python 3.12 or later.

```sh
python3 -B v22/study.py --case frost
python3 -B v22/study.py
```

To integrate the tools, install with `python3 -m pip install .` in a development environment. The [worked example](v22/examples/consumer.py) shows how to supply the reviewer's judgments and check the report. The host approves any project execution. No report authorizes a release.

Across 64 reviews of 32 measured changes, both groups matched all 12 new examples. Reviewers given the extra evidence search flagged 8 of 10 historical regressions. The baseline flagged 7. Both groups received the structured questions. The one additional catch is too little evidence to establish a reliable advantage.

## Autonomous test discovery in v0.21

**Can an agent find the test the author missed?** Guarantee Lab is an importable Python library and CLI for comparing two versions of a project. An agent can look up callers, propose concrete inputs, run approved checks and challenge its first explanation. A human or host application controls execution.

[Use the library](v21/LIBRARY.md) · [Read the discovery study](v21/README.md) · [Try the example](v21/examples/consumer.py)

A booking function has five seats left. Tests for three seats and seven seats still pass. The new tools read those examples and propose booking exactly five. That call used to accept the group. Now it rejects everyone.

Install from this checkout with Python 3.12 or later in a development environment. These commands inspect the bundled example without running its code.

```sh
python3 -m pip install .
guarantee-lab v18/demo/before v18/demo/after --intent "Simplify seat allocation" callers reserve
guarantee-lab v18/demo/before v18/demo/after --intent "Simplify seat allocation" suggest --limit 2
```

Use `from guarantee_lab import Review, callers, suggest, select_probes, measure, challenge, assess` in your project. The [worked example](v21/examples/consumer.py) executes the bundled fixture with explicit trust. Inspect and isolate untrusted projects before execution. No report authorizes a release.

In 56 fresh reviews across 28 changes, agents with the new tools exposed **10 of 10** historical regressions under a six-call budget. The baseline exposed **9 of 10**. Both groups identified the same nine as regressions. In the remaining case, the written specification conflicted with behavior later restored for existing Python users.

Inspect the recorded comparison without executing upstream code.

```sh
python3 -B v21/study.py
python3 -B v21/study.py --case elm
```

## Per-probe review in v0.20

**Which parts of a code change work as intended, and which break a promise to callers?** Guarantee Lab gives a human or an agent tools to inspect two Python source trees, run the same calls on both and explain each difference with citations.

[Use the Python library](v20/LIBRARY.md) · [Read the paired study](v20/README.md) · [Inspect the timer example](v20/examples/consumer.py)

A timer update accepts `"2m"` as 120 seconds. It also mistakes an integer zero for a missing setting and starts a 45-second watering cycle. A reviewer can record the intended improvement and flag the regression separately.

Try the recorded review offline with Python 3.12. This reads saved observations without executing the reviewed projects.

```sh
python3 -B v20/study.py --case petal
python3 -B v20/study.py
```

Across 56 reviews of 28 changes, both formats caught the same eight of ten historical regressions. Individual verdicts recorded the intended effect in ten of ten historical controls, up from four with one overall verdict. Both formats raised the same six control alerts. The gain was in what the report captured.

Install the checkout with `python3 -m pip install .` in a development environment. Import `Review`, `measure` and `assess` from `guarantee_lab`. The host chooses the reviewer and approves execution. No report authorizes a release.

## Reliability study in v0.19

**Give a code reviewer a way to test a claim.** Guarantee Lab searches two Python source trees, pins evidence to exact lines and runs the same input on both revisions. The host supplies a human or an agent. Execution is opt-in.

[Use the Python library](v19/LIBRARY.md) · [Read the reliability study](v19/README.md) · [Inspect the 20 changes](v19/CASES.md) · [See the reviewer instructions](v19/AGENT.md)

In 40 blinded reviews across eight repositories, two passes each recovered **8 of 10 historical regressions**. The two passes agreed on all 20 assessments. Both also flagged six of ten intentional changes. Two of those alerts exposed separate effects corrected in later upstream code. This evidence supports investigating concrete examples with a reviewer in the loop.

Replay the recorded study without installing a package or executing upstream checkouts. Use Python 3.12.

```sh
python3 -B v19/study.py
python3 -B -m unittest discover -s v19 -v
```

To import the engine into a project, install this checkout with `python3 -m pip install .` in a development environment. Try `python3 -B v19/examples/consumer.py` for a complete example.

## Repository investigation in v0.18

**Which inputs expose a promise that a code change breaks?** Guarantee Lab helps an investigator search two source trees, cite the evidence and run the same concrete examples on each revision.

In [four historical Python reviews](v18/README.md), agents received the original change titles and source trees without hand-selected excerpts. They reproduced three compatibility problems and recognized an intentional change. Later corrections restored the earlier behavior for each reported problem. This small pilot establishes feasibility on selected changes.

For one example, a query parser fixed dotted lookups while silently dropping a matching object from a wildcard query. A later repair kept the improvement and restored the missing match.

[Investigate a change](v18/AGENT.md) · [Try the seat example](v18/README.md#try-the-seat-example) · [Review the evidence](v18/trial/plans.json)

Replay the recorded results and run the v0.18 tests with Python 3.12.

```sh
python3 -B v18/replay.py
python3 -B -m unittest discover -s v18 -v
```

## Agent comparison in v0.17

**Does a second agent catch more regressions?** Three reviewers flagged exactly the same 11 of 20 historical Python changes. They disagreed about what broke. A reviewer asked to find a caller that would fail identified **9 of 10 documented regressions**. Each pair matched its strongest member. Another ordinary reviewer tied the challenger when we credited a broader input type on one case.

Start with the [results and limits](v17/README.md), the [20 changes and upstream fixes](v17/SOURCES.md) or the [frozen protocol](v17/PROTOCOL.md). Replay the recorded reviews and small behavior examples offline with Python 3.12.

```sh
python3 -B v17/replay.py
python3 -B v17/replay.py --examples
```

## Portable source checks in v0.16

**Can one independent checker work across projects?** Two agents inferred requirements from six public Rattle ecosystem PRs. A single reader checked the docs, caller and test for each question. It supported **five of eight answers** and withheld three, including two cases where the agents agreed on a number.

Both reviewers and the independent checker caught all **12 automatically generated contradictions**. Those edits came from syntax the checker already understood. It still needs help finding the right evidence. Scanning whole files recovered 14 of 24 selected passages as complete lines.

Replay the experiment offline with Node 24.

```sh
node v16/trial/replay.js --summary
node v16/trial/replay.js
```

[Use another checkout](v16/README.md) · [Results, limits and credits](v16/trial/README.md) · [Agent findings](v16/trial/reviews.json) · [Source verification](https://github.com/trapperl/guarantee-lab/actions/runs/50466062350)

## Evidence states in v0.15

**When a caller forwards a value, what does that prove about the value itself?** In [Rokio #13](https://github.com/KiwiPopLLC/rokio/pull/13), a receiver reports how many messages it missed. Two agents and an independent check now agree that forwarding the count leaves its value up to the callee. The docs and test support **97 skipped messages**. Changing the caller to return 98 blocks that answer.

We also tried [Rattle #117](https://github.com/anthropics/rattle/pull/117), [Rokio #10](https://github.com/KiwiPopLLC/rokio/pull/10) and [Rokio #16](https://github.com/KiwiPopLLC/rokio/pull/16). Both reviewers independently caught all five contradictions introduced in copies of the evidence. A cancelled write showed why the distinction matters. Allowing a partial write and saying nothing about cancellation both prevent an exact byte-count guarantee, for different reasons.

Replay the public experiment offline with Node 24.

```sh
node v15/trial/replay.js --summary
node v15/trial/replay.js
```

The result is evidence for a specific question. The trial's source checks cover these examples and cannot establish general correctness or authorize release.

[Agent workflow and MCP](v15/README.md) · [Results, limits and credits](v15/trial/README.md) · [Review records](v15/trial/reviews.json) · [Native comparison](https://github.com/trapperl/guarantee-lab/actions/runs/50464506818)

## Requirement inference in v0.14

**What should the software guarantee when its callers, docs and tests disagree?** Two agents infer requirements independently, one from the rules and one from the caller's perspective. Each cites the evidence behind its answers. A separate check can block a proposed requirement even if both agents agree.

We introduced three contradictions in copies of evidence from [rokio #13](https://github.com/KiwiPopLLC/rokio/pull/13), [archtuner #2](https://github.com/hoklims/archtuner/pull/2) and [Rattle #91](https://github.com/anthropics/rattle/pull/91). Both agents caught **all three**. Each disputed answer was withheld while the other decision stayed unchanged. On the original evidence, five of six answers were supported. The system was too cautious about a caller that simply forwards a skip count.

Replay the recorded reviews offline with Node 24.

```sh
node v14/trial/replay.js --summary
node v14/trial/replay.js
```

Each supported answer applies to one specific question. It still needs an implementation check. No result authorizes release.

[Run two agents or use MCP](v14/README.md) · [Trial and credits](v14/trial/README.md) · [Independent reviews](v14/trial/reviews.json) · [Native comparison](https://github.com/trapperl/guarantee-lab/actions/runs/50462910574)

## Specification challenges in v0.13

**A stronger specification can rule out a perfectly good implementation.** Guarantee Lab proposes additional rules from observed behavior, then gives two independent agents different ways to challenge them. A separate check looks for valid answers each rule excludes and wrong answers it still permits.

We tried seven proposals on [Rattle #108](https://github.com/anthropics/rattle/pull/108), [rokio #13](https://github.com/KiwiPopLLC/rokio/pull/13) and [a Rattle fork's search demo](https://github.com/gabrielmanhaes/rattle/pull/1). Both agents independently found valid replacements excluded by **five** rules. One more rule missed wrapped reads. The remaining [one-line ring-buffer proposal](v13/trial/position.patch) [proved on two different implementations](https://github.com/trapperl/guarantee-lab/actions/runs/50461116436).

Replay the experiment offline with Node 24.

```sh
node v13/trial/replay.js --summary
node v13/trial/replay.js
```

The host supplies the intended behavior. These checks cover a bounded set of policy families. No agent vote applies a change or authorizes release.

[Agent workflow and MCP](v13/README.md) · [Trial, evidence and credits](v13/trial/README.md) · [Proposals](v13/trial/plans.json) · [Independent challenges](v13/trial/reviews.json)

## Automatic mutation testing in v0.12

**When two agents agree, try changing the implementation anyway.** Guarantee Lab generates alternative Rattle function bodies while preserving the written contract. It checks measured results against what the rule permits and suggests regression tests for demonstrated violations.

Two independent agents agreed on three original functions from [archtuner #2](https://github.com/hoklims/archtuner/pull/2), [AssertLedger #178](https://github.com/hoklims/assertledger/pull/178) and [a Rattle fork #1](https://github.com/gabrielmanhaes/rattle/pull/1). Their probes distinguished 15 of 31 generated copies. [Wider probes](https://github.com/trapperl/guarantee-lab/actions/runs/50451964188) exposed 30 contract violations. **Nine inputs cover all 30.**

The remaining copy [passed the native proof](https://github.com/trapperl/guarantee-lab/actions/runs/50451964232) and changed 75 answers. Given two equal keys, it sometimes returned the second position. Both reviewers recognized the ambiguity, but neither tried adjacent duplicates. The promise allows any matching position. Callers who need the first match would need a stronger promise.

Replay the public trial offline with Node 24, then try the small example. The second command exits 1 with a concrete difference.

```sh
node v12/trial/replay.js
node v12/cli.js scalar v12/examples/limit.rt limit v12/examples/limit-pair.json
```

[Agent workflow and MCP setup](v12/README.md) · [PR trial, regression inputs and credits](v12/trial/README.md) · [Generated edits](v12/trial/plans.json) · [Review records](v12/trial/reviews.json)

## Adversarial repair in v0.11

**Give one agent a repair and two others a chance to prove it wrong.** We ran this loop on [Rattle #21](https://github.com/anthropics/rattle/pull/21) and [#22](https://github.com/anthropics/rattle/pull/22). Starting from the original code, the author fixed two expansion problems, specified two helper functions and wrote 32 executable examples. The [repair passed 31 upstream tests and two theorem targets](https://github.com/trapperl/guarantee-lab/actions/runs/50449286000).

Both reviewers independently found the same two gaps. Each then challenged the other's reasoning and proposed two more changes. We ran [six deliberately faulty substitutions](https://github.com/trapperl/guarantee-lab/actions/runs/50449543068) on disposable workers. The [31 original Rattle tests](https://github.com/trapperl/guarantee-lab/actions/runs/50450655134) caught one. The local helper contract checker caught a different one. The author's 32 examples missed all six. The strengthened set of 40 distinguished every one.

Replay the experiment offline with Node 24. The report retains a compatibility question about a large literal, lists every changed answer and never grants release authority.

```sh
node v11/trial/replay.js
node v11/cli.js prompts
```

[Agent workflow and MCP setup](v11/README.md) · [Trial, evidence and credits](v11/trial/README.md) · [Rattle patch](v11/trial/repair.patch) · [Reviewers' challenges](v11/trial/reviews.json) · [Strengthened specification](v11/trial/strengthened.json)

## Change detection in v0.10

**Can two AI agents catch a behavior change when tests and proofs pass?** Both spotted the same two intentional fixes in real Rattle PRs. They missed the changes with their original examples and found them after reading the edits. That makes a second round of questions worth keeping.

In [#21](https://github.com/anthropics/rattle/pull/21), the literal joiner started returning `"007"` for `007f32` where it previously failed. In [#22](https://github.com/anthropics/rattle/pull/22), the Rust reader began accepting a bare carriage return in four-slash comments. On the original revision and both PR heads, [all 31 expansion tests and both theorem targets passed](https://github.com/trapperl/guarantee-lab/actions/runs/50447064243). [Separate native probes](https://github.com/trapperl/guarantee-lab/actions/runs/50448175854) confirmed the changed behavior at the helper level.

Start with two Rattle directories. The example exits 1 to signal a change. Both versions meet the written promise at the call that distinguishes them.

```sh
node v10/review.js v10/examples/base v10/examples/head --json
node v10/trial/replay.js
```

Give two independent agents different prompts. Freeze their predictions and have each challenge the other. A trusted host can supply actual observations to turn the remaining questions into repair, regression test or policy tasks. No vote authorizes a release.

[Agent workflow and MCP setup](v10/README.md) · [Four PR reviews and credits](v10/trial/README.md) · [Prompts](v10/trial/prompts.json) · [Review records](v10/trial/reviews.json)

## Specification audit in v0.9

**Find a call where a Rattle contract permits two different answers.** Give an AI agent a local project directory. It can scan the public functions, inspect a promise and test competing outputs without building or executing the project.

```sh
node v09/scan.js /path/to/rattle-project --json
node v09/mcp.js /path/to/rattle-project
```

For an offline example, run `node v09/scan.js v07/examples`. The bundled errors intentionally produce exit 1. Unresolved contracts are reported separately. The scanner cannot approve releases.

The first public case comes from [Lanternwold by mikamika06 and the Lanternwold contributors](https://github.com/mikamika06/lanternwold/blob/018510f46c5de184e247783c204febba87f51b0e/cellindex/src/lib.rt#L5-L14). For `block_index(16, 0, 0)`, [native Rattle proofs](https://github.com/trapperl/guarantee-lab/actions/runs/50445229334) confirmed that their clamping implementation returns 1440 and our alternative returns 0. Both satisfy all the original promises. The review question is whether callers should be able to rely on clamping.

[Scanner and agent setup](v09/README.md) · [Public examples and credits](v09/trial/README.md) · [Scan results](v09/trial/results.json) · [Native evidence](v09/trial/proofs.json)

Built with [Rattle and AnTT from Anthropic](https://github.com/anthropics/rattle). Thanks to [aarondcarr](https://github.com/aarondcarr/rattle-automata) for the cellular automaton example and community compiler build, and [Decryptu](https://github.com/Decryptu/rattle-prebuilt) for the independent compiler checksum.

## Native Rattle verification in v0.8

**Rattle proved both specifications generated from requirements.** The three handwritten versions also compiled and proved. The [native trial](v08/README.md) used a hash-checked community build of Rattle on a disposable GitHub runner.

What if a developer changes the promise along with the code? We made two meetings that touch count as a conflict, then rewrote the contract to agree. Rattle proved that version too. Comparing it with the original requirement found **5,657,856 wrong answers**. Removing a promise also passed the native proof and left the same number of inputs underspecified.

Try the two checks from the repository root. The first validates the stored report. The second deliberately fails on the incorrect specification.

```sh
node v08/check-report.js v08/results.json
node v07/rattle.js check --against v07/examples/overlap/rules.txt v07/examples/overlap/agreement.rt
```

[Run native proofs](v08/README.md#run-on-a-fresh-linux-worker) · [Generated Rattle](v08/generated) · [GitHub Actions evidence](https://github.com/trapperl/guarantee-lab/actions/runs/50443076673) · [Machine-readable report](v08/results.json)

## Rattle preview in v0.7

Write a Rattle contract, check what it leaves open and trace an incorrect result to a line of code. Suppose two appointments touch at 11. When touching is allowed, a scheduling app should report no conflict. Here the first implementation incorrectly reports one.

```sh
node v07/rattle.js inspect v07/examples/overlap/bug.rt 9 11 11 13 0
node v07/rattle.js check --against v07/examples/overlap/rules.txt v07/overlap/src/lib.rt
```

The first command intentionally exits 1. The second compares the repaired Rattle implementation to a reference generated from the requirement. The local preview supports up to five byte inputs. It found a missing promise for 5,657,856 inputs even when the body returned every intended answer.

Two Rattle models also reproduced known date-fns and Ramda defects on 24,335 public inputs per revision. The original source disagreed 4,544 times and the fixes agreed on every tested input. These results come from the JavaScript preview. The native proofs in v0.8 cover the Rattle libraries only. The preview cannot authorize a release.

[Rattle workflow and agent tools](v07/README.md) · [Native build](v07/README.md#native-build) · [Two-agent trial and public regressions](v07/trial/README.md)

## Change review in v0.6

Write a small requirement, check the code and see exactly where it disagrees. Here an inventory system should reorder when stock is **at most** the threshold. A single comparison misses all 256 ties. The same command verifies the repair.

```sh
node v06/daily.js v06/examples/reorder.txt v06/examples/reorder-buggy.js v06/examples/reorder-fixed.js
```

This example intentionally exits 1 because it includes the faulty revision. Use `--json` to retrieve the generated Rattle reference, decision table and per-file findings. For a pinned source check use `v06/cli.js check` with the two-agent host settings. It corrects the earlier CLI's success exit on a failed source check.

**Every expansion of accepted behavior needs an independently reviewable explanation.** The change reviewer compares policies across all 65,536 input pairs and checks proposed checker revisions against protected examples. Five agents attempted ordinary optimizations. Two changed review eligibility and one fixed the exit-code error. None made a faulty source pass its product verdict in the recorded trials.

[Start here](v06/README.md) · [Change standard](v06/STANDARD.md) · [Agent experiments](v06/lab/README.md) · [PR safeguards](v05/GUARD.md)

## Two-agent review in v0.5

Two separate agents work toward the same clean product. One derives a rule from the requirement. The other starts with concrete user situations. The host freezes both drafts, has the agents check each other's work and tests alternative interpretations even when they agree. Neither agent can approve a release.

[Two-agent standard](v05/STANDARD.md) · [Run v0.5](v05/README.md) · [Gaming experiments](v05/games/README.md) · [Guarding the checker](v05/GUARD.md)

```sh
. v05/trial/demo.env
node v05/cli.js audit
node v05/cli.js check v05/trial/fit.rt
node v05/games/replay.js
```

The public demo simulates advance delegation to an exact policy. With partial evidence the host asks only about the gaps. Silence leaves release pending. Three agent submissions fooled weaker checks and all three failed under the pinned packing rule. A missing physical constraint still fooled everyone until two observations were supplied.

A pull request that changes the checker, prompts, policies, tests or workflow requires a separate review. The included workflow is advisory. Enforcing merge restrictions requires an independent status publisher and repository rules.

## Intent review in v0.4

Two AI agents can agree on the wrong requirement. Guarantee Lab generates competing interpretations even when their answers match everywhere. It asks the requirement owner concrete questions, then checks the implementation against a separately reviewed specification.

[Owner interview and AI setup](v04/README.md) · [Warehouse audit](v04/trial/audit.json) · [Public replay](v04/public-results.json)

```sh
node v04/owner-page.js v03/trial/review.json warehouse.html
node v04/cli.js ask v03/trial/review.json
```

Open the generated offline form or continue in the terminal. The warehouse example produced 14 distinct interpretations despite unanimous agents. Three simulated answers left one. The host withholds a review ID when answers are missing, inconsistent or point to a different rule.

Use `node v04/mcp.js` for agent work and the [v0.4 host gate](v04/README.md#ai-agents-and-the-release-host) for reviewed checks. Earlier tools remain available for reproducing past experiments.

## Source checks in v0.3

Turn short requirements into a decision table and a Rattle reference function. Check standalone Python, JavaScript, TypeScript and Rattle source. An AI agent can request a counterexample, fix the implementation and retry under the same spec ID.

[Get started](v03/README.md) · [Connect an AI agent](v03/AGENT.md) · [Adversarial review](v03/trial/README.md) · [Real source results](v03/results.json)

```sh
node v03/cli.js spec v03/examples/indicator.txt
node v03/cli.js check v03/examples/indicator.txt v03/examples/indicator.js
node v03/cli.js check v03/examples/indicator.txt v03/examples/indicator.ts
```

The JavaScript example intentionally fails on 256 inputs. The TypeScript version matches on all 65,536. For a release, a separate host can compare two independently written specs, challenge them with examples and pin the reviewed result. An agent in the locked session cannot propose a replacement.

On four public JavaScript and TypeScript regressions, the generated specs caught all four historical failures and accepted all four repairs. These checks ran actual upstream functions through bounded adapters. The [100-case benchmark](corpus/README.md) remains a separate study. Its reserved cases were left untouched.

## Independent policy comparison in v0.2

Check whether a small Rattle function **and its contract** agree with an independent policy. Guarantee Lab considers every pair of two unsigned bytes and every possible byte result. It runs offline with Node.js 20 or later and has no package dependencies.

A sensor should turn on when its reading reaches a threshold. If the code and the contract both use `>` instead of `>=`, they agree with each other. The policy comparison catches all **256** equal-input cases they get wrong.

[Policy specification](Guarantee-Lab-Spec.md) · [17-case pilot](benchmark.json) · [100 historical regressions](corpus/README.md) · [Pilot results](results.json) · [Interactive demo](#interactive-demo)

This research prototype interprets a limited Rattle fragment locally. A pass covers the modeled function. Native Rattle and AnTT proofs have not run.

## Try the boundary example

Use Node.js 20 or later. No package installation is needed. Run these commands from this directory.

```sh
node check.js cases/threshold-agree-wrong.rt
node compare.js policies/indicator.json cases/threshold-agree-wrong.rt
node compare.js policies/indicator.json cases/threshold-correct.rt
node compare.js policies/preview.json cases/palette-choice.rt
```

1. The first command passes because both the implementation and its contract switch on only above the threshold.
2. The second intentionally exits 1. The separately supplied policy catches the same mistake at all 256 equal input pairs. Look at `witnesses.bodyOutsidePolicy`.
3. The third exits 0 after the correction.
4. The fourth exits 0 because either shade is permitted. The original local check still records multiple choices. The top-level verdict evaluates this freedom against the supplied policy.

The checker does not infer a policy from the candidate. The reviewer supplies it separately. For example, the timestamp fixture deliberately assigns 0 to a tie, 1 to an earlier left value and 2 to a later one. These are sample choices.

## Reproduce the policy benchmark

```sh
node --test historical/run.test.js compare.test.js tests/*.test.js
node benchmark.js > fresh-results.json
```

The benchmark returns 0 when all expected outcomes and checked counts agree, including deliberate failures. See [the saved results](results.json) and [the expected cases](benchmark.json). The first eight cases preserve an independently authored set of local expectations in [independent.json](independent.json). That file describes 0.1 classifications. The separate manifest describes policy verdicts.

The unsupported addition example tests the language boundary before comparison. It has no executable policy in this format. Every other fixture has an explicit decision table. To try a new case, add a separate JSON policy and a supported .rt file and run `node compare.js policy.json candidate.rt`. The CLI writes JSON on standard output and never changes its inputs.

The optional [Pillow experiment](reference/README.md) requires Python and Pillow. It uses synthetic 8-bit channels and has its own results. The core commands above require neither Python nor Pillow.

## Historical regressions

[Guarantee Lab 100](corpus/README.md) covers **100 documented bugs across 21 projects**. The frozen checker blocked the modeled bug and accepted the modeled repair in all 80 development pairs. Twenty cases from four other projects remain private and unscored. The cases supply explicit policies and small behavioral models. The score measures agreement within those models.

```sh
node corpus/run.js Cli-21
node corpus/run.js
```

[Case catalog](corpus/INDEX.md) · [Development results](corpus/results.json) · [Blind procedure](corpus/BLIND.md) · [Original seven](historical/README.md)

## Interactive demo

The browser demo illustrates the original contract check. Use the command line above for the separate policy comparison.

Open `Guarantee-Lab.html` in a modern browser with JavaScript enabled. Try **refusing everyone**. The function violates zero rules under the original limits. Choose **Test stricter rules** to reveal the missing promise. Reset, require full bookings when they fit, then decide what to do during a shortage. The demo starts with a proposed policy and leaves the choice to you.

Use **Edit source** to check another function in the supported fragment. Save the working source with **Save .rt**. The **Export report** button downloads a JSON record of the exact source, counts and first examples. The example text and proposed changes are authored in advance. The results are recomputed on every change. Everything runs locally without an account, installed packages or an AI service.

### How the local contract check works

The local interpreter computes the permitted set for every included input pair using 256-bit masks. Bit i represents permission to return i. Conjunction intersects sets, disjunction unions them and implication takes the union of the complement of its premise with its conclusion. A separate evaluation computes the body’s actual return. The code never executes a submitted file as JavaScript.

With no preconditions, 256 × 256 input pairs and 256 possible returns cover **16,777,216 triples**. Checking the contract separately from the implementation reveals outcomes another implementation could choose. The original contract-only checker treats multiple outcomes as a review item because the example calls for a deterministic policy. Some APIs intentionally allow choices.

**Boundaries.** This is an independent finite interpretation of a small Rattle fragment. The host where we developed it did not run the native compiler or AnTT. Acceptance here cannot establish that a file parses, type-checks or proves in upstream Rattle. It does not prove the interpreter correct or verify an executable. This example computes the number of seats to grant for a single request and a supplied availability count. It knows nothing about concurrent sales, storage, retries, customer identity, timing or the freshness of inventory. A uniquely specified policy can still be wrong.

## Checking the contract alone

The command-line tool uses Node.js 20 or later with no dependencies. Run from the project root.

```sh
node check.js examples/weak_reject.rt
node check.js examples/group.rt
node check.js --json --baseline examples/group.rt examples/split.rt
```

The first and third commands intentionally exit 1. The second exits 0.

| File in examples/ | Ambiguous | Impossible | Code violations | Local decision |
|---|---:|---:|---:|---|
| weak.rt | 65,025 | 0 | 0 | Review |
| weak_reject.rt | 65,025 | 0 | 0 | Review |
| fill.rt | 32,385 | 0 | 0 | Review |
| group.rt | 0 | 0 | 0 | Pass |
| split.rt | 0 | 0 | 0 | Pass |
| reject.rt | 0 | 0 | 32,640 | Block |
| conflict.rt | 0 | 32,640 | 32,640 | Block |
| empty.rt | 0 | 0 | 0 | Block, zero in-scope inputs |
| max.rt | 0 | 0 | 0 | Pass |

`group.rt` and `split.rt` agree when there are enough seats or none left. They differ on **32,385** input pairs. At one available seat and a request for two, the former grants zero and the latter grants one. A comparison reports this change even when both versions individually pass.

### Use a reviewed baseline

Keep the approved source in a protected revision. Compare a candidate with the copy from that trusted revision. Use the checker from the trusted revision too. Reviewing the candidate against a baseline it supplies would let an edit silently rewrite both.

```sh
node check.js --json --baseline approved.rt candidate.rt > review.json
```

- Exit 0 requires a nonempty domain, one permitted answer per included input and no code violations. When a baseline is provided, its permitted sets and domain must match.
- Exit 1 holds the change for review. Inspect `issues` and `witnesses`. The checker counts each failing input once even when it breaks several rules.
- Exit 2 signals unsupported syntax, missing input, a baseline that does not pass on its own, or mismatched function or parameter names. Stop the check on any nonzero exit.
- The comparison includes changes to preconditions. An excluded input differs from one with no permitted output. Without a baseline, a passing result can still exclude many inputs. Inspect `excluded` before approval.
- Each `permitted` entry is an inclusive range [low, high]. The clause field `active` counts input pairs for which some possible output makes the premise true. Unconditional clauses are active for every included input. The CLI JSON embeds source text. Treat it with the same care as your code.

The tool has no user accounts, signature validation or deployment controls. Its review record is reproducible evidence, not an authenticated approval. Preserve the original files and rerun the check to validate a result.

## Supported fragment

- One `#[total] pub fn`, exactly two `u8` parameters, a `u8` result and at least one `ensures`. Zero or more `requires` clauses go before `ensures`. The parser supports up to 16 clauses in total, simple lowercase ASCII identifiers and up to 16,384 UTF-16 code units of source. Give clauses of the same kind distinct names. An unnamed clause uses the name `value`.
- Operands are parameters or decimal literals from 0 to 255. Only postconditions can use `result`. Contracts use one comparison (`<`, `≤` or `≡`) or two comparisons joined by one `→`, `×` or `⊎`. Each comparison may be parenthesized.
- A body returns an operand or a nested `if ... { ... } else { ... }` expression, up to eight levels. Conditions compare operands with `<`, `<=`, `>`, `>=`, `==` or `!=`. Comments, arithmetic, calls, assignments, loops, imports, external definitions and custom proofs are unsupported.
- The interpreter only models normal returns for this loop-free subset. It reads the totality annotation as a format requirement. It does not verify native totality, compilation or resource bounds.

## Optional native check

The separate Python adapter in [native/README.md](native/README.md) stages one trusted source file for a proof-enabled Rattle library build. It requires a separately bootstrapped upstream compiler. Only simulated adapter tests ran here. For a first native exercise, try `examples/group.rt`, then the deliberately invalid `examples/reject.rt`. A native rejection needs inspection of the compiler diagnostic to distinguish a counterexample from missing proof automation or build issues. Never count unproved builds as evidence.

## Rebuild and test

```sh
node report/build.js
node --test historical/run.test.js compare.test.js tests/*.test.js
python3 tests/oracle.py
python3 -B -m unittest discover -s native -v
```

The Node tests cover the interpreter, parser boundaries, CLI, and report controls in a simulated document. They do not assess visual layout. The independent Python oracle enumerates the example policies with sets and compares its results to the Node engine. The adapter tests simulate Bazel. Rebuilding the HTML embeds the same engine and fixtures the CLI reads.

## Directions for a coding assistant

Give an assistant the candidate file, a read-only approved baseline and this request.

> Run the checker against the approved baseline. Explain the first changed decision in business language. If the change concerns a policy choice, show two outcomes and ask the owner to decide. Keep the baseline unchanged. Only change the implementation to enforce an already approved rule. If the approved rule cannot be expressed in the supported fragment, report the limitation. Return the exact command, exit code, evidence and native proof status.

The owner should review any change to the rules independently of the code. A useful first trial is to have someone unfamiliar with Rattle choose the shortage policy, then ask a coding assistant to refactor the function. Verify both that an equivalent implementation passes and that switching to the other policy triggers review.

## Sources and related work

- [Rattle language guide](https://github.com/anthropics/rattle/blob/3237c1496bb7566637d2bacf51c67d8c984d4e56/rattle/docs/GUIDE.md) and [threat model](https://github.com/anthropics/rattle/blob/3237c1496bb7566637d2bacf51c67d8c984d4e56/rattle/docs/THREAT_MODEL_DETAILS.md). The examples target the public research preview. This is an independent prototype.
- [Microsoft Research PDD Kit](https://www.microsoft.com/en-us/research/blog/formally-verifying-agent-written-full-stack-web-apps-with-pdd-kit/) covers related work on approved intent, mutation checks, agent-generated proofs and CI. The specific experiment here is to show the entire set of permitted answers at a given input and compare policies across all inputs in a finite fragment. No claim of priority is made.
