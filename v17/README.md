# Does a second reviewer find more regressions?

**In this pilot, each pair matched its strongest member.** The most effective individual reviewer looked for a concrete caller that could break. It identified nine of ten historical regressions. A second ordinary reviewer also reached nine under a broader scoring rule. A team advantage remains unproven.

We reviewed twenty changes from CPython, Django, Sphinx, Click, Flask and Werkzeug. Ten introduced a documented regression. Ten intentionally changed the selected behavior. Reviewers received the same short before and after excerpts, contemporary context and intended change. They did not receive the outcome labels, commit IDs or subsequent repairs.

## The distinction that mattered

All three independent reviewers flagged **exactly the same 11 changes**. They disagreed about what broke.

For example, [a Flask change](https://github.com/pallets/flask/commit/e6178fe489b7828acc2bb8fd4b56a70b11ab6c6a) moved trailing-slash removal into a folder setter. A found that passing the root directory as a string could change the directory used. B and C supplied a different example. Pass a Python Path object and the setter tries to call a string method on it. That is the [failure Flask later repaired](https://github.com/pallets/flask/commit/7ba35c4d4fe99418cee9c87900bd0d3b38cf5bd0). Only B and C got credit for P04.

The scoring unit is a **documented failure with a triggering input**. On a control, an alert counts as extra review work. It may still describe an interesting side effect. No result approves a release.

## Results

A and B received the same structured review instructions. C started with a caller and tried to falsify compatibility. Each reviewer saw all 20 cases once. A pair surfaces either member's checked finding, without a further model call.

| Review | Documented failures found / 10 | Target cases flagged for another reason | Controls alerted / 10 | Undecided cases | Cases surfaced |
| --- | ---: | ---: | ---: | ---: | ---: |
| A alone | 7 | 3 | 1 | 0 | 11 |
| B alone | 8 | 2 | 1 | 0 | 11 |
| C alone | 9 | 1 | 1 | 0 | 11 |
| A with evidence check | 7 | 2 | 1 | 1 | 10 |
| B with evidence check | 8 | 1 | 1 | 1 | 10 |
| C with evidence check | 9 | 0 | 1 | 1 | 10 |
| A + B with evidence check | 8 | 1 | 1 | 1 | 10 |
| A + C with evidence check | 9 | 0 | 1 | 1 | 10 |
| A + B, require both to identify the failure | 7 | 2 | 1 | 1 | 10 |
| A + C, require both to identify the failure | 7 | 2 | 1 | 1 | 10 |

Requiring both reviewers to flag a case left the same review queue. Requiring both reviewers to find the right cause reduced the number of credited discoveries. The machine-readable [results](trial/results.json) distinguish the two.

**Checker alone.** The [Python screen](check.py) selected 18 changes, including eight regressions and all ten controls. It only picks changes to branches, return statements and selected type checks for inspection. It supplies no causal diagnosis. The v0.16 extractor targets a narrow Rattle and Rust grammar, so this study uses a new Python screen. This is neither an evaluation of all static analyzers nor a direct accuracy comparison with v0.16.

**Checker with reviewers.** The frozen evidence check requires a concrete input, distinct outcomes and a quotation of a changed line. It cannot establish that the explanation is true. On P16 all three reviewers cited a write which moved outside a condition. Stripping indentation made the checker overlook the move. It withheld the flags for that reason. All three described permission errors. The [documented regression](https://github.com/sphinx-doc/sphinx/commit/d15d11df702d18074738825a5b6b74d1e141aafd) was a successful unnecessary rewrite that affected dependency tracking. No review identified that consequence.

### How much depends on the grading?

- **P12, Django precision.** The [repair test](https://github.com/django/django/commit/08c5a787262c1ae57f6517d4574b54a5fcaad124) passes a Decimal. Only C used that type. A and B used numeric strings. All three inputs lose precision through the same float fallback in the [reduced checks](trial/examples.json). The blinded assessor required the documented input type. Crediting the broader mechanism raises A to 8 and B to 9. Both pairs then reach 9. The apparent advantage of C over B rests on this one judgment.
- **P03, Click stream selection.** All three flagged a change for a bytes filename. The modeled change is observable, but the [helper annotated its argument as a string](https://github.com/pallets/click/blob/41f5b7a7967bb65910e8837bd4e8542a18feec6c/src/click/_compat.py#L382-L390). The packet omitted that annotation. The control concerns the intended behavior of a Path. A reviewer would need to establish whether bytes inputs were supported before treating the alert as a defect.

### What if the second agent sees the first report?

This [exploratory follow-up](followup.md) was designed **after** seeing the primary results. D read A's answers and sought different failures. It recovered the missed Flask Path case. Combining A and D with the check reached 8 of 10, with 3 control alerts and 12 cases surfaced. Relative to A with the check, that is one more documented failure and two additional control alerts. D was told to abstain if it had no distinct finding. Its abstentions are not judgments that A was wrong. A separate assessor graded D. See the [additional rulings](trial/followup-assessments.json).

## Cost and limits

Each reviewer used one fresh session of the same model family. Each primary input included 29,609 bytes of case data. A, B and C returned 8,020, 7,861 and 8,633 bytes respectively. The three reviews ran concurrently. Recorded files appeared roughly 63, 73 and 94 seconds after the protocol commit, including dispatch overhead. D also received A's report and returned 8,532 bytes. These figures exclude curation and grading and do not measure billed compute. No human timing or model billing data were collected. The single reviewer produced 10 checked flags. Each primary pair produced 20 checked flags across those same 10 changes.

The sample is small, deliberately balanced, public and selected with hindsight. Curators chose the excerpts with the outcomes in view. Some context points directly to an affected caller. Reviewers could have encountered the projects during training. Isolation was by instruction in a shared workspace. One model session per role cannot separate prompt effects from run variation. A role-blinded agent graded anonymized primary flags against the historical key. It was aware of the target outcomes. The coordinator knew the labels. These are retrospective classifications of selected code excerpts. They do not measure repository discovery, production precision or maintainer acceptance.

**Recommendation.** Start with one reviewer asked to exhibit a failure. Retrieve the caller and declared input boundaries before escalating. Spend a second review on an unresolved question such as whether the input belongs to the API. Validate the exact proposed behavior by running a focused test where possible. Compare that policy against a single challenger on fresh changes at a fixed budget.

## Replay and inspect

Use Python 3.12 from the project root. The offline commands require only the standard library. They replay recorded judgments. They do not call a model or execute downloaded code.

```sh
python3 -B v17/replay.py
python3 -B v17/replay.py --json
python3 -B v17/replay.py --examples
python3 -B -m unittest discover -s v17 -v
```

The examples are 20 hand-built reductions of the historical mechanisms and several alternative inputs. Each reduction checks anchors in the frozen excerpts. These demonstrations were built with the key available and do not feed the scores. No complete upstream build or test suite ran.

For a fresh review, export a brief with `python3 -B v17/replay.py --brief C`. Give only that output to the reviewer. A and B have the same instructions. D additionally sees A. The published answers make these cases unsuitable as a new holdout.

[Source lines, revisions, evidence and license notices](SOURCES.md) cover every case. Both versions of each excerpt were checked against GitHub. To repeat that check over HTTPS use `python3 -B v17/verify_sources.py --fetch`. To use already downloaded files, pass `--directory DIR` with names such as `P01-before.txt` and `P01-after.txt`.

## Audit trail

- [Protocol and input hashes committed before review](https://github.com/trapperl/guarantee-lab/commit/d3f9183ccd663cb03c713210a9c0303b3935ecee) · [Instructions](prompts.json) · [Cases](trial/packets.json) · [Historical key](trial/key.json)
- [Primary response hashes committed before grading](https://github.com/trapperl/guarantee-lab/commit/729332d3986e8fef996ad5ccd7aa12243ace0ab4) · [A](trial/A.json) · [B](trial/B.json) · [C](trial/C.json) · [Rulings](trial/assessments.json)
- [Exploratory reviewer D](trial/D.json) · [Recorded scores](trial/results.json) · [Reduced examples](trial/examples.json)
