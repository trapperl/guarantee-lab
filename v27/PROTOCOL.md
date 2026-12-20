# Saved outputs, review claims and dependency upgrades

This is a historical feasibility test. We chose one dependency with text-width behavior that can affect multiple callers. Its releases already exist. We know the general subject of the changes. We freeze the inputs, dependency pins, comparison rules and reviewer predictions before running any upstream code. We save the baseline separately before running upgrades.

## What counts

1. Hold the three consumers, adapters, inputs, interpreter and environment fixed. Save the return value or exception type for each of 16 strings × 6 interfaces with wcwidth 0.2.13. Check the same calls against 0.2.14, 0.3.0 and 0.9.6. Always compare with the original record. A change does not rewrite the record or imply a bug.
2. Compare the 96 predictions for the last upgrade with those observations. Count predicted changes confirmed and contradicted, plus predicted stability confirmed and contradicted. Preserve unknowns. Do not score prose. A replay can disprove a prediction about a specific call, not a general claim of compatibility.
3. For each input, measure wcwidth.wcswidth directly. Trace the consumer's call into that Python implementation on each release. For a changed direct width, separate a changed consumer result from an unchanged one. Require an exact argument match on both releases to count a link. Report other inputs, missing calls and unknown links separately. A trace alone cannot establish causation.
4. Separately replay the 12 selected upstream examples against their explicit expected outputs on every version. These are small checks derived from tests or doctests, not complete suites. In addition, compare each saved consumer output using a plain regression assertion on a separate execution. Report disagreement, including missing observations. No discovery advantage is expected over an equally comprehensive set of assertions.

Two fresh plain workers must agree for an observation to count. Two additional traced workers per consumer call must agree on the route and reproduce the plain observation for a link. Compare exact JSON with types preserved, including whitespace. A failed import, unsupported value, malformed record or conflicting execution is inconclusive. No fallback to unrestricted imports. A setup failure affecting the whole study stops the run. Keep unsuccessful attempts and document any necessary protocol amendments.

## Inputs and reviewers

[inputs.json](inputs.json) covers ASCII, East Asian text, combining sequences, emoji presentation, joiners, Indic text and newer code points. These are targeted probes, not a random sample. [render.py](render.py) fixes two interfaces for each consumer. Tabulate produces two columns or a single cell. PrettyTable renders a table or CSV. ftfy centers with padding or left-justifies to a minimum width of one. [historical.json](historical.json) links each upstream check to its original source. The PrettyTable check compares a digest of the stripped output. [sources.json](sources.json) pins all imported upstream Python files by commit and Git blob ID.

Each consumer gets one fresh source-only AI reviewer. Reviewers receive the 16 inputs, two adapters, their consumer and the two endpoint sources. They predict which input IDs change the exact result of each interface on pure Python 3.12 Linux with defaults. Omission predicts stability. Binary guesses are required even if uncertain. No access to execution, later measurements, other predictions or external sources. Context separation relies on instructions in a shared workspace. This tests claim verification under those conditions. It does not compare with an agent allowed to run code, measure unaided recall or estimate a production false alarm rate.

The checks are correlated within input and dependency. Count unique strings alongside call counts. Show actual before and after results. No upstream reporting, automatic contract promotion, release decision or claim that an output change is wrong.

## Challenge claims

All three reviewers independently nominated the same five inputs on their first interface and none on the second. To ensure the verifier encounters plausible overstatements even if those predictions are perfect, also test the claim that the same five changes extend to each companion interface (single cell, CSV, minimum padding). Score these 15 deliberately constructed claims separately. They are the opposite of 15 existing predictions and add no independent observations. They do not count as AI errors.
