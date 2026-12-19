# Review each observed change in Python

A reviewer can mark a new feature as intended and flag a regression in the same patch. The host controls which calls run. The reviewer supplies judgments. Guarantee Lab checks that those judgments cover the measured differences and cite the chosen source trees.

## Try it in a project

Install the checkout into a Python 3.12 development environment. This provides the `guarantee_lab` import and the `guarantee-lab` command. There are no runtime dependencies or model service calls.

```sh
python3 -m pip install /path/to/guarantee-lab
```

Run the following example from the repository root. The small [watering timer](fixtures/petal) is bundled with the checkout. The [saved decisions](examples/decisions.json) came from an agent in the paired study. You can also run the complete [consumer example](examples/consumer.py) with `python3 -B v20/examples/consumer.py`.

```python
import json
from pathlib import Path
from guarantee_lab import Review, measure, assess

demo = Path("v20/fixtures/petal")
review = Review(demo / "before", demo / "after",
                "Accept minute strings for irrigation timers")
request = json.loads(Path("v20/examples/request.json").read_text())
assert measure(review, request)["status"] == "not_executed"

# Explicitly approve the bundled fixture and its five example calls.
packet = measure(review, request, trusted=True)
assert packet["required"] == [1, 4, 5]

# Keep the host's packet and supply the reviewer's separate response.
response = json.loads(Path("v20/examples/decisions.json").read_text())
report = assess(review, packet, response)
for row in report["rows"]:
    print(row["probe"], row["verdict"], row["reason"] or "")
```

The results include two intended conversions, two unchanged controls and one regression. `report["mixed"]` and `report["needs_review"]` are both true. A single case can require attention even when a new feature works.

## Wire it to an agent

1. Supply a short intent and two clean, immutable source trees. Use `review.brief()`, `review.search(term)` and `review.excerpt(side, path, start, end)` to explore the code, tests and documentation.
2. Request a [call list](examples/request.json) with the current `review.pin` and one to six distinct probes. Each probe has `import_root`, `module`, `function`, `args` and `kwargs`. Use small deterministic public Python functions with JSON arguments.
3. The host reviews the sources, imports and proposed calls. By default `measure` validates without running them. With explicit trust it runs each input twice per revision in fresh interpreters. Retain the original packet. A hash detects accidental drift. It cannot authenticate a replacement packet from an untrusted reviewer.
4. Give the reviewer the measured rows, intent, source tools and these instructions. “Return the measurement ID and exactly one decision for each number in required. Give a verdict, reason and source evidence. Distinguish a documented improvement from a broken caller expectation. Mark ambiguous cases unresolved. Mention both effects if an improvement also breaks a separate obligation on the same input.”
5. Pass the response to `assess`. The result attaches the decision to the exact input and its two observations. It includes line ranges, file hashes and excerpt hashes. Recheck claims against their evidence before deciding what to ship.

| Field | Meaning |
| --- | --- |
| `measurement` | Copy this ID from the host packet into the response. It binds the request, snapshots, intent, observed values and order. |
| `decisions` | Array of decisions keyed by one-based `probe`. Their order is immaterial. |
| `verdict` | `intended` for a supported effect, `regression` for an apparent broken promise, or `unresolved` when the evidence is insufficient. |
| `reason` | Nonempty explanation of the effect and its relevance, up to 1,500 characters. |
| `evidence` | One to six objects with `side`, `path`, `start`, `end`. Each includes 1–80 existing lines, counted from 1. Cite a changed file in each decision. |

The harness supplies `same` and `unknown` automatically. An exception changing to a return, a return changing to an exception or a change in exception type needs a verdict. An unavailable measurement is unknown. An observed difference with ambiguous intent is unresolved. For an all-unchanged packet, submit the measurement ID with an empty decisions array.

Missing, duplicate, out-of-range, stale and ineligible decisions fail validation. The library raises ValueError and the CLI exits 2. A valid report exits 0 even if a regression is present. Inspect its counts and rows. `needs_review` covers regressions, unresolved decisions and unknown observations. `mixed` means at least one intended and one regression verdict. `releaseAuthorized` is always false.

## CLI equivalent

Run from the repository root after installation. Keep the measurement outside both source trees.

```sh
guarantee-lab v20/fixtures/petal/before v20/fixtures/petal/after \
  --intent "Accept minute strings for irrigation timers" \
  measure v20/examples/request.json --trust-code > timer-measurement.json

guarantee-lab v20/fixtures/petal/before v20/fixtures/petal/after \
  --intent "Accept minute strings for irrigation timers" \
  assess timer-measurement.json v20/examples/decisions.json
```

The installed module shares its implementation with the source CLI in [investigate.py](../v18/investigate.py) and [effects.py](../v18/effects.py). Existing `check` calls still work with [v0.19 plans](../v19/LIBRARY.md). A v0.20 request does not require a reviewer to make a claim before measuring.

**Trust boundary.** Only run checkouts and imports you trust. A separate process, timeout and temporary directory do not sandbox host file or network access. The source fingerprint covers selected text files. Keep the rest of the checkout and environment stable. Tuples and bounded iterators become lists. The runner compares exception classes and cannot establish equivalence on untested paths. See the [execution limits](../v18/README.md#review-another-change).
