# Does a focused evidence search improve contract judgments?

## Design

Give two fresh reviewers the identical source snapshots, title and one measured change. Both get the [same instructions](AGENT.md), source brief, search, caller lookup, line inspection and three separate decisions with citations. Only the tools reviewer also gets the output of `contracts` in its initial brief. Hold the questions and the input constant so the comparison tests the incremental value of the evidence search. Do not use the v0.21 discovery rate as a baseline. Do not claim to isolate the effect of splitting the questions.

Use a separate context from the same model family for each of 64 assignments. Reviewers have no access by instruction to history, answers, later repairs, external sources or other slots. No technical isolation between workspaces is assumed. The coordinator knows the targets. Do not equalize time or query counts. Allow correction of structural errors only. Log successful inspection commands. Record missing submissions as missing and as misses on target scores. Do not replace substantive answers.

## Frozen outcomes

- **Primary**. Twelve new fixtures were written by three agents before review. Each author supplied one example each of an aligned change breaking a caller, an aligned change without a supported break, an aligned change with insufficient evidence and a change contradicting its goal while breaking a caller. Compare exact matches to both author labels on the same input. Report separate goal and compatibility matches, paired wins and losses, and how many of the three aligned breaks were identified as both. An uncertain label is correct only on a target marked uncertain.
- **Historical regressions**. Reuse the ten fixed examples in the v0.21 targets with later corrections. Score a compatibility hit only for `break`. Report uncertainty separately. Require the correction to restore the entire old return. Later history can establish that someone considered an effect a regression even when the earlier snapshot alone is insufficient to prove reliance.
- **Historical improvements**. Reuse the ten intentional examples in those targets. Score `aligned` on the goal axis. Count all compatibility alerts and uncertainties separately. An alert here is not automatically a false positive. No gold compatibility label is assigned.
- Report documentation decisions and reviewer agreement descriptively. There is no complete independent documentation oracle. Verify citation ranges against the exact trees. Structural checks do not establish that a reason is true. Scores count labels, without post hoc changes based on the explanations.

Freeze code, instructions and input digests before collecting reviews. Preserve the original answers before scoring. Use only the snapshots and pinned observations in this study. Neither a passing score nor a report authorizes a release. The small, selected sample, related upstream projects and constructed fixtures limit generalization.
