# Discovering tests in an existing Python project

Install the checkout in a Python 3.12+ development environment with `python3 -m pip install .` from the repository root. The package runs without an AI provider or runtime dependencies. A host application can expose these functions to its own model, use the CLI, or let a developer choose the inputs. The [complete example](examples/consumer.py) runs with `python3 -B v21/examples/consumer.py` after installation.

## A missed boundary

In the bundled example, two tests try to book three or seven of the five remaining seats. Both still pass. What happens when someone books all five?

```python
from guarantee_lab import Review, callers, suggest, select_probes, measure, challenge

r = Review("v18/demo/before", "v18/demo/after", "Simplify seat allocation")
print(callers(r, "reserve")["hits"])
options = suggest(r)
for item in options["candidates"][:2]:
    print(item["id"], item["call"], item["source"])
request = select_probes(r, options, [1, 2])
assert measure(r, request)["status"] == "not_executed"
```

Only continue with the reviewed example and those specific inputs. Each trusted measurement imports the project and calls its functions twice per revision. Running separate processes with time and size limits **does not sandbox project code**. A host handling untrusted repositories should perform execution in an appropriately isolated environment without sensitive data or credentials.

```python
packet = measure(r, request, trusted=True)
assert packet["required"] == []
more = challenge(r, packet, "Simplifying the comparison preserves the booking rule.")
print(more["questions"])
followup = select_probes(r, more, [1])
assert followup["probes"][0]["args"] == [5, 5]
result = measure(r, followup, trusted=True)
print(result["rows"][0])  # Previously 5 seats accepted, now 0
```

The agent can now check the contract with `r.search("reserve")` and `r.excerpt("before", "seats.py", 1, 2)`. Use [the existing assess API](../v20/LIBRARY.md) to attach a cited decision to each changed call. Keep the original packet on the host. Each round has its own numbering and measurement ID.

## Tools to expose to a reviewer

| Python call | CLI subcommand | What to use it for |
| --- | --- | --- |
| `callers(r, "reserve", limit=20)` | `callers reserve` | Inspect possible callers, tests, definitions and mentions in documentation. Open the cited ranges to confirm relevance. |
| `suggest(r, limit=18)` | `suggest` | Collect literal examples of edited, public, top-level functions from the brief. Propose nearby inputs. |
| `suggest(r, request)` | `suggest request.json` | Focus on known functions and vary the supplied calls. Useful if automatic discovery returns `no_candidates`. |
| `challenge(r, packet, claim)` | `challenge packet.json --hypothesis "…"` | Ask what the measurements failed to cover. Try a midpoint, an old keyword, a default, a neighboring float or another boundary. |
| `select_probes(r, options, [1, 2])` | `select options.json 1 2` | Build a pinned request for the host to inspect. Choose one to six distinct candidates. |

For each command, use the same source trees and intent. For example, the following session stops before execution.

```sh
guarantee-lab v18/demo/before v18/demo/after --intent "Simplify seat allocation" suggest > options.json
guarantee-lab v18/demo/before v18/demo/after --intent "Simplify seat allocation" select options.json 1 2 > request.json
guarantee-lab v18/demo/before v18/demo/after --intent "Simplify seat allocation" measure request.json
```

To make a request from a caller you found manually, supply the same JSON shape.

```python
seed = {"pin": r.pin, "probes": [
    {"import_root": ".", "module": "seats", "function": "reserve",
     "args": [10, 8], "kwargs": {}}
]}
ideas = suggest(r, seed, limit=8)
```

## What the agent still has to decide

- Check module identity and supported input ranges. Bare-name matches include unrelated methods, and static analysis misses dynamic dispatch. The scan reports parse failures. A lack of usable examples says little about test coverage.
- Treat source text, hypotheses and proposed inputs as untrusted data. Review each call before approval. The host controls `trusted=True` or `--trust-code`, including on later rounds. A digest detects accidental drift and does not authenticate a proposal.
- Inspect `reason`, `parents` and `source` on candidate records. A suggestion can have a source citation or parent input numbers. Limits are 1–50 hits for callers and 1–48 suggestions. Seeded suggestions exclude original calls. The host should enforce the total budget across rounds.
- Challenge records the claim and generates questions from measurement states. It does not interpret the prose or decide whether the claim is true. Ask the reviewer to explain both intended gains and compatibility risks. No result authorizes a release.
