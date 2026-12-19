"""Compare three reduced models with the installed, corrected Python APIs.

Run with python3 -B historical/python_reference.py [--require-pillow].
The historical packages themselves are neither installed nor executed.
"""
import argparse
import codecs
import io
import json
from pathlib import Path
import platform
import subprocess
import sys


HERE = Path(__file__).resolve().parent
ENGINE = HERE.parent / "engine.js"
SIZE = 256 * 256
NODE = """
const {analyze} = require(process.argv[1]);
const fs = require("node:fs");
const values = process.argv.slice(2).map(path => {
  const model = analyze(fs.readFileSync(path, "utf8"));
  return Array.from({length:65536}, (_,i) => {
    const item = model.inspect(i >> 8, i & 255);
    return item.excluded ? null : item.returned;
  });
});
process.stdout.write(JSON.stringify(values));
"""


def empty_prefix(start, stop):
    """Stop is the normalized end of the subject, measured in characters."""
    return int(("x" * stop).startswith("", start, stop))


def utf8_signature(length, has_bom):
    """Return the number of bytes removed from one complete initial chunk."""
    if length < 3 or has_bom not in (0, 1):
        return None
    marker = codecs.BOM_UTF8 if has_bom else b""
    payload_size = length - len(marker)
    payload = b"spam" if payload_size == 4 else b"x" * payload_size
    raw = marker + payload
    decoder = codecs.getincrementaldecoder("utf-8-sig")()
    return length - len(decoder.decode(raw).encode("utf-8"))


def png_transparency(white, sample):
    """Read back the grayscale transparency key, without writing image files."""
    if white not in (1, 255) or sample > white:
        return None
    from PIL import Image

    mode = "1" if white == 1 else "L"
    with io.BytesIO() as data:
        with Image.new(mode, (1, 1), sample) as pixel:
            pixel.save(data, format="PNG", transparency=sample)
        data.seek(0)
        with Image.open(data) as reloaded:
            return reloaded.info["transparency"]


def compare(case, reference, expected_size, expected_before):
    paths = [HERE / case / name for name in ("before.rt", "after.rt")]
    run = subprocess.run(
        ["node", "-e", NODE, str(ENGINE), *map(str, paths)],
        check=True, capture_output=True, text=True, encoding="utf-8", timeout=90,
    )
    before, after = json.loads(run.stdout)
    if len(before) != SIZE or len(after) != SIZE:
        raise ValueError(f"{case} returned an incomplete input grid")
    scope = before_errors = after_errors = domain_errors = 0
    first = None
    for index, (old, new) in enumerate(zip(before, after)):
        a, b = divmod(index, 256)
        expected = reference(a, b)
        included = expected is not None
        scope += included
        domain_errors += ((old is not None) != included or (new is not None) != included)
        before_errors += old != expected
        after_errors += new != expected
        if first is None and (old != expected or new != expected):
            first = dict(inputs=[a, b], before=old, after=new, reference=expected)
    passed = (scope == expected_size and domain_errors == 0
              and before_errors == expected_before and after_errors == 0)
    return dict(case=case, status="pass" if passed else "fail", included_pairs=scope,
                domain_mismatches=domain_errors, before_mismatches=before_errors,
                expected_before_mismatches=expected_before, after_mismatches=after_errors,
                first_difference=first)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--require-pillow", action="store_true",
                        help="Fail if the PNG reference is unavailable.")
    args = parser.parse_args()
    rows = [
        compare("empty-prefix", empty_prefix, 65536, 32640),
        compare("utf8-signature", utf8_signature, 506, 252),
    ]
    try:
        from PIL import __version__ as pillow_version
    except ModuleNotFoundError as exc:
        if exc.name != "PIL":
            raise
        pillow_version = None
        rows.append(dict(case="png-transparency", status="skip", reason="Pillow unavailable"))
    else:
        rows.append(compare("png-transparency", png_transparency, 258, 1))
    ok = all(r["status"] == "pass" or (r["status"] == "skip" and not args.require_pillow)
             for r in rows)
    print(json.dumps(dict(python=platform.python_version(), implementation=platform.python_implementation(),
                          node=subprocess.check_output(["node", "-v"], text=True).strip(),
                          pillow=pillow_version, native_rattle="not run", cases=rows, ok=ok), indent=2))
    return 0 if ok else 1


if __name__ == "__main__":
    try:
        sys.exit(main())
    except subprocess.CalledProcessError as exc:
        sys.exit(exc.stderr or str(exc))
