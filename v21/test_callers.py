"""Caller discovery inspects source only, including unchanged users of a changed function."""
import json
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "v18"))
from callers import callers
from discover import Review


class CallerTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.roots = [Path(tmp.name) / s for s in ("before", "after")]
        for root, op in zip(self.roots, ("<=", "<")):
            root.mkdir()
            (root / "policy.py").write_text(f"def fits(n):\n    return n {op} 5\n")

    def add(self, path, content):
        for root in self.roots:
            (root / path).parent.mkdir(parents=True, exist_ok=True)
            (root / path).write_text(content)

    def review(self):
        return Review(*self.roots, "Simplify fits")

    def test_balanced_results_and_citable_multiline_assertion(self):
        self.add("client.py", "import policy as p\nresult = p.fits(5)\n")
        self.add("tests/test_it.py", "from policy import fits as ok\n"
                 "assert ok(\n    5\n) is True\n" + "assert ok(1)\n" * 100)
        self.add("usage.md", "fits(5) accepts the maximum.\n")
        review = self.review()
        packet = callers(review, "fits", limit=4)
        self.assertEqual(packet, callers(review, "fits", limit=4))
        self.assertEqual(packet["total"], 105)
        self.assertTrue(packet["truncated"])
        self.assertEqual(packet["pin"], review.pin)
        self.assertEqual([r["kind"] for r in packet["hits"]], ["test", "caller", "docs", "definition"])
        hit = packet["hits"][0]
        self.assertEqual((hit["start"], hit["end"], hit["args"]), (2, 4, [5]))
        self.assertIn("is True", hit["text"])
        self.assertEqual(packet["hits"][1]["args"], [5])
        for ref in packet["hits"]:
            excerpt = review.excerpt(ref["side"], ref["path"], ref["start"], ref["end"])
            self.assertEqual("\n".join(excerpt["lines"]), ref["text"])

    def test_assertion_and_signed_json_literals(self):
        self.add("test_checks.py",
                 "self.assertEqual(\n    policy.fits([-2, +3.5, {'key': None}], enabled=False),\n    True)\n")
        found = callers(self.review(), "fits")["hits"][0]
        self.assertEqual(found["args"], [[-2, 3.5, {"key": None}]])
        self.assertEqual(found["kwargs"], {"enabled":False})
        self.assertEqual((found["start"], found["end"]), (1, 3))
        self.assertTrue(found["assertion"])

    def test_docstring_examples_include_expectation_without_evaluating(self):
        self.add("examples.py", '"""\n>>> fits(5)\nTrue\n>>> fits(other())\n"""\n')
        self.add("help.rst", ">>> policy.fits(n=0)\nTrue\n")
        docs = [h for h in callers(self.review(), "fits")["hits"] if h["kind"] == "docs"]
        self.assertEqual(docs[0]["args"], [5])
        self.assertEqual(docs[0]["text"], ">>> fits(5)\nTrue")
        self.assertEqual(docs[1]["kwargs"], {"n":0})
        self.assertNotIn("args", docs[2])

    def test_dynamic_and_oversize_values_remain_inspection_only(self):
        marker = self.roots[0].parent / "unexpected"
        values = ["other()", "value", "*[]", "**{}", "{'x': 1, 'x': 2}", "{**{}}", "1+2", "1e500",
                  "b'bytes'", "(0, 1)", "{1, 2}", "False and 0", "{3:4}", "9"*100, repr("x"*3000),
                  "["*10 + "1" + "]"*10, repr([1]*200), f"open({str(marker)!r}, 'w')"]
        self.add("watch.py", f"open({str(marker)!r}, 'w')\n" + "".join(f"fits({x})\n" for x in values))
        records = callers(self.review(), "fits", limit=50)
        self.assertFalse(marker.exists())
        hits = [r for r in records["hits"] if r["kind"] == "caller"]
        self.assertEqual(len(hits), len(values))
        self.assertTrue(all("args" not in r and "kwargs" not in r for r in hits))
        self.assertTrue(all(len(r["text"]) <= 400 for r in hits))
        json.dumps(records, allow_nan=False)

    def test_both_versions_and_unchanged_alias(self):
        self.add("main.py", "from policy import fits as check\ncheck(3)\n")
        for root, n in zip(self.roots, (4, 5)):
            (root / "client.py").write_text(f"policy.fits({n})\n")
        hits = callers(self.review(), "fits")["hits"]
        self.assertEqual([(r["side"], r["args"]) for r in hits if "args" in r],
                         [("before", [3]), ("before", [4]), ("after", [5])])
        self.assertEqual(sum(r["kind"] == "definition" for r in hits), 2)

    def test_unparseable_and_non_call_mentions(self):
        self.add("broken.py", "fits(\n")
        self.add("client.py", "fits_extra()\n# fits(0)\nnotes = 'fits(0)'\n")
        self.add("help.rst", "does_fits, fits_extra and benefits\n")
        packet = callers(self.review(), "fits")
        self.assertEqual(packet["unparsed_count"], 1)
        self.assertEqual(packet["unparsed"], [dict(side="before", path="broken.py")])
        self.assertEqual([h["kind"] for h in packet["hits"]], ["definition", "definition"])
        self.assertFalse(packet["truncated"])
        self.assertEqual(callers(self.review(), "missing")["hits"], [])

    def test_invalid_query_and_limits(self):
        review = self.review()
        for name in ("", "class", "fits()", "x or y", 123, "a"*129, None):
            with self.subTest(name=name), self.assertRaises(ValueError):
                callers(review, name)
        for limit in (0, -1, True, 3.5, 51, "10"):
            with self.subTest(limit=limit), self.assertRaises(ValueError):
                callers(review, "fits", limit=limit)
