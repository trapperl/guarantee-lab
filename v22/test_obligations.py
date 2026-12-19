"""Exercise source-only searches with synthetic, pinned observations."""
from copy import deepcopy
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

TOOLS = Path(__file__).resolve().parents[1] / "v18"
sys.path.insert(0, str(TOOLS))
from discover import Review
from effects import measure
from obligations import contracts


def call(*args, **kwargs):
    return dict(import_root="src", module="shop.prices", function="quote",
                args=list(args), kwargs=kwargs)


def packet(review, *calls, observations=None):
    """Construct valid measurements without trusting or executing fixture modules."""
    if observations is None:
        observations = [dict(kind="return", value=i) for _ in calls for i in (1, 2)]
    with patch("effects.observe", side_effect=observations):
        return measure(review, dict(pin=review.pin, probes=list(calls)), trusted=True)


def matching(item, kind, side="before"):
    return [r for r in item["leads"] if r["kind"] == kind and r["side"] == side]


class ContractSearchTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.base = Path(directory.name)
        self.roots = [self.base / s for s in ("a", "b")]
        self.module = "src/shop/prices.py"
        self.write(self.module,
                   'def quote(\n    amount, *, inclusive=True\n):\n'
                   '    """Include the boundary."""\n    return amount <= 5\n',
                   'def quote(\n    amount, *, exact=True\n):\n'
                   '    """Exclude the boundary."""\n    return amount < 5\n')

    def write(self, path, old, new=...):
        for root, text in zip(self.roots, (old, old if new is ... else new)):
            if text is not None:
                filename = root / path
                filename.parent.mkdir(exist_ok=True, parents=True)
                filename.write_text(text)

    def review(self):
        return Review(*self.roots, "Simplify quotes")

    def test_old_uses_and_new_intent_have_exact_citations(self):
        self.write("usage.rst", "Use quote on all amounts.\n>>> quote(5)\nTrue\n",
                   "Use quote on positive amounts.\n>>> quote(5)\nFalse\n")
        self.write("test_quote.py", "from shop.prices import quote\nassert quote(5)\n",
                   "from shop.prices import quote\nassert not quote(5)\n")
        self.write("client.py", "from shop.prices import quote as price\n"
                   "valid = price(5)\nif valid:\n    ship(order)\n")
        review = self.review()
        measured = packet(review, call(5))
        original = deepcopy(measured)
        result = contracts(review, measured)
        self.assertEqual(result, json.loads(json.dumps(contracts(review, measured))))
        self.assertEqual(original, measured)
        self.assertEqual(result["version"], "0.22")
        self.assertEqual(result["pin"], review.pin)
        self.assertEqual(result["measurement"], measured["measurement"])
        self.assertIs(result["releaseAuthorized"], False)
        item, = result["items"]
        self.assertEqual(item["probe"], 1)
        self.assertNotIn("verdict", item)
        for lead in item["leads"]:
            src = review.excerpt(**{k: lead[k] for k in ("side", "path", "start", "end")})
            self.assertEqual(lead["text"], "\n".join(src["lines"]))
            self.assertTrue(lead["text"].strip())
        for side, argument, outcome, docstring in (("before", "inclusive", "True", "Include"),
                                                    ("after", "exact", "False", "Exclude")):
            with self.subTest(side=side):
                definition = matching(item, "definition", side)[0]
                self.assertIn(argument, definition["text"])
                self.assertIn(docstring, definition["text"])
                self.assertEqual(definition["match"], "module")
                self.assertEqual(definition["status"], "edited")
                self.assertTrue(any("return amount" in x["text"] for x in matching(item, "change", side)))
                example = matching(item, "docs", side)[0]
                self.assertEqual(example["inputs"], "same")
                self.assertIn(outcome, example["text"])
                self.assertEqual(matching(item, "test", side)[0]["inputs"], "same")
        caller, = matching(item, "caller")
        self.assertIn("ship(order)", caller["text"])
        self.assertEqual(caller["status"], "unchanged")
        self.assertEqual(caller["match"], "name-only")
        self.assertEqual(caller["inputs"], "same")
        self.assertEqual(matching(item, "caller", "after"), [])

    def test_limits_are_per_probe_and_late_exact_calls_win(self):
        examples = "".join("assert quote(%d)\n" % i for i in range(1000))
        self.write("tests/test_amounts.py", examples + "assert quote(True)\n")
        self.write("client.py", "if quote(amount):\n    ship(order)\n")
        self.write("manual.rst", "quote(amount) returns eligibility.\n")
        review = self.review()
        measured = packet(review, call(True), call(1), call(999))
        data = contracts(review, measured, limit=1)
        for item, expected in zip(data["items"], ("True", "1", "999"), strict=True):
            self.assertTrue(item["truncated"])
            lead, = item["leads"]
            self.assertEqual(lead["inputs"], "same")
            self.assertIn(f"quote({expected})", lead["text"])
        item = contracts(review, measured, limit=5)["items"][0]
        self.assertEqual({r["kind"] for r in item["leads"]},
                         {"test", "caller", "docs", "definition", "change"})
        self.assertEqual(matching(item, "caller")[0]["inputs"], "dynamic")
        self.assertEqual(len(contracts(review, measured, limit=24)["items"][0]["leads"]), 24)
        for bad in (True, 0, 25, None, 1.0, "3"):
            with self.subTest(limit=bad), self.assertRaises(ValueError):
                contracts(review, measured, limit=bad)

    def test_only_required_probes_in_order_without_imports_or_execution(self):
        marker = self.base / "executed"
        self.write("src/shop/__init__.py", f"open({str(marker)!r}, 'w')\ndef bulk(): return 1\n")
        self.write("client.py", f"open({str(marker)!r}, 'w')\nquote(5)\n")
        review = self.review()
        one, two = (dict(kind="return", value=n) for n in (1, 2))
        unknown, error = dict(kind="unknown", reason="timeout"), dict(kind="raise", type="ValueError")
        other = dict(call(), module="shop", function="bulk")
        measured = packet(review, call(3), call(5), other, call(9), call(0),
                          observations=[one, one, one, two, error, one, one, error, unknown, one])
        with patch("subprocess.run", side_effect=AssertionError("started a process")):
            rows = contracts(review, measured)["items"]
        self.assertFalse(marker.exists())
        self.assertEqual([i["probe"] for i in rows], [2, 3, 4])
        self.assertEqual(matching(rows[1], "definition")[0]["match"], "module")
        self.assertEqual(matching(rows[1], "definition")[0]["path"], "src/shop/__init__.py")
        self.assertEqual(matching(rows[0], "caller")[0]["inputs"], "same")
        self.assertEqual(matching(rows[2], "caller")[0]["inputs"], "other")
        same = packet(review, call(5), observations=[two, two])
        self.assertEqual(contracts(review, same)["items"], [])

    def test_new_removed_and_unchanged_passages_in_edited_files(self):
        section = "quote examples\nUse positive amounts.\nAn example follows.\n\n"
        self.write("guide.md", section + "Old appendix\n", section + "New appendix\n")
        self.write("test_legacy.py", "assert quote(0)\n", None)
        self.write("test_new.py", None, "assert not quote(0)\n")
        review = self.review()
        item, = contracts(review, packet(review, call(0)))["items"]
        self.assertEqual(matching(item, "docs")[0]["status"], "unchanged")
        self.assertFalse(matching(item, "docs", "after"))
        self.assertEqual(matching(item, "test")[0]["status"], "removed")
        self.assertEqual(matching(item, "test", "after")[0]["status"], "added")

    def test_intent_terms_find_policies_without_a_python_name(self):
        self.write("policy.md", "An order at the boundary qualifies for shipping.\n",
                   "An order at the boundary no longer qualifies for shipping.\n")
        review = Review(*self.roots, "Change shipping eligibility at the boundary")
        item, = contracts(review, packet(review, call(5)))["items"]
        for side in ("before", "after"):
            policy, = matching(item, "docs", side)
            self.assertEqual(policy["match"], "terms")
            self.assertEqual(policy["terms"], ["boundary", "shipping"])
            self.assertEqual(policy["status"], "edited")
            self.assertEqual("no longer" in policy["text"], side == "after")

    def test_target_module_and_direct_edit_outrank_unrelated_changes(self):
        self.write("elsewhere.py", "def quote(): return 0\n", "def quote(): return 1\n")
        code = "def helper(): return {}\n\n\ndef quote(x):\n    return x {} 5\n"
        self.write(self.module, code.format(1, "<="), code.format(2, "<"))
        review = self.review()
        item, = contracts(review, packet(review, call(5)))["items"]
        for side in ("before", "after"):
            changed = matching(item, "change", side)[0]
            self.assertEqual(changed["path"], self.module)
            self.assertIn("return x", changed["text"])
        self.assertEqual(matching(item, "definition")[0]["path"], self.module)

    def test_large_edited_file_keeps_examples_without_claiming_alignment(self):
        large = "line\n" * 20000
        self.write("guide.md", large + "quote(5)\n", large + "quote(4)\n")
        review = self.review()
        item, = contracts(review, packet(review, call(5)))["items"]
        for side in ("before", "after"):
            self.assertEqual(matching(item, "docs", side)[0]["status"], "uncompared")

    def test_clipping_unparsed_sources_and_no_false_exact_matches(self):
        self.write("legacy.py", "def quote(:\n")
        self.write("manual.md", "quote " + "x" * 1000 + "\n")
        self.write("test_price.py", "assert quote(amount=1, flags=[False, 2])\n")
        self.write("external.py", "return_value = unrelated.quote(**defaults)\n")
        review = self.review()
        measured = packet(review, call(amount=True, flags=[False, 2]), call(flags=[False, 2], amount=1))
        wrong, right = contracts(review, measured)["items"]
        self.assertEqual(wrong["unparsed_count"], 1)
        doc = matching(wrong, "docs")[0]
        self.assertTrue(doc["clipped"])
        self.assertLessEqual(len(doc["text"]), 260)
        self.assertEqual(matching(wrong, "test")[0]["inputs"], "other")
        self.assertEqual(matching(right, "test")[0]["inputs"], "same")
        self.assertEqual(matching(wrong, "caller")[0]["inputs"], "dynamic")
        self.assertEqual(matching(wrong, "caller")[0]["match"], "name-only")

    def test_no_candidates_and_stale_or_invalid_measurements(self):
        review = self.review()
        probe = dict(call(), module="missing", function="missing")
        measured = packet(review, probe)
        item, = contracts(review, measured)["items"]
        self.assertEqual(item["leads"], [])
        self.assertFalse(item["truncated"])
        tampered = deepcopy(measured)
        tampered["rows"][0]["before"]["value"] = 0
        for invalid in (tampered, dict(measured, required=[]), dict(measured, measurement="stale"),
                        measure(review, dict(pin=review.pin, probes=[probe])), None):
            with self.assertRaises(ValueError):
                contracts(review, invalid)
        with self.assertRaises(ValueError):
            contracts(Review(*self.roots, "Revised intent"), measured)
        self.write("late.md", None, "A new claim about quote.\n")
        with self.assertRaises(ValueError):
            contracts(review, measured)
