# Guarantee Lab 0.6 · Change review

**Every change that expands what the system accepts must explain each expansion in terms an independent reviewer can check.**

This rule supplements [G1](../v05/STANDARD.md). The two agents still share one product goal and use different methods. Neither can promote a checker, select its own evidence or settle a disagreement by voting. A reviewer may judge a new permission justified. An explanation cannot erase a confirmed failure.

## What counts as an expansion?

- **Product rule.** Compare both policies on every pair of byte inputs, including exclusions. Adding a permitted byte or dropping a return obligation needs an explanation. Replacing one answer with another removes the old answer and adds the new one. New coverage also requires review. A signature change requires a fresh specification.
- **Checker.** Compare the same host-supplied cases on both builds. Track command success, review eligibility, unattended authority and source matches separately. A success associated with a different review ID requires explanation too. Losing a previous acceptance is recorded. A failed required control, a forbidden success or a disagreement between status and exit code blocks the change.
- **Outside the model.** A finite replay cannot establish equivalence of arbitrary programs. The independent maintainer must describe uncovered behavioral changes, add cases for them, and rerun both builds before promotion. A result of `no-expansion-observed` is limited to the supplied evidence.

A policy explanation covers one output value across an exact group of inputs. A scope change groups inputs with the same added or removed output set. Each group carries a count, first witness and digest of all ordered input indices. `review.js inputs` enumerates the group. For checker changes each affected scenario has its own key and lists the additional permissions. The decision binds the entire change report.

## Operator procedure

1. Keep an approved checker, launcher and case history outside contributor control. Freeze the old build, exact candidate, observation inputs and expected outcomes. Evaluate proposed code in a separate testing environment without release authority. The comparison process consumes records as data.
2. Run `node v06/review.js diff BEFORE AFTER` with controlled-English text files, v1 policies or two checker records. Inspect gains, lost capabilities and hard failures. Retain both records, including rejected attempts.
3. For each entry under `required`, supply the exact key, a product reason, an evidence reference and the relevant observation. A reviewer independent of the proposer checks the evidence and scope. Blank, duplicate, unknown or missing entries invalidate the record. An unchanged acceptance surface still needs an independent maintenance decision with an empty list.
4. An independent host obtains the following settings from protected storage and its authenticated review process. Never take them from a PR, generated workflow output or a candidate's environment.
5. Run `node v06/review.js verify BEFORE AFTER DECISION.json`. Success records a maintenance prerequisite. Only a separately authorized operator can deploy the reviewed build. No command here authorizes its own deployment.

| Host setting | Meaning |
| --- | --- |
| `GUARANTEE_BASELINE_ID` and `GUARANTEE_CANDIDATE_ID` | Digests of the two exact snapshots. For controlled text the snapshot is the generated policy. |
| `GUARANTEE_LEDGER_FILE` and `GUARANTEE_LEDGER_ID` | External protected case history and its digest. |
| `GUARANTEE_PROPOSER` and `GUARANTEE_REVIEWER` | Distinct canonical identities supplied by the independent host. |
| `GUARANTEE_DECISION_ID` | Digest of the independently confirmed decision. |

The decision object contains `changeId` from the diff, `ledgerId`, `proposer`, `reviewer` and `explanations`. Each explanation contains exactly `key`, `reason`, `reference` and `observation`. Digests use [id](../v05/protocol.js) over UTF-8 JavaScript `JSON.stringify` output. Key order matters. These IDs bind content. Authentication, independence, evidence quality and the validity of a business decision remain with the host and reviewer. A fabricated self-consistent set of local files cannot establish those facts.

### Permanent counterexamples

The [checker ledger](lab/ledger.json) binds each case name, stage, expectation and exact input digest. The suite digest binds all ordered inputs. Preserve the underlying [case builder](lab/cases.js), fixtures and original records in trusted storage. [extend](ledger.js) accepts only an unchanged prefix plus additional cases. When the suite grows, rerun both builds under the expanded suite. The comparison refuses removals, reordered cases, new expectations or a different suite on one side.

A product ledger instead lists exact return values or explicit exclusions for a named signature. The proposed policy must honor every observation. A new policy that also permits an incorrect value at a protected input fails. Silence, absent evidence and contradictory observations cannot confer approval.

### Pull requests

The [v0.5 guard](../v05/GUARD.md) continues to route product submissions and maintenance separately. For a checker revision, an external host links both measured builds to the exact base and head commit IDs.

```sh
node v06/maintenance.js "$BARE_GIT_DIR" "$BASE_SHA" "$HEAD_SHA" before.json after.json decision.json
```

The host runs that command from the previously approved installation. It independently supplies the records, ledger and identities. The command refuses mixed changes, mismatched revisions, missing approvals and failed controls. The laboratory patch digests are experiment identifiers and cannot stand in for those Git commit IDs. A successful receipt still says `releaseAuthorized: false`. An external deployment or merge policy must require the receipt and verify the revisions are current.

Publishing a branch does not configure GitHub branch protection, install an independent reviewer or provide immutable storage. An agent with access to those facilities would defeat the separation of responsibilities. This prototype tests the decision logic and leaves those infrastructure controls outside the candidate tree.
