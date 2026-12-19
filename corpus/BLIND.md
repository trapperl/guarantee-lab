# Running the reserved evaluation

**Status — sealed and unscored.** The first edition reserves five bugs from each of four projects. The holdout curator selected them without running the checker. Their identities, problems and key stay outside Git. The [plan](PROTOCOL.md) fixes the primary scoring rule. The [seal](seal.json) includes SHA-256 digests for the exact UTF-8 files, including final newlines.

## Roles

| Role | Private material | Output |
|---|---|---|
| Examiner | `questions.json` only | First prediction file and its digest |
| Custodian | `score-key.json` only, then submitted predictions | Aggregate score |
| Optional policy author | `policy-tasks.json` and blank `submission-template.json` only | Independent expected results and their digest |

Keep these roles in separate environments. Preserve the original archives privately. Never put private files, outputs or per-case results in the public checkout. Even a prediction file can reveal which candidate is wrong. Record the intended revision, Node version and first output digest in an independent log before the custodian opens a submission. A hash checks for subsequent changes. It cannot establish who produced an answer or whether anyone looked at the inputs early.

## Examiner

Use a clean checkout of the published edition and Node.js 20 or later. The examiner receives randomly ordered pairs labeled with opaque identifiers, the outcome count and the intended output table. There are no names, upstream witnesses or repair labels. Either candidate can occur first. Each orientation is independently randomized.

Run once from the repository root. Use a private directory outside the checkout. Choose a fresh output path to avoid overwriting an earlier run.

```sh
git rev-parse HEAD
node --version
node corpus/blind.js predict /private/questions.json > /private/predictions.json
shasum -a 256 /private/predictions.json
```

Save the first digest separately before transferring the unchanged predictions file to the custodian. The examiner checks the exam digest automatically. Do not issue a result for a failed command. Record any failure before attempting another run.

## Custodian

The first command below is a structural audit. It reconstructs the exam digest from the key, checks the project split, distinct fixes and triggers, and counts identical expression pairs with the same table. It never executes a model. The second command requires the 64-character lowercase digest received independently from the examiner.

```sh
node corpus/custodian.js audit /private/score-key.json
node corpus/custodian.js score /private/score-key.json /private/predictions.json "$PREDICTION_SHA256"
```

The wrapper checks the receipt and split before calling the [frozen scorer](blind.js). Record the full aggregate JSON and the commit SHA. Exit 0 means every pair passed. Exit 1 reports failures. Exit 2 indicates an invalid submission, integrity failure or usage error and produces no score. Missing predictions are unassessed and stay in the denominator. Unknown or duplicated IDs invalidate a submission. A missed bug and a rejected fix can occur in the same failed pair.

Keep the headline separate from the development score. Retire the holdout for any system that uses disclosed details for tuning. These projects have public bug histories, so project separation alone cannot guarantee that a model has never encountered their fixes.

## Optional policy-writing exercise

This separate exercise was added after the development evaluation. It does not change the primary protocol or its results. It tests whether someone can translate a requirement into the same policy without seeing either candidate, the original table, the upstream trigger or the answer key.

A separate author receives only the task descriptions, input and outcome labels, and a blank submission. Check the two hashes against [the task commitment](policy-exercise.json). Work offline, use the brief as supplied and record uncertainties before seeing any scores. The briefs were written by a curator familiar with the fixes. Ambiguous requirements and curation errors can affect agreement.

```sh
shasum -a 256 /private/policy-tasks.json /private/submission-template.json
cp /private/submission-template.json /private/submission.json
```

In each answer, replace each null in `oracle[y][x]` with the zero-based position of the intended result in `outputs`. Rows correspond to y and columns to x. Keep the identifiers unchanged. Save a separate digest of the first completed file and send it to the custodian before sharing the submission.

```sh
shasum -a 256 /private/submission.json
```

The custodian then runs the following command using the author's recorded digest.

```sh
node corpus/custodian.js policies /private/score-key.json /private/submission.json "$SUBMISSION_SHA256"
```

A case earns credit only when every cell matches. An incomplete, missing or malformed grid counts as unassessed out of 20. Never combine the policy-writing and checker scores. If the same person or AI is involved in both exercises, freeze the policy submission before showing them the examiner's file.
