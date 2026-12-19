# What does a second reviewer contribute?

This protocol fixes the rules before reviewer runs. It is a small retrospective pilot on public Python changes. Selection is deliberate. The goal is to decide which roles deserve another experiment.

## Sample and separation

Select ten historically confirmed regressions and ten intentional changes with documented intended behavior from projects outside the previous Rattle trial. For a regression show the introducing change, never the subsequent repair. Each control is a specific documented change, with no claim that the entire commit is bug free. Curators know the history. The coordinator can inspect provenance. Use a shuffled single copy of the same excerpts for all reviewers. Omit labels, IDs of commits, later tests, later fixes and project links. Pin the review input and answer key before collecting verdicts. Give each reviewer a fresh context with access by instruction to the review packet only. This is procedural separation in a shared environment. Training familiarity and selection bias remain possible.

## Comparisons

Each reviewer sees the same input once and has the same short response format. A and B get the ordinary prompt. C gets the caller challenge. No one sees a peer answer. Use the same model family. Each reviewer may flag at most one issue per case. The exact instructions are in prompts.json.

1. A alone is the primary ordinary baseline. Also show B and C alone.
2. The stand-alone deterministic screen in check.py marks a changed branch, return or selected type check for inspection. Otherwise it abstains. Report cases screened, not confirmed causes. v0.16's Rattle reader cannot decide general Python changes.
3. A with the evidence check must name an input, unequal outcomes and an exact changed line. Invalid flags become unsure. This checks traceability only.
4. Compare A + B and A + C after the same evidence check. Surface the union of flags. Where neither flags, both must be clear to call a case clear. Also measure what requiring both to flag would lose. Agreement about a case need not imply agreement about the cause.

No automatic merge, reject or approval decision follows. The check never interprets a source quote as a proof. Optional executable follow-ups are reported separately from the primary scores.

## Scoring

Freeze all three replies before showing the key to the outcome assessor. A flag earns a hit only if the proposed input and failure mechanism match the documented regression. Record adjudication and explain borderline calls. A correct case label with a different cause is a miss. A flag on a control is an alert against the selected label, even if it might deserve investigation separately. Report abstentions separately, keeping all ten regressions in the denominator. Report unique additional catches and control alerts for each added reviewer, plus any wrong-mechanism flags. For the two-flag sensitivity analysis require both to identify the target for discovery credit.

Track reviewer calls, packet and reply sizes, elapsed review time when available, and items surfaced for human review. They are workload proxies. No dollar, token or human-time estimate is inferred from them. The comparison between two pairs is matched for reviewer count. The single-versus-pair comparison deliberately spends another review. A useful follow-up requires additional actionable findings that justify extra review load. A 20-case pilot cannot estimate a production detection rate.
