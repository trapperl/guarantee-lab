# Review a change against its contracts

Install this checkout in a Python 3.12+ development environment with `python3 -m pip install .`. The package has no runtime dependencies. Run the [complete example](examples/consumer.py) from the repository root with `python3 -B v22/examples/consumer.py`. It explicitly executes a small bundled fixture.

## When the requested change breaks a caller

Two maintenance requests have equal priority. Ticket M31 arrived first for room 218. Ticket M32 came later for room 104. The new sort puts room 104 first. The duty officer's code assigns the first ticket to the only technician. That means the requested room ordering and the first-come rule cannot both hold on this input.

Start with the measured packet from the [discovery workflow](../v21/LIBRARY.md), or create one for this example.

```python
from guarantee_lab import Review, measure, contracts, assess_contracts

r = Review("v22/fixtures/alder/before", "v22/fixtures/alder/after",
           "Sort tied maintenance requests by ascending room number")
tickets = [{"number": "M31", "room": 218, "priority": 2},
           {"number": "M32", "room": 104, "priority": 2}]
call = dict(import_root=".", module="workorders", function="dispatch_order",
            args=[tickets], kwargs={})
request = dict(pin=r.pin, probes=[call])
assert measure(r, request)["status"] == "not_executed"

# Approve only these inspected inputs and this bundled code.
packet = measure(r, request, trusted=True)
for item in contracts(r, packet)["items"]:
    for lead in item["leads"]:
        print(lead["kind"], lead["side"], lead["path"], lead["start"], lead["text"])
```

### How to check a lead

`contracts(r, packet, limit=12)` returns one item for each changed probe. Choose 1–24 leads per item. The search balances calls, tests, definitions, documentation and edited code. It includes unchanged passages once, on the before side. Use `r.excerpt(side, path, start, end)` to inspect the source and widen the range when needed. In the example the relevant dispatch policy appears just below the first README preview.

- `match` describes how a lead was found. A module match comes from the expected source path. A name match may refer to another object. A terms match uses words in the intent or function name. Topic matching is lexical and uses English word fragments.
- `inputs` reports literal JSON agreement, a different literal example or a dynamic call when available. This is not a runtime call graph. Defaults and equivalent argument spellings can evade a match.
- `status` describes a passage, including any surrounding context. Very large edited files can be marked `uncompared`. Check `clipped`, `truncated` and `unparsed_count` before drawing conclusions. Missing leads do not rule out a caller.

## Attach three independent judgments

Keep the original packet on the host. Ask the reviewer to fill in one decision per number in `packet["required"]`. For the example, the report can capture both the intended result and the break.

```python
def view(label, reason, side, path, start, end):
    ref = dict(side=side, path=path, start=start, end=end)
    return dict(label=label, reason=reason, evidence=[ref])

decision = dict(
    probe=1,
    documentation=view("prior", "The earlier ticket wins a tie.",
                       "before", "README.md", 6, 8),
    goal=view("aligned", "Room 104 now precedes room 218.",
              "after", "workorders.py", 4, 8),
    compatibility=view("break", "Taking the first ticket assigns M32 ahead of M31.",
                       "before", "duty.py", 4, 8))
response = dict(measurement=packet["measurement"], decisions=[decision])
report = assess_contracts(r, packet, response)
assert report["tensions"] == [1] and report["needs_review"]
```

| Question | Accepted labels | Evidence to supply |
| --- | --- | --- |
| What do the written rules say? | `prior`, `current`, `conflict`, `silent` | Cite the relevant policy or the closest material when it is silent. Conflict requires two distinct ranges. |
| Does this effect meet the goal? | `aligned`, `contrary`, `unclear` | Cite at least one changed file. |
| Does an existing use lose a guarantee? | `break`, `no_break`, `unclear` | Cite at least one before range. Explain the old dependency or why this input was outside the contract. |

Each answer needs a nonblank reason of at most 1,500 characters and one to six distinct ranges of at most 80 lines each. Use one-based inclusive line numbers. The library checks source identity, ranges, completeness and binding to the measurements. The reviewer decides whether the cited text actually supports the claim.

`tensions` lists cases where a change meets its goal and breaks an existing use. The report requests review for any tension, prior or conflicting written rules, unclear or contrary goals, uncertain compatibility, breaks and unknown observations. Unchanged and unknown calls receive no invented judgments. The host retains release authority.

## CLI and host integration

The installed CLI exposes both operations. From the repository root, use the recorded packet and reviewer response from the Alder example. The Python step creates a new directory for two JSON files. Both CLI commands read data only.

```sh
python3 - <<'PY'
import json
from pathlib import Path
trial = Path("v22/trial")
packet = json.loads((trial / "packets.json").read_text())["alder"]
response = json.loads((trial / "reviews/alder.json").read_text())["tools"]["response"]
folder = Path("contract-example")
folder.mkdir()
(folder / "packet.json").write_text(json.dumps(packet))
(folder / "response.json").write_text(json.dumps(response))
PY
guarantee-lab v22/fixtures/alder/before v22/fixtures/alder/after --intent "Sort tied maintenance requests by ascending room number" contracts contract-example/packet.json --limit 12
guarantee-lab v22/fixtures/alder/before v22/fixtures/alder/after --intent "Sort tied maintenance requests by ascending room number" assess-contracts contract-example/packet.json contract-example/response.json
```

A host can expose the source-only commands to a model and keep the execution step separate. Source text and reviewer submissions are untrusted data. Fingerprints detect drift and do not authenticate the sender. The runner uses bounded subprocesses and **does not sandbox** imports or calls. Execute only approved code in a suitable isolated environment.
