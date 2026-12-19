"""Compare two local contracts with public channel operations on synthetic bytes."""
import json
from pathlib import Path
import platform
import subprocess

from PIL import Image, ImageChops, __version__ as pillow_version


HERE = Path(__file__).resolve().parent
ENGINE = HERE.parent / "engine.js"
COUNT = 256**2

# Run the unmodified checker once per fixture. For each input send the actual
# return and every permitted interval back to Python for independent comparison.
NODE = r"""
const {analyze} = require(process.argv[1]);
const check = analyze(require("node:fs").readFileSync(0, "utf8"));
const rows = Array.from({length:65536}, (_,i) => {
  const v = check.inspect(i >> 8, i & 255);
  return [v.returned, v.permitted];
});
process.stdout.write(JSON.stringify({local:check.summary.pass, rows}));
"""


def sample(name, operation, reference, swap):
    # Each row fixes the first input. Each column fixes the second.
    left = bytes(i >> 8 for i in range(COUNT))
    right = bytes(range(256)) * 256
    channels = [Image.frombytes("L", (256, 256), buf) for buf in (left, right)]
    observed = operation(*channels).tobytes()

    # Replace both the contract and the body with the opposite operation.
    # Preserve the public name and the *original* independent references.
    filename = swap or name
    source = (HERE / f"{filename}.rt").read_text(encoding="utf-8")
    if swap:
        source = source.replace(f"fn {swap}(", f"fn {name}(", 1)
    run = subprocess.run(["node", "-e", NODE, str(ENGINE)], input=source,
                         capture_output=True, text=True, encoding="utf-8", timeout=60)
    if run.returncode:
        raise RuntimeError(run.stderr)
    data = json.loads(run.stdout)
    if len(data["rows"]) != COUNT or len(observed) != COUNT:
        raise ValueError("Incomplete enumeration")

    totals = dict(pillow_vs_math=0, code_vs_math=0, contract_vs_math=0,
                  code_vs_pillow=0, contract_vs_pillow=0)
    first = None
    failed_expectations = 0
    for i, (actual, ranges) in enumerate(data["rows"]):
        a, b = divmod(i, 256)
        expected, pillow = reference(a, b), observed[i]
        differences = dict(
            pillow_vs_math=pillow != expected,
            code_vs_math=actual != expected,
            contract_vs_math=ranges != [[expected, expected]],
            code_vs_pillow=actual != pillow,
            contract_vs_pillow=ranges != [[pillow, pillow]],
        )
        for key, differs in differences.items():
            totals[key] += int(differs)
        if first is None and any(differences.values()):
            first = dict(inputs=[a, b], math=expected, pillow=pillow,
                         interpreted=actual, permitted=ranges)
        should_differ = bool(swap) and a != b
        if any(differs != (key != "pillow_vs_math" and should_differ)
               for key, differs in differences.items()):
            failed_expectations += 1
    return dict(reference=name, synthetic_swap=swap, pairs=COUNT,
                local_contract_pass=data["local"], differences=totals,
                first_difference=first, unexpected_pairs=failed_expectations,
                met_expectations=data["local"] and not failed_expectations)


def main():
    rows = [sample(name, func, ref, swap)
            for name, func, ref, opposite in (("darker", ImageChops.darker, min, "lighter"),
                                               ("lighter", ImageChops.lighter, max, "darker"))
            for swap in (None, opposite)]
    ok = all(r["met_expectations"] for r in rows)
    print(json.dumps(dict(python=platform.python_version(), pillow=pillow_version,
                          node=subprocess.check_output(["node", "-v"], text=True).strip(),
                          native_rattle="not run", met_expectations=ok, cases=rows), indent=2))
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
