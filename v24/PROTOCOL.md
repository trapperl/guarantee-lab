# v0.24 study protocol

## Question

Given a title and two pinned source trees, can a reviewer find a changed public function, construct an input, locate a different public caller and demonstrate a downstream effect on a suitable input? What tools does the reviewer use or miss?

## Design fixed before assignments

Use two fresh contexts per change. Assign the same interface and budget to both reviewers. Keep each slot independent and give no feedback between reviews. The only task prompt is “Only slot SLOT. Follow guarantee-lab/v24/AGENT.md now. Use its tools to investigate and submit. No progress messages. Finish with slot and status only.” Contexts share a workspace. Separation relies on instructions. The coordinator knows the references.

The [instructions](AGENT.md) and [panel](panel.py) give the reviewer the title, diff, source-derived hints and access to source tools. The host supplies no target, caller, input, previous observations, case group, expected outcome or explanation. The original tests, manuals and examples are available. The panel gives access to eight individual direct or downstream calls, in batches of one to six. Static requests are free. Reviewers may adapt calls after seeing results. Only the prepared, trusted examples are approved for execution. Retain rejected requests as tool name and error class. Do not replace missing or incorrect reviews.

The [manifest](trial/manifest.json) and [freeze](trial/freeze.json) pin 24 cases, with one [reference pair](trial/targets.json) and its measured packet and report in each. Twelve are new synthetic changes from three authors. Seven reuse earlier fixtures and five use distinct upstream revision pairs. Select for a stable direct difference and traceable caller. Twenty have a known propagated effect. Three have matched changes absorbed by downstream code. In one the sole caller uses unaffected inputs. Neither the case count nor prevalence represents production. The controls test overclaiming in limited settings.

## Scoring

- **Primary discovery** on positives requires a propagated submission with a verified changed direct measurement and a selected caller row with `matched_changed`. The plain caller result must differ and repeated traces must match that direct input in both revisions through the same route. Accept other concrete inputs and public callers. Count both reviewers, either reviewer and individual successes by group. These are demonstrations of co-occurring changes. Inspect the source explanation and report any unsupported attribution separately.
- **Reference recovery** requires the primary result plus the reference target and caller identities (import root, module and function). Do not require the reference input. Record strict input reuse separately. Different public consumers may expose the same effect.
- **Controls** require the expected category and a verified `matched_same` or `other_input` observation respectively, with an unchanged caller result. Report false propagation claims separately. These are observations for selected inputs only.
- **Reliability** includes joint success and label agreement over all pairs. A missing or uncertain answer receives no success credit. Do not count missing responses as agreement. Report how often a successful submission needed a later caller attempt, requests by tool, rejected requests, unknown results, consumed call budgets and reviewer-reported gaps. Recheck source ranges, tool responses and measurements separately.
- Freeze original submissions before aggregating. Re-execution checks the recorded calls, not the sampling of new reviewers. Digests allow verification against committed records. They do not prove reviewer isolation, prevent fabricated logs or establish semantic correctness.

This is an equal-tools repeat study. It cannot identify the causal effect of a particular tool, establish general reliability, or measure recall over every downstream effect. Each review selects a single strongest example. The v0.23 study gave reviewers both measurements and asked a different question.
