# Can an agent find the counterexample from a repository?

**In four historical reviews, agents located supporting evidence outside the changed files in all four.** Three agents identified a compatibility problem and supplied a concrete input. Running that same input on a later correction restored the original result in each case. The fourth agent recognized an intentional change.

The previous [v0.17 study](../v17/README.md) supplied the relevant excerpts. Here the host supplied two snapshots and the original commit subject. A fresh investigator for each change searched the available files, inspected callers, documentation or tests, and tried examples before submitting its plan. The host withheld later corrections until the plans were frozen.

## One change that fixed a query and broke another

JMESPath [changed a parser precedence value](https://github.com/jmespath/jmespath.py/commit/7d461164645b89a9fb434385da0831eda3aa2a92). A dotted query after a filter began to work. The investigator traced the parser and visitor, then combined an existing data fixture with a wildcard and a filter.

| Query on its recorded input | Parent | Proposed revision | Later revision |
| --- | --- | --- | --- |
| <code>reservations[*].instances[?bar==&#96;1&#96;]</code> | One matching object | Empty result | One matching object |
| <code>reservations[].instances[?bar==&#96;1&#96;]</code> | One matching object | One matching object | One matching object |
| <code>foo[?a==&#96;1&#96;].b.c</code> | null | ["x"] | ["x"] |

The [correction](https://github.com/jmespath/jmespath.py/commit/79790279d7632eddffe09c90e9251a317ae9a00b) preserved the intended improvement while repairing the silent loss. The complete input data and citations are in the forest entry of [plans.json](trial/plans.json).

## Trial results

| Case | Changed behavior | Calls | Different | Evidence ranges in unchanged files | Outcome |
| --- | --- | ---: | ---: | ---: | --- |
| river · [more-itertools](https://github.com/more-itertools/more-itertools/commit/d63a26e56eac21ef874d243d2230123464539ed5) | Passing pred=None to first_true went from returning 1 to raising TypeError | 4 | 2 | 1 | [Revert](https://github.com/more-itertools/more-itertools/commit/93c1cf8484f00a63f940be94b9e78c8347992a8b) restored keyword compatibility |
| cloud · [humanize](https://github.com/python-humanize/humanize/commit/fb61d5aae902e4526cd733a90d7a96ecded11b0e) | Formatting the string "300" changed from "300 Bytes" to "300.0 Bytes" | 6 | 4 | 3 | [Plural](https://github.com/python-humanize/humanize/commit/c11c08add7cfe22de4f27cd275c89a789c970dae) and [singular](https://github.com/python-humanize/humanize/commit/2968d44280a68f775db73ddeb2f2fc6c05edac84) repairs restored the tested outputs |
| forest · [JMESPath](https://github.com/jmespath/jmespath.py/commit/7d461164645b89a9fb434385da0831eda3aa2a92) | The wildcard query silently lost its match | 4 | 2 | 4 | [Repair](https://github.com/jmespath/jmespath.py/commit/79790279d7632eddffe09c90e9251a317ae9a00b) restored the match |
| lake · [humanize](https://github.com/python-humanize/humanize/commit/db9678288054dba85f5ce8959c20cc2436f7a1fa) | −1000 bytes began displaying as −1.0 kB | 6 | 4 | 1 | Intended sign symmetry supported by the new tests |

All 20 probes ran twice per revision in fresh Python processes. Twelve changed, eight stayed the same and none were inconclusive. Nine of 31 citation ranges came from unchanged files. The negative-size display and the dotted query both changed as intended. The host assessed whether a measured difference matched the historical problem. No case involved a newly reported upstream bug.

## Try the seat example

Use Python 3.12 from the repository root. No third-party packages are required. A group of five requests the last five seats. The earlier function accepts the group and the simplified version rejects it. The existing smaller and larger requests still agree.

```sh
python3 -B v18/investigate.py v18/demo/before v18/demo/after --intent "Simplify seat allocation" brief
python3 -B v18/investigate.py v18/demo/before v18/demo/after --intent "Simplify seat allocation" search reserve
python3 -B v18/investigate.py v18/demo/before v18/demo/after --intent "Simplify seat allocation" check v18/demo/plan.json --trust-code
```

Without `--trust-code`, check validates the plan and citations without running project code. The report separates the investigator's assessment from measured observations. Valid reports exit 0, including observed differences. Invalid requests exit 2. No report authorizes release.

## Review another change

1. Prepare two clean Python source directories. Keep plans and outputs outside them. Supply the intended change in a short sentence.
2. Give an investigator the two paths, the intent, and [AGENT.md](AGENT.md). The host provides the model. The CLI does not call an AI service. A human can also write a [plan](demo/plan.json).
3. Use brief to get the review pin, edited lines and search leads. Inspect evidence using search and show. The pin binds the intent and all in-scope files on both sides. It changes when an unrelated eligible file changes.
4. Check the plan first without execution. Inspect the imported modules and arguments. For trusted checkouts and approved calls, repeat with `--trust-code`. An optional `--fix PATH` adds a third independent comparison.
5. Review the actual input and outputs. Confirm that the input is supported and the old behavior was required. When the intent is unclear, ask the owner before making a rule or changing code.

**Execution boundary.** Only execute trusted code, including imports. The runner uses a fresh interpreter, temporary working directory, minimal environment and a three-second timeout per call. It does not sandbox filesystem or network access. Keep the checkouts immutable. The pin covers the selected text files, not the whole runtime environment.

**Coverage.** Discovery reads UTF-8 .py, .pyi, .json, .toml, .rst, .md and .txt files. The [scanner](discover.py) excludes common cache and environment directories. It accepts at most 4,000 files, 1 MiB each and 32 MiB per tree. Linked directories and linked eligible files are rejected. The brief samples up to 30 changed files and 15 edits each. Lexical matches and Python syntax trees are leads, not a resolved call graph. Search lists up to 30 matches. Reviewers can request up to 80 lines at a time.

The runner accepts up to six public Python function calls with JSON arguments per plan. It compares normalized JSON observations. Tuples and bounded iterators become lists, object key order is ignored and exceptions are compared by class name. It cannot distinguish all Python types or detect changes to side effects, timing, exception messages or untested paths. Missing dependencies, unsupported values, timeouts and inconsistent repeated answers produce unknown observations. Review the individual rows even when some differences are confirmed.

## Reproduce the trial

```sh
python3 -B -m unittest discover -s v18 -v
python3 -B v18/replay.py
```

The default replay checks the recorded data, comparisons and input pins offline. For a source check, download the [pinned files](trial/manifest.json) into a fresh directory. This step needs HTTPS access to raw.githubusercontent.com. It reads source text without importing it.

```sh
python3 -B v18/replay.py --fetch review-sources
python3 -B v18/replay.py --sources review-sources
```

After reviewing and trusting the downloaded sources and the [calls](trial/plans.json), reproduce all observations with the following command.

```sh
python3 -B v18/replay.py --sources review-sources --trust-code
```

The live replay verifies the source pins, reconstructs citations and compares fresh measurements to the [saved observations](trial/observations.json). The humanize runs import its self-contained filesize module directly to avoid build-generated package metadata. The other cases use their package APIs. These measurements exercise the actual selected functions. No full upstream suite or native proof ran.

## Evidence and limitations

[Protocol and pre-review pins](https://github.com/trapperl/guarantee-lab/commit/de7709bee31ae8bee593d0d07d06c6612db5258a) · [Frozen plans before repair checks](https://github.com/trapperl/guarantee-lab/commit/9be0334ca40f94749368b7099754c2cf4ed27e0b) · [Revision IDs](trial/revisions.json) · [Agent-reported search notes](trial/traces.json)

This small retrospective pilot deliberately selected changes with observable effects in standalone Python. The coordinator knew the outcomes. Each agent worked in a fresh context with procedural separation in a shared workspace. Prior familiarity with public material is possible. Search notes are self-reported and can include unsuccessful requests. Comparing outcomes with later corrections supports these particular findings. It cannot estimate discovery rates, reviewer effort or false alarms on new projects. There was no paired human or diff-only comparison.
