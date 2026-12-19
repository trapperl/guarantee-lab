# Check what a change does to callers

Install the checkout in a Python 3.12+ development environment with `python3 -m pip install .`. Run the [complete example](examples/consumer.py) with `python3 -B v23/examples/consumer.py` from the repository root. It explicitly approves execution of the small kiln fixture. The library has no runtime dependencies.

## Follow a ten-minute change into a booking board

The caller `studio.unload_at` computes the displayed time using two helpers and a glaze setting. First measure the changed input. An existing [measurement from the discovery workflow](../v21/LIBRARY.md) works too.

```python
from guarantee_lab import Review, measure, plan_impact, impact_request, impact

r = Review("v23/fixtures/jade/before", "v23/fixtures/jade/after",
           "Extend the stoneware celadon hold by ten minutes")
target = dict(import_root=".", module="glazes", function="hold_minutes",
              args=["celadon"], kwargs={})
# This host approves just this call on the inspected fixture.
packet = measure(r, dict(pin=r.pin, probes=[target]), trusted=True)
plan = plan_impact(r, packet, probe=1)
for path in plan["paths"]:
    print(path["side"], path["entry"], path["edges"])
```

The planner reads both source trees without executing them. It follows explicit imports and aliases back to possible public callers. Edges go from the outer entry to the target and carry file paths and inclusive line numbers. For this example, the path is `studio.unload_at` → `studio._opening_time` → `kiln.cycle_minutes` → `glazes.hold_minutes`.

Inspect the caller's signature, tests and documentation before choosing inputs. In particular, check whether arguments get normalized along the way. The example compares two finishes at the same start time.

```python
entry = next(p["entry"] for p in plan["paths"]
             if p["entry"]["module"] == "studio" and p["entry"]["function"] == "unload_at")
calls = [dict(entry, args=["08:30", finish], kwargs={}) for finish in ("celadon", "clear")]
request = impact_request(r, packet, 1, calls)
assert impact(r, packet, request)["status"] == "not_executed"

# The host separately approves these downstream calls.
report = impact(r, packet, request, trusted=True)
for link, row in zip(report["rows"], report["downstream"]["rows"]):
    print(row["call"]["args"], link["relation"], row["before"], row["after"])
    print(link["before"]["frames"])
```

| Glaze | Before | After | What the trace shows |
| --- | --- | --- | --- |
| Celadon | 22:45 | 22:55 | The caller reached the changed input through both helpers. |
| Clear | 22:35 | 22:35 | The caller reached the same function with another glaze. |

## Integrating with an agent

- `trace_callers(r, target, depth=3, limit=20)` accepts a full probe, including arguments, before you have a measurement. Import it from `guarantee_lab`. Static analysis uses the module and function. It never evaluates arguments.
- `plan_impact(r, packet, probe=1, depth=3, limit=20)` binds the search to a changed observation and adds `examples` from literal uses of candidate entries. Bare-name examples can refer to unrelated functions. Each has a source range. A missing example is a reason to inspect the code.
- `impact_request(r, packet, probe, probes)` binds one to six distinct caller inputs to the selected target measurement, review pin and intent. Use the same import root. You can supply a manually identified entry even if static search missed it.
- `impact(r, packet, request)` validates without executing. Only the host should set `trusted=True`. The returned `downstream` packet can go straight into [contracts and assess_contracts](../v22/LIBRARY.md). It includes changes even if the selected target was skipped. Use the corresponding `report["rows"]` to see reachability.

The selected target number is one-based in the original packet. The downstream calls have their own one-based numbering. Retain the host's original packets. Digests detect accidental drift and cannot authenticate a submitter. All reports leave `releaseAuthorized` false.

## Interpreting results

Each side reports `hits` for target entries, `matched` for entries with the selected bound values, and one representative list of local `frames`. The trace prefers the first matching entry, otherwise the first observed entry. Frames include a source path, line number and function name. It does not export arbitrary local values. The target and caller inputs and their returned data **are** present in the report.

| Relation | Meaning |
| --- | --- |
| `matched_changed` | Both revisions reached the selected target input and the caller result differed. Inspect other changes before attributing the effect. |
| `matched_same` | Both reached the selected input and the caller's observable result agreed. |
| `other_input` | Both invoked the target, but only with different bound arguments. |
| `not_reached` | The target was verifiable and neither execution entered it. The caller can still change independently. |
| `route_changed` | Reachability, input-match status or the representative sequence of local functions differed. Moving a line alone does not count. |
| `unknown` | The observation or trace was unreliable, unsupported or unverifiable. |

A stable match means the function was entered with those arguments. A different global state or another edit could also affect the result. The harness does not intercept or replace a return value to prove causation. Compare exact caller outputs and check the intervening logic.

## CLI

These commands use the saved target measurement and prepare a fresh request in a new directory. The final command validates the request. It does not run the caller.

```sh
python3 - <<'PY'
import json
from pathlib import Path
folder = Path("kiln-example")
folder.mkdir()
packet = json.loads(Path("v23/trial/packets.json").read_text())["jade"]
entry = dict(import_root=".", module="studio", function="unload_at",
             args=["08:30", "celadon"], kwargs={})
request = dict(pin=packet["pin"], measurement=packet["measurement"], probe=1, probes=[entry])
(folder / "packet.json").write_text(json.dumps(packet))
(folder / "request.json").write_text(json.dumps(request))
PY
guarantee-lab v23/fixtures/jade/before v23/fixtures/jade/after --intent "Extend the stoneware celadon hold by ten minutes" trace-callers kiln-example/packet.json --probe 1
guarantee-lab v23/fixtures/jade/before v23/fixtures/jade/after --intent "Extend the stoneware celadon hold by ten minutes" impact kiln-example/packet.json kiln-example/request.json
```

After reviewing and trusting these inputs and the code on both sides, append `--trust-code` to the last command to execute the check.

## Boundaries

The static graph returns one shortest path per public caller per revision, up to 1–5 edges and 1–50 paths total. The index is capped at 100,000 definitions, aliases and call sites per revision. It supports top-level synchronous Python functions and explicit imports, including aliases and relative imports. Methods, nested definitions, wildcard imports and dynamic dispatch may be missing. Review `truncated`, `resolved` and `unparsed_count`.

The host must trust the code and the calls. **Subprocesses are not a sandbox.** Each successful caller check normally executes eight times, twice per revision without tracing and twice with tracing. Every attempt uses a fresh process. Avoid side effects. Isolate untrusted checkouts from sensitive data and credentials. A failed plain observation can skip tracing for that side.

The tracer uses Python 3.12+ function-entry events while running the caller, including bounded iterator consumption. It checks the target against an identifiable local declaration and compares signature-bound JSON values with defaults. Unsupported decorators, dynamic defaults, unavailable modules, detached generators and stacks outside 2–12 local frames can yield unknown. The combined traced request and the combined response each have a 32 KiB limit. Trace disagreement or a mismatch with the plain observation yields unknown. Tracing only covers the process being observed. The report makes no claim about other callers, other inputs, concurrent activity or side effects.
