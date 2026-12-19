"""Static path discovery is side-specific and never imports the review trees."""
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "v18"))
import callgraph
from callgraph import trace_callers
from discover import Review


class CallGraphTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.roots = [Path(tmp.name) / side for side in ("before", "after")]
        self.target = dict(import_root="src", module="pkg.policy", function="fits", args=[5], kwargs={})
        self.add("src/pkg/policy.py", "def fits(n): return n <= 5\n", "def fits(n): return n < 5\n")

    def add(self, path, before, after=None):
        for root, text in zip(self.roots, [before, before if after is None else after]):
            dest = root / path
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_text(text)

    def review(self):
        return Review(*self.roots, "Simplify fits")

    def test_unchanged_chain_through_private_functions_and_reexports(self):
        self.add("src/pkg/__init__.py", "from .policy import fits as accepts\n")
        self.add("src/pkg/nested/core.py",
                 "from .. import accepts as check\n"
                 "def _inner(n):\n    return check(\n        n\n    )\n"
                 "def _outer(n):\n    return _inner(n)\n")
        self.add("src/start.py", "import pkg.nested.core as c\ndef run(n): return c._outer(n)\n")
        review = self.review()
        result = trace_callers(review, self.target)
        self.assertEqual(result["pin"], review.pin)
        self.assertEqual(result["version"], "0.23")
        self.assertEqual(result["target"], self.target)
        self.assertFalse(result["releaseAuthorized"])
        self.assertFalse(result["truncated"])
        self.assertEqual(result, json.loads(json.dumps(result, allow_nan=False)))
        self.assertEqual(result, trace_callers(review, self.target))
        self.assertEqual(trace_callers(review, self.target, depth=2)["paths"], [])
        self.assertEqual([p["side"] for p in result["paths"]], ["before", "after"])
        for i, path in enumerate(result["paths"], 1):
            self.assertEqual(path["id"], i)
            self.assertEqual(path["entry"], dict(import_root="src", module="start", function="run"))
            chain = ["start.run", "pkg.nested.core._outer", "pkg.nested.core._inner", "pkg.policy.fits"]
            self.assertEqual([(e["caller"], e["callee"]) for e in path["edges"]], list(zip(chain, chain[1:])))
            for edge in path["edges"]:
                self.assertEqual(edge["side"], path["side"])
                ref = {k: edge[k] for k in ("side", "path", "start", "end")}
                self.assertEqual(edge["text"], "\n".join(review.excerpt(**ref)["lines"]))
                self.assertFalse(edge["clipped"])
            self.assertEqual(path["edges"][-1]["text"], "    return check(\n        n\n    )")

    def test_exported_target_and_qualified_module_imports(self):
        self.add("src/pkg/__init__.py", "from .policy import fits as allows\nfrom . import policy as rules\n")
        self.add("src/pkg/api.py",
                 "import pkg.policy\n"
                 "from . import policy as local\n"
                 "from pkg import rules\n"
                 "def named(n): return pkg.policy.fits(n)\n"
                 "def sibling(n): return local.fits(n)\n"
                 "def exported(n): return rules.fits(n)\n"
                 "def lazy(n):\n    from .policy import fits as ok\n    return ok(n)\n")
        target = dict(self.target, module="pkg", function="allows")
        result = trace_callers(self.review(), target)
        self.assertEqual(result["resolved"], dict.fromkeys(("before", "after"), "pkg.policy.fits"))
        self.assertEqual([p["entry"]["function"] for p in result["paths"] if p["side"] == "before"],
                         ["named", "sibling", "exported", "lazy"])

    def test_changed_import_routes_are_resolved_independently(self):
        self.add("src/pkg/other.py", "def fits(n): return True\n")
        self.add("src/pkg/__init__.py", "from .policy import fits\n", "from .other import fits\n")
        self.add("src/start.py", "from pkg import fits\ndef run(n): return fits(n)\n")
        review = self.review()
        path, = trace_callers(review, self.target)["paths"]
        self.assertEqual(path["side"], "before")
        result = trace_callers(review, dict(self.target, module="pkg"))
        self.assertEqual(result["resolved"], dict(before="pkg.policy.fits", after="pkg.other.fits"))
        self.assertEqual([p["edges"][0]["callee"] for p in result["paths"]],
                         ["pkg.policy.fits", "pkg.other.fits"])
        missing = trace_callers(review, dict(self.target, module="missing"))
        self.assertEqual(missing["paths"], [])
        self.assertEqual(missing["resolved"], dict(before=None, after=None))

    def test_same_names_shadowing_nested_scopes_and_tests_do_not_create_edges(self):
        self.add("src/other.py", "def fits(n): return True\n")
        self.add("src/pkg/view.py",
                 "from .policy import fits\n"
                 "import pkg.policy as p\n"
                 "import other\n"
                 "class Obj:\n    def method(self): return fits(1)\n"
                 "def wrong_module(n): return other.fits(n)\n"
                 "def method(p): return p.fits(1)\n"
                 "def shadow(*, fits): return fits(2)\n"
                 "def reassigned():\n    fits = other.fits\n    return fits(3)\n"
                 "def unrelated():\n    def inner(): return fits(0)\n    return lambda: fits(4)\n"
                 "def test_policy(): return fits(1)\n"
                 "def by_name(n): return getattr(p, 'fits')(n)\n")
        for f in ("src/test_client.py", "src/tests/extras.py", "src/client_test.py", "src/client.pyi",
                  "elsewhere/client.py", "src/bad-name.py", "src/tests.py"):
            self.add(f, "from pkg.policy import fits\ndef client(n): return fits(n)\n")
        self.assertEqual(trace_callers(self.review(), self.target)["paths"], [])

    def test_breadth_first_cycles_unique_entries_and_limit(self):
        source = ("def fits(n): return other(n)\n"
                  "def _a(n): return _b(n) or fits(n)\n"
                  "def _b(n): return _a(n)\n"
                  "def long(n): return _b(n)\n"
                  "def other(n): return _a(n) or fits(n) or fits(n)\n"
                  "def public(n): return other(n)\n")
        self.add("src/pkg/policy.py", source, source.replace("def other", "def new").replace("other(", "new("))
        review = self.review()
        paths = trace_callers(review, self.target, depth=5)["paths"]
        self.assertEqual([(p["entry"]["function"], len(p["edges"])) for p in paths],
                         [("other", 1), ("new", 1), ("public", 2), ("public", 2), ("long", 3), ("long", 3)])
        result = trace_callers(review, self.target, limit=2)
        self.assertEqual(result["paths"], paths[:2])
        self.assertTrue(result["truncated"])
        self.assertEqual(trace_callers(review, self.target, depth=1)["paths"], paths[:2])
        self.assertFalse(trace_callers(review, self.target, limit=6)["truncated"])
        with patch.object(callgraph, "_INDEX_LIMIT", 3):
            self.assertTrue(trace_callers(review, self.target)["truncated"])

    def test_does_not_execute_either_tree_or_follow_circular_imports(self):
        marker = self.roots[0].parent / "imported"
        self.add("api.py", f"open({str(marker)!r}, 'w')\n"
                 "def fits(n): return n <= 5\n"
                 "def client(): return fits(\n" + "    # comment\n" * 100 + "    5)\n")
        self.add("bad.py", "bad(\n")
        self.add("a.py", "from b import check\ndef false_hit(n): return check(n)\n")
        self.add("b.py", "from a import check\n")
        target = dict(self.target, import_root=".", module="api")
        review = self.review()
        result = trace_callers(review, target)
        self.assertFalse(marker.exists())
        self.assertEqual(result["unparsed_count"], 2)
        self.assertEqual([x["path"] for x in result["unparsed"]], ["bad.py"] * 2)
        for path in result["paths"]:
            edge, = path["edges"]
            self.assertEqual(edge["caller"], "api.client")
            self.assertTrue(edge["clipped"])
            self.assertLessEqual(len(edge["text"]), 400)
            self.assertEqual(edge["end"], edge["start"] + 79)
            review.excerpt(edge["side"], edge["path"], edge["start"], edge["end"])
        self.assertEqual(len(result["paths"]), 2)

    def test_invalid_inputs_and_stale_source(self):
        review = self.review()
        for key, values in (("depth", [True, "2", 0, 6]), ("limit", [0, 51, 2.0, False])):
            for value in values:
                with self.subTest(key=key, value=value), self.assertRaises(ValueError):
                    trace_callers(review, self.target, **{key: value})
        for target in ({}, dict(self.target, extra=True), dict(self.target, import_root="../"),
                       dict(self.target, function="_private"), dict(self.target, args=[float("nan")])):
            with self.subTest(target=target), self.assertRaises(ValueError):
                trace_callers(review, target)
        self.add("src/fresh.py", "pass\n")
        with self.assertRaisesRegex(ValueError, "Source changed"):
            trace_callers(review, self.target)
