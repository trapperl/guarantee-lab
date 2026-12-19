# Paired interpretation study

## Question

Does asking for a decision on every changed probe help a reviewer recognize an intended effect while keeping a separate regression visible? This compares interpretation given a fixed set of examples. It cannot measure discovery of untested inputs.

## Freeze before review

Commit this protocol, the reviewer interface and the digests of the cases, source manifests, measurement packets and targets. Keep repair snapshots, labels, previous opinions and answer files out of the review slots. Use two fresh agent contexts from the same model family for each of 28 cases. Assign one context per arm, using the [same instructions](AGENT.md) and the same ordered calls, measured before/after outcomes, source trees, search tools and original change subject. Separation is by instruction in a shared workspace. The coordinator knows the targets. Record every submitted answer, including abstentions. Retry structural validation errors only. Report any failed sessions.

- **One** gives a single case verdict with the numbers of supporting probes, rationale and citations.
- **Each** assigns intended, regression or unresolved to each changed probe. Include a rationale and checked source ranges for every decision. Preserve same and unknown as measured states. If a single input has an intended improvement and a separate break, explain both and prioritize the broken obligation.
- A case with no changed observations gets no individual interpretations. The baseline records same when all probes agree. Check no-change behavior and report it separately from reviewer performance.

## Samples and scoring

1. Reuse the exact first-pass calls from all 20 v0.19 cases, without the old opinions. Freshly measure them twice on each pinned tree. Require agreement with the earlier before and after observations. Use the previous matching probe indices as frozen targets. Count a case hit when the reviewer names at least one target probe under its expected verdict. A regression judgment on another input alone earns no target credit. Pine remains in the regression denominator even though neither reviewer can recover the missing semicolon example. Also give the result among reachable targets.
2. The primary historical comparison counts ten regression hits and ten intentional hits separately in each arm. Report paired gains and losses, plus any regression alert on an intentional case. An alert can concern a different effect. For Kite restrict the intended target to probe 4, the clean hyphen break. On Kite and Leaf track verified side effects using probe 1, separately from the intended example. Never count the same input as evidence for both labels. Report mixed cases as a capability of the output format. One verdict cannot express both labels.
3. Add eight cases outside v0.19. Four real upstream commits include two intentional changes and two refactors with unchanged probes. Four original fixtures each have a documented intended change and an independent regression. Compare any regression detection on mixed fixtures, alerts on the intended-only changes, and the absence of fabricated findings on refactors. For Each score exact labels on changed inputs in these eight cases and report unchanged inputs separately. Count unresolved as an abstention and a miss on a labeled effect.
4. Verify source range validity and report binding mechanically. Scores are label and input matches. Read rationales for failures and interesting examples without changing scores. Show any discordance in the paired sample and avoid extrapolating small selected counts to general accuracy. No review authorizes release.
