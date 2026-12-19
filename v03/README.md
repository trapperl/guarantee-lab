# Guarantee Lab v0.3

An AI can turn a requirement into a proposed specification, check a source file, and use the first counterexample to repair it. The coding agent has no approval tool. A separate host can require two interpretations, adversarial examples and an externally selected review ID before accepting a result.

[Connect an agent](AGENT.md) · [Warehouse trial](trial/README.md) · [Public requirements](requirements/README.md) · [Generated specs](specs.json) · [Source results](results.json)

## Try it with a source file

From the repository root, use Node.js 20 or later. Python source checks also need Python 3.10 or later. No package install, network or hosted model is required for these examples.

```sh
node v03/cli.js spec v03/examples/indicator.txt --write indicator-spec
node v03/cli.js check v03/examples/indicator.txt v03/examples/indicator.js
node v03/cli.js check v03/examples/indicator.txt v03/examples/indicator.ts
node v03/cli.js check v03/examples/indicator.txt v03/examples/indicator.py
node v03/cli.js check v03/examples/indicator.txt v03/examples/indicator-fixed.py
node v03/cli.js check v03/examples/indicator.txt cases/threshold-agree-wrong.rt
```

The first command creates a new directory containing a v1 policy, a Rattle reference function and a metadata file. Omit `--write indicator-spec` to print the result only. The checks compare each candidate with the same requirement. The JS and original Python functions get all 256 equal-input cases wrong. The TypeScript and corrected Python implementations match. The final Rattle example satisfies its own contract but violates the requirement.

Exit 0 means successful generation or a match. A block or review exits 1. A malformed, ambiguous or unsupported input exits 2 with an unassessed result. An ordinary CLI match is exploratory. Use the [host check](AGENT.md#host-controlled-review) for a release decision.

## From requirements to a policy

The model or a human translates free-form intent into controlled English. The deterministic compiler accepts one sentence per line. For example, [indicator.txt](examples/indicator.txt) contains the following.

```text
The indicator function takes reading and threshold.
It must return 1 when reading is at least threshold.
Otherwise, it must return 0.
```

1. Start with the sentence above or `Function indicator(reading, threshold).` Use lowercase identifiers accepted by the local Rattle fragment. Words such as `total`, `result` and `return` are reserved.
2. Optional `Require` sentences narrow the domain. Every sentence must hold. A single sentence can join two comparisons with `and` or `or`. For example, `Require size is at least 2 and size is at most 3.`
3. Use disjoint conditions such as `When reading is at least threshold, return 1.` A final `Otherwise, return 0.` covers the remaining inputs. An unconditional rule such as `Return reading.` stands alone.
4. Operands and outcomes can be either parameter or a decimal byte. Relations after `is` include `less than`, `greater than`, `equal to`, `not equal to`, `at most` and `at least`. The [parser](requirements.js) lists the accepted sentence forms.

[Generation](spec.js) first partitions the 65,536 possible input pairs. It rejects ambiguous overlaps, missing outcomes, unreachable rules and empty domains. It emits an independent [v1 decision table](../Guarantee-Lab-Spec.md) and a Rattle reference with preconditions, postconditions and an example body. The compiler checks every included return and exclusion against the parsed intent and runs the v0.2 contract comparator. Rule coverage maps back to line numbers. Both artifacts share the same written requirements. Agreement cannot establish that those requirements express what the user meant.

The current fragment allows at most 16 contract clauses, eight nested branches and 64 policy rows. Complex defaults may need explicit disjoint rules. A default that follows several conditions must reduce to a single comparison over the modeled domain.

## What is checked

Every supported standalone function takes two ordered unsigned bytes and returns one byte. The function and parameter names must match. Only in-scope pairs receive return obligations. Sources are parsed as data in the CLI and agent tools. No candidate module is imported or called.

| File | Supported interpretation |
|---|---|
| [Python](python_source.py) | One function with optional integer annotations. Integer expressions, comparisons, conditional expressions, boolean guards, early returns, addition, subtraction, multiplication, and floor division or remainder by a nonzero integer literal. Negative or oversized byte results count as violations within the supported integer range. |
| [JavaScript and TypeScript](javascript.js) | One named function, optional export, optional TS number annotations, strict comparisons, byte literals, parameters, braced conditionals, early returns and ternaries. Use explicit semicolons. |
| [Rattle](../engine.js) | Local two-byte fragment. The v0.2 checker also compares the candidate's declared scope and permitted returns. |

Loops, effects, imports and calls in standalone functions are unsupported. A Python function needs an integer return on every path. Inputs outside the supported syntax receive no correctness verdict. For an interpreted source mismatch the report includes the first input in ascending argument order, expected and actual outputs, requirement line and return line. For braced JS or TS decisions it also shows the branch path. A returned line need not contain the faulty comparison. Rattle reports retain their original per-category witnesses.

## Results on actual public code

The [spec freeze](https://github.com/trapperl/guarantee-lab/commit/14a72ba3093c3f76951aa234d8b9475684f0522f) preceded this replay. The public descriptions already documented the fixes. These cases establish reproducibility on known regressions. They do not measure discovery on unseen projects.

| Target | Inputs per revision | Old differences | Repaired differences |
|---|---:|---:|---:|
| D3 left insertion | 512 | 7 | 0 |
| date-fns overlap | 34,048 | 10,640 | 0 |
| Ramda swap | 65,025 | 255 | 0 |
| Underscore index | 32,896 | 32,640 | 0 |
| **Total** | **132,481** | **43,542** | **0** |

These four pairs use 14 digest-checked upstream source files. The optional replay executes the actual selected functions through the [existing adapters](../historical/README.md#original-javascript-and-typescript-functions). The adapters supply concrete arrays, dates, comparators and result encodings. The new runner compares returns directly to the generated expectations. No behavior from a handwritten before or after model supplies a result.

Separately, the installed CPython string and UTF-8 APIs and Pillow PNG round trip matched all 66,300 included cases. No historical Python builds ran. All results use finite domains. No native Rattle compilation or AnTT proof ran.

## Reproduction

Use Node.js 24 or later for the optional pinned source replay, and install Pillow for the PNG case. Run it only with trusted sources in an appropriate environment. The upstream replay executes code, unlike the standalone static check. The cache command is the only download below.

```sh
node v03/public-specs.js > regenerated.json
node historical/js_reference.js --download ../guarantee-reference-cache
node v03/experiment.js ../guarantee-reference-cache > source-results.json
```

The runner regenerates every spec and checks the snapshot before opening the source cache. Missing dependencies or integrity failures cannot count as a successful replay.

```sh
node --test v03/*.test.js historical/run.test.js compare.test.js tests/*.test.js
python3 -I -B v03/test_python_source.py
python3 -I -B v03/test_installed.py
```
