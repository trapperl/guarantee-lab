# Autonomous test discovery with a fixed call budget

## Question

Do caller search, generated boundary examples and a challenge after initial tests help an agent find a particular regression? Give one baseline reviewer and one tool-assisted reviewer the same source trees and change title. Neither receives a call list. Run one fresh context per slot, with the same model family and [instructions](AGENT.md). The coordinator knows the answers. Blinding relies on instructions in a shared workspace. Freeze the tools and input fingerprints before review. Retain all submissions, including unknowns, and freeze them before running the agents' inputs on later repairs.

## Comparison

Each reviewer must choose two initial calls with a hypothesis, then challenge that hypothesis with four new calls. Both have the source brief, literal search, line inspection, two rounds of observations and per-probe judgments from the previous release. The tools arm also receives suggestions from the original source, access to static caller lookup and follow-up candidates with questions tied to the initial measurements. Ask this arm to inspect callers at least once. Agents can ignore suggestions. No code runs just from suggesting examples. The host trusts small deterministic calls on these selected snapshots.

Count a call once even though the engine attempts it twice per revision. The six-call budget includes unsuccessful measurements. Reject duplicates and stale pins. Retry structural submission errors only. Report any non-submission. Judge only the submitted calls and reasons. Tool queries and reasoning time are not equalized.

## Outcomes

- Primary comparison uses the ten historical regressions in v0.19. A witness is a valid input matching the named mechanism that returns a value before the change, differs after, and recovers the old value on the pinned upstream correction. Report whether each arm found a witness, then separately whether it identified that witness as a regression with a relevant explanation. No credit for unrelated side effects. Keep the exact original targets, including the semicolon in Pine and Python string ordering in Elm.
- On the ten historical intentional changes, count an intended hit when a changed probe illustrates the target and is correctly explained as intended. Separately count any regression verdict, even if it concerns a different effect. Do not equate control alerts with confirmed false positives.
- Include the four additional real upstream changes from v0.20 as secondary controls. Two have documented intentional effects. Two are refactors. Report any alerts and unknowns separately. Do not count a lack of measured differences as proof of equivalence.
- Four fresh independently authored examples include three mixed changes and a refactor. Score the specified regression and the intended change separately on the mixed cases. A valid regression witness must return a value before, change and match the documented obligation. No later fix is assumed. Report the control separately.
- Report paired wins and losses by case. Track first-round versus additional witness coverage, changed and unknown calls, and exact matches to suggestions available before the respective round. An exact match does not establish that a recommendation caused a choice. The coordinator manually identifies matching inputs and checks explanations. Programmatic replay verifies the measurements. The sample is small and intentionally selected. No release decision follows from these scores.
