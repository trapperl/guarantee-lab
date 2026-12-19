"""Offline black-box tests. Run with python3 -I -B v03/test_python_source.py."""
import json
from pathlib import Path
import subprocess
import sys
import unittest


EXTRACTOR = Path(__file__).with_name("python_source.py")
NAMES = ("choose", "x", "y")
CODE = "def choose(x, y): return x"


def invoke(raw, names=NAMES):
    return subprocess.run([sys.executable, "-I", "-B", str(EXTRACTOR), *names],
                          input=raw, capture_output=True, timeout=10)


def request(code, indices=(0,), names=NAMES):
    packet = json.dumps({"source": code, "indices": indices}).encode("utf-8")
    return invoke(packet, names)


class SourceTests(unittest.TestCase):
    def valid(self, code, indices, names=NAMES):
        result = request(code, indices, names)
        self.assertEqual(result.returncode, 0, result.stderr or result.stdout[:512])
        data = json.loads(result.stdout)
        self.assertEqual(set(data), {"values", "lines"})
        self.assertEqual(len(data["lines"]), len(indices))
        self.assertEqual(len(data["values"]), len(indices))
        return data

    def invalid(self, result):
        self.assertEqual(result.returncode, 2, result.stderr or result.stdout[:512])
        output = json.loads(result.stdout)
        self.assertEqual(set(output), {"error"})
        self.assertTrue(output["error"])
        self.assertNotIn(b"Traceback", result.stderr)

    def test_full_domain_and_return_lines(self):
        code = '''"""Policy revision."""
# Keep the group together.
def allocate(free: int, size: "int", /) -> int:
    """Return the number of seats to allocate."""
    if size <= free:
        return size
    return 0
'''
        result = self.valid(code, list(range(65536)), ("allocate", "free", "size"))
        self.assertEqual(result["values"], [b if b <= a else 0 for a in range(256) for b in range(256)])
        self.assertEqual(result["lines"], [6 if b <= a else 7 for a in range(256) for b in range(256)])

    def test_boolean_chained_comparison_and_nested_return(self):
        code = '''def choose(x, y):
    if 0 < x <= 10 and (y != 3 or not x):
        if x < y:
            return 2
    elif not y or x == y:
        return 3
    else:
        return x if x >= y else y
    return 5
'''
        pairs = [(0, 0), (0, 7), (1, 2), (2, 1), (3, 3), (5, 3), (10, 11), (11, 12)]
        result = self.valid(code, [256*a+b for a, b in pairs])
        self.assertEqual(result["values"], [3, 7, 2, 5, 3, 5, 2, 12])
        self.assertEqual(result["lines"], [6, 8, 4, 9, 6, 8, 4, 8])

    def test_exact_integer_results_and_python_floor_division(self):
        code = '''def choose(x, y):
    if x > y:
        return (+x - y) * 300
    return -y // 3 + (x % -3)
'''
        self.assertEqual(self.valid(code, [1, 256, 257, 65280])["values"], [-1, 300, -3, 76500])
        # The out-of-range input is excluded from this evaluation.
        large = "def choose(x, y): return x * 9007199254740991"
        self.assertEqual(self.valid(large, [256])["values"], [9007199254740991])
        self.invalid(request(large, [512]))
        self.assertEqual(self.valid(CODE, []), {"values": [], "lines": []})

    def test_no_dynamic_python_or_hidden_statements(self):
        for code in [
            "import sys\n" + CODE, "raise SystemExit()\n" + CODE, CODE + "\n" + CODE,
            "@print\n" + CODE, "def choose(x: print(0), y): return 0",
            "def choose(x, y=print(0)): return y", "def choose(x, y): return x.real",
            "def choose(x, y): return y if True else print(1)",
            "def choose(x, y):\n    if False: print(1)\n    return x",
            "def choose(x, y):\n    return y\n    print(1)",
            "def choose(x, y):\n    if x == 0: return x",
            "def choose(x, y): x = y; return x",
            "def choose(x, y): return y ** x", "def choose(x, y): return x // y",
            "def choose(x, y): return x % 0", "def choose(x, y): return x / 2",
            "def choose(x, y): return x > y", "def choose(x, y): return True",
            "def choose(x, y): return x or y", "def choose(x, y): return z",
            "def choose(x, y): return 0.5", "def choose(x, y): return",
            "def choose(x, y): return None", "async " + CODE,
        ]:
            with self.subTest(code=code):
                self.invalid(request(code))

    def test_signature_must_be_unambiguous(self):
        for code, names in [
            (CODE, ("wrong", "x", "y")), (CODE, ("choose", "y", "x")), (CODE, ()),
            ("def choose(x, x): return x", ("choose", "x", "x")),
            ("def choose(choose, y): return y", ("choose", "choose", "y")),
            ("def choose(int, y): return y", ("choose", "int", "y")),
            ("def choose(__debug__, y): return y", ("choose", "__debug__", "y")),
            ("def choose(ｘ, y): return y", NAMES),
            ("def choose(x, **y): return x", NAMES),
            ("def choose(x, *y): return x", NAMES),
            ("def choose(x, *, y): return x", NAMES),
            ("def choose(x: float, y): return x", NAMES),
            ("def choose(x, y) -> 'Any': return y", NAMES),
            ("# coding: unicode_escape\n" + CODE, NAMES),
        ]:
            with self.subTest(code=code, names=names):
                self.invalid(request(code, names=names))

    def test_reject_malformed_or_oversize_input(self):
        for indices in [[0, 0], [3, 1], [-1], [65536], [False], [0.2], ["5"], None]:
            with self.subTest(indices=indices):
                self.invalid(request(CODE, indices))
        for raw in [b"", b"{", b"{}", b"\xff", b"x" * 1_048_577,
                    b'{"source":1, "source":2, "indices":[]}']:
            self.invalid(invoke(raw))
        for code in [None, "", "def choose(", CODE + " " * 16384, "def choose(x, y): return " + "+"*600 + "x"]:
            self.invalid(request(code))


if __name__ == "__main__":
    unittest.main()
