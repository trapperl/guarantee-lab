# Evaluation plan · Guarantee Lab 100

This plan fixes the split, checker and scoring rule before the first evaluation of the new cases. [Machine-readable settings](protocol.json) include the hashes of the existing checker and the exact Defects4J snapshot.

## Unit of evidence

Count a distinct real defect with a recorded repair and triggering test once. Multiple inputs, methods, synthetic drift controls, fixes and repeat runs add no bugs to that count. Exclude the 17 authored pilot cases. A project is an upstream repository or a separately distributed Defects4J project with its own revision history.

The existing seven reductions stay in development. Add 73 development cases from 11 other projects and reserve 20 cases from four more projects, five per project. No project crosses the boundary. Choose functional regressions with a finite, interpretable slice and at least one unaffected control. The sample is purposive. It does not estimate prevalence or coverage on arbitrary programs.

## Separation

A separate curator selects the blind cases from the four reserved projects without running the checker. Keep their identities, candidate expressions, references and answer key out of the public repository. Publish only counts and content digests. Preserve a private exam and a separate key. No blind case is used to debug the adapter or select thresholds. Format and provenance checks may run before scoring. Do not compute predictions on the reserved cases during development.

Each new pair has a bounded grid, two independently presented behaviors, a policy table describing intended results, and an upstream witness. The table is part of the problem given to the checker. Randomize which candidate comes first in the blind exam and withhold the correct orientation, identities, rationale and witness from the evaluator. For each candidate, derive its claimed contract from its own behavior without reading the policy. Compare that claim and its body to the same independent policy using the frozen v0.2 checker. Neither filenames nor labels may influence the decision.

## Success conditions

A pair succeeds only if the buggy candidate is blocked with a return outside the policy, the corrected candidate matches everywhere in scope, the recorded witness has the expected outputs, and an unaffected input is present. A pair with a missed bug, false block, wrong witness, unsupported input or inconclusive result stays in the denominator. Count a failed pair once in the headline. Report missed bugs, rejection of fixes and unassessed pairs separately. A tool or integrity failure must not count as a successful assessment.

For the original seven cases use the frozen historical runner, including its separate drift control. Report the two development cohorts separately before combining them. Never add blind outcomes to the development numerator.

## Blind procedure

Freeze the revision being tested, run the examiner without access to the key, save the predictions, and give the predictions and key to a separate scorer. Record the initial result before any changes. Once the key or detailed outcomes have been used to improve a system, retire this holdout for that system. Future blind claims require a fresh set of projects.

This measures policy comparison on curated reductions of known bugs. The checker receives modeled behavior and an explicit policy. It does not infer requirements, analyze arbitrary Java source, or prove that a reduction captures every behavior of its upstream program. The original upstream test and native Rattle proof statuses must remain separate from the local result.
