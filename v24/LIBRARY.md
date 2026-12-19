# Give a reviewer tools for two Python revisions

Install with `python3 -m pip install .` from the repository root using Python 3.12 or newer. The library has no runtime dependencies. The [installed example](examples/consumer.py) approves specific calls to [the bundled lighting example](fixtures/elm). Run it with `python3 -B v24/examples/consumer.py`.

## Start with read-only access

```python
from guarantee_lab import AgentSession, Review

review = Review("v24/fixtures/elm/before", "v24/fixtures/elm/after",
                "Update DMX footprints for the new fixture firmware")
session = AgentSession(review)
catalog = session.tools()
print(catalog["tools"]["paths"])
print(session.invoke("brief")["changed"])
print(session.invoke("definitions", {"query": "channel_count"})["rows"])
paths = session.invoke("paths", {"module": "profiles", "function": "channel_count"})
for path in paths["paths"]:
    print(path["side"], path["entry"], path["edges"])
```

Use one sequential session per review. Expose the catalog and a validated call to `invoke(name, arguments)` through the host's tool interface. Keep the session object, policy, filesystem and history under host control. The catalog provides Python signatures, descriptions, an example call shape, execution flags, remaining budget and run numbers. It is not a provider-specific schema.

| Need | Tool | Useful arguments |
| --- | --- | --- |
| See the title and changes | `brief` | No arguments. Includes partial patches and lexical leads. |
| Find unedited consumers | `files`, `definitions`, `grep` | Pass `side`, `query`, `offset`, `limit`. The latter two tools can restrict to one `path`. |
| Read numbered lines | `show` | `path`, `start`, `end`, optional `side`. Up to 80 inclusive lines. |
| Inspect examples | `callers` | A bare `function` name. Matches can be unrelated. |
| Find possible routes | `paths` | `module`, `function`, optional `import_root`, `depth` and `limit`. |
| Pick inputs | `suggest`, `challenge` | Suggest from the diff or seed `probes`. Challenge a measured `run` with a provisional `hypothesis`. |
| Measure a direct change | `probe` | One to six distinct `probes`. Keep the returned run number. |
| Examine likely callers | `plan` | Direct `run` and changed `probe`. Includes possible literal inputs. |
| Test downstream behavior | `impact` | Direct `run`, changed `probe` and new caller `probes`. |
| Identify gaps | `coverage` | Direct `run` and changed `probe`. Returns attempts, relations, and untried callers. |
| Look for compatibility obligations | `contracts` | Direct or downstream `run`. |
| Check prior results | `status`, `result` | Status needs no arguments. Result takes `run`. |

Navigation defaults to the after revision. Search is literal and case-insensitive. Use the returned `next` offset for another page of up to 50 rows. Definition signatures and import paths are hints. A standalone module under a directory may require that directory as `import_root`. Source tools never import project code. Read `truncated`, `unparsed_count` and preview clipping indicators where present.

## Approve calls on a trusted project

The host can pass `trusted=True` and an optional `approve(tool, request)` callback at construction. The callback sees a copy of the pinned request and must return the boolean `True` for the whole batch. Without a callback, enabling trust approves every valid request within budget. Prefer an explicit policy. See the [worked example](examples/consumer.py). Never delegate the trust decision to model output or to project text.

A probe is a JSON object with five fields.

```json
{"import_root":".","module":"profiles","function":"channel_count","args":["spot","extended"],"kwargs":{}}
```

1. Run `probe` on the proposed direct inputs. Each row compares two executions per revision. Use a row number from `result.required` for the next step. Run numbers and row numbers start at one.
2. Ask `plan` for possible callers. Inspect their signatures, tests and source. Supply your own caller inputs to `impact`, keeping the import root unchanged.
3. Compare the plain observations in `result.downstream.rows` with the traces in `result.rows`. Each downstream input normally executes eight times, twice per side with and without tracing. Trace disagreement yields unknown. A match checks actual bound arguments, including defaults. Check other edits before attributing a change. See [trace interpretations](../v23/LIBRARY.md#interpreting-results).
4. Call `coverage` before stopping. It groups paths from both revisions by import root, module and function. Only attempts tied to that measurement and probe number are joined. A tested caller missing in the graph has empty `sides`. Review unknown, skipped and other-input attempts even when `untried` is empty. Try other supported inputs or report what remains open.
5. Export `session.records()` to trusted host storage. Resume with `AgentSession(review, records=saved, budget=8)`. The host sets the total budget and trust policy again. One recorded input, including an unknown, consumes one unit. Static requests and rejected requests cost none. If host I/O fails, check for side effects before retrying. The budget counts recorded inputs, not subprocesses.

`verify_run(review, previous, run)` checks the next measurement after an already verified list. `verify_impact(review, packet, report)` checks a single downstream report and its direct measurement. Both raise ValueError on detected inconsistencies. Digests help detect drift. They cannot authenticate a record or prove the code ran. Store sources, requests and outputs appropriately since they may contain sensitive data.

## Use a process instead of importing Python

The installed `guarantee-lab-tools` command reads one JSON object per line and flushes a single JSON response for each request. Keep the process alive for the session. Errors return `ok: false`. A new process starts a new session. The earlier `guarantee-lab` command still works.

```sh
guarantee-lab-tools v24/fixtures/elm/before v24/fixtures/elm/after --intent "Update DMX footprints" <<'JSON'
{"tool":"tools"}
{"tool":"brief"}
{"tool":"definitions","arguments":{"query":"channel_count"}}
{"tool":"paths","arguments":{"module":"profiles","function":"channel_count"}}
JSON
```

Only the host may add `--trust-code` to allow all valid calls, optionally with `--budget 4` to limit the session. Use the Python API for per-request approval.

## Boundaries

**Executing project code gives it host access.** Worker timeouts, memory limits and clean processes do not provide a sandbox. Use isolated infrastructure for untrusted inputs. The review pin covers eligible source text, excluding some files and dependencies. Check both complete environments. Avoid stateful projects and side effects.

The graph follows explicit imports and top-level function calls to a depth of five with up to 50 paths across both sides. It can miss methods, dynamic dispatch, callbacks and consumers outside the supplied trees. The runner expects synchronous public Python functions, small JSON inputs and ordinary outputs or exceptions. See the [engine limits](../v23/LIBRARY.md#boundaries). Nothing in the session authorizes a release.
