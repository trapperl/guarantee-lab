# Does caller tracing help a reviewer explain downstream effects?

## Design

Use 24 fixed pairs of target and downstream inputs. The 12 fresh examples were authored by three agents with four cases each. Each author supplied one change that reaches the downstream result, one absorbed by a caller, one skipped with no change and one skipped while another edit changes the result. The other inputs are six examples from v0.22 and six upstream examples across five changes. Ruby and Russet share revisions. Evaluate these groups separately.

Both reviewers see the same title, source trees and plain observations. Both have search, line inspection, caller lookup and a diff. The tools group is additionally offered possible call paths to the specified entry and actual trace counts and frames for both revisions. Hide the summary relation, the target label and other submissions. The treatment includes direct evidence of the execution path. The task measures interpretation of supplied examples. It cannot measure independent caller selection or causality from output correlation.

Use one fresh context per slot from the same model family. Give all reviewers [the same instructions](AGENT.md). Separation in a shared workspace relies on instructions. The coordinator knows the expected outcomes. No replacement of submitted interpretations. Allow corrections of structural errors. Log successful commands and check the submitted source ranges. Freeze inputs and tool code before review and commit the original answers before scoring.

## Scores

- Primary outcome is the exact five-way label on the 12 new cases. Count uncertain or missing responses as misses. Compare the paired wins and losses. Report the earlier fixtures and real upstream examples separately. The two different-input controls are in the additional groups.
- Secondary outcome is the exact ordered list of function names in the recorded before stack, including private helpers. Use an empty list for a verified skip. Also report accuracy on nonempty routes and joint label and route matches. Frame evidence is given to one group, so route agreement tests the ability to convey the evidence.
- Audit static coverage of the designated entry on both sides, repeated execution of the target and caller, stable traced observations and concordance with the expected mechanisms. A runtime match confirms entry and bound inputs. It does not prove that the target alone caused an output. Verify that interpretation in code.
- Count alerts about the selected input on the three fresh independent changes if a reviewer labels them propagated. Note missing results and limits. No timing or token comparison. Source citations and labels are checked separately. No automatic release decision.
