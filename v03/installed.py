"""Read {"indices": [...]} and evaluate one installed API in the supplied order.

Each index is 256*a + b. Supply a nonempty, strictly increasing list.
  empty-prefix      start a, normalized stop b, both 0..255
  utf8-signature    first chunk length a in 3..255, signature flag b in 0..1
  png-transparency  white level a in {1,255}, grayscale sample b in 0..a

Run with python3 -I -B v03/installed.py <id>. The only project code loaded
is the public Python reference module. Its comparison driver is never called.
"""
import json
from pathlib import Path
import platform
import runpy
import sys


REFERENCE = Path(__file__).resolve().parents[1] / "historical" / "python_reference.py"
ADAPTERS = {
    "empty-prefix": ("empty_prefix", "str.startswith"),
    "utf8-signature": ("utf8_signature", "codecs.getincrementaldecoder('utf-8-sig')"),
    "png-transparency": ("png_transparency", "Pillow"),
}


def request_object(pairs):
    if len(pairs) != 1 or pairs[0][0] != "indices":
        raise ValueError("Expected an object with only the indices field.")
    return dict(pairs)


def evaluate(case, request):
    if not isinstance(request, dict) or set(request) != {"indices"}:
        raise ValueError("Expected an object with only the indices field.")
    indices = request["indices"]
    if not isinstance(indices, list) or not 1 <= len(indices) <= 65536:
        raise ValueError("Supply a nonempty list of at most 65,536 indices.")
    previous = -1
    for i in indices:
        if type(i) is not int or not 0 <= i <= 65535:
            raise ValueError("Each index must be an integer from 0 through 65535.")
        if i <= previous:
            raise ValueError("Indices must be strictly increasing.")
        previous = i

    if platform.python_implementation() != "CPython":
        raise RuntimeError("This adapter requires CPython.")
    function, label = ADAPTERS[case]
    if case == "png-transparency":
        from PIL import __version__ as pillow_version

        label = f"Pillow {pillow_version}"
    # Load by absolute path so isolated mode never needs the repo on sys.path.
    reference = runpy.run_path(str(REFERENCE))[function]
    values = []
    for i in indices:
        value = reference(*divmod(i, 256))
        if value is None:
            raise ValueError(f"Index {i} is outside the {case} input domain.")
        if type(value) is not int or not 0 <= value <= 255:
            raise RuntimeError(f"Unexpected {case} response at index {i}.")
        values.append(value)
    return {"values": values, "runtime": f"CPython {platform.python_version()}",
            "library": label}


def main():
    try:
        if len(sys.argv) != 2 or sys.argv[1] not in ADAPTERS:
            raise ValueError("Expected one adapter ID from " + ", ".join(ADAPTERS) + ".")
        request = json.load(sys.stdin, object_pairs_hook=request_object)
        result = evaluate(sys.argv[1], request)
    except ImportError as exc:
        print(json.dumps({"error": f"Dependency unavailable: {exc}"}))
        return 2
    except Exception as exc:
        # Keep stdout a single JSON document even for a broken installed API.
        print(json.dumps({"error": str(exc) or type(exc).__name__}))
        return 2
    print(json.dumps(result))
    return 0


if __name__ == "__main__":
    sys.exit(main())
